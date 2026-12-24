#!/usr/bin/env python3
"""
Jotwhen Global Quick Capture (Ubuntu / GNOME GTK3)
Single-instance Spotlight-style toggle bound to global Alt+N.
"""

import atexit
import uuid
import time
from jotwhen_outbox import enqueue
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GdkPixbuf, GLib, Gtk  # noqa: E402

SERVER_URL = os.environ.get("JOTWHEN_URL", "http://127.0.0.1:3000").rstrip("/")
APP_PASSWORD = os.environ.get("JOTWHEN_PASSWORD", "").strip()
ICON = str(Path(__file__).resolve().parents[1] / "public" / "icon-192.png")
STATE_PATH = os.path.expanduser("~/.config/jotwhen/desktop.json")
PID_PATH = os.path.expanduser("~/.cache/jotwhen-capture.pid")

CSS = b"""
window {
    background-color: #ffffff;
    background-image: none;
    border: 1px solid #d5daf0;
    border-radius: 16px;
}
.zn-container {
    padding: 10px 14px 12px 14px;
    background-color: #ffffff;
}
.zn-title {
    font-size: 11px;
    font-weight: 700;
    color: #5f6787;
}
.zn-close {
    min-width: 24px;
    min-height: 24px;
    padding: 0 6px;
    border-radius: 999px;
    border: none;
    background-image: none;
    background-color: #eef1fe;
    color: #4a5170;
    font-size: 13px;
    font-weight: 700;
}
.zn-close:hover {
    background-color: #dde3fd;
    color: #1a2456;
}
.zn-entry {
    font-size: 15px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid #d5daf0;
    background-image: none;
    background-color: #f3f5fe;
    color: #1a2456;
    caret-color: #1a2456;
}
.zn-entry selection,
.zn-custom-entry selection {
    background-color: #2743e3;
    color: #ffffff;
}
.zn-preview {
    padding: 4px 6px 4px 12px;
    border-radius: 12px;
    background-color: #fff1c2;
    color: #6b4e00;
}
.zn-entry:focus {
    border-color: #2743e3;
    background-color: #ffffff;
}
.zn-custom-entry {
    font-size: 12px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid #ffd23f;
    background-image: none;
    background-color: #fff1c2;
    color: #1a2456;
}
.zn-btn {
    font-size: 12px;
    font-weight: 500;
    padding: 5px 12px;
    border-radius: 999px;
    border: 1px solid #d5daf0;
    background-image: none;
    background-color: #ffffff;
    color: #1a2456;
    text-shadow: none;
    box-shadow: none;
}
.zn-btn:hover {
    background-color: #eef1fe;
    border-color: #7a82a3;
}
.zn-btn:disabled {
    background-color: #eef1fe;
    color: #7a82a3;
}
.zn-btn-active {
    background-image: none;
    background-color: #2743e3;
    border-color: #2743e3;
    color: #ffffff;
}
.zn-btn-active:hover {
    background-color: #1f36bd;
}
.zn-save {
    font-size: 12px;
    font-weight: 600;
    padding: 5px 14px;
    border-radius: 999px;
    border: none;
    background-image: none;
    background-color: #2743e3;
    color: #ffffff;
    text-shadow: none;
    box-shadow: none;
}
.zn-save:hover {
    background-color: #1f36bd;
}
combobox button {
    background-image: none;
    background-color: #ffffff;
    color: #1a2456;
    border: 1px solid #d5daf0;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 12px;
    box-shadow: none;
    text-shadow: none;
}
combobox button:hover {
    background-color: #eef1fe;
}
.zn-error {
    font-size: 11px;
    color: #be123c;
}
"""


def is_capture_window(pid):
    """A stale PID file can name an unrelated process that reused the number."""
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            return any(os.path.basename(arg) == b"jotwhen-capture.py" for arg in f.read().split(b"\0"))
    except OSError:
        return False


