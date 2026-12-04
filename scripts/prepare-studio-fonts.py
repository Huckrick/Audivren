"""Cache the original MiSans WOFF2 entries used in Audivren Studio."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "apps/studio-ui/fonts/sources.json"
CACHE = ROOT / ".tools/studio-fonts"


def verified(path, record):
    if not path.is_file() or path.stat().st_size != record["bytes"]:
        return False
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == record["sha256"]


def download(family, destination):
    remaining = family["bytes"]
    with urlopen(family["url"], timeout=30) as response, destination.open("wb") as output:
        for block in iter(lambda: response.read(1024 * 1024), b""):
            remaining -= len(block)
            if remaining < 0:
                raise ValueError(f"Archive exceeds the locked size: {family['name']}")
            output.write(block)


def prepare(archives):
    CACHE.mkdir(parents=True, exist_ok=True)
    for family in json.loads(SOURCE.read_text(encoding="utf-8"))["families"]:
        if all(verified(CACHE / font["file"], font) for font in family["files"]):
            continue
        name = family["url"].rsplit("/", 1)[-1]
        with tempfile.TemporaryDirectory(dir=CACHE) as temporary:
            staging = Path(temporary)
            archive = archives / name if archives else staging / name
            if not archives:
                print(f"Downloading official MiSans archive: {name}", flush=True)
                download(family, archive)
            if not verified(archive, family):
                raise ValueError(f"Archive differs from the Studio font lock: {name}")
            with ZipFile(archive) as package:
                for font in family["files"]:
                    if package.getinfo(font["member"]).file_size != font["bytes"]:
                        raise ValueError(f"Unexpected font size: {font['member']}")
                    output = staging / font["file"]
                    output.write_bytes(package.read(font["member"]))
                    if not verified(output, font):
                        raise ValueError(f"Font differs from the Studio font lock: {font['file']}")
                    output.replace(CACHE / font["file"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archives", type=Path, help="Directory containing three official MiSans ZIP archives")
    prepare(parser.parse_args().archives)
