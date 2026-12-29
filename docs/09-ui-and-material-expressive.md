# Interface and Material 3 Expressive specification

## UI direction

Build a music-first interface with strong artwork, clear library navigation, and easy access to editing. Use Material 3 Expressive color roles, shape, typography, and motion through React components and semantic CSS variables. Tailwind supplies layout and token-linked utilities.

The user requested the design direction, not a particular third-party component library. Select accessible primitives and own the resulting theme. Do not assume a package named Material provides the requested Expressive behavior or native Android widgets inside the WebView.

Create an original visual identity. BlackPlayer EX informs feature planning; it does not supply copied screens, icons, fonts, brand assets, or bundled music.

## Navigation

Use four primary destinations: Library, Favorites, Playlists, and Settings. Library contains Tracks, Albums, and Artists views plus Search. The mini-player sits above bottom navigation and stays available while browsing. Now Playing opens as a full-screen route or accessible full-height surface.

Android Back closes the topmost sheet/dialog, then leaves Now Playing/editor/detail routes, then returns through the navigation stack. At the root, use normal platform behavior while native audio continues according to the service policy. Do not map Back to Stop music.

An unsaved editor shows a discard confirmation. A committing native write follows operation status; navigating away must not imply the operation was cancelled. Reopening the editor reconnects to that operation before starting a new one.

## Screen requirements

| Screen | Main content | Actions | Required exceptional states |
| --- | --- | --- | --- |
| First launch | Local-library explanation and permission action. | Load music, open settings when needed. | Denied, settings required, no indexed music. |
| Tracks | Search entry, sort choice, track rows with artwork/title/artist/duration. | Play, overflow menu, refresh. | Loading, empty, stale index, permission lost. |
| Albums | Responsive artwork grid and album/artist labels. | Open album, play context. | Missing art, long titles, unknown album grouping. |
| Album detail | Representative cover, title/artist, ordered tracks. | Play, shuffle, add to queue. | Mixed track covers, unavailable entries. |
| Artists | Searchable/sortable artist list. | Open artist collection. | Unknown artist and duplicate-looking normalized names. |
| Artist detail | Artist label, albums, tracks. | Play/shuffle context. | Mixed album-artist metadata. |
| Favorites | Favorite tracks. | Play, remove favorite, track menu. | Empty and unavailable sources. |
| Playlists | Playlist names and item counts. | Create, rename, delete. | Empty, invalid/duplicate names under defined rules. |
| Playlist detail | Ordered entries with unavailable markers. | Play, add/remove, reorder. | Duplicate tracks with distinct entry identities. |
| Now Playing | Current track artwork, title/artist, seek slider, transport, modes. | Play/pause, skip, favorite, queue, edit menu. | Loading, buffering, error, unknown duration. |
| Queue | Current item and effective upcoming order. | Select, remove, reorder when unshuffled. | Empty, stale queue revision, missing file. |
| Edit information | Direct file metadata, dirty state, cover preview. | Choose/crop/remove cover, save, discard. | Unsupported tag/format, read failure, source changed. |
| Write progress/recovery | File operation phase and verified outcome. | Cancel only when allowed, retry appropriate step, review recovery. | Consent declined, low space, restore uncertain. |
| Settings | Theme, library refresh/status, app/build info. | Theme selection, permission settings, diagnostics. | Missing permission and unavailable device checks. |

Track overflow actions should include Play next, Add to queue, Add to playlist, Favorite/unfavorite, Edit information, and File information. Hide unsupported editing actions with a clear reason or show a read-only information view. File deletion and renaming are outside the MVP.

## Design tokens

Define semantic CSS variables for primary/on-primary, primary-container/on-primary-container, surface/on-surface, surface-container levels, outline, error/on-error, and selected/disabled state roles. Map Tailwind utilities to those tokens rather than scattering hex values through components.

Keep tokens for typography, spacing, corner shape, elevation, and motion. A practical spacing grid can use 4-pixel increments with 16-pixel screen padding, but layouts must respond to insets and available width. Choose a readable system stack or bundle a font with redistribution permission; do not depend on a network font for offline use.

Start with one seed palette and coherent light/dark themes. Album-derived accents can be added after contrast checks, but they must not make labels unreadable on busy covers. Android wallpaper dynamic color requires a native/token integration decision; it is optional for the MVP.

## Expressive interaction

Use distinct selected states and purposeful shape changes for playback/mode controls. A large play/pause target can carry the main visual emphasis. Motion should explain opening Now Playing, selecting an item, or switching a control state; never delay the native command until an animation finishes.

Favor transform/opacity animations and avoid large animated blurs or many simultaneous image layers in the WebView. Respect reduced-motion settings with direct transitions. A decorative waveform is not required and must not masquerade as real audio analysis.

If an Expressive library lacks a needed accessible primitive, implement or adapt that component locally. Do not change the framework merely to adopt a component gallery.

## Artwork and rows

Use fixed artwork aspect ratios so images arriving asynchronously do not move rows. Show a local placeholder that remains legible in both themes. List rows load thumbnails; Now Playing can request a larger bounded image. Share versioned artwork keys so a saved cover updates all screens without clearing unrelated cache entries.

Long titles wrap or truncate under a documented rule. Keep an accessible full label. Do not use automatic marquee everywhere; it consumes motion and can make TalkBack output confusing.

## Editor behavior

Label every field. Show supported fields with existing values and a clear read-only format/tag explanation when needed. File name and path information must not look like editable title tags. Put source filename/location in a separate File information area.

Keep a field patch rather than serializing the entire displayed form. A fallback display title from the filename must not overwrite a missing title tag when the user edits only the year. Include an explicit clear action or dirty empty value semantics that the user can understand.

The cover area offers Choose image, Crop/adjust, and Remove front cover. Image selection/crop cancellation preserves the prior cover. Save shows a summary when editing the active track will pause playback, then delegates the native operation.

Keep the draft after permission denial, source conflict, or recoverable failure. A source-conflict flow reloads metadata and allows the user to reapply intended changes; it never silently overwrites another app's edit.

## Accessibility

Provide minimum 48 dp-equivalent interactive targets at the intended WebView scale and verify actual hit areas on Android. Use accessible names for icon buttons, announce selected shuffle/repeat modes, and expose seek value/duration through slider semantics.

Keep focus inside modal surfaces and restore it to the opener. On a write result, announce success/failure once rather than on every progress event. TalkBack reading order should follow the visual action order, and unavailable controls must explain why they are unavailable.

Test system font scaling up to 200%, light/dark contrast, keyboard focus for development/alternate input, touch exploration, and reduced motion. Do not encode unavailable/error states through color alone.

## Layout and WebView integration

Respect status/navigation bars, display cutouts, gesture insets, and the software keyboard. Do not double-apply native and CSS safe-area padding. Keep the mini-player and bottom navigation above system gestures and ensure editor fields remain visible above the keyboard.

Phones are the primary target. Larger windows can use wider grids or a split detail view when straightforward, but tablets and foldables must at least remain usable without clipped controls. Rotation should preserve drafts and reconnect native state rather than restarting playback.

## UI completion evidence

Capture representative screens with fixture or authorized local media at small/large phone widths, both themes, large text, and failure states. Document TalkBack and inset results on Android. Browser screenshots establish layout only; they do not validate native playback or file edits.
