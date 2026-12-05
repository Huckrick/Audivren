"""Create an event from a Sound UUID, then add it to a Bank in one Studio edit."""
import argparse
import json
import os
import re
import urllib.request
from uuid import uuid4

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sound_uuid")
parser.add_argument("bank_uuid")
parser.add_argument("--event-name", default="aapi.example.play")
args = parser.parse_args()
endpoint = os.environ["AUDIVREN_AAPI_URL"].rstrip("/")
token = os.environ["AUDIVREN_AAPI_TOKEN"]
if not re.fullmatch(r"http://127\.0\.0\.1:\d{1,5}/aapi/v1", endpoint) or not re.fullmatch(r"[a-f0-9]{64}", token):
    parser.error("Use the endpoint and token displayed in Studio.")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


client = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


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
