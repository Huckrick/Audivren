"""Create an event from a Sound UUID, then add it to a Bank in one Studio edit."""
import argparse
from hashlib import sha256
import json
import os
import re
import stat
import sys
import urllib.error
import urllib.request
from pathlib import Path
from uuid import uuid4

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sound_uuid")
parser.add_argument("bank_uuid")
parser.add_argument("--event-name", default="aapi.example.play")
args = parser.parse_args()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def valid_connection(address, secret):
    port = re.fullmatch(r"http://127\.0\.0\.1:(\d{1,5})/aapi/v1", address)
    return port and 1024 <= int(port[1]) <= 65535 and re.fullmatch(r"[a-f0-9]{64}", secret)


def private(metadata):
    return os.name != "posix" or (metadata.st_uid == os.getuid() and metadata.st_mode & 0o077 == 0)


def local_grant():
    if sys.platform == "darwin":
        data = Path.home() / "Library" / "Application Support"
    elif os.name == "nt":
        data = Path(os.environ["LOCALAPPDATA"])
    else:
        data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    registry = Path(os.environ.get("AUDIVREN_AAPI_REGISTRY") or data / "com.astresonic.audivren.studio" / "aapi")
    entries = []
    try:
        folder = registry.lstat()
        if stat.S_ISDIR(folder.st_mode) and private(folder):
            for file in registry.glob("*.json"):
                entry = file.lstat()
                if stat.S_ISREG(entry.st_mode) and entry.st_size <= 1024 and private(entry):
                    entries.append((entry.st_mtime_ns, file))
    except OSError:
        pass
    for _, file in sorted(entries, reverse=True)[:32]:
        try:
            document = json.loads(file.read_bytes())
            address, credential = document["endpoint"], document["registrationToken"]
            session = document["sessionId"]
            if document["version"] != 1 or file.stem != session or not valid_connection(address, credential):
                continue
        except (OSError, TypeError, ValueError, KeyError):
            continue
        client_id = sha256(("audivren-python-example:" + credential).encode()).hexdigest()[:32]
        request = urllib.request.Request(address + "/connect", headers={
            "Authorization": "Bearer " + credential,
            "Content-Type": "application/json",
        }, data=json.dumps({"sessionId": session, "clientId": client_id,
                            "label": "Python authoring example", "write": True}).encode())
        try:
            with client.open(request, timeout=2) as response:
                receipt = json.load(response)
        except urllib.error.HTTPError as error:
            if error.code in (401, 404):
                continue
            raise SystemExit(json.load(error).get("error", {}).get("code", "AAPI_CONNECTION_FAILED")) from None
        except OSError:
            continue
        if receipt["write"]:
            return address, receipt["token"]
        raise SystemExit("Studio granted read-only access. Enable automatic edits in Automation & AAPI.")
    raise SystemExit("Open desktop Audivren Studio and enable AAPI.")


endpoint = os.environ.get("AUDIVREN_AAPI_URL", "").rstrip("/")
token = os.environ.get("AUDIVREN_AAPI_TOKEN", "")
if not (endpoint or token):
    endpoint, token = local_grant()
elif not valid_connection(endpoint, token):
    parser.error("Supply both the endpoint and token displayed in Studio.")


def call(method, **params):
    request_id = str(uuid4())
    request = urllib.request.Request(endpoint + "/rpc", headers={
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json",
    }, data=json.dumps({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params}).encode())
    with client.open(request, timeout=35) as response:
        reply = json.load(response)
    if reply["id"] != request_id or "error" in reply:
        raise SystemExit(json.dumps(reply))
    return reply["result"]


project = call("project.get")
sound = call("object.get", kind="sounds", uuid=args.sound_uuid)["object"]
event_id = str(uuid4())
result = call("edit.apply", sessionId=project["sessionId"], revision=project["revision"],
              operationId=str(uuid4()), label="Create an event from a script", operations=[
                  {"type": "event.create", "uuid": event_id, "uniqueName": args.event_name, "busId": sound["busId"],
                   "actions": [{"op": "play", "soundId": args.sound_uuid}]},
                  {"type": "bank.update", "uuid": args.bank_uuid, "addEvents": [event_id]},
              ])
print(json.dumps(result, indent=2))
