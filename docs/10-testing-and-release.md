# Verification strategy and internal release criteria

## Testing priorities

Concentrate automated tests on queue semantics, database reconciliation, metadata patches, source-write recovery, and state reconnection. Use device tests for Android permissions, background audio, media controls, and actual source writes. Static screenshots or tests that repeat a getter's implementation do not establish these behaviors.

No tests have run at documentation handoff. Record commands and results when implementation begins. `Not run`, `blocked`, and `failed` are different states.

## Fixture policy

Use small locally generated silence/test signals, public-domain material with a clearly identified permitted source, or files supplied/authorized by the user. Do not fetch commercial songs or recreate protected melodies to fill a test library. Keep destructive tests on disposable copies.

Fixtures need varied metadata more than varied music. Include ID3v2.3 and v2.4, missing tags, Unicode text, custom/comment/lyric frames, track/disc totals, large front covers, alternate picture types, multiple front-cover frames, VBR MP3, and a damaged/unsupported file. Keep originals read-only outside the write-test workspace.

Track fixture provenance, expected tags/pictures, source size, expected audio payload fingerprint, and intended test outcomes. Repository fixtures should be small and redistributable. Large catalog performance datasets can reference generated local fixture manifests instead of committing thousands of audio files.

## Automated test layers

| Layer | Meaningful cases | Suggested tooling category |
| --- | --- | --- |
| Domain TypeScript | Patch unchanged/set/clear, normalization, duplicate queue IDs, deterministic order, stale revisions. | Unit test runner compatible with Vite. |
| SQLite repositories | Migrations, grouping changes, interrupted scan finalization, playlist order, missing volume preservation. | Integration tests against the actual SQLite backend where possible. |
| React behavior | Dirty editor, permission states, progress reconnect, transport commands, focus restoration. | DOM/component tests with accessible queries. |
| Kotlin unit tests | Operation reducer/state rules, command mapping, revision decisions, image limits, journal recovery decisions. | Gradle JVM tests. |
| Android instrumentation | MediaStore/ContentResolver access, consent results, tag writes, failure injection, native lifecycle. | Android instrumentation on emulator/device. |
| Release integration | Manifest merge, JNI/ABI packaging, R8/minification, cold launch and media service. | Gradle release variant and installed APK checks. |

Browser preview adapters must return explicit capabilities. Tests must not accidentally pass native acceptance by selecting an in-memory fake. Mark native-only cases clearly.

## Core acceptance scenarios

### Library and data

| ID | Scenario | Expected result |
| --- | --- | --- |
| LB-01 | First launch, grant audio access. | Import indexed tracks and show stable rows. |
| LB-02 | Deny access, then reopen app. | Useful explanation/retry; no prompt loop or catalog deletion. |
| LB-03 | Revoke permission in system settings. | Mark permission unavailable and keep user organization. |
| LB-04 | Run refresh twice. | No duplicate tracks/favorites/playlists. |
| LB-05 | Cancel or kill during page import. | Previous catalog remains usable; incomplete run cannot mark unseen tracks missing. |
| LB-06 | Remove/reinsert a storage volume. | Distinguish volume absence from deletion; restore availability when identity matches. |
| LB-07 | Edit album/artist tags. | Regroup the track without losing favorites/playlist entries. |
| LB-08 | Provider rebuild or row-ID reuse. | No silent favorite/playlist association to an unrelated source. |
| LB-09 | Upgrade a populated database. | Preserve user data and apply migration once. |
| LB-10 | Search quotes, percent, underscore, Unicode, empty query. | Defined literal/wildcard behavior and no unsafe SQL interpolation. |

### Playback and lifecycle

| ID | Scenario | Expected result |
| --- | --- | --- |
| PB-01 | Play an MP3 through MediaStore content URI. | Native audio, correct metadata, no complete-audio bridge copy. |
| PB-02 | Play at least four short entries while locked. | Queue advances without JavaScript scheduling. |
| PB-03 | Pause/skip externally, then return to UI. | Snapshot matches current service state. |
| PB-04 | Remount screens/React Strict Mode effects. | One engine/session; no duplicate event handlers or autoplay. |
| PB-05 | Seek near start/end and handle unknown duration. | Clamped/disabled behavior without NaN or UI jumps to stale position. |
| PB-06 | Add duplicate tracks, remove one, reorder. | Only intended entry changes; current position survives. |
| PB-07 | Repeat-one/all/off and shuffle under screen lock. | Native order follows documented semantics. |
| PB-08 | Disconnect wired headphones/Bluetooth route. | Pause according to output-loss policy; no unwanted reconnect autoplay. |
| PB-09 | Temporary audio interruption and manual pause during it. | Correct focus handling; manual pause suppresses unwanted resume. |
| PB-10 | Swipe away Activity; separately simulate process recreation. | Record each result; reconnect or restore paused under the chosen policy. |
| PB-11 | User Force stop, then manually reopen. | Respect termination; restore safely without promising uninterrupted service. |
| PB-12 | All queue sources missing/corrupt. | Bounded attempts, useful error, no infinite skip loop. |
| PB-13 | Edit current source, then resume. | Release/write coordination works; queue/position retained and new metadata shown. |
| PB-14 | Run installed release variant. | Background controls and native libraries work after minification. |

