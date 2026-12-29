# CEA Music Player: development handoff

This documentation describes an Android music player built with React, TypeScript, Tailwind CSS, and Capacitor, with a Material 3 Expressive interface. The core product includes local playback, MP3 metadata editing, and embedded artwork editing.

The user requested these documents so another AI agent can execute development. Treat them as an implementation brief, not evidence that an application already exists.

## Repository state when this handoff was written

The repository contained `.git/` and `.gitattributes`. There was no application source, package manifest, Android project, installed dependency set, or test suite. This handoff adds documentation only. No playback plugin, tag library, or device workflow has passed an implementation test yet.

## Start here

Read [the execution guide](11-agent-execution-guide.md), [product scope](01-product-and-mvp.md), and [the roadmap](04-roadmap-and-backlog.md) before writing application code. Then read the technical documents needed for the active milestone. Resume through [the status file](13-status-and-handoff.md), which records actual completion rather than planned completion.

| Document | Purpose |
| --- | --- |
| [01: Product and MVP](01-product-and-mvp.md) | Requirements, user flows, scope boundaries, and product acceptance criteria. |
| [02: Architecture](02-architecture.md) | Ownership of playback, files, state, data, and platform integration. |
| [03: Plugin and native decisions](03-plugin-and-native-decisions.md) | Dependency candidates, evaluation criteria, and Kotlin responsibilities. |
| [04: Roadmap and backlog](04-roadmap-and-backlog.md) | Ordered work items, dependencies, evidence, and milestone gates. |
| [05: Native bridge contracts](05-native-bridge-contracts.md) | Proposed application-owned TypeScript interfaces and error semantics. |
| [06: Data model and library](06-data-model-and-library.md) | SQLite ownership, identity, grouping, scanning, and migrations. |
| [07: Playback and background audio](07-playback-and-background-audio.md) | Queue behavior, lifecycle, interruptions, recovery, and adapter acceptance. |
| [08: File access, tags, and artwork](08-file-access-tag-and-artwork-editing.md) | Permission handling and a recoverable write workflow. |
| [09: UI and Material Expressive](09-ui-and-material-expressive.md) | Screen specifications, interaction rules, styling, and accessibility. |
| [10: Testing and release](10-testing-and-release.md) | Automated tests, Android device scenarios, evidence, and release criteria. |
| [11: Agent execution guide](11-agent-execution-guide.md) | Instructions for starting, implementing, verifying, and handing off work. |
| [12: Decisions and risks](12-decisions-and-risks.md) | Confirmed direction, defaults, unresolved decisions, and technical risks. |
| [13: Status and handoff](13-status-and-handoff.md) | Current status, next tasks, evidence records, and session updates. |
| [14: Reference sources](14-reference-sources.md) | Primary documentation and dependency research sources. |
| [15: Build and export](15-build-and-export.md) | Actual Windows debug APK build, fixes, verification, and install commands. |

## How to interpret requirements

**Confirmed direction** comes from the conversation: Android first; React, Tailwind, Capacitor, and Material 3 Expressive; music playback; MP3 tag editing; album artwork editing. **MVP requirements** turn that direction into a bounded first release. **Implementation defaults** let an agent progress without asking about routine technical choices. **Evaluation gates** identify choices that require code and device evidence before adoption.

Names such as `MusicLibrary`, `MusicTags`, `PlaybackPort`, and their methods are proposed application contracts. They are not installed plugins or verified vendor APIs. Match vendor APIs through adapters after inspecting the selected package version.

## Working rules

1. Complete the native playback-and-write proof before investing in the full interface.
2. Keep one native playback owner. React displays its state and sends commands.
3. Treat reading a music file and modifying that file as separate capabilities.
4. Save edits into the source MP3; an app database update alone does not satisfy editing.
5. Record exact dependency versions and actual verification results. Mark unavailable checks as blocked or not run.
6. Preserve user files and existing repository changes. Paid services, external publication, and signing credentials require separate user authorization.

## First executable result

The first milestone should produce a debug Android build with a plain diagnostic screen. It must discover a local MP3 through a content URI, play a native queue while the screen is locked, and safely change a title and cover on a disposable test file. Reopening the file must confirm the edits. See M0 in [the roadmap](04-roadmap-and-backlog.md).

No backend, account system, streaming catalog, or cloud service is necessary for this MVP.
