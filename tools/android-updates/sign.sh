#!/usr/bin/env bash
set -euo pipefail
umask 077
scratch="$(mktemp -d "${RUNNER_TEMP}/android-signer.XXXXXX")"
cleanup(){ rm -rf "$scratch" "$RUNNER_TEMP/test-signing.p12"; }
trap cleanup EXIT
if [[ "$PHASE" == proof ]]; then
 key="$RUNNER_TEMP/test-signing.p12"
 export SIGNING_STORE_PASSWORD=disposable-test-only SIGNING_KEY_PASSWORD=disposable-test-only
 KEY_ALIAS=updater-test
else
 [[ "$GITHUB_REF" == refs/heads/main && -n "$KEYSTORE_B64" && -n "$SIGNING_STORE_PASSWORD" && -n "$SIGNING_KEY_PASSWORD" && -n "$KEY_ALIAS" ]]
 key="$scratch/android-distribution.p12"
 printf '%s' "$KEYSTORE_B64" | base64 --decode > "$key"
 unset KEYSTORE_B64
fi
mapfile -t builds < <(find src-tauri/gen/android/app/build/outputs/apk -name '*unsigned.apk' -type f)
[[ "${#builds[@]}" == 1 ]]
tools="$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)"
mkdir -p candidate
"$tools/zipalign" -p -f 4 "${builds[0]}" "$scratch/aligned.apk"
"$tools/apksigner" sign --ks "$key" --ks-key-alias "$KEY_ALIAS" --ks-pass env:SIGNING_STORE_PASSWORD --key-pass env:SIGNING_KEY_PASSWORD --out candidate/Android.apk "$scratch/aligned.apk"
"$tools/apksigner" verify --print-certs candidate/Android.apk > candidate/certificate.txt
found="$(sed -nE '/SHA-256 digest:/s/.*digest: ([0-9a-f]{64})$/\1/p' candidate/certificate.txt | sort -u)"
test "$found" = "$APP_CERT_SHA256"
"$tools/aapt" dump badging candidate/Android.apk > candidate/package.txt
id="$(python3 -c 'import json; print(json.load(open("src-tauri/tauri.conf.json"))["identifier"])')"
grep -F "package: name='$id' versionCode='$VERSION_CODE'" candidate/package.txt
grep -E "^targetSdkVersion:'(3[5-9]|[4-9][0-9])'$" candidate/package.txt
for abi in arm64-v8a x86_64; do grep -E "^native-code:.*'$abi'" candidate/package.txt; done
if grep -q '^application-debuggable' candidate/package.txt; then echo 'Unexpected debuggable APK';exit 1;fi
grep -F 'android.permission.REQUEST_INSTALL_PACKAGES' candidate/package.txt
grep -F 'android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION' candidate/package.txt
(cd candidate && sha256sum Android.apk > SHA256SUMS.txt)
printf 'Build mode: %s\nSource commit: %s\nNo publication performed.\n' "$PHASE" "$GITHUB_SHA" > candidate/README.txt
if [[ "$PHASE" == production ]]; then
 python3 - "$id" <<'PY'
import hashlib,json,os,pathlib,sys
p=pathlib.Path("candidate/Android.apk")
v=int(os.environ["VERSION_CODE"])
base=f"https://github.com/{os.environ['GITHUB_REPOSITORY']}/releases/download"
data=dict(schema=1,packageName=sys.argv[1],versionCode=v,apkUrl=f"{base}/android-v{v}/Android.apk",sha256=hashlib.file_digest(p.open("rb"),"sha256").hexdigest(),signerSha256=os.environ["APP_CERT_SHA256"])
pathlib.Path("candidate/android-update.json").write_text(json.dumps(data,separators=(",",":"))+"\n")
PY
fi
