#include "mp3tag_core.h"

#include <algorithm>
#include <cstdint>
#include <fstream>
#include <iterator>
#include <set>

#include "id3v1genres.h"
#include "id3v1tag.h"
#include "mpegfile.h"
#include "tstring.h"

// TagLib is used only to read old values and convert text. It does NOT save the
// tag: its save() re-serialises every frame, which rewrites or drops frames the
// user never touched (POPM, URL frames, TSST, TMOO, TCON and others). Instead,
// every unedited frame is copied byte for byte and only edited frames are built.

using TagLib::ByteVector;
using TagLib::String;

namespace cea {
namespace {

using Bytes = std::string;

struct Frame {
  std::string id;
  Bytes raw;  // 10 byte header and body, exactly as stored.
};

constexpr size_t kHeader = 10;
constexpr size_t kV1 = 128;

unsigned char byteAt(const Bytes &b, size_t i) { return static_cast<unsigned char>(b[i]); }

uint32_t readSize(const Bytes &b, size_t at, bool syncSafe) {
  uint32_t value = 0;
  for (size_t i = 0; i < 4; ++i) {
    value = syncSafe ? (value << 7) | (byteAt(b, at + i) & 0x7F) : (value << 8) | byteAt(b, at + i);
  }
  return value;
}

Bytes writeSize(uint32_t value, bool syncSafe) {
  const int shift = syncSafe ? 7 : 8;
  const uint32_t mask = syncSafe ? 0x7F : 0xFF;
  Bytes out(4, '\0');
  for (int i = 0; i < 4; ++i) out[3 - i] = static_cast<char>((value >> (shift * i)) & mask);
  return out;
}

Frame makeFrame(const std::string &id, const Bytes &body, unsigned int major) {
  return {id, id + writeSize(static_cast<uint32_t>(body.size()), major == 4) + Bytes(2, '\0') + body};
}

String utf8(const std::string &value) { return String(value, String::UTF8); }

bool fitsLatin1(const String &value) {
  for (auto c : value) {
    if (static_cast<unsigned int>(c) > 0xFF) return false;
  }
  return true;
}

Bytes encode(const String &value, String::Type type) {
  const ByteVector data = value.data(type);
  return Bytes(data.data(), data.size());
}

Frame textFrame(const std::string &id, const String &value, unsigned int major) {
  String::Type type = String::UTF8;
  if (major < 4) type = fitsLatin1(value) ? String::Latin1 : String::UTF16;
  return makeFrame(id, Bytes(1, static_cast<char>(type)) + encode(value, type), major);
}

// The first value of a text frame, used only to keep the "/total" suffix.
String firstText(const Frame &frame) {
  if (frame.raw.size() <= kHeader + 1) return String();
  const unsigned int encoding = byteAt(frame.raw, kHeader);
  if (encoding > 3) return String();
  const Bytes body = frame.raw.substr(kHeader + 1);
  const String text(ByteVector(body.data(), static_cast<unsigned int>(body.size())),
                    static_cast<String::Type>(encoding));
  unsigned int end = 0;
  while (end < text.size() && text[end] != 0) ++end;
  return text.substr(0, end);
}

// A changed number keeps the existing total: "2/12" edited to 3 becomes "3/12".
String keepTotal(const std::vector<Frame> &frames, const std::string &id, const String &number) {
  for (const auto &frame : frames) {
    if (frame.id != id) continue;
    const String current = firstText(frame);
    const int slash = current.find("/");
    return slash < 0 ? number : number + current.substr(slash);
  }
  return number;
}

bool isFrontCover(const Frame &frame) {
  if (frame.id != "APIC") return false;
  const size_t mimeEnd = frame.raw.find('\0', kHeader + 1);
  return mimeEnd != Bytes::npos && mimeEnd + 1 < frame.raw.size() && byteAt(frame.raw, mimeEnd + 1) == 3;
}

// Returns false for anything this writer cannot copy faithfully.
bool parseFrames(const Bytes &file, size_t end, unsigned int major, std::vector<Frame> &frames) {
  size_t at = kHeader;
  while (at + kHeader <= end && file[at] != '\0') {
    const std::string id = file.substr(at, 4);
    for (char c : id) {
      if (!((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))) return false;
    }
    if (file[at + 9] != '\0') return false;  // compressed, encrypted, unsynchronised
    const size_t size = readSize(file, at + 4, major == 4);
    if (size > end - at - kHeader) return false;
    frames.push_back({id, file.substr(at, kHeader + size)});
    at += kHeader + size;
  }
  return std::all_of(file.begin() + at, file.begin() + end, [](char c) { return c == '\0'; });
}

// Puts `frame` where the first of `replaces` was, or at the end, and removes the rest.
void replaceFrames(std::vector<Frame> &frames, const std::set<std::string> &replaces, const Frame *frame) {
  std::vector<Frame> next;
  bool placed = false;
  for (auto &existing : frames) {
    if (!replaces.count(existing.id)) {
      next.push_back(std::move(existing));
    } else if (frame && !placed) {
      next.push_back(*frame);
      placed = true;
    }
  }
  if (frame && !placed) next.push_back(*frame);
  frames = std::move(next);
}

// ID3v1 cannot hold text outside Latin-1. Blank it rather than leave a stale value.
String v1Text(const std::optional<std::string> &value) {
  if (!value) return String();
  const String text = utf8(*value);
  return fitsLatin1(text) ? text : String();
}

unsigned int v1Number(const std::optional<std::string> &value) {
  if (!value) return 0;
  const int number = utf8(value->substr(0, 4)).toInt();
  return number > 0 ? static_cast<unsigned int>(number) : 0;
}

void putField(Bytes &block, size_t at, size_t width, const Bytes &value) {
  Bytes field = value.substr(0, width);
  field.resize(width, '\0');
  block.replace(at, width, field);
}

// Patches only the edited ID3v1 fields, leaving every other byte as it was.
void updateV1(Bytes &block, const EditRequest &request) {
  for (const auto &[field, value] : request.fields) {
    if (field == "title") putField(block, 3, 30, encode(v1Text(value), String::Latin1));
    else if (field == "artist") putField(block, 33, 30, encode(v1Text(value), String::Latin1));
    else if (field == "album") putField(block, 63, 30, encode(v1Text(value), String::Latin1));
    else if (field == "genre") block[127] = static_cast<char>(TagLib::ID3v1::genreIndex(v1Text(value)));
    else if (field == "yearText") {
      const unsigned int year = v1Number(value);
      putField(block, 93, 4, year > 0 ? std::to_string(year) : Bytes());
    } else if (field == "trackNumber") {
      const unsigned int number = v1Number(value);
      const unsigned int track = number <= 255 ? number : 0;
      if (track > 0) block[125] = '\0';
      if (block[125] == '\0') block[126] = static_cast<char>(track);
    }
  }
}

// When a file only had ID3v1, carry those values into the new ID3v2 tag, which
// other readers will prefer from now on.
bool seedFromV1(const std::string &path, std::vector<Frame> &frames) {
  TagLib::MPEG::File file(path.c_str(), false);
  if (!file.isValid() || !file.hasID3v1Tag()) return false;
  const TagLib::ID3v1::Tag *v1 = file.ID3v1Tag();
  const auto add = [&frames](const char *id, const String &value) {
    if (!value.isEmpty()) frames.push_back(textFrame(id, value, 3));
  };
  add("TIT2", v1->title());
  add("TPE1", v1->artist());
  add("TALB", v1->album());
  add("TCON", v1->genre());
  if (v1->year() > 0) add("TYER", String::number(v1->year()));
  if (v1->track() > 0) add("TRCK", String::number(v1->track()));
  return true;
}

const char *frameIdFor(const std::string &field, unsigned int major) {
  if (field == "title") return "TIT2";
  if (field == "artist") return "TPE1";
  if (field == "album") return "TALB";
  if (field == "albumArtist") return "TPE2";
  if (field == "genre") return "TCON";
  if (field == "yearText") return major == 4 ? "TDRC" : "TYER";
  if (field == "trackNumber") return "TRCK";
  if (field == "discNumber") return "TPOS";
  return nullptr;
}

}  // namespace

std::string applyEdits(const std::string &path, const EditRequest &request) {
  std::ifstream in(path, std::ios::binary);
  if (!in) return "STAGING_FAILED";
  const Bytes file((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
  in.close();

  const bool hadV2 = file.size() >= kHeader && file.compare(0, 3, "ID3") == 0;
  unsigned int major = 3;  // New tags are written as ID3v2.3 for the widest player support.
  size_t audioStart = 0;
  std::vector<Frame> frames;
  if (hadV2) {
    major = byteAt(file, 3);
    if ((major != 3 && major != 4) || (byteAt(file, 5) & 0xF0) != 0) return "UNSUPPORTED_TAG";
    audioStart = kHeader + readSize(file, 6, true);
    if (audioStart > file.size() || !parseFrames(file, audioStart, major, frames)) return "UNSUPPORTED_TAG";
  }

  Bytes rest = file.substr(audioStart);
  const bool hadV1 = rest.size() >= kV1 && rest.compare(rest.size() - kV1, 3, "TAG") == 0;
  if (!hadV2 && hadV1 && !seedFromV1(path, frames)) return "UNSUPPORTED_TAG";

  for (const auto &[field, value] : request.fields) {
    const char *id = frameIdFor(field, major);
    if (!id) return "VALIDATION_FAILED";
    std::set<std::string> replaces = {id};
    if (field == "yearText") replaces = {"TDRC", "TYER", "TDAT"};
    if (!value) {
      replaceFrames(frames, replaces, nullptr);
      continue;
    }
    String text = utf8(*value);
    if (field == "trackNumber" || field == "discNumber") text = keepTotal(frames, id, text);
    const Frame frame = textFrame(id, text, major);
    replaceFrames(frames, replaces, &frame);
  }

  if (request.artwork != ArtworkAction::Unchanged) {
    // The new cover goes before any other picture, so players that show the first one pick it.
    const auto first = std::find_if(frames.begin(), frames.end(), [](const Frame &f) { return f.id == "APIC"; });
    const size_t position = static_cast<size_t>(first - frames.begin());
    frames.erase(std::remove_if(frames.begin(), frames.end(), isFrontCover), frames.end());
    if (request.artwork == ArtworkAction::ReplaceFront) {
      if (request.artworkData.empty()) return "VALIDATION_FAILED";
      Bytes body(1, '\0');               // Latin-1 description
      body += request.artworkMime;
      body += '\0';
      body += '\x03';                    // front cover
      body += '\0';                      // empty description
      body.append(request.artworkData.begin(), request.artworkData.end());
      frames.insert(frames.begin() + std::min(position, frames.size()), makeFrame("APIC", body, major));
    }
  }

  if (hadV1) {
    Bytes block = rest.substr(rest.size() - kV1);
    updateV1(block, request);
    rest.replace(rest.size() - kV1, kV1, block);
  }

  Bytes output;
  if (hadV2 || !frames.empty()) {
    Bytes body;
    for (const auto &frame : frames) body += frame.raw;
    const size_t previous = hadV2 ? audioStart - kHeader : 0;
    const size_t size = body.size() <= previous ? previous : body.size() + 1024;
    if (size >= (1u << 28)) return "VALIDATION_FAILED";
    body.resize(size, '\0');
    output = hadV2 ? file.substr(0, 6) : Bytes("ID3\x03\0\0", 6);
    output += writeSize(static_cast<uint32_t>(size), true) + body;
  }
  output += rest;

  std::ofstream out(path, std::ios::binary | std::ios::trunc);
  if (!out) return "STAGING_FAILED";
  out.write(output.data(), static_cast<std::streamsize>(output.size()));
  out.close();
  return out ? "" : "STAGING_FAILED";
}

}  // namespace cea
