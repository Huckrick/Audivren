"""Create a local macOS application bundle from a locked release build."""
import json
import os
import platform
import plistlib
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if platform.system() != "Darwin":
    raise SystemExit("This local bundle target requires macOS.")
node = shutil.which("node") or root / ".tools/node/bin/node"
def run(*args):
    subprocess.run(args, cwd=root, check=True)

def validate_finder_icon(icon):
    data = icon.read_bytes()
    if len(data) < 8 or struct.unpack_from(">4sI", data) != (b"icns", len(data)):
        raise SystemExit("Invalid macOS icon header")
    entries = {}
    offset = 8
    while offset + 8 <= len(data):
        kind, length = struct.unpack_from(">4sI", data, offset)
        if length <= 8 or offset + length > len(data):
            raise SystemExit("Invalid macOS icon entry length")
        entries[kind] = length - 8
        offset += length
    if offset != len(data):
        raise SystemExit("Incomplete macOS icon entry")
    if any(kind in entries for kind in (b"ic04", b"ic05", b"icp4", b"icp5")):
        raise SystemExit("Conflicting small macOS icon entries can render incorrectly in Finder")
    for size, pixels, mask in [(16, b"is32", b"s8mk"), (32, b"il32", b"l8mk")]:
        if pixels not in entries or entries.get(mask) != size * size:
            raise SystemExit(f"Missing legacy RGB and alpha mask for Finder's {size}px 1x icon")

tauri = root / "apps/studio-tauri"
source_icon = tauri / "icons/icon.icns"
validate_finder_icon(source_icon)
run(node, "scripts/build-studio.mjs", "--release")
run(node, "scripts/rust.mjs", "build", "--release", "--locked", "--offline",
    "-p", "audivren-studio-app", "--features", "custom-protocol")
config = json.loads((tauri / "tauri.conf.json").read_text())
resources = json.loads((tauri / "tauri.bundle.conf.json").read_text())["bundle"]["resources"]
out = Path(os.environ.get("AUDIVREN_PACKAGE_DIR", root / ".tools" / "packages")).resolve()
out.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=out) as staging:
    app = Path(staging) / "Audivren Studio.app"
    contents = app / "Contents"
    executable_dir = contents / "MacOS"
    executable_dir.mkdir(parents=True)
    shutil.copy2(root / "target/release/audivren-studio-app", executable_dir)
    for source, dest in resources.items():
        src = tauri / source
        target = contents / "Resources" / dest
        target.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, target)
        else:
            shutil.copy2(src, target)
    icon = contents / "Resources" / "AudivrenApp.icns"
    shutil.copy2(source_icon, icon)
    decoded_icon = Path(staging) / "AudivrenStudio.iconset"
    run("iconutil", "-c", "iconset", "-o", decoded_icon, icon)
    for size in (16, 32, 128, 256, 512):
        for scale in ("", "@2x"):
            if not (decoded_icon / f"icon_{size}x{size}{scale}.png").is_file():
                raise SystemExit(f"Missing {size}px{scale} macOS icon representation")
    info = {"CFBundleIdentifier": config["identifier"], "CFBundleName": config["productName"],
            "CFBundleDisplayName": config["productName"], "CFBundleInfoDictionaryVersion": "6.0",
            "CFBundleExecutable": "audivren-studio-app", "CFBundleIconFile": icon.stem,
            "CFBundlePackageType": "APPL", "CFBundleShortVersionString": config["version"],
            "CFBundleVersion": config["version"], "NSHighResolutionCapable": True}
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    run("codesign", "--force", "--sign", "-", app)
    run("codesign", "--verify", "--deep", "--strict", app)
    zip_path = Path(staging) / f"Audivren-Studio-v{config['version']}-macOS-{platform.machine()}.zip"
    run("ditto", "-c", "-k", "--keepParent", app, zip_path)
    zip_path.replace(out / zip_path.name)
    print(out / zip_path.name)
