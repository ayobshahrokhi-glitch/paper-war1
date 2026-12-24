@echo off
chcp 65001 >nul
echo === جنگ کاغذی - ساخت فایل APK با Capacitor ===
call npm install
if not exist android call npx cap add android
call npx cap sync android
cd android
call gradlew.bat assembleDebug
echo.
echo فایل APK ساخته شد:
echo android\app\build\outputs\apk\debug\app-debug.apk
pause
