"""Create a local macOS application bundle from a locked release build."""
import json
import os
import platform
import plistlib
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
if platform.system() != "Darwin":
    raise SystemExit("This local bundle target requires macOS.")
node = shutil.which("node") or root / ".tools/node/bin/node"
def run(*args):
    subprocess.run(args, cwd=root, check=True)

run(node, "scripts/build-studio.mjs", "--release")
run(node, "scripts/rust.mjs", "build", "--release", "--locked", "--offline",
    "-p", "audivren-studio-app", "--features", "custom-protocol")
tauri = root / "apps/studio-tauri"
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
    icon = contents / "Resources" / "AudivrenStudio.icns"
    shutil.copy2(tauri / "icons/icon.icns", icon)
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
