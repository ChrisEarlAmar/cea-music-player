#!/usr/bin/env bash
# Host checks for the pure Kotlin core against the real TagLib writer (Linux/macOS).
# Needs cmake, a C++ compiler, a JDK, and: KOTLINC_JAR, JUNIT_JAR, HAMCREST_JAR.
set -euo pipefail
export LC_ALL=C.UTF-8 # non-ASCII test values are passed to the CLI as arguments
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${OUT:-${TMPDIR:-/tmp}/cea-native}"
MAIN="$ROOT/android/app/src/main"
TEST="$ROOT/android/app/src/test"
mkdir -p "$OUT/cpp" "$OUT/classes"

cmake -S "$MAIN/cpp" -B "$OUT/cpp" -DCMAKE_BUILD_TYPE=Release ${CMAKE_EXTRA:-} >"$OUT/cmake.log"
cmake --build "$OUT/cpp" -j4 >"$OUT/make.log"

KOTLIN_LIB="$(dirname "$KOTLINC_JAR")"
CP="$KOTLIN_LIB/kotlin-stdlib.jar:$JUNIT_JAR:$HAMCREST_JAR"
java -jar "$KOTLINC_JAR" -no-reflect -classpath "$CP" -d "$OUT/classes" \
  "$MAIN/java/dev/cea/musicplayer/core" "$TEST/java/dev/cea/musicplayer/core"
cp -r "$TEST/resources/." "$OUT/classes/"
MP3TAG_CLI="$OUT/cpp/mp3tag_cli" java -cp "$OUT/classes:$CP" org.junit.runner.JUnitCore \
  dev.cea.musicplayer.core.TagPreservationTest \
  dev.cea.musicplayer.core.WriteCoordinatorTest \
  dev.cea.musicplayer.core.QueueModelTest
