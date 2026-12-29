# MVP roadmap and executable backlog

## Planning rules

Execute in milestone order. A milestone closes only when its required evidence exists; an implemented screen does not close a native behavior gate. Update [status](13-status-and-handoff.md) as work finishes and link the relevant code, commands, and device records.

Effort labels describe relative complexity, not delivery dates: S means a bounded task, M crosses a few application layers, L includes Android integration or recovery behavior. Re-estimate after M0. Do not promise a calendar schedule before the toolchain and devices are known.

Stable task IDs below are suitable for issues or checklists. Each task begins `not_started` unless the status document records evidence otherwise. Dependencies are task IDs or milestone gates.

## M0: playback and file-write proof

The output is a minimal debug app with a diagnostic screen, not the final library UI. It proves the two highest-risk operations using disposable, authorized fixtures. Scaffold only enough infrastructure to make those results repeatable.

| Task | Work | Depends on | Size | Required evidence |
| --- | --- | --- | --- | --- |
| M0-01 | Inspect repo, tools, Android SDK/JDK, Node/package manager, emulator/device availability. | None | S | Environment inventory and actual repository state. |
| M0-02 | Select/pin compatible stable dependencies; create Vite React TS and Capacitor Android shell. | M0-01 | M | Type check, production web build, Gradle debug assemble. |
| M0-03 | Create a small diagnostic screen and native plugin registration smoke check. | M0-02 | S | App launches; bridge call returns a known diagnostic value. |
| M0-04 | Implement a permission-aware MediaStore query returning a page of MP3 locators. | M0-03 | M | Real query output and denial behavior, without exposing private paths in shared logs. |
| M0-05 | Inspect and integrate the first playback candidate behind a small `PlaybackPort` adapter. | M0-04 | M | Source inspection notes and content-URI playback result. |
| M0-06 | Exercise native queue, controls, state reconnection, and persistence gates. | M0-05 | L | PA-01 through PA-10 table, including blocked gates. |
| M0-07 | Integrate the tag engine; read baseline ID3 values and pictures from a fixture copy. | M0-04 | M | Tag version, source revision, and baseline preservation inventory. |
| M0-08 | Implement a staged single-file title/front-cover change and readback. | M0-07 | L | Verified source edit, audio payload preservation, cancellation/failure behavior. |
| M0-09 | Decide playback route, writer policy, Android support range, and exact toolchain. | M0-06, M0-08 | M | Decision records with reasons and unresolved limitations. |

M0-05/M0-06 are a conditional branch. If the first candidate fails a required gate, implement a focused native extension or custom Media3 adapter, then run the same gates again. A paid candidate is available only if authorized. M0-07/M0-08 do not depend on a playback subscription or the finished player.

### M0 exit gate

Play several local files through native content URIs, advance while locked, control playback externally, reconnect the interface, and verify a title/artwork edit after reopening the actual MP3. Confirm unchanged audio payload and preservation policy. Pin dependencies and document the chosen route. If device access is missing, mark M0 partially blocked and continue only with work that does not pretend those gates passed.

## M1: library and persistence foundation

| Task | Work | Depends on | Size | Required evidence |
| --- | --- | --- | --- | --- |
| M1-01 | Implement initial schema and versioned migration runner. | M0 route decisions | M | Clean database creation and migration test. |
| M1-02 | Build track/album/artist/playlist repository operations with parameterized SQL. | M1-01 | M | Identity/grouping fixtures and transaction behavior. |
| M1-03 | Complete `MusicLibrary` paging and source-capability contract. | M0-04 | M | Bounded pages, permission states, cancellation. |
| M1-04 | Implement staged scan reconciliation scoped to successfully enumerated volumes. | M1-02, M1-03 | L | Interrupted scans preserve previous catalog; no duplicate rows. |
| M1-05 | Add native thumbnail cache with versioned artwork keys. | M1-03 | M | Cache misses regenerate; changed covers invalidate. |
| M1-06 | Build Tracks, Albums, Artists, and Search pages. | M1-02, M1-04 | M | Loading/empty/error states and paginated or virtualized lists. |
| M1-07 | Add first-launch permission screen, settings access, and manual refresh. | M1-03, M1-06 | M | Permission denial/revocation and refresh UX. |

### M1 exit gate

Browse and search a real indexed collection. Repeat a scan without duplicates. Interrupt a scan without losing playlist associations. Deny/revoke read access and remove a storage volume without falsely deleting user organization data. Use volume and source-generation boundaries during reconciliation.

## M2: everyday playback and organization

| Task | Work | Depends on | Size | Required evidence |
| --- | --- | --- | --- | --- |
| M2-01 | Complete the chosen `PlaybackPort` adapter and typed state conversion. | M0 playback decision | L | Contract and native snapshot tests. |
| M2-02 | Implement app resume/listener reconciliation and connection cleanup. | M2-01 | M | External skips appear correctly after reconnect; Strict Mode adds no duplicate playback. |
| M2-03 | Build mini-player and Now Playing with seeking and observed playback state. | M1 UI foundation, M2-02 | M | Correct seeking, loading, error, and end-of-queue states. |
| M2-04 | Implement queue UI and native insert/remove/move operations. | M2-01, M2-03 | L | Duplicate entries, stale revisions, and current-item removal checks. |
| M2-05 | Implement native shuffle/repeat semantics and queue restoration. | M2-04 | M | Locked-screen advancement follows expected order; restore stays paused. |
| M2-06 | Implement favorites and playlist CRUD/order. | M1-02, M1-06 | M | Persistence, duplicate-entry policy, unavailable-track display. |
| M2-07 | Validate audio focus, output loss, interruptions, metadata, and service lifecycle. | M2-03, M2-05 | L | Android matrix PB scenarios from testing document. |

