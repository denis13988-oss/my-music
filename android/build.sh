#!/bin/sh
# Сборка APK без Gradle / Build the APK without Gradle.
# Нужны / Requires: JDK 8+, Android SDK (build-tools 35.0.0, platforms;android-34).
#
#   ANDROID_SDK=/path/to/sdk ./build.sh
#
# Подпись / Signing (optional):
#   MYMUSIC_KEYSTORE=/path/to/release.keystore   keystore file
#   MYMUSIC_KEYSTORE_PASS=...                    keystore + key password
#   MYMUSIC_KEY_ALIAS=key                        key alias (default "key")
# Без них создаётся локальный debug.keystore (в git не попадает). APK с другим ключом
# не встанет поверх уже установленного приложения: сначала удалите старое.
# Without them a local debug.keystore is generated (git-ignored). An APK signed with a
# different key cannot be installed over an existing install: uninstall the old app first.
set -e
cd "$(dirname "$0")"
SDK="${ANDROID_SDK:-/opt/android}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-34/android.jar"

KS="${MYMUSIC_KEYSTORE:-debug.keystore}"
MM_PASS="${MYMUSIC_KEYSTORE_PASS:-android}"
ALIAS="${MYMUSIC_KEY_ALIAS:-key}"
export MM_PASS

rm -rf build && mkdir -p build/classes build/dex assets
cp ../pc/web/index.html assets/index.html

"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml -A assets build/res.zip
javac -nowarn -source 8 -target 8 -cp "$JAR" -d build/classes $(find src -name '*.java')
"$BT/d8" --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q ../base.apk classes.dex)
"$BT/zipalign" -f 4 build/base.apk build/aligned.apk

if [ ! -f "$KS" ]; then
  if [ -n "$MYMUSIC_KEYSTORE" ]; then echo "Keystore not found: $KS" >&2; exit 1; fi
  keytool -genkeypair -keystore "$KS" -storepass "$MM_PASS" -keypass "$MM_PASS" \
    -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=MyMusic debug"
fi
"$BT/apksigner" sign --ks "$KS" --ks-key-alias "$ALIAS" \
  --ks-pass env:MM_PASS --key-pass env:MM_PASS \
  --out build/MyMusic.apk build/aligned.apk
"$BT/apksigner" verify build/MyMusic.apk && echo "OK: build/MyMusic.apk"
