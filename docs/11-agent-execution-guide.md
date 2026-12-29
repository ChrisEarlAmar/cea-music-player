# Instructions for the implementing AI agent

## Assignment

Implement CEA Music Player as an Android-first offline music player using React, TypeScript, Tailwind CSS, and Capacitor with a Material 3 Expressive interface. Include actual single-file MP3 tag editing and embedded front-cover editing. Start with the native playback-and-write proof; continue through the MVP roadmap when its gates pass.

The user requested a development handoff. At initial handoff the repository has no application code. The documents describe intended behavior and proposed contracts; they do not prove a dependency works, a build passes, or a device test ran.

## Reading order

1. Read repository/ancestor `AGENTS.md` instructions and inspect the current Git status.
2. Read [the documentation index](README.md), [scope](01-product-and-mvp.md), [roadmap](04-roadmap-and-backlog.md), and [status](13-status-and-handoff.md).
3. Read [architecture](02-architecture.md), [plugin decisions](03-plugin-and-native-decisions.md), [contracts](05-native-bridge-contracts.md), and the file/playback documents before integrating native code.
4. Consult UI, data, and testing documents for each active task. Update the decision/status records as implementation evidence changes the plan.

If existing code differs from this initial documentation, inspect the code and recorded decisions before replacing anything. Keep user changes. A later explicit user instruction takes precedence over an earlier proposed default.

## First work session

Inventory the installed Node/package manager, JDK, Android SDK, emulator, connected devices, Git state, and existing source files. Read the selected Capacitor release's environment requirements. Do not install or replace system toolchains blindly.

Resolve a compatible stable dependency set and record actual versions. Create the minimal Vite/React/TypeScript/Tailwind/Capacitor shell, then make web build and Gradle debug assemble pass. Add a plain diagnostic screen rather than building a full visual library with fake native success.

Implement MediaStore audio discovery and a narrow playback adapter. Run the adoption gates with disposable fixtures. Integrate the tag writer separately and prove a title/front-cover edit with reread and recovery behavior. Update M0 evidence before expanding into M1.

Use a reversible local application ID for internal development if no permanent ID exists. Record it as provisional and avoid tying it to a store listing, production signing key, or external account. Ask for permanent branding/ID only when those choices affect an authorized external release.

## Decisions you can make without stalling

| Topic | Default action |
| --- | --- |
| Package manager | Use an existing lockfile if present; otherwise choose one and document it. |
| Playback route | Evaluate the open-source candidate, then use a focused Kotlin/Media3 fallback if required gates fail. |
| Paid plugin | Keep it optional; continue with the no-subscription route unless the user authorizes paid access. |
| State library | Use React/local state plus a small shared store only where it simplifies observed playback/UI state. |
| Database | Use one compatible SQLite plugin/repository owner; keep native queue/journal persistence separate. |
| UI components | Use accessible primitives and app-owned Expressive tokens; verify selected dependency health. |
| Browser work | Use an explicit preview adapter; label native behavior unavailable there. |
| Missing device | Finish build/source-inspection/pure logic work and mark hardware checks blocked. |

These defaults support progress. They do not authorize purchases, external publication, source-file deletion, or destructive testing against original personal music.

## Engineering rules

Keep vendor APIs inside adapters. Screens consume application contracts, not imported plugin singletons scattered through event handlers. Follow the framework's lifecycle and ensure Strict Mode does not duplicate listeners or start audio twice.

Do not move the active queue into React as a workaround for a weak plugin. Do not represent background support through an untested timer, background runner, or local notification. The native owner must handle external commands, queue transitions, and restoration.

For metadata, implement omitted/set/clear semantics and preserve unedited information. Complete-file audio buffers stay in native code. Source writes require revision checks, staging, a protected recovery copy, a journal, and readback. A failed source verification cannot be converted into a green success toast.

Keep changes scoped to the current task. Avoid adding backend infrastructure, accounts, streaming, lyrics, advanced DSP, store deployment, or unrelated framework migrations. Implement later features only after the user changes scope or the MVP is complete and the next work is authorized.

## Task loop

Select the earliest unblocked task in the roadmap. State the specific behavior being implemented, inspect current code, make the smallest coherent change, and run checks appropriate to that behavior. Native recovery logic deserves tests; a purely cosmetic spacing change usually needs visual verification rather than a new unit test.

Complete relevant checks before broadening testing. Record failures with actual output and fix them. Do not repeatedly rerun a passing full suite without a new reason. A successful web build does not replace Android assemble, and Android assemble does not replace device acceptance.

At a milestone boundary, compare behavior with all exit criteria. If a required gate fails, fix it or document a concrete blocker; do not silently redefine the feature to fit the package. A route change must update contracts/adapters and decision records coherently.

## Commands and setup documentation

Create actual package scripts as the project takes shape, then document the exact setup and run commands that work. Use the checked-in Gradle wrapper after generation. Keep Android SDK paths and machine-local values out of committed portable configuration.

Record package versions from the lockfile/installed manifests, not memory. Native dependency versions must come from Gradle configuration. A documentation example using a specific SDK or Kotlin version is not a reason to downgrade the chosen toolchain.

Do not embed private registry tokens, signing secrets, or absolute personal source paths in source files. This repository's Windows location is incidental; build/run instructions should work from the project root.

## Working with fixtures and personal files

Use authorized test files and private copies for writes. Never scan unrelated personal directories or edit arbitrary tracks simply to prove the editor. Let Android's audio access and user-selected fixtures define the test scope.

Failure injection must target disposable copies. Preserve the original fixture and expected metadata/audio fingerprint so rollback checks mean something. Keep generated audio content within permitted original/basic test material; do not download protected music to fill a demo.

## Blockers and approvals

Continue independent implementation when a missing device, unavailable plugin license, or undecided visual preference blocks only one branch. Report what evidence is missing and which tasks remain useful. Do not claim completion when hardware is unavailable.

Ask only when a decision truly requires the user: paid access, unavailable credentials, use of personal source files beyond the authorized test set, production signing identity, external distribution/publication, or a scope change with no reasonable default. Explain the concrete reason when asking.

## Required session handoff

Before stopping, update [status](13-status-and-handoff.md) with completed task IDs and evidence, current task, exact failing/blocked checks, actual versions, decisions, changed paths, and the next executable step. Keep `not_started`, `in_progress`, `blocked`, `failed`, and `done` distinct.

If a source-write operation remains recoverable, record its status safely and protect the backup. Do not commit private audio, private operation journals, or personal source locators to Git merely to make a handoff convenient.

## Ready-to-use kickoff prompt

```text
Work in this repository and implement the Android MVP described in docs/README.md.
Read repository instructions and docs/11-agent-execution-guide.md first, then
docs/13-status-and-handoff.md and the roadmap. Inspect the actual code and Git
state before making changes.

Begin at the earliest uncompleted roadmap task. Prove native content-URI playback,
background queue advancement, and a recoverable title/artwork edit before building
the full interface. Use the no-subscription defaults unless an existing user
instruction authorizes a paid dependency. Build focused Kotlin modules where the
documented contract requires native ownership.

Implement and verify each milestone, record exact versions and real test results,
and update status/decisions as you work. Continue through unblocked work. Report
device-only checks as blocked when hardware is unavailable; never substitute
browser mocks for Android acceptance or silently narrow metadata preservation.
Do not publish, purchase services, or modify original personal music for tests.
```
