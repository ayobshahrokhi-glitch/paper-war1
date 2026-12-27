import os
import re
import shutil
import subprocess

manifest_path = "android/app/src/main/AndroidManifest.xml"
if os.path.exists(manifest_path):
    with open(manifest_path, "r", encoding="utf-8") as f:
        xml = f.read()
    for perm in [
        "android.permission.INTERNET",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
    ]:
        if perm not in xml:
            xml = xml.replace(
                "<application",
                f'    <uses-permission android:name="{perm}" />\n    <application',
                1,
            )
    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write(xml)

vars_gradle = "android/variables.gradle"
if os.path.exists(vars_gradle):
    with open(vars_gradle, "r", encoding="utf-8") as f:
        txt = f.read()
    txt = re.sub(r"targetSdkVersion\s*=\s*\d+", "targetSdkVersion = 35", txt)
    txt = re.sub(r"compileSdkVersion\s*=\s*\d+", "compileSdkVersion = 35", txt)
    with open(vars_gradle, "w", encoding="utf-8") as f:
        f.write(txt)

build_gradle = "android/app/build.gradle"
if os.path.exists(build_gradle):
    with open(build_gradle, "r", encoding="utf-8") as f:
        bg = f.read()
    ver_code = os.getenv("APP_VERSION_CODE", "").strip()
    ver_name = os.getenv("APP_VERSION_NAME", "").strip()
    if ver_code.isdigit():
        bg = re.sub(r"versionCode\s+\d+", f"versionCode {ver_code}", bg)
    if ver_name:
        bg = re.sub(r'versionName\s+"[^"]*"', f'versionName "{ver_name}"', bg)
    if "signingConfigs" not in bg:
        signing_block = """
    signingConfigs {
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath && new File(ksPath).exists()) {
                storeFile file(ksPath)
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASSWORD")
                v1SigningEnabled true
                v2SigningEnabled true
            }
        }
    }
"""
        bg = bg.replace("buildTypes {", signing_block + "\n    buildTypes {", 1)
        bg = bg.replace(
            "minifyEnabled false",
            "minifyEnabled false\n            if (System.getenv('ANDROID_KEYSTORE_PATH')) { signingConfig signingConfigs.release }",
            1,
        )
    with open(build_gradle, "w", encoding="utf-8") as f:
        f.write(bg)

src_icon = "public/icons/icon-512.png"
if os.path.exists(src_icon) and shutil.which("convert"):
    res_dir = "android/app/src/main/res"
    sizes = {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }
    fg_sizes = {
        "mipmap-mdpi": 108,
        "mipmap-hdpi": 162,
        "mipmap-xhdpi": 216,
        "mipmap-xxhdpi": 324,
        "mipmap-xxxhdpi": 432,
    }
    for folder, sz in sizes.items():
        d = os.path.join(res_dir, folder)
        os.makedirs(d, exist_ok=True)
        for name in ["ic_launcher.png", "ic_launcher_round.png"]:
            subprocess.check_call(["convert", src_icon, "-resize", f"{sz}x{sz}", os.path.join(d, name)])
        fg = fg_sizes[folder]
        subprocess.check_call([
            "convert", src_icon, "-resize", f"{int(fg * 0.72)}x{int(fg * 0.72)}",
            "-background", "#f7f8ea", "-gravity", "center", "-extent", f"{fg}x{fg}",
            os.path.join(d, "ic_launcher_foreground.png"),
        ])
