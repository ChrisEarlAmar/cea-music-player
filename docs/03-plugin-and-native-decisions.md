# Plugin selection and custom Android work

## Selection policy

Use existing plugins for ordinary platform integration. Own the behavior that defines this product: library semantics and verified MP3 edits. Evaluate a native playback plugin before building a playback service.

No package in this document is installed or device-verified. Research describes published capabilities, not proof that a package satisfies the complete app. Read the documentation and native source for the exact version selected during implementation. Do not copy a method from an example and assume it exists in another major version.

Start with the open-source playback candidate. A paid dependency is an optional branch, not a prerequisite that should block the rest of M0. Do not create a subscription or insert licensing credentials without the user's authorization.

## M0 results

- `@smartcompanion/native-audio-player` 3.0.0: rejected on source inspection (D-07).
- `io.github.kyant0:taglib` 1.0.6: rejected on source inspection; TagLib 2.3.2 is built directly (D-10).
- `@capawesome/capacitor-file-picker`: not used (D-20).

## Dependency matrix

| Area | Candidate | Intended role | Verification before adoption |
| --- | --- | --- | --- |
| Android runtime | `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` | Native project and bridge. | Stable compatible major, generated Android build, plugin registration, clean sync. |
| Playback, first evaluation | `@smartcompanion/native-audio-player` | Native audio and external controls. | Every required gate below, including local content URIs and native queue state. |
| Playback, commercial alternative | `@capawesome-team/capacitor-audio-player` | Alternative native playback adapter. | Required gates, license availability, supported version branch. |
| Local database | `@capacitor-community/sqlite` | Catalog, favorites, playlists, migrations. | Transactions, migrations, Android release build, compatible major. |
| Image selection | `@capawesome/capacitor-file-picker` | User selection of cover images. | Returned URI lifetime, cancellation, large-image behavior, no unnecessary image-library access. |
| App-owned storage | `@capacitor/filesystem` | Private/cache assets and optional export staging. | Correct private directories and bounded reads. |
| Settings | `@capacitor/preferences` | Small settings values. | Persist settings across process restart; define defaults/migrations. |
| Lifecycle | `@capacitor/app` | Back handling and UI reconnection. | Correct listener cleanup, resume snapshot, no duplicate commands. |
| Touch feedback | `@capacitor/haptics` | Optional native feedback. | Respect platform/user settings and avoid noisy repeated feedback. |
| Library scanning alternative | `@odion-cloud/capacitor-mediastore` | Optional replacement for part of `MusicLibrary`. | Paging, stable locators, volume handling, permission behavior, selected Capacitor major. |
| Tag engine | `io.github.kyant0:taglib` | Android dependency inside `MusicTags`. | File-descriptor/staging support, tag preservation, artwork operations, ABI/release packaging. |

Authoritative package links and their research status are in [the reference register](14-reference-sources.md). Select one playback adapter and one database owner; installing all alternatives creates avoidable maintenance work.

## What research establishes

