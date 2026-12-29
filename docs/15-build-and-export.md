# Windows APK build and export record

## Result

On 2026-12-29 the Android debug APK built successfully, installed on an API 37 x86_64 emulator, and launched the M0 diagnostic screen. Its native bridge returned `cea-native, API 37`.

The application remains the M0 diagnostic prototype. This build does not mean that the full roadmap, native playback matrix, write recovery matrix, or release qualification has passed.

The standard project artifact is `android/app/build/outputs/apk/debug/app-debug.apk`. An exported copy is named `CEA-Music-Player-debug.apk` in the Codex task's `outputs` directory. The file is debug-signed and installable; it is not a production/store release.

## Verified artifact metadata

| Property | Value |
| --- | --- |
| Application ID | `dev.cea.musicplayer` |
| Android version name / code | `1.0` / `1` |
| JavaScript package version | `0.1.0` |
| Minimum SDK | 26 |
| Compile / target SDK | 37 / 37 |
| Included ABIs | `arm64-v8a`, `armeabi-v7a`, `x86_64` |
| APK bytes | 14,557,699 |
| SHA-256 | `c75516feed0424d45dbe89f661ad82597537ee4417a00bcb76c7e2eb08b2b625` |
| Signing verification | APK Signature Scheme v2 verification passed. |
| Native-library ZIP alignment | Passed `zipalign -c -P 16 4`. |

Version name and package version are currently different; neither was changed during export. Recompute metadata and the checksum after any subsequent build.

## Tools used

The system Node executable was 22.16.0, so this run used a checksum-verified portable Node 24.24.0 rather than changing global Node. Java came from Android Studio's bundled JBR 21.0.10, avoiding the unrelated older Java executable on the default PATH.

Gradle used the checked-in 9.8.2 wrapper with AGP 9.4.1. The existing SDK accepted and installed its missing SDK Platform 37.0, NDK 28.2.13676358, and CMake 3.22.1 packages. Build Tools 37.0.0 supplied APK verification commands.

Local portable Node directory used in this session:

```text
C:\Users\chris.amar\Documents\Codex\2026-12-29\you\work\tools\node-v24.24.0-win-x64
```

That directory is a machine-local convenience, not a required repository path. Another checkout can use any compatible Node 24+ installation.

## Build fixes

The CMake script declared a 3.22 minimum but passed `DOWNLOAD_EXTRACT_TIMESTAMP`, which CMake added in 3.24. The fix removes the unsupported keyword and sets CMP0135 only when available. Pinned source URLs and hash checks remain intact. See [CMake CMP0135](https://cmake.org/cmake/help/latest/policy/CMP0135.html).

The unsupported-version test relied on `v22.mp3` having an ID3v2.2 header, but the available file contains an ID3v2.4 header. The test now constructs its short unsupported-version header in a temporary file and asserts the precise rejection reason. Production parsing rules were not weakened, and the fixture files were not modified.

## Commands to reproduce

Run PowerShell in the project root. Set `$nodeDirectory` to the selected compatible Node installation, or omit that PATH addition when global Node already meets requirements.

```powershell
$nodeDirectory = 'C:\path\to\node-v24.24.0-win-x64'
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:Path = "$nodeDirectory;$env:JAVA_HOME\bin;$env:Path"

npm.cmd ci --no-fund --no-audit
npm.cmd run lint
npm.cmd test
npm.cmd run sync

Push-Location android
.\gradlew.bat --console=plain :app:testDebugUnitTest :app:assembleDebug
Pop-Location
```

Stop at any failed command and inspect its output. The session's logs are under the ignored `build-logs/` directory; `android-debug-build-fixed.log` records the successful Gradle run. The existing full verification script also attempts a release build, which was not performed for this export.

## Checks completed

ESLint passed, all 16 JavaScript tests passed, TypeScript passed, the Vite production build passed, and Capacitor sync passed. Gradle discovered 24 JVM cases: 7 passed and 17 skipped because the host CLI tag-writer dependency was unavailable on Windows. The skipped cases are not evidence of Windows writer/recovery correctness.

All three Android native-library variants compiled. APK signing and 16 KB alignment passed. Installation and cold launch succeeded, and the diagnostic page displayed a successful native bridge ping.

## Emulator notes

The first headless run used 2 GiB guest RAM. Android reported low-memory termination of the WebView during the permission/library smoke check; this was not an application exception in the crash buffer. The emulator was restarted with 4 GiB RAM, preserving its user data and installed app. The Gradle daemon was stopped after compilation to free host memory.

The 4 GiB retry exhausted available host RAM (about 0.6 GiB free on a 15.6 GiB host) and displayed a System UI not-responding dialog. Extended runtime checks could not complete reliably. The headless emulator was stopped to return memory to the user. The initial successful app launch/bridge screenshot remains valid evidence of startup only; library permission, playback, and editing were not verified in this session.

Only a copy of the repository's generated test-tone fixture was placed under `/sdcard/Music/CEA-Smoke-Test/`. No personal music was used or modified. Keep physical-device checks and the full acceptance matrix open until they have their own recorded results.

## Installing the exported APK

Transfer `CEA-Music-Player-debug.apk` to an Android device meeting the minimum SDK and open it to install. Android may ask whether the file-opening application can install APKs. Grant audio access inside the app when using Scan music.

Alternatively, install through ADB:

```text
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -W -n dev.cea.musicplayer/.MainActivity
```

Do not uninstall an existing copy if it contains unfinished writes or recovery backups. An update signed by a different key needs a separate data/recovery decision. This export uses ordinary debug signing and does not establish a production signing identity.
