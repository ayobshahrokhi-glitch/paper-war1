#!/usr/bin/env bash
set -e
echo "=== جنگ کاغذی - ساخت فایل APK با Capacitor ==="
npm install
if [ ! -d "android" ]; then
  npx cap add android
fi
npx cap sync android
cd android
chmod +x gradlew
./gradlew assembleDebug
echo ""
echo "فایل APK ساخته شد:"
echo "android/app/build/outputs/apk/debug/app-debug.apk"
