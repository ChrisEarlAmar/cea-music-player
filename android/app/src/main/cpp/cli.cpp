// Host-only test driver. Not part of the Android build.
// Usage: mp3tag_cli <file> [set:key=value] [clear:key] [cover:path] [remove-cover]
#include <fstream>
#include <iostream>
#include <iterator>

#include "mp3tag_core.h"

int main(int argc, char **argv) {
  if (argc < 2) return 2;
  cea::EditRequest request;
  for (int i = 2; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg.rfind("set:", 0) == 0) {
      const auto eq = arg.find('=');
      request.fields[arg.substr(4, eq - 4)] = arg.substr(eq + 1);
    } else if (arg.rfind("clear:", 0) == 0) {
      request.fields[arg.substr(6)] = std::nullopt;
    } else if (arg.rfind("cover:", 0) == 0) {
      std::ifstream in(arg.substr(6), std::ios::binary);
      request.artworkData.assign(std::istreambuf_iterator<char>(in), {});
      request.artworkMime = "image/jpeg";
      request.artwork = cea::ArtworkAction::ReplaceFront;
    } else if (arg == "remove-cover") {
      request.artwork = cea::ArtworkAction::RemoveFront;
    }
  }
  const std::string error = cea::applyEdits(argv[1], request);
  if (!error.empty()) std::cerr << error << "\n";
  return error.empty() ? 0 : 1;
}
