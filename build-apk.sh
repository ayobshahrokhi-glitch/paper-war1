#!/usr/bin/env bash
set -e
echo "=== جنگ کاغذی - ساخت APK ==="
npm install --legacy-peer-deps
VITE_TARGET_PLATFORM=android npm run build
if [ ! -d "android" ]; then
  npx cap add android
fi
npx cap sync android
python3 .github/scripts/prepare-android.py || true
cd android
chmod +x gradlew
./gradlew assembleDebug
echo "APK ساخته شد: android/app/build/outputs/apk/debug/app-debug.apk"
