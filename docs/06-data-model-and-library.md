# Data model and library indexing

## Storage responsibilities

Use SQLite for the searchable catalog and user organization. Store the source audio outside the database. Keep theme and simple settings in Preferences; keep the native playback snapshot and edit journal in their own native-owned storage as described in the architecture document.

The schema below specifies logical entities and invariants. Translate it into migrations after choosing the SQLite plugin. Do not paste vendor-specific SQL before verifying foreign-key and transaction behavior on Android.

## Entities

| Entity | Fields and role |
| --- | --- |
| `tracks` | App track ID; source locator; provider epoch; source revision; raw/display metadata; grouping keys; duration; MIME type; size; artwork version; availability; timestamps. |
| `artists` | Derived grouping key, display name, sort name. Materialize only if it makes query performance simpler. |
| `albums` | Derived grouping key, title, album artist display, representative track ID. |
| `favorites` | Track ID and creation time. One row per track. |
| `playlists` | Playlist ID, name, created/updated time. |
| `playlist_entries` | Entry ID, playlist ID, track ID, integer order. Entry IDs allow duplicates. |
| `scan_runs` | Run ID, requested volumes, access snapshot, provider versions/generations, status, started/completed time. |
| `scan_seen` | Run ID and source identity/track ID observed during staging. |
| `schema_migrations` | Applied migration version and completion time. |

Prefer nullable columns for genuinely missing tags. Render `Unknown artist` in the presentation layer instead of writing that phrase into a file or treating it as a real artist identity.

## Track identity

Assign a local opaque `trackId`. Resolve its current Android locator using volume name plus MediaStore row ID and provider epoch/version. Store IDs as strings at the bridge boundary. Do not use title, filename, album name, or absolute path as a globally unique track ID.

A content URI is a locator whose access can change. MediaStore row IDs can change or be reused after provider rebuilds. Record the provider version/epoch for each scanned volume and use source evidence to avoid attaching a previous favorite to an unrelated replacement file.

For the same provider epoch and stable row locator, keep the existing track ID when metadata changes. If evidence suggests row reuse, create a new identity and retain the old row as unavailable rather than silently migrating user data. File renames or moves that produce a new provider row can remain a new identity in the MVP; automatic relinking is later work unless unambiguous evidence exists.

### Availability states

Use `available`, `missing`, `volumeUnavailable`, and `permissionUnavailable` as distinct application states. A query failure is not proof that a file disappeared. Preserve favorites and playlist relationships when a source becomes unavailable.

Do not hard-delete unavailable tracks during normal rescans. Cleanup can become a separate explicit action later. Clear catalog cache must preserve user organization where possible and must never delete source audio.

## Metadata representation

Retain raw tag strings, normalized search/sort values, and display fallbacks as separate concerns. Normalize grouping/search keys consistently with Unicode normalization and a defined case policy; preserve original display strings. Avoid stripping accents from persisted raw tags.

Represent year/date as nullable text because metadata may contain a full date or nonnumeric legacy text. Compute a numeric year for future filters only when parsing succeeds. Do not overwrite the raw field with an inferred year.

Track/disc values may contain a current number and total. Keep both when present. A user changing track number 2 to 3 in a `2/12` source should produce `3/12`, unless the user explicitly changes the total in a later editor version. Native parsers must normalize provider-specific packed values rather than interpreting every MediaStore number as a simple track number.

## Album and artist grouping

Use album title plus effective album artist for the default album key. Effective album artist is the explicit album-artist tag when present, otherwise the track artist. Include a fallback source/folder disambiguator only when required to avoid merging unrelated unknown albums. Never group every missing-album track into one misleading album with shared artwork.

Compilation tracks without album-artist metadata may split by performer under this default; document it and let tag editing fix the underlying metadata. Do not guess a compilation album artist from a majority vote during a write.

MVP artist browsing groups the primary artist string as stored. Do not split on commas, slashes, ampersands, or semicolons without an explicit multi-value parsing policy; those characters can belong to names. A later artist-credit model may support actual multiple artists.

When tags change, recompute grouping keys in a transaction. Preserve track ID, favorites, and playlist entries. Remove empty derived album/artist rows only after references update successfully.

