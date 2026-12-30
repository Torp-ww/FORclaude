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
grep -E "PENTEST|FATAL EXCEPTION|AndroidRuntime|TestRunner" results/logcat.txt | tail -80
exit $status
