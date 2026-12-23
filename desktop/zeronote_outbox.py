"""Per-server capture queue. Authentication headers are supplied at replay time."""
import hashlib
import json
import os
from pathlib import Path
import urllib.error
import urllib.request

# The server understood these captures and refused them; resending cannot help.
REFUSED = (400, 409, 413, 422)


def directory(server):
    name = hashlib.sha256(server.encode()).hexdigest()[:24]
    return Path.home() / ".local" / "share" / "zeronote" / "outbox" / name


def enqueue(server, payload):
    folder = directory(server)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    dest = folder / f"{payload['capturedAt']}-{payload['id']}.json"
    temp = dest.with_suffix(".tmp")
    with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as f:
        json.dump(payload, f)
        f.flush()
        os.fsync(f.fileno())
    temp.replace(dest)


def sync(server, password):
    """Send the oldest capture. Returns its new path if the server refused it."""
    headers = {"Content-Type": "application/json"}
    if password:
        headers["x-zeronote-password"] = password
    # Leave capacity for interactive capture and avoid delaying reminder polling.
    for path in sorted(directory(server).glob("*.json"))[:1]:
        body = path.read_bytes()
        request = urllib.request.Request(server + "/api/notes", data=body, headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                if json.load(response)["note"]["id"] == json.loads(body)["id"]:
                    path.unlink()
        except urllib.error.HTTPError as error:
            if error.code not in REFUSED:
                raise
            # Keep the text on disk, but let the captures behind it through.
            return path.replace(path.with_suffix(".rejected"))
    return None