def toggle_single_instance():
    """If an existing capture window is open, close it and exit (true toggle)."""
    os.makedirs(os.path.dirname(PID_PATH), exist_ok=True)
    if os.path.exists(PID_PATH):
        try:
            with open(PID_PATH, "r", encoding="utf-8") as f:
                old_pid = int(f.read().strip())
            if old_pid != os.getpid() and is_capture_window(old_pid):
                os.kill(old_pid, signal.SIGTERM)
                try:
                    os.remove(PID_PATH)
                except OSError:
                    pass
                sys.exit(0)
        except (ValueError, ProcessLookupError, PermissionError, OSError):
            pass

    with open(PID_PATH, "w", encoding="utf-8") as f:
        f.write(str(os.getpid()))

    def cleanup_pid():
        try:
            if os.path.exists(PID_PATH):
                with open(PID_PATH, "r", encoding="utf-8") as f:
                    if f.read().strip() == str(os.getpid()):
                        os.remove(PID_PATH)
        except OSError:
            pass

    atexit.register(cleanup_pid)
    signal.signal(signal.SIGTERM, lambda *_: GLib.idle_add(Gtk.main_quit))


def load_state():
    try:
        with open(STATE_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save_state(data):
    try:
        os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
        with open(STATE_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception:
        pass


def api_headers():
    headers = {"Content-Type": "application/json"}
    if APP_PASSWORD:
        headers["x-jotwhen-password"] = APP_PASSWORD
    return headers


def notify(title, body):
    try:
        subprocess.Popen(
            ["notify-send", "-a", "Jotwhen", "-i", ICON, title, body],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def parse_custom_reminder_input(raw: str):
    """
    Parses custom reminder strings like:
    - "20m", "45 dk", "3h", "2 saat", "30s"
    - "18:30", "tomorrow 10:00", "yarın 09:30"
    - "2026-12-16 14:00"
    Returns (timestamp_ms, human_label) or (None, None).
    """
    s = raw.strip().lower()
    if not s:
        return None, None

    now = datetime.now()

    # Relative: 20m, 3h, 45 dk, 2 saat, 1d
    m_rel = re.match(
        r"^(\d+)\s*(s|sn|sec|saniye|m|dk|min|dakika|h|hr|saat|d|gün|gun)$", s
    )
    if m_rel:
        val = int(m_rel.group(1))
        unit = m_rel.group(2)
        if val > 0:
            if unit in ("s", "sn", "sec", "saniye"):
                dt = now + timedelta(seconds=val)
                return int(dt.timestamp() * 1000), f"in {val}s"
            if unit in ("m", "dk", "min", "dakika"):
                dt = now + timedelta(minutes=val)
                return int(dt.timestamp() * 1000), f"in {val}m"
            if unit in ("h", "hr", "saat"):
                dt = now + timedelta(hours=val)
                return int(dt.timestamp() * 1000), f"in {val}h"
            if unit in ("d", "gün", "gun"):
                dt = now + timedelta(days=val)
                return int(dt.timestamp() * 1000), f"in {val}d"

    # Full date + time: YYYY-MM-DD HH:MM
    m_dt = re.match(r"^(\d{4}-\d{2}-\d{2})[ t](\d{1,2}):(\d{2})$", s)
    if m_dt:
        try:
            dt = datetime.strptime(f"{m_dt.group(1)} {m_dt.group(2)}:{m_dt.group(3)}", "%Y-%m-%d %H:%M")
            return int(dt.timestamp() * 1000), dt.strftime("%b %d %H:%M")
        except ValueError:
            pass

    # Clock time with optional tomorrow/yarın: "18:30", "tomorrow 10:00", "yarın 09:00"
    m_tm = re.match(r"^(?:(tomorrow|yarın|yarin)\s+)?(\d{1,2}):(\d{2})$", s)
    if m_tm:
        is_tmrw = bool(m_tm.group(1))
        hh, mm = int(m_tm.group(2)), int(m_tm.group(3))
        if 0 <= hh <= 23 and 0 <= mm <= 59:
            dt = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
            if is_tmrw or dt <= now:
                dt += timedelta(days=1)
            return int(dt.timestamp() * 1000), dt.strftime("%b %d %H:%M")

    return None, None


class JotwhenCaptureWindow(Gtk.Window):
    def __init__(self):
        super().__init__(title="Jotwhen Quick Capture")
        self.set_default_size(520, -1)
        self.set_resizable(False)
        self.set_position(Gtk.WindowPosition.CENTER)
        self.set_keep_above(True)
        self.set_decorated(False)
        self.set_skip_taskbar_hint(True)

        self.state = load_state()
        self.projects = self.state.get("projects") or [{"id": "default", "name": "General"}]
        self.notes = self.state.get("notes") or []
        self.reply_to_last = False
        self.submitting = False

        provider = Gtk.CssProvider()
        provider.load_from_data(CSS)
        Gtk.StyleContext.add_provider_for_screen(
            Gdk.Screen.get_default(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )

        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        root.get_style_context().add_class("zn-container")
        self.add(root)

        # Compact header with Close (×) button
        header = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        title_lbl = Gtk.Label(label="Jotwhen  •  F2 Tasks  ·  F3 Edit last")
        title_lbl.set_xalign(0)
        logo = Gtk.Image()
        try:
            logo.set_from_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_size(ICON, 18, 18))
        except GLib.Error:
            pass
        header.pack_start(logo, False, False, 0)
        title_lbl.get_style_context().add_class("zn-title")
        header.pack_start(title_lbl, True, True, 0)

        self.mode = Gtk.ComboBoxText()
        for key, label in [("auto", "Auto"), ("raw", "Raw Only"), ("ai", "Always AI")]:
            self.mode.append(key, label)
        self.mode.set_active_id(self.state.get("mode", "auto"))
        self.mode.set_tooltip_text("Auto skips tasks, reminders and up to 8 words. /ai, /raw or /task overrides once.")
        self.mode.connect("changed", self.change_mode)
        header.pack_start(self.mode, False, False, 0)
        tasks_btn = Gtk.Button(label="✓  F2")
        tasks_btn.set_tooltip_text("Complete a task")
        tasks_btn.get_style_context().add_class("zn-btn")
        tasks_btn.connect("clicked", self.open_tasks)
        header.pack_start(tasks_btn, False, False, 0)

        close_btn = Gtk.Button(label="×")
        close_btn.set_tooltip_text("Close (Esc)")
        close_btn.get_style_context().add_class("zn-close")
        close_btn.connect("clicked", lambda *_: Gtk.main_quit())
        header.pack_end(close_btn, False, False, 0)
        root.pack_start(header, False, False, 0)

        # Input box
        self.entry = Gtk.Entry()
        self.entry.set_max_length(500)
        self.entry.set_placeholder_text('Quick note... (e.g. "every weekday at 9am" — F3 edits last)')
        self.entry.get_style_context().add_class("zn-entry")
        self.entry.connect("activate", self.on_submit)
        root.pack_start(self.entry, False, False, 0)

        self.preview = None
        self.preview_serial = 0
        self.preview_bar = Gtk.Box(spacing=8)
        self.preview_bar.set_no_show_all(True)
        self.preview_bar.get_style_context().add_class("zn-preview")
        self.preview_label = Gtk.Label()
        self.flip_button = Gtk.Button()
        self.flip_button.connect("clicked", self.flip_preview)
        self.preview_bar.pack_start(self.preview_label, False, False, 0)
        self.flip_button.get_style_context().add_class("zn-btn")
        self.preview_bar.pack_start(self.flip_button, False, False, 0)
        root.pack_start(self.preview_bar, False, False, 0)
        self.entry.connect("changed", self.queue_preview)

        # Optional custom reminder entry (hidden unless "Custom..." is selected)
        self.custom_remind_entry = Gtk.Entry()
        self.custom_remind_entry.set_placeholder_text(
            "Custom reminder: 20m, 3h, 18:30, tomorrow 10:00, or 2026-12-16 09:00"
        )
        self.custom_remind_entry.get_style_context().add_class("zn-custom-entry")
        self.custom_remind_entry.connect("activate", self.on_submit)
        self.custom_remind_entry.set_no_show_all(True)
        root.pack_start(self.custom_remind_entry, False, False, 0)

        # Error / status label
        self.status_label = Gtk.Label(label="")
        self.status_label.set_xalign(0)
        self.status_label.get_style_context().add_class("zn-error")
        self.status_label.set_no_show_all(True)
        root.pack_start(self.status_label, False, False, 0)

        # Bottom controls row
        bar = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        self.controls = bar
        root.pack_start(bar, False, False, 0)

        # Shown after saving a note that asks for a reminder without a time
        self.asked = None
        self.ask_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        self.ask_box.set_no_show_all(True)
        root.pack_start(self.ask_box, False, False, 0)

        # Project selector
        self.project_combo = Gtk.ComboBoxText()
        self.populate_projects(self.state.get("lastProjectId", "default"))
        self.project_combo.connect("changed", self.on_project_changed)
        bar.pack_start(self.project_combo, False, False, 0)

        # 1-click Reply to Last Note toggle
        self.reply_btn = Gtk.Button(label="↳ Last")
        self.reply_btn.set_tooltip_text("Attach as comment to most recent note in this project")
        self.reply_btn.get_style_context().add_class("zn-btn")
        self.reply_btn.connect("clicked", self.on_toggle_reply)
        bar.pack_start(self.reply_btn, False, False, 0)

        # Reminder preset selector (including Custom...)
        self.remind_combo = Gtk.ComboBoxText()
        self.remind_combo.append("", "Auto reminder")
        self.remind_combo.append("off", "No reminder")
        self.remind_combo.append("15", "🔔 15m")
        self.remind_combo.append("60", "🔔 1h")
        self.remind_combo.append("180", "🔔 3h")
        self.remind_combo.append("tomorrow", "🔔 Tomorrow 09:00")
        self.remind_combo.append("custom", "🔔 Custom...")
        self.remind_combo.set_active_id("")
        self.remind_combo.connect("changed", self.on_remind_changed)
        bar.pack_start(self.remind_combo, False, False, 0)

        # Spacer
        bar.pack_start(Gtk.Box(), True, True, 0)

        # Save button
        self.save_btn = Gtk.Button(label="Save ↵")
        self.save_btn.get_style_context().add_class("zn-save")
        self.save_btn.connect("clicked", self.on_submit)
        bar.pack_end(self.save_btn, False, False, 0)

        self.connect("key-press-event", self.on_key_press)
        self.connect("destroy", Gtk.main_quit)

        self.update_reply_button()
        threading.Thread(target=self.refresh_bootstrap, daemon=True).start()

    def queue_preview(self, *_):
        self.preview_serial += 1
        serial = self.preview_serial
        self.preview = None
        self.preview_bar.hide()
        text = self.entry.get_text().strip()
        # Never transmit unfinished drafts to a remote server.
        if not text or self.remind_combo.get_active_id() or urllib.parse.urlparse(SERVER_URL).hostname not in ("localhost", "127.0.0.1", "::1"):
            return
        zone = os.getenv("TZ") or str(Path("/etc/localtime").resolve()).split("/zoneinfo/")[-1]

        def finish(result):
            if serial == self.preview_serial and result.get("at"):
                self.preview = result
                self.draw_preview()
            return False

        def load():
            try:
                req = urllib.request.Request(SERVER_URL + "/api/reminders/preview", headers=api_headers(),
                    data=json.dumps({"text": text, "timeZone": zone}).encode())
                with urllib.request.urlopen(req, timeout=2) as resp:
                    GLib.idle_add(finish, json.load(resp))
            except (OSError, ValueError):
                pass

        def start():
            if serial == self.preview_serial:
                threading.Thread(target=load, daemon=True).start()
            return False
        GLib.timeout_add(180, start)

    def draw_preview(self):
        result = self.preview
        stamp = datetime.fromtimestamp(result["at"] / 1000)
        self.preview_label.set_text(stamp.strftime("%a %d %b · %H:%M") + (" · ↻ " + result["label"] if result.get("label") else ""))
        self.preview_label.show()
        self.preview_bar.show()
        self.flip_button.set_visible(bool(result.get("alternate")))
        if result.get("alternate"):
            other = datetime.fromtimestamp(result["alternate"] / 1000)
            self.flip_button.set_label("Switch to " + other.strftime("%H:%M") + " · F4")

    def flip_preview(self, *_):
        result = self.preview
        if result and result.get("alternate"):
            result["at"], result["alternate"] = result["alternate"], result["at"]
            result["flip"] = not result.get("flip")
            self.draw_preview()
            self.entry.grab_focus()

    def on_remind_changed(self, combo):
        self.queue_preview()
        if combo.get_active_id() == "custom":
            self.custom_remind_entry.show()
            self.custom_remind_entry.grab_focus()
        else:
            self.custom_remind_entry.hide()
            self.entry.grab_focus()

    def populate_projects(self, selected_id):
        self.project_combo.remove_all()
        for p in self.projects:
            self.project_combo.append(p["id"], p["name"])
        if not self.project_combo.set_active_id(selected_id):
            self.project_combo.set_active(0)

    def get_latest_note_in_project(self):
        pid = self.project_combo.get_active_id() or "default"
        for n in self.notes:
            if (n.get("projectId") or "default") == pid:
                return n
        return None

    def update_reply_button(self):
        latest = self.get_latest_note_in_project()
        ctx = self.reply_btn.get_style_context()
        if not latest:
            self.reply_to_last = False
            self.reply_btn.set_sensitive(False)
            ctx.remove_class("zn-btn-active")
            self.entry.set_placeholder_text('Quick note... (e.g. "every weekday at 9am" — F3 edits last)')
            return

        self.reply_btn.set_sensitive(True)
        title = (latest.get("title") or latest.get("rawText") or "")[:28]
        if self.reply_to_last:
            ctx.add_class("zn-btn-active")
            self.reply_btn.set_label("× Reply")
            self.entry.set_placeholder_text(f'Comment on "{title}"... (Enter to save)')
        else:
            ctx.remove_class("zn-btn-active")
            self.reply_btn.set_label("↳ Last")
            self.entry.set_placeholder_text('Quick note... (e.g. "every weekday at 9am" — F3 edits last)')

    def on_project_changed(self, _combo):
        self.reply_to_last = False
        self.update_reply_button()
        self.entry.grab_focus()

    def on_toggle_reply(self, _btn):
        self.reply_to_last = not self.reply_to_last
        self.update_reply_button()
        self.entry.grab_focus()

    def change_mode(self, combo):
        self.state["mode"] = combo.get_active_id()
        save_state(self.state)
        self.entry.grab_focus()

    def open_tasks(self, *_):
        if self.submitting:
            return
        dialog = Gtk.Dialog(title="Complete task", transient_for=self, modal=True)
        dialog.set_default_size(490, -1)
        dialog.set_keep_above(True)
        box = dialog.get_content_area()
        box.set_border_width(12)
        box.set_spacing(8)
        search = Gtk.Entry()
        search.set_placeholder_text("Search tasks · ↑ ↓ Select · Enter Complete · Esc Cancel")
        search.get_style_context().add_class("zn-entry")
        selected = Gtk.Label(label="Loading…")
        selected.set_max_width_chars(52)
        selected.set_line_wrap(True)
        box.add(search)
        box.add(selected)
        tasks = []
        matches = []
        index = 0
        active = True
        pending = False

        def display():
            if matches:
                item = matches[index]
                selected.set_text(f"{index+1}/{len(matches)}   {item['project']}  ·  {item['title']}")
            else:
                selected.set_text("No matching tasks")

        def update(*_):
            nonlocal index
            index = 0
            query = search.get_text().strip().casefold()
            matches[:] = [n for n in tasks if query in
                          f"{n['title']} {n['raw']} {n['project']}".casefold()]
            display()

        def key(_entry, event):
            nonlocal index
            if event.keyval in (Gdk.KEY_Up, Gdk.KEY_Down) and matches:
                index = (index + (1 if event.keyval == Gdk.KEY_Down else -1)) % len(matches)
                display()
                return True
            return False

        def finish(result, item):
            nonlocal pending
            if not active:
                return False
            pending = False
            if result is None:
                selected.set_text("Request failed. Please retry.")
            elif item:
                notify("Jotwhen · Completed", item["title"][:100])
                dialog.response(Gtk.ResponseType.OK)
            else:
                tasks.extend(result["tasks"])
                update()
            return False

        def request(item=None):
            try:
                body = json.dumps({"id": item["id"], **({"remindAt": item["occurrence"]} if item.get("occurrence") else {})}).encode() if item else None
                req = urllib.request.Request(f"{SERVER_URL}/api/tasks", data=body, headers=api_headers())
                with urllib.request.urlopen(req, timeout=5) as response:
                    result = json.load(response)
            except (OSError, ValueError):
                result = None
            GLib.idle_add(finish, result, item)

        def complete(*_):
            nonlocal pending
            if matches and not pending:
                pending = True
                threading.Thread(target=request, args=(matches[index],), daemon=True).start()

        search.connect("key-press-event", key)
        search.connect("changed", update)
        search.connect("activate", complete)
        dialog.add_button("Cancel", Gtk.ResponseType.CANCEL)
        button = Gtk.Button(label="✓ Complete")
        button.connect("clicked", complete)
        box.add(button)
        dialog.show_all()
        search.grab_focus()
        threading.Thread(target=request, daemon=True).start()
        response = dialog.run()
        active = False
        dialog.destroy()
        if response == Gtk.ResponseType.OK and not self.entry.get_text():
            Gtk.main_quit()
        else:
            self.entry.grab_focus()

    def edit_latest(self):
        project = self.project_combo.get_active_id() or "default"
        dialog = Gtk.Dialog(title="Edit last note", transient_for=self, modal=True)
        dialog.set_default_size(460, 180)
        dialog.add_button("Cancel", Gtk.ResponseType.CANCEL)
        save = dialog.add_button("Save changes", Gtk.ResponseType.OK)
        save.set_sensitive(False)
        box = dialog.get_content_area()
        box.set_border_width(12)
        box.set_spacing(8)
        info = Gtk.Label(label="Loading latest note…")
        text = Gtk.TextView(wrap_mode=Gtk.WrapMode.WORD_CHAR)
        date = Gtk.Entry(placeholder_text="YYYY-MM-DD HH:MM · blank removes reminder")
        box.pack_start(info, False, False, 0)
        box.pack_start(text, True, True, 0)
        box.pack_start(date, False, False, 0)
        state = {}

        def loaded(note):
            if state.get("closed"):
                return False
            if not note or note.get("status") == "processing":
                info.set_text("No editable note yet. Try again later.")
                return False
            state["note"] = note
            info.set_text("Original text · reminder in local time" + (" · ↻ next only" if note.get("metadata", {}).get("repeat") else ""))
            text.get_buffer().set_text(note["rawText"])
            state["date"] = datetime.fromtimestamp(note["remindAt"]/1000).strftime("%Y-%m-%d %H:%M") if note.get("remindAt") else ""
            date.set_text(state["date"])
            save.set_sensitive(True)
            text.grab_focus()
            return False

        def finish(message):
            if not state.get("closed"):
                if message:
                    info.set_text(message)
                    save.set_sensitive(True)
                    text.set_sensitive(True)
                    date.set_sensitive(True)
                else:
                    dialog.destroy()
                    self.refresh_async()
            return False

        def request(payload=None):
            try:
                suffix = "/api/notes/" + state["note"]["id"] if payload else "/api/bootstrap"
                req = urllib.request.Request(SERVER_URL + suffix, headers=api_headers(),
                    method="PATCH" if payload else "GET", data=json.dumps(payload).encode() if payload else None)
                with urllib.request.urlopen(req, timeout=5) as resp:
                    result = json.load(resp)
                if payload:
                    GLib.idle_add(finish, "")
                else:
                    latest = max((n for n in result["notes"] if n["projectId"] == project), key=lambda n:n["createdAt"], default=None)
                    GLib.idle_add(loaded, latest)
            except (OSError, ValueError, KeyError):
                if payload:
                    GLib.idle_add(finish, "Save failed. Check the time or reopen for recent changes.")
                else:
                    GLib.idle_add(loaded, None)

        def response(_, action):
            if action != Gtk.ResponseType.OK:
                dialog.destroy()
                return
            note = state["note"]
            buf = text.get_buffer()
            raw = buf.get_text(*buf.get_bounds(), True).strip()
            if not raw:
                info.set_text("Enter some text.")
                return
            payload = dict(action="edit", updatedAt=note["updatedAt"], rawText=raw, summary=note["summary"],
                title=raw if note["title"] in ("", note["rawText"]) else note["title"])
            value = date.get_text().strip()
            if value != state["date"]:
                try:
                    payload["remindAt"] = int(datetime.strptime(value, "%Y-%m-%d %H:%M").timestamp()*1000) if value else None
                except ValueError:
                    info.set_text("Use YYYY-MM-DD HH:MM")
                    return
            for widget in (save, text, date):
                widget.set_sensitive(False)
            threading.Thread(target=request, args=(payload,), daemon=True).start()

        dialog.connect("response", response)
        dialog.connect("destroy", lambda *_: state.update(closed=True))
        dialog.show_all()
        threading.Thread(target=request, daemon=True).start()

    def refresh_async(self):
        threading.Thread(target=self.refresh_bootstrap, daemon=True).start()

    def on_key_press(self, _widget, event):
        if self.asked and event.keyval in (Gdk.KEY_F2, Gdk.KEY_F3, Gdk.KEY_F4):
            return True
        if event.keyval == Gdk.KEY_F3:
            self.edit_latest()
            return True
        if event.keyval == Gdk.KEY_F4:
            self.flip_preview()
            return True
        if event.keyval == Gdk.KEY_F2:
            self.open_tasks()
            return True
        if event.keyval == Gdk.KEY_Escape:
            Gtk.main_quit()
            return True
        return False

    def refresh_bootstrap(self):
        try:
            req = urllib.request.Request(
                f"{SERVER_URL}/api/bootstrap?capture=desktop", headers=api_headers(), method="GET"
            )
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            projects = data.get("projects") or []
            notes = [
                {
                    "id": n["id"],
                    "projectId": n.get("projectId") or "default",
                    "title": n.get("title") or "",
                    "rawText": n.get("rawText") or "",
                }
                for n in (data.get("notes") or [])[:40]
            ]
            if projects:
                self.projects = projects
                self.notes = notes
                self.state["projects"] = projects
                self.state["notes"] = notes
                save_state(self.state)
                GLib.idle_add(self.apply_refreshed_data)
        except Exception:
            pass

    def apply_refreshed_data(self):
        current = self.project_combo.get_active_id() or self.state.get("lastProjectId", "default")
        self.populate_projects(current)
        self.update_reply_button()
        return False

    def on_submit(self, _widget):
        text = self.entry.get_text().strip()
        if not text or self.submitting:
            return

        remind_preset = self.remind_combo.get_active_id() or ""
        payload = {
            "id": str(uuid.uuid4()),
            "capturedAt": int(time.time() * 1000),
            "text": text,
            "projectId": self.project_combo.get_active_id() or "default",
            "mode": self.mode.get_active_id() or "auto",
            "timeZone": os.getenv("TZ") or str(Path("/etc/localtime").resolve()).split("/zoneinfo/")[-1],
        }

        if self.preview and not remind_preset:
            if self.preview["at"] <= payload["capturedAt"]:
                self.queue_preview()
                self.show_error("Time expired. Check the new preview.")
                return
            payload.update(previewTime=self.preview["reference"], previewAt=self.preview["at"],
                           switchPeriod=bool(self.preview.get("flip")))
        if self.reply_to_last:
            latest = self.get_latest_note_in_project()
            if latest:
                payload["parentId"] = latest["id"]

        remind_label = ""
        if remind_preset == "off":
            payload["disableReminder"] = True
        elif remind_preset == "custom":
            ts, label = parse_custom_reminder_input(self.custom_remind_entry.get_text())
            if not ts:
                self.show_error('Invalid custom time. Try "20m", "3h", "18:30", or "tomorrow 10:00".')
                self.custom_remind_entry.grab_focus()
                return
            payload["remindAt"] = ts
            remind_label = f" • Reminder {label}"
        elif remind_preset == "tomorrow":
            tmrw = (datetime.now() + timedelta(days=1)).replace(
                hour=9, minute=0, second=0, microsecond=0
            )
            payload["remindAt"] = int(tmrw.timestamp() * 1000)
            remind_label = " • Reminder tomorrow 09:00"
        elif remind_preset:
            payload["remindInMinutes"] = int(remind_preset)
            remind_label = f" • Reminder in {remind_preset}m"

        self.submitting = True
        self.save_btn.set_sensitive(False)
        self.status_label.hide()

        threading.Thread(
            target=self.send_note_request,
            args=(payload, payload["projectId"], text, remind_label),
            daemon=True,
        ).start()

    def send_note_request(self, payload, project_id, text, remind_label):
        try:
            body = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                f"{SERVER_URL}/api/notes",
                data=body,
                headers=api_headers(),
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            self.state["lastProjectId"] = project_id
            saved_note = data.get("note")
            if saved_note:
                self.notes.insert(0, saved_note)
                self.state["notes"] = self.notes[:40]
                if not remind_label and saved_note.get("remindAt"):
                    dt = datetime.fromtimestamp(saved_note["remindAt"] / 1000)
                    today = dt.date() == datetime.now().date()
                    remind_label = f" • Auto-reminder {dt.strftime('%H:%M' if today else '%d %b %H:%M')}"
                repeat = saved_note.get("metadata", {}).get("repeat")
                if repeat:
                    remind_label += " · " + repeat["label"]
            save_state(self.state)
            if saved_note and data.get("ask"):
                GLib.idle_add(self.ask_time, saved_note, data["ask"])
                return
            kind_msg = "Comment saved" if payload.get("parentId") else "Note saved"
            notify(f"Jotwhen — {kind_msg}{remind_label}", text[:120])
            GLib.idle_add(Gtk.main_quit)
        except Exception as exc:
            if isinstance(exc, OSError) and getattr(exc, "code", None) in (None, 502, 503, 504):
                try:
                    enqueue(SERVER_URL, payload)
                except OSError as error:
                    GLib.idle_add(self.show_error, f"Could not queue: {error}")
                    return
                notify("Jotwhen — Saved offline", "Will sync when connected. Reminders start after sync.")
                GLib.idle_add(Gtk.main_quit)
                return
            GLib.idle_add(self.show_error, f"Could not save: {exc}")

    def ask_time(self, note, ask):
        """The note is saved. Only its reminder time is missing."""
        self.asked = note
        self.preview_serial += 1
        for widget in (self.entry, self.preview_bar, self.custom_remind_entry, self.status_label, self.controls):
            widget.hide()

        question = Gtk.Label(xalign=0)
        question.set_markup(f"{GLib.markup_escape_text(ask['saved'])} <b>{GLib.markup_escape_text(ask['question'])}</b>")
        self.ask_box.pack_start(question, False, False, 0)
        answer = Gtk.Entry(max_length=200, placeholder_text=ask["hint"])
        answer.get_style_context().add_class("zn-entry")
        self.ask_box.pack_start(answer, False, False, 0)
        row = Gtk.Box(spacing=8)
        self.ask_box.pack_start(row, False, False, 0)

        def finish(problem):
            if not problem:
                Gtk.main_quit()
                return False
            self.ask_box.set_sensitive(True)
            self.show_error(problem)
            answer.grab_focus()
            return False

        def send(payload):
            try:
                req = urllib.request.Request(f"{SERVER_URL}/api/notes/{note['id']}", headers=api_headers(),
                    method="PATCH", data=json.dumps(payload).encode())
                with urllib.request.urlopen(req, timeout=5) as resp:
                    saved = json.load(resp)["note"]
            except (OSError, ValueError, KeyError) as error:
                GLib.idle_add(finish, ask["retry"] if getattr(error, "code", None) == 400 else ask["failed"])
                return
            if saved.get("remindAt"):
                when = datetime.fromtimestamp(saved["remindAt"] / 1000).strftime("%d %b %H:%M")
                repeat = saved["metadata"].get("repeat")
                notify(f"Jotwhen · {when}" + (" · " + repeat["label"] if repeat else ""), saved["rawText"][:120])
            GLib.idle_add(finish, "")

        def choose(payload):
            self.ask_box.set_sensitive(False)
            self.status_label.hide()
            threading.Thread(target=send, args=(payload,), daemon=True).start()

        def submit(*_):
            if answer.get_text().strip():
                zone = os.getenv("TZ") or str(Path("/etc/localtime").resolve()).split("/zoneinfo/")[-1]
                choose({"remindText": answer.get_text(), "timeZone": zone})

        for choice in ask["choices"]:
            button = Gtk.Button(label=choice["label"])
            button.get_style_context().add_class("zn-btn")
            button.connect("clicked", lambda _, payload=choice["set"]: choose(payload))
            row.pack_start(button, False, False, 0)
        answer.connect("activate", submit)
        self.ask_box.set_no_show_all(False)
        self.ask_box.show_all()
        answer.grab_focus()
        return False

    def show_error(self, msg):
        self.submitting = False
        self.save_btn.set_sensitive(True)
        self.status_label.set_text(msg)
        self.status_label.show()
        return False


def main():
    toggle_single_instance()
    win = JotwhenCaptureWindow()
    win.show_all()
    win.entry.grab_focus()
    Gtk.main()


if __name__ == "__main__":
    main()
