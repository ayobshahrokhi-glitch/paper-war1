#!/usr/bin/env bash
set -e
echo "=== جنگ کاغذی (نسخه کامل React + آنلاین) - ساخت فایل APK ==="
npm install
VITE_TARGET_PLATFORM=android npm run build
if [ ! -d "android" ]; then
  npx cap add android
fi
npx cap sync android
MANIFEST="android/app/src/main/AndroidManifest.xml"
if [ -f "$MANIFEST" ] && ! grep -q "android.permission.RECORD_AUDIO" "$MANIFEST"; then
  sed -i 's|</manifest>|    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n</manifest>|' "$MANIFEST"
fi
if command -v convert >/dev/null 2>&1; then
  SRC="public/icons/icon-512.png"
  RES="android/app/src/main/res"
  BG="#f7f8ea"
  for entry in "mdpi:48:108:80" "hdpi:72:162:120" "xhdpi:96:216:160" "xxhdpi:144:324:240" "xxxhdpi:192:432:320"; do
    IFS=":" read -r d sz fg inner <<< "$entry"
    mkdir -p "$RES/mipmap-$d"
    convert "$SRC" -resize "${sz}x${sz}" "$RES/mipmap-$d/ic_launcher.png"
    convert "$SRC" -resize "${sz}x${sz}" "$RES/mipmap-$d/ic_launcher_round.png"
    convert "$SRC" -resize "${inner}x${inner}" -gravity center -background "$BG" -extent "${fg}x${fg}" "$RES/mipmap-$d/ic_launcher_foreground.png"
  done
  mkdir -p "$RES/values"
  printf '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">%s</color>\n</resources>\n' "$BG" > "$RES/values/ic_launcher_background.xml"
fi
cd android
chmod +x gradlew
./gradlew assembleDebug
echo ""
echo "فایل APK ساخته شد:"
echo "android/app/build/outputs/apk/debug/app-debug.apk"
