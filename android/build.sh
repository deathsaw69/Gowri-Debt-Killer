#!/usr/bin/env bash
# Builds the APK with the Android SDK's own tools. Usage: build.sh <app address> <version number>
set -euo pipefail
cd "$(dirname "$0")"
HOME_URL="$1"; VERSION="$2"; SDK="${ANDROID_HOME:?}"
BT="$SDK/build-tools/$(ls "$SDK/build-tools" | grep -E '^[0-9.]+$' | sort -V | tail -1)"
JAR="$SDK/platforms/$(ls "$SDK/platforms" | grep -E '^android-[0-9]+$' | sort -V | tail -1)/android.jar"
rm -rf out; mkdir -p out/gen out/classes; cp -r res out/res
sed -i "s|HOME_URL|$HOME_URL|" out/res/values/values.xml
"$BT/aapt2" compile --dir out/res -o out/res.zip
"$BT/aapt2" link -o out/base.apk -I "$JAR" --manifest AndroidManifest.xml --java out/gen --min-sdk-version 26 --target-sdk-version 34 --version-code "$VERSION" --version-name "1.$VERSION" out/res.zip
javac -source 8 -target 8 -Xlint:-options -classpath "$JAR" -d out/classes $(find src out/gen -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$JAR" --output out $(find out/classes -name '*.class')
(cd out && zip -qj base.apk classes.dex)
"$BT/zipalign" -f 4 out/base.apk out/aligned.apk
if [ -n "${KEYSTORE_B64:-}" ]; then echo "$KEYSTORE_B64" | base64 -d > out/key.jks; PASS="$KEYSTORE_PASS"
else PASS="$(openssl rand -hex 16)"; keytool -genkeypair -keystore out/key.jks -alias debtkiller -storepass "$PASS" -keypass "$PASS" -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Debt Killer"; fi
PASS="$PASS" "$BT/apksigner" sign --ks out/key.jks --ks-pass env:PASS --out "out/Debt Killer.apk" out/aligned.apk
"$BT/apksigner" verify --verbose "out/Debt Killer.apk"; "$BT/aapt2" dump badging "out/Debt Killer.apk" | head -5
rm -f out/key.jks
