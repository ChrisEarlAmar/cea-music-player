# Decision register and risk log

## Status vocabulary

`confirmed` records the user's stated direction. `default` records a proposed implementation choice the next agent can use. `pending_evidence` needs an evaluation result. `deferred` belongs after the MVP. Replace a status only with a reason and evidence; do not turn a researched candidate into an adopted dependency without implementation.

## Initial decisions

| ID | Status | Decision | Reason / next evidence |
| --- | --- | --- | --- |
| D-01 | confirmed | Android first. | User explicitly narrowed the first platform. |
| D-02 | confirmed | React, Tailwind CSS, Capacitor, Material 3 Expressive direction. | User's requested stack and interface direction. |
| D-03 | confirmed | Include MP3 tag and artwork editing. | These are central requested capabilities. |
| D-04 | default | TypeScript and Vite. | Direct React/Capacitor setup; verify compatible stable versions. |
| D-05 | default | Offline local player without a backend. | Requested feature set does not require accounts or cloud services. |
| D-06 | default | Native playback owner behind `PlaybackPort`. | Background queue/control requirements need native behavior. |
| D-07 | confirmed by source inspection | Custom Media3 `MediaSessionService`; SmartCompanion 3.0.0 rejected. | It sets `pauseAtEndOfMediaItems(true)` and leaves advancing to JavaScript (fails PA-02); no queue edit, repeat, shuffle or persistence API. Device gates still open. |
| D-08 | default | Capawesome playback stays optional and commercial. | No spending or subscription preference was authorized. |
| D-09 | default | Own `MusicLibrary` and `MusicTags` Kotlin integration. | Explicit library and write semantics need a controlled boundary. |
| D-10 | default | TagLib 2.3.2 built from source with an app-owned JNI writer; Kyant0 wrapper 1.0.6 rejected. | The wrapper saves with `File::save()` defaults, which write ID3v2.4 and duplicate into ID3v1. Host tests pass; Android NDK build pending. |
| D-11 | default | SQLite plugin for catalog/user data; native files for queue/journal. | One owner per store; playback/writes survive absent React. |
| D-12 | default | MediaStore discovery first. | Bounded indexed library; explicit SAF roots can follow later. |
| D-13 | default | Embedded per-track front-cover editing first. | Makes the requested file-editing result precise. |
| D-14 | pending_evidence | Capacitor 9.2.1, min 26, compile/target 37, Media3 1.11.1. | Selected from the current template; confirm with a build. |
| D-15 | default | Pause current source during saving; explicit resume afterward. | Simplifies descriptor coordination and avoids surprise playback. |
| D-16 | deferred | Batch editing, advanced DSP, widgets, Cast, lyrics, and other platforms. | Separate lifecycle and testing costs. |
| D-17 | default | Readback uses a separate read-only Kotlin ID3 inspector; TagLib alone writes. | Verification does not share writer bugs; anything it cannot fully describe is read-only. This reads frames only, it is not a second writer. |
| D-18 | default | Source revision is the SHA-256 of the whole file; commit is verified by hash equality with the checked candidate. | Coarse timestamps cannot detect all changes. Cost is two or three full reads per save. |
| D-19 | default | Only a source that is a truncated prefix of the candidate is restored automatically after a crash. | Other unknown content may be another app's edit; the user decides. |
| D-20 | default | Native image picker inside `MusicTags`, no file-picker plugin. Queue capped at 1000 entries. | Fewer dependencies; bounded full snapshots. |
| D-21 | decided | The writer copies unedited ID3 frames byte for byte and builds only edited ones (`mp3tag_core.cpp`); TagLib is used for reading old values and text encoding, not `save()`. Replaces the writing half of D-17. | TagLib's `save()` re-serialises every frame: it dropped TSST/TMOO/TDRL and rewrote POPM, URL, TCON, COMM and multi-value frames, so cover changes failed verification. This is a narrow exception to document 08's rule against an own writer; the independent inspector still verifies. |

## Open decisions with a default path

Playback budget is open, so continue without a paid dependency. Permanent application ID/store identity is open, so use a documented local development identifier until publication work is authorized. Minimum Android support depends on the selected toolchain; prefer a practical modern baseline, then record the actual tested range.

The exact Expressive component library is open. Choose accessible primitives and app-owned tokens without changing the agreed stack. Theme seed and optional artwork-derived accents can be decided during UI implementation; neither blocks M0.

Tag-version conversion/preservation needs evidence. Preserve supported existing versions by default and make unsupported variants read-only. Never adopt a destructive conversion just to make a failing fixture pass.

## Risk register

| ID | Risk | Impact | Planned control | Trigger for action |
| --- | --- | --- | --- | --- |
| R-01 | Playback package lacks content-URI or full native queue support. | Core player cannot satisfy Android behavior. | Early PA gates and custom Media3 fallback. | Any required native gate fails. |
| R-02 | Shared-source commit is non-atomic. | Partial source write after failure/power loss. | Private backup, journal, verification, restore, limited supported providers. | Failed commit/verification or unknown source integrity. |
| R-03 | Tag engine drops unsupported metadata. | Silent information loss. | Rich fixtures, independent reader, read-only rejection for unsafe variants. | Preservation diff outside intended patch. |
| R-04 | React restores stale state over native playback. | Wrong track, restarted audio, incorrect controls. | Session/sequence snapshots and native ownership. | UI reconnect differs from service. |
| R-05 | Incomplete scan marks everything missing. | Broken playlists and empty library. | Completed-volume reconciliation and soft availability. | Cancelled scan, lost access, unmounted volume. |
| R-06 | Row-ID reuse attaches user data to another file. | Wrong favorite/playlist association. | Provider epoch/revision evidence and conservative identity handling. | Provider rebuild or locator content conflict. |
| R-07 | Large images/audio cross the bridge. | Memory pressure and crashes. | Native audio I/O, image limits, bounded metadata pages. | Payload/memory measurement exceeds budget. |
| R-08 | Dependency majors or native packaging mismatch. | Build or release-only failure. | Pin compatible versions; early release/ABI checks. | Sync/Gradle/R8/JNI failure. |
| R-09 | Permission/activity recreation loses write result. | Duplicate writes or stuck UI. | Idempotent operation IDs, persisted status, reconnect. | Repeated Save, consent rotation, missed events. |
| R-10 | Hardware coverage is unavailable. | False confidence in background/output behavior. | Explicit blocked results and independent unblocked work. | No usable device/emulator for a required scenario. |
| R-11 | Recovery copies enter ordinary cache eviction. | Last intact original lost. | Separate protected recovery directory and journal-aware cleanup. | Cleanup code touches active/uncertain operations. |
| R-12 | Product scope expands before native proof. | Polished UI over unverified foundations. | Milestone gates and deferred backlog. | Work starts on later features before M0 closes. |

## Decision change template

```text
Decision ID / title:
Previous status and choice:
New status and choice:
Problem demonstrated:
Alternatives considered:
Chosen implementation and tradeoff:
Evidence / code reference:
Affected contracts, tests, and documents:
Remaining limitation:
```

Record concise decisions reviewers can assess. Keep abandoned experiments only when they explain the selected route or prevent repeated failed work.