### Tags, artwork, and recovery

| ID | Scenario | Expected result |
| --- | --- | --- |
| ED-01 | Set one title and leave other fields untouched. | Requested field changes; other supported/custom metadata remains. |
| ED-02 | Clear a field; edit a different field while title uses filename fallback. | Clear is explicit; generated fallback never becomes a tag accidentally. |
| ED-03 | Edit Unicode, track/disc current values, and date text. | Valid encoding and preserved totals/unmodified values. |
| ED-04 | Replace front cover with local image. | Chosen image embeds and independent readback confirms it. |
| ED-05 | Remove front cover from file with alternate pictures. | Front covers removed; other picture types remain. |
| ED-06 | Cancel picker/crop/system consent. | Draft remains; source unchanged before commit. |
| ED-07 | Change source externally after form load. | Revision conflict prevents stale overwrite. |
| ED-08 | Low staging disk space. | Fail before source mutation and explain space requirement. |
| ED-09 | Fail during destination copy or verification. | Restore verified original or retain backup with recovery-required status. |
| ED-10 | Kill process during commit, reopen. | Journal/recovery flow reconciles actual source state. |
| ED-11 | Commit succeeded; UI event/catalog refresh fails. | Status shows verified edit; retry refresh never repeats commit. |
| ED-12 | Compare audio payload before/after. | Same encoded audio frames; no re-encoding. |
| ED-13 | Open source in independent tag reader/player after refresh. | Persisted fields/cover are visible outside this app. |
| ED-14 | Oversized, corrupt, rotated, or unsupported image. | Bounded memory, correct orientation, useful rejection where needed. |
| ED-15 | Double-tap Save or recreate Activity around consent. | One idempotent operation, no duplicate prompt/write. |
| ED-16 | Restore fails or permission is revoked mid-operation. | Source integrity remains unknown; backup protected; further writes blocked. |

### Interface

| ID | Scenario | Expected result |
| --- | --- | --- |
| UI-01 | Light/dark theme and long track labels. | Readable controls, stable artwork/layout, no clipped main actions. |
| UI-02 | TalkBack transport, modes, seek, editor, modal sheets. | Accurate names/values, sensible focus order, focus restoration. |
| UI-03 | Large text and reduced motion. | Main flows usable at 200% text size; motion respects settings. |
| UI-04 | Keyboard, gesture navigation, cutout, rotation. | Correct insets; drafts survive; no restarted playback. |
| UI-05 | Queue changes while screen displays stale state. | Refresh/retry behavior targets correct entry, with no silent index substitution. |

## Device coverage

Record the actual minimum supported API after dependency selection. Test that baseline and the current supported/target Android release. Include the storage-permission transition around Android 13 when inside the support range, a modern foreground-service-restriction release, and removable storage when available.

Use at least one physical Android device for extended screen-off playback, headset/output changes, and edits in shared storage. A second manufacturer is desirable for lifecycle behavior, but lack of it must appear as a limitation rather than an invented pass.

## Performance measurements

Initial engineering targets: browse a 10,000-record generated catalog with bounded rendering, start the first usable page without decoding every cover, keep native metadata pages near the configured page size, and avoid loading full music files in WebView memory. Define numerical latency/memory budgets on a named test device after baseline measurement.

For each run record device model/API, build variant, collection size, cold/warm state, elapsed time, peak memory where available, and result. Track artwork memory separately from SQL/query time. Do not claim smoothness using only an empty emulator library.

## Build verification

The executing agent must add scripts and then record the exact commands that work. Typical categories are package-manager clean install, TypeScript check, lint, relevant tests, production web build, Capacitor sync, Gradle tests, Android debug assemble, and release assemble. On Windows use the checked-in Gradle wrapper, such as `gradlew.bat`, once present.

Verify the merged Android manifest declares only necessary permissions/components. Inspect release packaging for tag-library native ABIs and modern Android native-library packaging requirements, including page-size support where applicable. Consult current platform requirements rather than copying a dated checklist.

Do not create a production keystore or store signing passwords in source. Debug/internal builds do not imply authorization to publish or distribute externally.

## Evidence record template

```text
Scenario ID:
Result: passed | failed | blocked | not_run
Code revision:
Package/native versions:
Device / API / build variant:
Fixture or setup:
Exact actions or command:
Expected:
Observed:
Logs/screenshots/artifact reference:
Remaining issue:
```

Keep logs sanitized; filenames, titles, and source URIs can reveal a private collection. Store generated build/log evidence outside committed source unless it is a small intentional report.

## Release blockers

Any reproducible source corruption, lost recovery copy, unintended metadata destruction, false edit success, background queue dependent on JavaScript, surprise autoplay, migration data loss, permission loop, or unusable core accessibility flow blocks MVP completion. Fix these before later features.

An internal build with missing hardware coverage can still be handed off, but its status must say which gates remain unverified. Publishing to a store, paying for services, and using production signing credentials remain separate user actions.
