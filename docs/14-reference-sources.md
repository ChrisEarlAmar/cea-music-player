# Reference sources and research boundaries

## How to use this register

These sources support platform integration and dependency evaluation. Published documentation is evidence of an API/design claim, not a passing test in this repository. Follow the exact selected release rather than a moving default branch.

The implementation behavior, task IDs, application contracts, limits, and acceptance criteria in this handoff are project proposals. They are not copied vendor specifications. Recheck package availability, compatibility, pricing/licensing, and Android requirements when execution begins.

## Capacitor and plugin sources

| Source | Why consult it |
| --- | --- |
| [Capacitor custom native Android code](https://capacitorjs.com/docs/android/custom-code) | Register local native code and connect it to JavaScript. |
| [Capacitor Android documentation](https://capacitorjs.com/docs/android) | Select a supported toolchain/runtime and generate/build the native project. |
| [Capacitor Filesystem](https://capacitorjs.com/docs/apis/filesystem) | App storage operations and documented Android URI-read behavior. |
| [Capacitor Preferences](https://capacitorjs.com/docs/apis/preferences) | Small persistent settings. |
| [Capacitor App](https://capacitorjs.com/docs/apis/app) | Lifecycle and Back-button integration. |
| [Capacitor Haptics](https://capacitorjs.com/docs/apis/haptics) | Optional touch feedback. |
| [SmartCompanion native audio player](https://github.com/smartcompanion-app/native-audio-player) | Open-source playback candidate; inspect native source and version requirements. |
| [Capawesome Audio Player](https://capawesome.io/docs/sdks/capacitor/audio-player/) | Commercial playback alternative and its documented native session/playlist API. |
| [Capawesome File Picker](https://capawesome.io/docs/sdks/capacitor/file-picker/) | Image selection, cancellation, URI metadata, and bounded data handling. |
| [Capacitor Community SQLite](https://github.com/capacitor-community/sqlite) | Database API, migrations, compatibility, and native packaging. |
| [Odion MediaStore plugin](https://odion-cloud.github.io/capacitor-mediastore/) | Optional scanning candidate; validate its native behavior and current compatibility. |
| [Capacitor Community Native Audio](https://github.com/capacitor-community/native-audio) | Compare its documented preload/playback scope with this app's service/queue requirements. |

No playback package was adopted during documentation authoring. No commercial license was purchased or requested. The SQLite and picker entries identify candidates, not an installed dependency set.

## Android platform and media

| Source | Why consult it |
| --- | --- |
| [Media3 background playback](https://developer.android.com/media/media3/session/background-playback) | Native service/session lifecycle and external controls. |
| [Create a Media3 playback app](https://developer.android.com/media/implement/playback-app) | Player setup, audio focus, output-loss handling, and session integration. |
| [Media3 supported formats](https://developer.android.com/media/media3/exoplayer/supported-formats) | Distinguish container, decoder, and device format support. |
| [Shared media access](https://developer.android.com/training/data-storage/shared/media) | MediaStore, content access, read permissions, write-consent flows, and source changes. |
| [Storage Access Framework](https://developer.android.com/training/data-storage/shared/documents-files) | User-selected document/folder access and grant/provider limitations. |
| [Foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types) | Current version-specific media-playback service declarations and restrictions. |

The Android documentation describes separating player/session lifetime from the Activity and handling shared-media authority through platform APIs. It does not promise every device, file provider, output, or OEM battery policy behaves identically. The device matrix remains necessary.

## Metadata engine

[Kyant0's Android TagLib wrapper](https://github.com/Kyant0/taglib) is the initial Android tag-engine candidate. Inspect its tests, native code, release metadata, and [underlying TagLib project](https://taglib.org/) before choosing a pinned artifact. Published support for tags and pictures does not settle preservation of every custom frame or failure recovery.

[Jaudiotagger](https://jthink.net/jaudiotagger/index.jsp) is an alternative to investigate if the first candidate fails. Android compatibility and dependencies need their own proof. Do not switch engines without rerunning the same preservation fixture suite.

## Design and feature reference

Use [Material 3](https://m3.material.io/) for design guidance and component behavior. Google's [Material Web roadmap](https://github.com/material-components/material-web/blob/main/docs/roadmap.md) reports maintenance status; do not assume it delivers a full Expressive React kit. Community [M3 Expressive React components](https://m3e.kyralabs.dev/get-started/react/) can be evaluated independently.

[BlackPlayer EX's Play Store listing](https://play.google.com/store/apps/details?id=com.kodarkooperativet.blackplayerex&hl=en) and [developer FAQ](https://kodarkooperativet.github.io/BlackPlayer/Faq.html) informed feature discovery. They do not define this project's interface or guarantee current behavior. Some FAQ entries describe older Android storage behavior and must not substitute for current Android documentation.

## Evidence hierarchy

Prefer the selected version's source/manifests and official platform docs for implementation details. Use a running release build and recorded device scenario for behavioral claims. Treat community posts, package marketing, and an AI's recollection as leads that require verification.

When a claim changes the implementation route, record its source, exact package version, observed result, and decision ID. Keep user-specific files/URIs out of public issue reports and committed evidence.
