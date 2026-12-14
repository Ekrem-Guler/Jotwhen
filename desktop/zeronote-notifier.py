#!/usr/bin/env python3
"""
ZeroNote Native Desktop Reminder Notifier (systemd --user daemon)
Polls /api/reminders/due every 15 seconds and triggers native Ubuntu notifications
via notify-send even when no browser is open.
"""

import json
import os
import subprocess
import time
import urllib.request

SERVER_URL = os.environ.get("ZERONOTE_URL", "http://127.0.0.1:3000").rstrip("/")
APP_PASSWORD = os.environ.get("ZERONOTE_PASSWORD", "").strip()
POLL_INTERVAL_SECONDS = 15


def send_desktop_notification(title: str, body: str):
    subprocess.run(
        [
            "notify-send",
            "-a",
            "ZeroNote",
            "-u",
            "normal",
            "-i",
            "appointment-soon",
            f"ZeroNote Reminder: {title}",
            body,
        ],
        check=False,
    )


def check_due_reminders():
    headers = {}
    if APP_PASSWORD:
        headers["x-zeronote-password"] = APP_PASSWORD
    req = urllib.request.Request(
        f"{SERVER_URL}/api/reminders/due", headers=headers, method="GET"
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    for note in data.get("reminders") or []:
        title = (note.get("title") or note.get("rawText") or "Reminder").strip()
        summary = (note.get("summary") or note.get("rawText") or "").replace("**", "")
        send_desktop_notification(title[:90], summary[:200])


def main():
    while True:
        try:
            check_due_reminders()
        except Exception:
            pass
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()