## Representative album artwork

Prefer an available album track with embedded front-cover artwork, using disc number, track number, then stable track ID as deterministic tie breakers. If the current representative loses its cover, choose the next eligible track. An album view can show one representative even when individual tracks have different covers; Now Playing always uses its own track's cover.

Artwork editing changes one source file in the MVP. Do not label that action as an album-wide write. Folder artwork and app-only overrides require explicit future precedence rules.

## Enumeration and reconciliation

### Start

Capture current audio permission and mounted/queryable volumes, then create a `scan_runs` row. Obtain provider version/generation information where supported. Create a native enumeration session with a deterministic order and bounded page size.

### Import

Upsert each page in a transaction and record seen identities. Do not purge unseen rows while pages remain. Keep UI browsing responsive and avoid extracting full artwork or reading every tag payload during the initial metadata query.

An enumeration is not a guaranteed immutable MediaStore snapshot. Prefer keyset paging or an equivalent source-aware cursor over naive offsets that skip records when files change. Detect concurrent changes through provider generation or a reconciliation pass. On a native restart, expire old cursors and safely restart.

### Complete

Only finalize missing status for volumes fully enumerated under a still-valid access snapshot. If the provider epoch changed or permissions changed mid-run, suspend destructive reconciliation and perform a new full comparison. Mark disconnected volumes unavailable without classifying their contents as deleted.

Publish catalog changes, recompute groups, and mark the run complete. Keep the old catalog's useful entries if a later step fails. A scan that ends early remains cancelled/failed and cannot mark thousands of unseen tracks missing.

### Refresh one edited item

After a source write, reread the file metadata through native code and upsert the result transactionally. Increment/invalidate its artwork version. MediaStore refresh and indexing can be asynchronous; the verified file read should prevent the app from immediately reverting to stale provider metadata. Schedule a provider reconciliation instead of treating stale columns as the source of truth.

## Query behavior and indexes

Index source identity, normalized title/artist/album sort keys, availability, album key, and playlist order. Use parameterized SQL for user search input. Escape wildcard characters according to the selected search behavior.

A first implementation can use indexed normalized text plus bounded `LIKE` queries; adopt FTS only after verifying the SQLite build exposes the required module and a measurement justifies it. Do not make FTS a hidden native dependency.

Use stable secondary ordering so pagination does not reorder equal titles unexpectedly. Sort track lists by chosen display/sort fields with track ID as a final tie breaker. Album-track ordering uses disc, track, then title/ID, with an explicit policy for missing numbers.

## Playlist invariants

Playlist-entry identity differs from track identity and queue-entry identity. Allow the same track more than once in a playlist. Every reorder is transactional; use contiguous integer positions for the MVP and renumber inside the same transaction. Add a uniqueness strategy only if it does not cause temporary collisions during reorder.

Deleting an entry affects only that entry. Deleting a playlist cascades its entries. Do not cascade-delete favorites or playlist entries when a track becomes unavailable; soft availability preserves user intent.

## Native playback snapshot

The native owner persists a versioned snapshot containing queue-entry IDs, track IDs, resolvable locators, canonical order, effective shuffle order, current entry, position, repeat/shuffle settings, and basic display metadata. Persist the last intention/state needed to restore paused, not a promise to restart audio on every launch.

Write the snapshot through a safe temporary-file/replace mechanism available in private app storage. Validate schema version and locator availability on restore; a corrupt snapshot must not crash the app. Never store this only through a React cleanup callback.

## Migrations and user-data safety

Version every schema change, run migrations in a transaction where supported, and test upgrade using a database populated with favorites and duplicate playlist entries. A migration failure stops writes and offers a diagnosable state; silently dropping the database is unacceptable.

Catalog cache can be rebuilt, but playlists and favorites are user data. Keep that distinction in any reset tool. No reset action should remove recovery copies from an unfinished tag operation.

## Proposed scale budgets

Start with a 10,000-track catalog as a performance test target, 200-record native enumeration pages, and bounded image caches. These are engineering targets, not measured results. Record device/API/build and cold/warm timings before changing them. Avoid setting a queue size so large that each full snapshot exceeds reasonable bridge memory; document an initial practical cap during M0 and return a clear error above it.
