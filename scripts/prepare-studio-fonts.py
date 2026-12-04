"""Cache the original MiSans WOFF2 entries used in Audivren Studio."""
import argparse
import hashlib
import json
import sys
import tempfile
from http.client import HTTPException
from pathlib import Path
from urllib.request import Request, urlopen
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


def fetch_archive(family, destination, url, headers):
    remaining = family["bytes"]
    request = Request(url, headers=headers)
    with urlopen(request, timeout=30) as response, destination.open("wb") as output:
        if response.status != 200:
            raise ValueError(f"Official download returned HTTP {response.status}")
        for block in iter(lambda: response.read(1024 * 1024), b""):
            remaining -= len(block)
            if remaining < 0:
                raise ValueError(f"Archive exceeds the locked size: {family['name']}")
            output.write(block)
    if remaining:
        received = family["bytes"] - remaining
        raise ValueError(f"Received {received} of {family['bytes']} expected archive bytes")
    if not verified(destination, family):
        raise ValueError("Archive SHA-256 differs from the font lock")


def download(family, destination):
    url = family["url"]
    cache_headers = {"Cache-Control": "no-cache"}
    attempts = (
        (url, {}),
        (url, cache_headers),
        (f"{url}?sha256={family['sha256']}", cache_headers),
    )
    for index, (attempt_url, headers) in enumerate(attempts, start=1):
        try:
            fetch_archive(family, destination, attempt_url, headers)
            return
        except (OSError, HTTPException, ValueError) as error:
            print(f"{destination.name} download {index}/{len(attempts)}: {error}", file=sys.stderr, flush=True)
            if index == len(attempts):
                raise ValueError(f"Could not download the locked Xiaomi archive: {destination.name}") from error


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
            elif not verified(archive, family):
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
