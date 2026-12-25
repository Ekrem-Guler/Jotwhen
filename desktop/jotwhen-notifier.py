#!/usr/bin/env python3
"""
Jotwhen Native Desktop Reminder Notifier (systemd --user daemon)
Polls /api/reminders/due every 15 seconds and triggers native Ubuntu notifications
via notify-send even when no browser is open.
"""

import json
import os
import subprocess
import time
from datetime import datetime, timedelta
import threading
from html import escape
from gi.repository import Gio, GLib
import sys
from pathlib import Path
import urllib.request

SERVER_URL = os.environ.get("JOTWHEN_URL", "http://127.0.0.1:3000").rstrip("/")
APP_PASSWORD = os.environ.get("JOTWHEN_PASSWORD", "").strip()
POLL_INTERVAL_SECONDS = 15
ICON = str(Path(__file__).resolve().parents[1] / "public" / "icon-192.png")


BUS = "org.freedesktop.Notifications"
PATH = "/org/freedesktop/Notifications"
connection = None
actions = {}


def notification_action(key, action):
    payload = {"id": key[0], "remindAt": key[1]}
    if action == "tomorrow":
        tomorrow = (datetime.now() + timedelta(days=1)).replace(hour=9, minute=0, second=0, microsecond=0)
        payload.update(snooze="tomorrow", tomorrow=int(tomorrow.timestamp()*1000))
    elif action != "complete":
        payload["snooze"] = int(action)
    headers = {"Content-Type": "application/json"}
    if APP_PASSWORD:
        headers["x-jotwhen-password"] = APP_PASSWORD
    req = urllib.request.Request(
        f"{SERVER_URL}/api/tasks", headers=headers,
        data=json.dumps(payload).encode(),
    )
    try:
        with urllib.request.urlopen(req, timeout=5):
            pass
    except OSError:
        subprocess.run(["notify-send", "Jotwhen", "Could not update reminder. Check the next scheduled time."], check=False)


def on_signal(_bus, _sender, _path, _interface, name, params, _data):
    notification_id, value = params.unpack()
    key = actions.pop(notification_id, None)
    if key and name == "ActionInvoked" and value in ("complete", "10", "60", "tomorrow"):
        threading.Thread(target=notification_action, args=(key, value), daemon=True).start()


def enable_actions():
    global connection
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        for name in ("ActionInvoked", "NotificationClosed"):
            bus.signal_subscribe(BUS, BUS, name, PATH, None, Gio.DBusSignalFlags.NONE, on_signal, None)
        connection = bus
    except GLib.Error:
        pass


def send_desktop_notification(title: str, body: str, key):
    if connection:
        try:
            result = connection.call_sync(
                BUS, PATH, BUS, "Notify",
                GLib.Variant("(susssasa{sv}i)", (
                    "Jotwhen", 0, ICON, title, escape(body),
                    ["complete", "Complete", "10", "+10 min", "60", "+1 hour", "tomorrow", "Tomorrow 09:00"], {}, -1,
                )), GLib.VariantType.new("(u)"), Gio.DBusCallFlags.NONE, 5000, None,
            )
            actions[result.unpack()[0]] = key
            return
        except GLib.Error:
            pass

    subprocess.run(
        [
            "notify-send",
            "-a",
            "Jotwhen",
            "-u",
            "normal",
            "-i",
            ICON,
            f"Jotwhen Reminder: {title}",
            body,
        ],
        check=True, timeout=6,
    )


pending_ack = set()


def check_due_reminders():
    headers = {}
    if APP_PASSWORD:
        headers["x-jotwhen-password"] = APP_PASSWORD
    req = urllib.request.Request(
        f"{SERVER_URL}/api/reminders/due", headers=headers, method="GET"
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    due = data.get("reminders") or []
    pending_ack.intersection_update((n["id"], n["remindAt"]) for n in due)
    wave = False
    for note in due:
        title = (note.get("title") or note.get("rawText") or "Reminder").strip()
        summary = (note.get("summary") or note.get("rawText") or "").replace("**", "")
        repeat = note.get("metadata", {}).get("repeat")
        if repeat:
            summary = repeat["label"] + " · " + summary
        key = (note["id"], note["remindAt"])
        try:
            if key not in pending_ack:
                send_desktop_notification(title[:90], summary[:200], key)
                pending_ack.add(key)
                wave = True
            ack = urllib.request.Request(
                req.full_url, headers={**headers, "Content-Type": "application/json"},
                data=json.dumps({"id": key[0], "remindAt": key[1]}).encode(), method="POST",
            )
            with urllib.request.urlopen(ack, timeout=5):
                pending_ack.discard(key)
        except (OSError, subprocess.SubprocessError) as exc:
            print("Reminder delivery pending:", type(exc).__name__, file=sys.stderr)
    if wave and os.getenv("JOTWHEN_WAVE", "1") != "0":
        subprocess.Popen([sys.executable, str(Path(__file__).with_name("jotwhen-wave.py"))])


def report_rejected(path):
    text = json.loads(path.read_text()).get("text", "")
    subprocess.run(
        ["notify-send", "-a", "Jotwhen", "-u", "critical", "-i", "dialog-warning", "--",
         "Jotwhen — Offline note was not accepted", f"{escape(text[:200])}\n\nKept in {escape(str(path))}"],
        check=True, timeout=6,
    )


def poll():
    from jotwhen_outbox import sync
    parent = os.environ.get("JOTWHEN_PARENT")
    while True:
        # Started by the jotwhen command: never outlive it, or reminders appear twice.
        if parent and os.getppid() != int(parent):
            os._exit(0)
        try:
            check_due_reminders()
            rejected = sync(SERVER_URL, APP_PASSWORD)
            if rejected:
                report_rejected(rejected)
        except Exception as exc:
            print("Reminder poll failed:", type(exc).__name__, file=sys.stderr)
        time.sleep(POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    enable_actions()
    threading.Thread(target=poll, daemon=True).start()
    GLib.MainLoop().run()
