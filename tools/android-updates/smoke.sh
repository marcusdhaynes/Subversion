#!/usr/bin/env bash
set -euo pipefail
id=$(sed -nE "s/^package: name='([^']+)'.*/\1/p" candidate/package.txt)
[[ "$id" == *.updaterproof ]]
adb install candidate/Android.apk
component=$(adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$id" | tail -1 | tr -d '\r')
[[ "$component" == "$id/"* ]]
adb shell am start -W -n "$component" | tee candidate/launch.txt
grep -q 'Status: ok' candidate/launch.txt
sleep 8
adb shell pidof "$id"
adb shell am start -W -n "$id/somniel.updates.UpdateSettings" | tee candidate/settings.txt
grep -q 'Status: ok' candidate/settings.txt
adb shell uiautomator dump /sdcard/somniel-update-test.xml
adb shell cat /sdcard/somniel-update-test.xml | grep -F 'No production update channel is configured'
echo 'PASS: disposable launcher APK installed; update settings open; production feed absent' | tee -a candidate/settings.txt