### M2 exit gate

A user can listen with the app backgrounded, change tracks from system controls, return to accurate UI state, and manage the queue and playlists. No queue transition requires a live JavaScript callback. A saved queue restores without surprise autoplay.

## M3: complete single-track MP3 editor

| Task | Work | Depends on | Size | Required evidence |
| --- | --- | --- | --- | --- |
| M3-01 | Finalize read/plan/execute/status/recovery native write contract. | M0 writer decision | L | Operation states, source-conflict handling, activity-result recovery. |
| M3-02 | Implement field patching and preservation rules for supported ID3 variants. | M3-01 | L | Unicode, clear/unchanged, unknown frames, track/disc handling. |
| M3-03 | Build editor form and dirty-field state with explicit cancel/discard handling. | M3-02, M1-06 | M | Validation and no-change save behavior. |
| M3-04 | Add image picker, bounded image decode/crop, native staging import, and preview. | M0 shell, M3-03 | M | Picker cancellation, rotated/large images, temporary URI expiry. |
| M3-05 | Implement front-cover replace/remove while preserving unrelated pictures. | M3-02, M3-04 | L | Readback of chosen cover and preserved picture types. |
| M3-06 | Finish write journal, commit verification, rollback attempt, and interrupted-operation recovery. | M3-01, M3-05 | L | Failure injection results; failed restore retains recovery copy. |
| M3-07 | Coordinate editing a queued/current file; refresh catalog and playback artwork. | M3-06, M2-01, M1-05 | L | No stale cover or accidental autoplay; queue identity survives. |

### M3 exit gate

Save supported tag changes and artwork into source MP3 files. Verify them with an independent reader and playback after refresh. Cancellation before commit leaves the source untouched. Commit failures never produce success, and uncertain verification retains recovery material. No audio re-encoding occurs.

## M4: interface polish and internal release

| Task | Work | Depends on | Size | Required evidence |
| --- | --- | --- | --- | --- |
| M4-01 | Apply coherent Expressive tokens, states, motion, and light/dark themes. | M1-M3 screen flows | M | Screen review at small and large phone sizes. |
| M4-02 | Complete TalkBack labels/order, touch targets, text scaling, reduced motion, and edge-to-edge insets. | M4-01 | M | Accessibility checklist and observed device results. |
| M4-03 | Measure library scrolling, artwork memory, bridge payloads, and write staging space. | M1-M3 | M | Recorded measurements against proposed budgets. |
| M4-04 | Run the complete acceptance matrix and fix release-blocking defects. | M4-02, M4-03 | L | Test report separating passed, failed, blocked, and not run. |
| M4-05 | Validate clean-checkout web/Android builds and package an internal debug or unsigned release artifact. | M4-04 | M | Build commands, artifact location, no secrets in source. |
| M4-06 | Update setup docs, status, dependency decisions, known limits, and next tasks. | M4-05 | S | Another agent can reproduce the build and resume work. |

### M4 exit gate

Every mandatory acceptance criterion has passing evidence on the supported baseline and a current Android target, including at least one physical-device playback/editing run. If hardware access prevents that check, label the output an unverified internal build instead of a finished release.

## Work that may continue while device checks are blocked

Implement typed contracts, database migrations and grouping tests, UI fixture adapters, edit validation, queue algorithms, and clean builds. Record the missing hardware evidence as a blocker. Do not build increasingly elaborate UI around a playback route that source inspection has already shown cannot satisfy the contract.

## Later backlog

| ID | Candidate | Prerequisite |
| --- | --- | --- |
| L-01 | Album-wide artwork and batch tags with per-file progress/recovery. | Proven single-file journal and write consent handling. |
| L-02 | Lyrics display, embedded lyric edits, and LRC timing. | Stable playback snapshots and tag preservation. |
| L-03 | Folder browser, exclusions, and explicit SAF source roots. | Stable MediaStore MVP and locator abstraction. |
| L-04 | Equalizer, balance, and other audio processing. | Native engine capability decision and output testing. |
| L-05 | Gapless qualification and crossfade. | Decoder/output test set and playback ownership. |
| L-06 | Home-screen widgets and Android Auto library browsing. | Native queue/service APIs independent of the WebView. |
| L-07 | Cast of local music. | Receiver-accessible file-serving design and permissions. |
| L-08 | Playlist/settings backup and import/export. | Stable schema and explicit export format. |
| L-09 | Online metadata/art lookup. | Separate provider, terms, attribution, and user settings decision. |

Do not move a later item into the MVP because a library makes it look inexpensive. Its acceptance and lifecycle work still count.
