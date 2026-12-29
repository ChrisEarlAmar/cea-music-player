# Implementation status and next handoff

## Fixes: cover writing, seeking, system bars, sizing (2026-12-29)

**Follow-up: white title bar under the status bar (seen on the user's phone).** Likely cause: `enableEdgeToEdge()` ran before `super.onCreate`, creating the decor under the launch theme. Moved after it, and the launch theme now disables the title bar. Not yet rebuilt or confirmed on device.

**Follow-up: navigation-button area darker than the bottom menu.** `Appearance.setBackground` now takes a `bottomColor` for the surface touching the bottom edge and paints it behind the navigation bar. Not yet built or confirmed on device.

**Cover change failing with `UNSUPPORTED_TAG: unedited frames changed`.** Cause: TagLib `save()` rewrote or deleted unrelated frames (reproduced on the host with generated tags; the user's failing MP3 was not available). Fix: frame-copying writer (D-21). Verifier now requires identical flags and bytes for unedited frames and names the frame IDs. Regression tests in `TagPreservationTest`.

**Player.** `domain/seek.ts` (position clock, hold recogniser), `app/SeekBar.tsx`, `app/SkipButton.tsx` (hold Previous/Next on Now Playing and the mini-player). One seek per tap or drag, on release. Snapshot gains `seekable`. Native `seekTo` pauses first when the track has ended.

**System bars and layout.** `enableEdgeToEdge`, `adjustResize`, Capacitor `SystemBars` for icon contrast, new `Appearance` plugin for the window colour. Compact controls with 48 px targets; shared motion tokens.

**Checks (Linux):** type check, ESLint, 29 Vitest tests, Vite build; `scripts/test-native.sh` 26 tests against TagLib 2.3.2; mutagen and ffmpeg cross-check on v2.3 and v2.4 (only cover and edited frame differ, audio identical); gestures and layout in Chromium at 360x640, 412x915 and enlarged text with stand-in native services.

**Not run:** Android compile of the new Kotlin/C++, Gradle, APK build, any device check (system bars, notification artwork, animation smoothness, hold-to-seek and backgrounding on hardware). The APK in `outputs` predates this work until `build-apk.bat -NoPause -NoOpen` is run on Windows. On Windows the TagLib-backed JVM tests are skipped.

**Limits:** on Android WebView below 140 the navigation-bar area uses the page colour rather than the nav bar's. Media notification appearance is controlled by Android; its code was not changed.

**Next step:** run the build, then on the phone change the cover of a copy of the MP3 that failed, and check seeking, both system bars in light and dark, and the media notification.

## UI implementation (2026-12-29, user-requested ahead of the M0 gates)

The user approved the Material 3 Expressive mockup and asked for it to be implemented. M0 device gates remain open; this does not close them.

**Added:** Library (songs, albums, artists, search, sort), album and artist pages, Favorites, Playlists (create, rename, delete, add, remove, reorder), Now Playing, Queue, tag and cover editor, Settings (violet/teal/coral, light/dark/system), mini-player, bottom navigation, permission and empty states. The M0 screen is under Settings > Diagnostics.

**Native additions, not yet compiled:** `data/AppDataPlugin.kt` (SQLite bridge, used instead of a third-party plugin), `MusicLibrary.getArtwork` (embedded cover thumbnails), Back handling in `MainActivity`. New dependency: `@fontsource-variable/roboto-flex` 6.0.1 (run `npm ci`). The APK recorded in document 15 predates all of this.

**Checked on Linux:** type check, lint, 21 tests, Vite build; screens exercised in Chromium with sample data and `node:sqlite` standing in for the native plugins. Not run: Gradle, Android, device.

**Not done:** cover cropping, restore action for unfinished writes, unsaved-edit persistence across app restarts, provider-version reporting, accessibility and large-library performance checks on a device.

**Next step:** rebuild the APK (commands in document 15), then check first scan, artwork, playback, playlists surviving a restart, Back navigation, and one edit on a copied MP3.

## Current state

**Stage: M0 debug APK built, installed, and launched on an API 37 Android emulator.** The diagnostic screen reports `cea-native, API 37`, confirming the local native bridge. This is not yet the complete MVP. Full playback, source-edit recovery, physical-device, and release-variant acceptance remain open.

**Previous build blocker resolved on Windows:** portable Node 24.24.0, Android Studio's JBR 21, Gradle 9.8.2, SDK Platform 37.0, NDK 28.2.13676358, and CMake 3.22.1 produced the debug APK. See [the export record](15-build-and-export.md) for fixes, checks, and reproduction commands. The Linux writer checks below are earlier authoring-agent results; the Windows run separately reports skipped host-tool-dependent tests.

## Next executable step

1. Read the export record and reproduce `:app:testDebugUnitTest :app:assembleDebug` as needed.
2. Continue the M0 runtime gates on an emulator with adequate RAM and on a physical phone, using disposable copies only.
3. Verify source tag/artwork edits, consent cancellation, recovery, and background queue behavior before treating M0 as complete.
4. Build/test the release variant separately; the exported artifact is debug-signed.

## Task states

| Task | State | Evidence / what remains |
| --- | --- | --- |
| M0-01 environment inventory | done | Windows environment and SDK inspected; portable Node and Android Studio JBR used. |
| M0-02 shell and toolchain | in_progress | Web checks, Gradle debug unit tests, and universal debug APK pass. Release variant remains unverified. |
| M0-03 diagnostic screen, bridge ping | done | APK installed/launched; UI reports `cea-native, API 37`. |
| M0-04 MediaStore discovery | blocked | Implemented with keyset paging. Needs device, including denial and revocation. |
| M0-05 playback route | blocked | Candidate rejected by source inspection (D-07). Media3 service implemented. |
| M0-06 playback gates | blocked | PA table below. |
| M0-07 tag engine baseline | done (host) | 24 JVM tests against TagLib 2.3.2; mutagen and ffmpeg cross-check. Android NDK build not run. |
| M0-08 staged write and readback | blocked | Journal, restore and recovery pass failure injection on the host. ContentResolver commit and consent need a device. |
| M0-09 decisions | in_progress | Route and writer decided (D-07, D-10, D-17). Android range pending a build. |
| M1-01 schema and migrations | in_progress | Migration 1 tested with `node:sqlite`. Android SQLite plugin not chosen or installed. |
| M1-02 repositories | in_progress | Import, scoped reconciliation, literal search, favorites, playlists tested. Album/artist queries remain. |
| M1-03 to M4 | not_started | Do not expand the UI before M0 passes. |

## Toolchain register

| Item | Selected | Verification |
| --- | --- | --- |
| Node / npm | Node 24.24.0, npm lockfile | Host checks. |
| React / TypeScript / Vite / Tailwind | 19.3.1 / 6.0.3 / 8.4.6 / 4.3.5 | Type check, build pass. TypeScript 7 skipped: typescript-eslint requires <6.1. |
| Vitest / ESLint / typescript-eslint | 5.1.2 / 10.17.0 / 8.79.0 | Pass. |
| Capacitor core, android, cli | 9.2.1 | `cap add` and `cap sync` pass. CLI requires Node 24. |
| Gradle / AGP | 9.8.2 / 9.4.1 (Capacitor template) | Windows debug build passes; Kotlin is AGP built-in. |
| Java | source/target 21; JBR 21.0.10 | Android Kotlin and tests compile through AGP. Earlier host core used Kotlin 2.5.0. |
| Android min / compile / target | 26 / 37 / 37 | Debug manifest verified; launched on API 37. |
| Media3 exoplayer, session | 1.11.1 | Resolved and compiled in the debug APK. Runtime acceptance remains incomplete. |
| NDK / CMake | 28.2.13676358 / 3.22.1 | Native tag-writer library built for arm64-v8a, armeabi-v7a, and x86_64. |
| TagLib / utfcpp | 2.3.2 / commit 2d8e20b, SHA-256 pinned | Host build and tests pass. |
| SQLite plugin | Not installed | Pick at M1-01 after M0 builds. |
| Application ID | `dev.cea.musicplayer` (provisional) | |

## Validation ledger

| Check | State | Notes |
| --- | --- | --- |
| `npm run typecheck`, `npm run lint` | passed | |
| `npm test` | passed | 4 files, 16 tests. |
| `npm run build`, `npx cap sync android` | passed | |
| `npm audit` | passed | 0 vulnerabilities. |
| `scripts/test-native.sh` | passed | 24 tests: preservation on ID3v2.3, v2.4, untagged, VBR, v1-only; failure injection; queue rules. |
| Independent reader (mutagen 1.48.1, ffmpeg stream MD5) | passed | Version kept, audio identical, only TIT2, TRCK and front APIC changed. |
| Windows Gradle debug unit tests | passed_with_skips | 24 cases: 7 passed, 17 skipped because MP3TAG_CLI is not configured. |
| Windows assemble debug | passed | Three-ABI APK built; signature and 16 KB alignment verified. |
| APK install / startup / bridge | passed | API 37 x86_64 emulator; diagnostic screen loads and bridge ping succeeds. |
| Permission / library / playback smoke | blocked | 2 GiB guest killed WebView under memory pressure; 4 GiB retry exhausted host RAM and System UI stopped responding. Headless emulator stopped. |
| Assemble release / physical-device acceptance | not_run | Not part of the debug export; remain open. |
| PA-01 to PA-10 | blocked | No build or device. |
| Accessibility, performance | not_run | |

### Playback gates

| Gate | Implementation | Device result |
| --- | --- | --- |
| PA-01 content URI | MediaItem URI is the MediaStore URI | blocked |
| PA-02 locked advancement | ExoPlayer playlist, no JS callback | blocked |
| PA-03 external controls | One Media3 session | blocked |
| PA-04 reconnect | Full snapshot with sessionId and sequence | blocked |
| PA-05 queue operations | Insert/remove/move/repeat/shuffle | blocked |
| PA-06 focus, unplug | Media3 focus and becoming-noisy handling | blocked |
| PA-07 paused restore | Native atomic JSON snapshot, 5 s checkpoint | blocked |
| PA-08 duplicate entries | Entry IDs | blocked (queue model passes on host) |
| PA-09 metadata refresh | `refreshTrackMetadata` | blocked |
| PA-10 release build | R8 on, JNI keep rule | blocked |

### Device checks for M0-08

Use copies. Edit title and cover; reopen; check in another player. Decline the consent prompt. Edit the playing track. Kill the app during a save and relaunch. Confirm API 29 and 30+ consent paths if possible, and API 26-28 storage permission.

## Known limits and unfinished items

- Read-only by design: ID3v2.2, unsynchronised/compressed/encrypted tags, extended headers, footers, APE tags, malformed frames.
- Numeric genre references such as `(17)` are shown as stored.
- ID3v1: edited fields are updated; text outside Latin-1 is blanked there rather than left stale.
- No crop UI (M3-04). Images are oriented, limited to 1600 px and 2 MiB.
- No `readTrack` or `getSourceCapabilities` yet; track IDs in the diagnostic queue are provisional.
- No media-button resumption after process death.
- Recovery-required writes are listed in the UI, but `retryRestore` is not yet exposed through the bridge. Backups stay in app-private `noBackupFilesDir/writes`; do not uninstall while one is pending.
- Scan reconciliation does not yet receive provider versions from native code.
