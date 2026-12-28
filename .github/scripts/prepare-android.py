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

def _paeth(a, b, c):
    p = a + b - c
    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    return b if pb <= pc else c

def resize_png_pure(src, dst, sz):
    import struct, zlib
    with open(src, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Not a valid PNG")
    pos, idat, w, h, bd, ct = 8, bytearray(), 0, 0, 0, 0
    while pos < len(data):
        ln = struct.unpack(">I", data[pos:pos+4])[0]
        tag = data[pos+4:pos+8]
        chunk = data[pos+8:pos+8+ln]
        pos += 12 + ln
        if tag == b"IHDR":
            w, h, bd, ct, _, _, _ = struct.unpack(">IIBBBBB", chunk)
            if bd != 8 or ct not in (2, 6):
                raise ValueError(f"Unsupported PNG format bd={bd} ct={ct}")
        elif tag == b"IDAT":
            idat.extend(chunk)
        elif tag == b"IEND":
            break
    raw = zlib.decompress(bytes(idat))
    bpp = 4 if ct == 6 else 3
    stride = w * bpp
    rows = []
    idx = 0
    prev = bytearray(stride)
    for _ in range(h):
        ft = raw[idx]; idx += 1
        row = bytearray(raw[idx:idx+stride]); idx += stride
        if ft == 1:
            for i in range(bpp, stride): row[i] = (row[i] + row[i-bpp]) & 0xFF
        elif ft == 2:
            for i in range(stride): row[i] = (row[i] + prev[i]) & 0xFF
        elif ft == 3:
            for i in range(stride):
                a = row[i-bpp] if i >= bpp else 0
                row[i] = (row[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                a = row[i-bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i-bpp] if i >= bpp else 0
                row[i] = (row[i] + _paeth(a, b, c)) & 0xFF
        prev = row
        rows.append(row)
    out = bytearray()
    for y in range(sz):
        sy0 = (y * h) // sz
        sy1 = max(sy0 + 1, ((y + 1) * h) // sz)
        out.append(0)
        for x in range(sz):
            sx0 = (x * w) // sz
            sx1 = max(sx0 + 1, ((x + 1) * w) // sz)
            sr = sg = sb = cnt = 0
            for sy in range(sy0, sy1):
                r = rows[sy]
                for sx in range(sx0, sx1):
                    o = sx * bpp
                    if bpp == 4 and r[o + 3] < 255:
                        a = r[o + 3] / 255.0
                        sr += r[o] * a + 247 * (1 - a)
                        sg += r[o + 1] * a + 248 * (1 - a)
                        sb += r[o + 2] * a + 234 * (1 - a)
                    else:
                        sr += r[o]; sg += r[o + 1]; sb += r[o + 2]
                    cnt += 1
            out.extend((int(sr / cnt), int(sg / cnt), int(sb / cnt)))
    def mk(tag, payload):
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", sz, sz, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + mk(b"IHDR", ihdr) + mk(b"IDAT", zlib.compress(bytes(out), 6)) + mk(b"IEND", b"")
    with open(dst, "wb") as f:
        f.write(png)

def resize_icon(src, dst, sz):
    if shutil.which("convert"):
        try:
            subprocess.check_call(["convert", src, "-resize", f"{sz}x{sz}!", "-background", "#f7f8ea", "-alpha", "remove", "-alpha", "off", dst])
            return "convert"
        except Exception:
            pass
    try:
        from PIL import Image
        im = Image.open(src).convert("RGBA").resize((sz, sz), Image.LANCZOS)
        bg = Image.new("RGBA", (sz, sz), "#f7f8ea")
        bg.paste(im, (0, 0), im)
        bg.convert("RGB").save(dst, "PNG")
        return "pil"
    except Exception:
        pass
    try:
        resize_png_pure(src, dst, sz)
        return "pure-python"
    except Exception:
        shutil.copyfile(src, dst)
        return "copy"

if not src_icon:
    raise SystemExit("ERROR: Source icon not found (expected public/icons/icon-512.png)")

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
used_tool = None
for folder, sz in sizes.items():
    d = os.path.join(res_dir, folder)
    os.makedirs(d, exist_ok=True)
    for name in ["ic_launcher.png", "ic_launcher_round.png"]:
        used_tool = resize_icon(src_icon, os.path.join(d, name), sz)
    fg = fg_sizes[folder]
    resize_icon(mask_icon, os.path.join(d, "ic_launcher_foreground.png"), fg)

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

print(f"SUCCESS: Generated all Android launcher icons from {src_icon} using {used_tool}")
