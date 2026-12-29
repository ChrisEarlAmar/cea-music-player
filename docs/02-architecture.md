# Application architecture

## Architecture intent

React owns presentation and user intent. Android owns long-lived playback and access to shared audio files. Capacitor connects them through application-owned adapters, which keep vendor package details out of screens.

The library database is an index plus user organization data. It does not replace the audio files, and changing a row does not count as editing an MP3.

## Component map

```mermaid
flowchart TD
    UI[React screens and Material Expressive components]
    APP[Application services and typed ports]
    DB[SQLite repositories: library and playlists]
    PREF[Preferences: small UI settings]
    PLAY[Native playback adapter]
    LIB[MusicLibrary Kotlin plugin]
    TAG[MusicTags Kotlin plugin]
    ENGINE[Selected playback plugin or custom Media3 service]
    ANDROID[MediaStore and ContentResolver]
    FILES[User audio files]
    UI --> APP
    APP --> DB
    APP --> PREF
    APP --> PLAY
    APP --> LIB
    APP --> TAG
    PLAY --> ENGINE
    ENGINE --> ANDROID
    LIB --> ANDROID
    TAG --> ANDROID
    ANDROID --> FILES
```

## Ownership and persistence

| Concern | Runtime owner | Durable storage |
| --- | --- | --- |
| Active playback, queue order, repeat/shuffle | Native playback layer | Native queue snapshot or verified equivalent from the chosen plugin. |
| Playback position checkpoint | Native playback layer | Native snapshot, updated at bounded intervals and lifecycle transitions. |
| Searchable track index | Application library service | SQLite through one repository layer. |
| Favorites and playlists | Application services | SQLite. |
| Theme, sort choice, onboarding | Settings service | Capacitor Preferences. |
| Source tags and embedded pictures | User's audio file | Source MP3 after a verified native write. |
| Edit draft | React editor state | Optional local draft persistence; never apply automatically. |
| In-progress write and recovery state | Native tag writer | Private operation journal and private temporary files. |
| Thumbnails | Native artwork cache | Evictable app cache with versioned keys. |

Avoid two simultaneous writers for a SQLite schema. The default is JavaScript repositories through a SQLite plugin for the library/user-data database, while the playback and edit modules own separate small native state files. Native playback must not depend on JavaScript committing a queue change before it can advance.

If a selected plugin cannot provide native persistence, add a native extension or use the custom playback fallback. Do not label JavaScript-only persistence as equivalent. If later work moves the catalog to Room, record a migration decision and move ownership rather than opening the same schema through unrelated database stacks.

## Proposed source layout

```text
src/
  app/                 # bootstrap, routes, providers, app lifecycle
  domain/              # track, queue, playlist, metadata, error types
  features/
    library/
    playback/
    playlists/
    editor/
    settings/
  components/          # reusable UI components
  services/            # library refresh, edit orchestration, settings
  ports/               # application-owned native and persistence contracts
  adapters/
    native/            # vendor playback adapter and local Kotlin plugin wrappers
    database/
    preview/           # explicitly limited browser fixtures
  styles/              # semantic tokens, typography, component styles
android/
  app/src/main/java/<package>/
    library/
    metadata/
    playback/          # only when native extension/fallback is needed
docs/
```

This is a proposed structure; create it as features arrive. Avoid empty placeholder layers and a generic abstraction framework.

## Native boundaries

`MusicLibrary` queries MediaStore, exposes track locators, resolves file capabilities, and generates artwork thumbnails. `MusicTags` handles metadata parsing and a recoverable source-write workflow. Both run blocking work off the Android main thread and close descriptors/cursors deterministically.

`PlaybackPort` is a TypeScript application interface. A vendor adapter may implement it through a package, Kotlin additions, or both. If plugin evaluation fails, implement the same port through a focused Media3 service. There must be one active audio engine and one media session.

Refer to [the bridge contracts](05-native-bridge-contracts.md) for data shapes. Adapters validate data at the boundary, convert vendor errors to application errors, and map all durations/positions to milliseconds.

## Startup sequence

1. Initialize settings, database migrations, and native adapters without starting audio.
2. Register playback listeners and request a native snapshot using the reconciliation rule in the playback document.
3. Check audio-read permission. Show the appropriate library state without prompting automatically on every launch.
4. Load the existing SQLite index and refresh when needed. The player can keep running while the catalog refreshes.
5. Ask the native editor for unfinished operations. Resolve recovery before enabling another write to the same source.

In development, React Strict Mode can mount effects more than once. Listener registration and native connection setup must be idempotent with proper cleanup. A remount must not create another player or request another write.

## Browsing and playback data flow

Screens query SQLite pages. On Play, an application service resolves the chosen context into queue entries with valid content URIs and sends an explicit queue command. The native queue receives enough metadata to serve external controls without reading React state.

The service reports observed state; the UI must not turn an optimistic play icon into proof that audio started. Indicate loading when a command is pending, and use the native result to show playing, paused, buffering, or failure.

## Editing data flow

An editor opens with a native metadata read and a source revision. The user submits a field patch and an artwork operation. Native code creates a write plan, stages a candidate, obtains permission as needed, verifies the source revision again, and commits through the supported provider workflow. See the file-editing document for recovery requirements.

After verified success, update SQLite from the newly read values, invalidate artwork keys, and request a playback metadata refresh without resetting queue position. If file commit succeeds but catalog refresh fails, report a refresh problem; do not overwrite the file again as a retry for a database error.

## Concurrency rules

Serialize commands that mutate a queue. Give queue snapshots a revision, and reject a stale reorder/remove operation rather than targeting the wrong entry. Use queue-entry IDs, not array indices, at the application boundary.

Only one active write per source is allowed. A second request attaches to the existing operation or receives a conflict. A scan may read other files during editing; publishing stale metadata for the edited file must not overwrite the verified result. Compare source revision/cache version and schedule a fresh read when uncertain.

MVP indexing is a user-visible foreground activity. Do not add continuous background scanning as an accidental requirement. If the UI disappears, cancel or suspend the catalog import cleanly, keep the previous committed catalog usable, and restart reconciliation later. A native write that has begun committing needs its own safe lifecycle independent of the React screen.

## Browser development

Support a preview adapter for layout work and deterministic UI tests. It may use clearly labeled fixture metadata and simulate errors. It must never claim native background playback, shared-storage permission, or source-file editing works in a browser.

Production Android code selects native adapters explicitly. Avoid a silent fallback to an HTML audio element when the native player fails; surface the failure so tests catch it.

## Dependency and build policy

Choose a stable, compatible toolchain during M0. Pin resolved versions in the lockfile and record Node/package-manager, JDK, Android SDK, Gradle, Capacitor, Kotlin, and native library versions. Respect the selected Capacitor release's generated Android configuration instead of copying older SDK numbers from examples.

Use local assets and no required backend. Avoid unnecessary analytics, advertising, persistent wake locks, or broad filesystem permissions. Native playback can use the Android service and audio behavior its supported implementation requires. Source and API references appear in [the source register](14-reference-sources.md).
