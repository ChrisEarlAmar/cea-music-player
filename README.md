# CEA Music Player

Offline Android music player (React, TypeScript, Tailwind CSS, Capacitor) with MP3 tag and cover editing.
Current stage: **M0 debug APK built and launch-tested on an Android emulator.** This is the diagnostic prototype; the complete MVP and runtime acceptance checks remain unfinished. See [docs/13-status-and-handoff.md](docs/13-status-and-handoff.md) and [APK build/export notes](docs/15-build-and-export.md).

## Requirements

- Node 24 or newer
- A current Android Studio with SDK platform 37. Gradle also needs the NDK and CMake
  (SDK Manager → SDK Tools) to build the tag writer.
- Internet access for the first build (Gradle, Google Maven, TagLib and utfcpp sources)

## Commands

On Windows, double-click **`build-apk.bat`** in this project directory. It installs locked dependencies, runs checks, builds the current web/Android app, verifies the APK, and saves it to **`outputs/CEA-Music-Player-debug.apk`**. A successful build replaces that file and opens the folder; a failure preserves the previous APK. The same folder contains `build.log`, `build-status.txt`, and a checksum.

The batch file uses Node 24+ when available, otherwise it downloads a checksum-verified portable Node into the ignored `.build-tools/` folder. It detects Android Studio's Java runtime and the Android SDK without changing system settings. Android Studio/SDK must already be installed; the first build needs internet access.

For an unattended build without opening Explorer or waiting for Enter:

```bat
build-apk.bat -NoPause -NoOpen
```

Optional: pass `-NodeDirectory "C:\path\to\node"` to select a compatible Node installation explicitly.

```
npm ci
npm test                 # TypeScript logic and SQLite repositories
npm run sync             # typecheck, web build, copy into android/
npm run android:verify   # Windows: everything above plus Gradle tests and APKs, logged to build-logs/
```

To run on a phone or emulator: `npm run sync`, open `android/` in Android Studio, press Run.

Kotlin core and native writer checks (Linux/macOS, needs cmake and a JDK): `scripts/test-native.sh`.
Test fixtures are generated tones; rebuild them with `python scripts/make_fixtures.py`.

## Third-party native code

TagLib 2.3.2 (LGPL-2.1 / MPL-1.1) and utfcpp (BSL-1.0) are downloaded at build time, pinned by SHA-256.
