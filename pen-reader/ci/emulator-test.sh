#!/usr/bin/env bash
set -x
cd pen-reader
adb logcat -c
gradle connectedDebugAndroidTest -PonlyAbi=arm64-v8a --no-daemon
status=$?
mkdir -p results
adb logcat -d > results/logcat.txt
find app/build/outputs/connected_android_test_additional_output -type f -exec cp {} results/ \; 2>/dev/null
for f in results/*.txt; do [ "$f" = results/logcat.txt ] || { echo "== $f"; cat "$f"; echo; }; done
grep -E "PENTEST|FATAL EXCEPTION|E AndroidRuntime|TestRunner" results/logcat.txt | tail -60
echo "== crash log"
adb logcat -b crash -d | tail -80
grep -E "F DEBUG|F libc|Fatal signal|lowmemorykiller|has died|ndk_translation|berberis|mediapipe|native :" results/logcat.txt | grep -v TestRunner | tail -60
exit $status
