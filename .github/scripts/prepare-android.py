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

src_icon = None
for cand in ["public/icons/icon-512.png", "cafebazaar-icon-512.png", "public/pwa-512x512.png"]:
    if os.path.exists(cand):
        src_icon = cand
        break

mask_icon = "public/icons/maskable-512.png" if os.path.exists("public/icons/maskable-512.png") else src_icon

def ensure_icon_tool():
    if shutil.which("convert"):
        return "convert"
    try:
        import PIL  # noqa: F401
        return "pil"
    except Exception:
        pass
    for extra in [["--break-system-packages"], []]:
        try:
            subprocess.check_call(["python3", "-m", "pip", "install", "--quiet", *extra, "pillow"])
            import PIL  # noqa: F401
            return "pil"
        except Exception:
            continue
    return None

def resize_icon(src, dst, sz, tool, bg_hex=None):
    if tool == "convert":
        cmd = ["convert", src, "-resize", f"{sz}x{sz}!"]
        if bg_hex:
            cmd += ["-background", bg_hex, "-alpha", "remove", "-alpha", "off"]
        cmd.append(dst)
        subprocess.check_call(cmd)
        return
    from PIL import Image
    im = Image.open(src).convert("RGBA")
    im = im.resize((sz, sz), Image.LANCZOS)
    if bg_hex:
        bg = Image.new("RGBA", (sz, sz), bg_hex)
        bg.paste(im, (0, 0), im)
        bg.convert("RGB").save(dst, "PNG")
    else:
        im.save(dst, "PNG")

if not src_icon:
    raise SystemExit("ERROR: Source icon not found (expected public/icons/icon-512.png)")

icon_tool = ensure_icon_tool()
if not icon_tool:
    raise SystemExit("ERROR: Neither ImageMagick (convert) nor Pillow (PIL) is available to generate Android icons!")

res_dir = "android/app/src/main/res"

if os.path.isdir(res_dir):
    for entry in os.listdir(res_dir):
        if entry.startswith("drawable"):
            ddir = os.path.join(res_dir, entry)
            if os.path.isdir(ddir):
                for fname in os.listdir(ddir):
                    if fname.startswith("ic_launcher_"):
                        os.remove(os.path.join(ddir, fname))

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
        resize_icon(src_icon, os.path.join(d, name), sz, icon_tool, "#f7f8ea")
    fg = fg_sizes[folder]
    resize_icon(mask_icon, os.path.join(d, "ic_launcher_foreground.png"), fg, icon_tool, "#f7f8ea")

vals_dir = os.path.join(res_dir, "values")
os.makedirs(vals_dir, exist_ok=True)
with open(os.path.join(vals_dir, "ic_launcher_background.xml"), "w", encoding="utf-8") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#f7f8ea</color>\n</resources>\n')

anydpi_dir = os.path.join(res_dir, "mipmap-anydpi-v26")
os.makedirs(anydpi_dir, exist_ok=True)
adaptive_xml = (
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '    <background android:drawable="@color/ic_launcher_background"/>\n'
    '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
    '</adaptive-icon>\n'
)
for fname in ["ic_launcher.xml", "ic_launcher_round.xml"]:
    with open(os.path.join(anydpi_dir, fname), "w", encoding="utf-8") as f:
        f.write(adaptive_xml)

print(f"SUCCESS: Generated all Android launcher icons from {src_icon} using {icon_tool}")
