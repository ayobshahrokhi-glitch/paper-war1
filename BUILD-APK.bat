@echo off
chcp 65001 >nul
echo === جنگ کاغذی (نسخه کامل React + آنلاین) - ساخت فایل APK ===
call npm install --legacy-peer-deps
set VITE_TARGET_PLATFORM=android
call npm run build
if not exist android call npx cap add android
call npx cap sync android
cd android
call gradlew.bat assembleDebug
echo.
echo فایل APK ساخته شد:
echo android\app\build\outputs\apk\debug\app-debug.apk
pause
