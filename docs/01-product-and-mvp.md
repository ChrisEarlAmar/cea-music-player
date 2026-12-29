# Product and MVP specification

## Product goal

Build an offline Android music player for an existing collection of local audio files. Users should be able to listen while their phone is locked and correct the information and artwork stored in their MP3 files. Use BlackPlayer EX as a feature reference; create an original interface and app identity.

Working product name: **CEA Music Player**. The name can remain local during development. Store branding, a permanent application ID, and publication are separate decisions.

## Confirmed direction and implementation defaults

The user selected Android first and requested React, Tailwind CSS, Capacitor, and Material 3 Expressive. The user specifically wants MP3 tag editing and album artwork editing. Everything below specifies a proposed first release around those requirements.

Default to TypeScript, Vite, a local SQLite index, native playback, and focused Kotlin plugins for library access and metadata writes. Prefer dependencies that do not require a subscription. Existing commercial playback plugins remain an option if the user later chooses one.

Choose the oldest Android version after checking the supported versions of the selected stable Capacitor release and native dependencies. Prefer Android 10 or newer as a product baseline if compatible, without claiming that baseline has already been approved or tested. Do not confuse minimum SDK, compile SDK, and target SDK.

## User outcomes

| ID | Outcome | Evidence that satisfies it |
| --- | --- | --- |
| P-01 | Find local music. | A user grants audio access and sees indexed tracks with usable titles, duration, and artwork fallbacks. |
| P-02 | Browse a collection. | Tracks, albums, artists, and search lead to playable items with predictable grouping. |
| P-03 | Listen outside the app. | Playback and queue advancement work while the screen is locked and the WebView is suspended. |
| P-04 | Control playback externally. | The notification, lock screen, and supported headset buttons control the same native session. |
| P-05 | Organize listening. | Queue actions, repeat, shuffle, favorites, and basic playlists survive their specified lifecycle. |
| P-06 | Correct an MP3. | A successful edit changes the source file and rereading it returns the chosen values. |
| P-07 | Correct cover art. | A chosen image becomes the source MP3's front cover; removing it removes that cover according to documented semantics. |
| P-08 | Recover from normal failures. | Denied permissions, missing files, unavailable storage, and failed writes produce actionable states without false success. |

## MVP feature requirements

### Library

Discover Android-indexed audio through MediaStore. Query on a native worker thread and transfer bounded pages to JavaScript. The first release does not promise arbitrary filesystem crawling or discovery of media that Android has not indexed.

Show track title, artist, album, duration, and available artwork. Use a filename fallback when title metadata is empty, while retaining the difference between a missing tag and a generated display label. Provide manual refresh and refresh relevant items after a successful edit.

Include Tracks, Albums, Artists, Favorites, Playlists, and Search. Keep genre/year/composer browsers, custom library pages, folder blacklisting, and manual directory traversal after the MVP. Store enough metadata to avoid redesigning the database when these arrive.

### Playback

Support MP3 as the required test format. Other formats may play through the selected native engine, but advertise support only after format-specific checks. MP3 writing is the only editing promise in this release.

Provide play, pause, seek, next, previous, queue replacement, play next, append, remove, and reorder. Include repeat off/all/one and shuffle. Preserve a distinct queue-entry ID so duplicate appearances of the same track remain independently addressable.

Opening the interface must not restart playback. A cold start with a saved queue restores a paused state by default; explicit user playback or a valid system media-resumption action may resume it. Force-stop recovery does not mean bypassing Android's force-stop behavior.

### Favorites and playlists

Favorites attach to a library track ID. Users can create, rename, and delete playlists; add/remove tracks; and change playlist order. Deleting a playlist never deletes source audio. Missing tracks remain visible as unavailable playlist entries until the user removes them or access returns.

Playlist import/export, folder playlists, smart playlists, and synchronization are later work. App data removal or uninstall can remove these app-owned records; communicate that limitation until an export feature exists.

### MP3 tag editing

Support title, artist, album, album artist, year/date text, genre, track number, and disc number. Preserve unedited fields and unsupported frames when the selected library can do so; reject unsupported files or clearly report preservation limitations before a write. Do not silently rebuild a sparse tag that discards other metadata.

A field has three possible edit intentions: unchanged, set, or clear. Empty UI text does not automatically mean clear unless the user changed that field. Save text and artwork changes together in one operation for a single track.

Do not rename the file or move it when tags change. Do not change the audio encoding. ID3v2.3/v2.4 handling requires a recorded compatibility policy from M0; older or unusual tag variants may remain read-only if the writer cannot preserve them safely.

### Artwork editing

Allow local image selection, preview, crop, and replacement of a single track's embedded front cover. Include an explicit remove-front-cover action. Preserve other picture types unless the UI explicitly offers a broader removal action later.

Use embedded artwork as the MVP source of truth. App-only cover overrides, `cover.jpg` writes, online lookup, whole-album batch writes, and artwork generation remain outside the first release. A track-level cover change updates that track; the album grid follows the representative-cover policy in the data-model document.

### Interface

Provide light and dark themes, an accessible mini-player, a full Now Playing view, and Material 3 Expressive styling through semantic tokens. Follow system text sizing and reduced-motion preferences. Include loading, empty, no-permission, offline-file, unsupported-format, and write-failure states.

## Primary flows

### First launch and listening

Explain that the player reads local audio. Ask for audio access when the user chooses to load the library. A denial keeps Settings and retry guidance available rather than repeatedly opening a permission dialog. After indexing, selecting a track sends its browsing context as a queue to the native player and opens or updates the mini-player.

### Edit a title and cover

Open the track menu, choose Edit information, and load the file's current metadata directly. Track changed fields separately from display defaults. After image selection and crop, show a preview and an explicit Save action. Native code validates the source and requests write consent if necessary; cancellation keeps the draft. Success requires a verified file read, followed by library and artwork refresh.

### Return after external playback changes

The user skips a track on the lock screen, then opens the app. The app subscribes and obtains a fresh native snapshot. The displayed track, queue position, and playback state match the service without loading an old JavaScript queue over it.

## Deliberate exclusions

| Later feature | Reason to defer |
| --- | --- |
| Crossfade and advanced equalizer | These may require a different playback integration or more native control. |
| Guaranteed gapless playback across all formats/outputs | Requires format, decoder, and device evidence beyond baseline playback. |
| Home-screen widgets, Android Auto browsing, Cast | Each adds its own native surface and lifecycle. |
| Lyrics display/editing and synchronized LRC | Useful, but not required to prove the requested editing experience. |
| Bulk tag edits and apply-cover-to-album | Multiply write, permission, cancellation, and recovery cases. |
| Online artwork/metadata search and streaming | Add external sources and service terms; the MVP works offline. |
| iOS, desktop packaging, and a production PWA | Android determines the first release's behavior. |

## Product definition of done

All P-01 through P-08 outcomes pass with documented evidence. Release-blocking data-loss and playback-lifecycle failures are resolved. The debug/release build process works from a clean checkout with documented prerequisites, and the handoff reports any tests that could not run. A browser prototype alone cannot satisfy these outcomes.
