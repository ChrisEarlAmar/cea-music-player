// Small, app-owned MP3 writer over TagLib. It only ever modifies a private staging
// copy; recovery and verification live in Kotlin (core/WriteCoordinator.kt).
#pragma once

#include <map>
#include <optional>
#include <string>
#include <vector>

namespace cea {

enum class ArtworkAction { Unchanged = 0, ReplaceFront = 1, RemoveFront = 2 };

struct EditRequest {
  // Keys: title, artist, album, albumArtist, genre, yearText, trackNumber, discNumber.
  // An absent key means unchanged; std::nullopt means clear. Values are UTF-8.
  std::map<std::string, std::optional<std::string>> fields;
  ArtworkAction artwork = ArtworkAction::Unchanged;
  std::vector<char> artworkData;
  std::string artworkMime;
};

// Returns an empty string on success, otherwise a stable error code.
std::string applyEdits(const std::string &path, const EditRequest &request);

}  // namespace cea