The [SmartCompanion repository](https://github.com/smartcompanion-app/native-audio-player) documents native local playback, queues, background operation, and system controls. It includes version-specific Capacitor requirements. This makes it a candidate, not an unconditional choice.

The [Capawesome audio documentation](https://capawesome.io/docs/sdks/capacitor/audio-player/) documents native playlists and media sessions, local-file playback, repeat, seeking, and volume/rate controls. Access requires a commercial plan. Its local-file examples do not settle every shared-storage URI case for this app.

The [Android TagLib wrapper](https://github.com/Kyant0/taglib) documents metadata and cover-art reads/writes. It wraps native TagLib code; evaluate its binaries and source-write behavior instead of treating it as a pure Kotlin parser.

## Playback adoption gates

| Gate | Required demonstration | Consequence of failure |
| --- | --- | --- |
| PA-01 | Play an MP3 identified by a MediaStore `content://` URI without loading audio bytes into JavaScript. | Fix URI support in a small native extension or use custom Media3. |
| PA-02 | Advance through at least four queue entries with screen locked and no JavaScript transition callback. | Reject a JavaScript-driven queue implementation. |
| PA-03 | Play/pause/skip from notification, lock screen, and supported headset controls. | Inspect native media-session integration; do not add a second competing session. |
| PA-04 | Obtain the current track, position, state, and queue after the React view reconnects. | Add a native snapshot API or choose the fallback. |
| PA-05 | Execute play-next, append, remove, reorder, repeat, and shuffle under the specified semantics. | Native extension is acceptable; avoid resetting the current audio item for every edit. |
| PA-06 | Pause on unplug/output loss and respond correctly to audio focus interruptions. | Correct native behavior before treating playback as complete. |
| PA-07 | Persist the queue and restore it paused after process recreation. | Add native persistence or choose the fallback. |
| PA-08 | Handle duplicate tracks through stable queue-entry identity. | Adapt identity mapping without index-based races. |
| PA-09 | Refresh title/artwork metadata after an edit without unintended playback restart. | Add metadata refresh support and verify caches. |
| PA-10 | Build and run a minified/release Android variant with the selected toolchain. | Resolve packaging before UI work expands. |

Record pass/fail/blocked separately. A documented method counts as research; only a running scenario with observed results counts as a pass. No-device environments can finish source inspection and build checks, then mark device gates blocked.

## Custom Kotlin responsibilities

### MusicLibrary

Own MediaStore queries, audio permission handling, content locators, paginated metadata reads, source capability checks, and artwork extraction/cache access. Use opaque locator fields rather than translating every content URI into an absolute filesystem path.

An existing MediaStore plugin can replace this module only after it satisfies the same application contract. The application still owns grouping, identity, rescan reconciliation, and user-data preservation.

### MusicTags

Own metadata reads for the editor, revision checks, write planning, permission/activity-result handling, staged writes, verification, recovery records, and editor cache invalidation. Wrap a native tag library behind an interface so library-specific objects never cross the Capacitor bridge.

Start with MP3 only. Do not use MediaStore column updates as a substitute for writing embedded tags. Do not implement source writes by reading a full MP3 as base64 in React.

### MusicPlayback, only if needed

Implement a local Capacitor bridge to a Media3 player/service if the candidate route fails. Scope it to this app's playback contract. Reuse Media3 decoding and session components instead of implementing codecs or a new audio framework.

If a small extension can close a proven gap, record its size and maintenance plan. Avoid depending on a large untracked fork; a focused custom service can be simpler than repeatedly patching an incompatible plugin.

## Tools that do not solve the core problem

`@capacitor/filesystem` supports app file operations and some Android URI reads, but shared-media edits still need permission-aware native handling. A picker returns access to a selected item; it does not automatically provide permanent write authority to an entire music collection.

The documented API of [`@capacitor-community/native-audio`](https://github.com/capacitor-community/native-audio) centers on preloaded assets and playback operations. Do not adopt it as the primary engine without independently implementing and testing the required queue, service, and media-session behavior.

Do not use a generic background-task runner to keep an HTML audio player alive. Do not create playback controls with a local-notifications plugin while a separate engine owns audio. Android's [media-service model](https://developer.android.com/media/media3/session/background-playback) supports an integrated native owner.

## Version selection procedure

Inspect package manifests, peer dependencies, release notes, and the current stable Capacitor requirements. Choose a compatible set, then build before adding more dependencies. Pin package versions through a committed lockfile and pin native libraries through Gradle/version catalogs.

Record actual versions in the status document. Never upgrade a major version just because a documentation site's default branch changed. If the first candidate cannot satisfy the gates after one documented attempt plus a focused compatibility fix, move to the fallback rather than repeatedly changing unrelated libraries.

The budget preference remains open. Continue through the no-subscription route until the user selects otherwise.
