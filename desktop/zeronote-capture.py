#!/usr/bin/env python3
"""
ZeroNote Global Quick Capture (Ubuntu / GNOME GTK3)
Single-instance Spotlight-style toggle bound to global Alt+N.
"""

import atexit
import json
import os
import re
import signal
import subprocess
import sys
import threading
import urllib.error
import urllib.request
from datetime import datetime, timedelta

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GLib, Gtk  # noqa: E402

SERVER_URL = os.environ.get("ZERONOTE_URL", "http://127.0.0.1:3000").rstrip("/")
APP_PASSWORD = os.environ.get("ZERONOTE_PASSWORD", "").strip()
STATE_PATH = os.path.expanduser("~/.config/zeronote/desktop.json")
PID_PATH = os.path.expanduser("~/.cache/zeronote-capture.pid")

CSS = b"""
window {
    background-color: #ffffff;
    background-image: none;
    border: 1px solid #d4d4d8;
    border-radius: 16px;
}
.zn-container {
    padding: 10px 14px 12px 14px;
    background-color: #ffffff;
}
.zn-title {
    font-size: 11px;
    font-weight: 700;
    color: #71717a;
}
.zn-close {
    min-width: 24px;
    min-height: 24px;
    padding: 0 6px;
    border-radius: 999px;
    border: none;
    background-image: none;
    background-color: #f4f4f5;
    color: #52525b;
    font-size: 13px;
    font-weight: 700;
}
.zn-close:hover {
    background-color: #e4e4e7;
    color: #18181b;
}
.zn-entry {
    font-size: 15px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid #d4d4d8;
    background-image: none;
    background-color: #f8fafc;
    color: #18181b;
    caret-color: #18181b;
}
.zn-entry:focus {
    border-color: #2563eb;
    background-color: #ffffff;
}
.zn-custom-entry {
    font-size: 12px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid #fbbf24;
    background-image: none;
    background-color: #fffbeb;
    color: #18181b;
}
.zn-btn {
    font-size: 12px;
    font-weight: 500;
    padding: 5px 12px;
    border-radius: 999px;
    border: 1px solid #d4d4d8;
    background-image: none;
    background-color: #ffffff;
    color: #27272a;
    text-shadow: none;
    box-shadow: none;
}
.zn-btn:hover {
    background-color: #f4f4f5;
    border-color: #a1a1aa;
}
.zn-btn:disabled {
    background-color: #f4f4f5;
    color: #a1a1aa;
}
.zn-btn-active {
    background-image: none;
    background-color: #2563eb;
    border-color: #2563eb;
    color: #ffffff;
}
.zn-btn-active:hover {
    background-color: #1d4ed8;
}
.zn-save {
    font-size: 12px;
    font-weight: 600;
    padding: 5px 14px;
    border-radius: 999px;
    border: none;
    background-image: none;
    background-color: #18181b;
    color: #ffffff;
    text-shadow: none;
    box-shadow: none;
}
.zn-save:hover {
    background-color: #2563eb;
}
combobox button {
    background-image: none;
    background-color: #ffffff;
    color: #27272a;
    border: 1px solid #d4d4d8;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 12px;
    box-shadow: none;
    text-shadow: none;
}
combobox button:hover {
    background-color: #f4f4f5;
}
.zn-error {
    font-size: 11px;
    color: #be123c;
}
"""


def toggle_single_instance():
    """If an existing capture window is open, close it and exit (true toggle)."""
    os.makedirs(os.path.dirname(PID_PATH), exist_ok=True)
    if os.path.exists(PID_PATH):
        try:
            with open(PID_PATH, "r", encoding="utf-8") as f:
                old_pid = int(f.read().strip())
            if old_pid != os.getpid():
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
        headers["x-zeronote-password"] = APP_PASSWORD
    return headers


def notify(title, body):
    try:
        subprocess.Popen(
            ["notify-send", "-a", "ZeroNote", "-i", "accessories-text-editor", title, body],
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


class ZeroNoteCaptureWindow(Gtk.Window):
    def __init__(self):
        super().__init__(title="ZeroNote Quick Capture")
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
        title_lbl = Gtk.Label(label="ZeroNote  •  Alt+N / Esc to close")
        title_lbl.set_xalign(0)
        title_lbl.get_style_context().add_class("zn-title")
        header.pack_start(title_lbl, True, True, 0)

        close_btn = Gtk.Button(label="×")
        close_btn.set_tooltip_text("Close (Esc)")
        close_btn.get_style_context().add_class("zn-close")
        close_btn.connect("clicked", lambda *_: Gtk.main_quit())
        header.pack_end(close_btn, False, False, 0)
        root.pack_start(header, False, False, 0)

        # Input box
        self.entry = Gtk.Entry()
        self.entry.set_max_length(500)
        self.entry.set_placeholder_text('Quick note... (e.g. "3 saat sonra hatırlat" — Enter to save)')
        self.entry.get_style_context().add_class("zn-entry")
        self.entry.connect("activate", self.on_submit)
        root.pack_start(self.entry, False, False, 0)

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
        root.pack_start(bar, False, False, 0)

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
        self.remind_combo.append("", "Auto / None")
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

    def on_remind_changed(self, combo):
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
            self.entry.set_placeholder_text('Quick note... (e.g. "3 saat sonra hatırlat" — Enter to save)')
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
            self.entry.set_placeholder_text('Quick note... (e.g. "3 saat sonra hatırlat" — Enter to save)')

    def on_project_changed(self, _combo):
        self.reply_to_last = False
        self.update_reply_button()
        self.entry.grab_focus()

    def on_toggle_reply(self, _btn):
        self.reply_to_last = not self.reply_to_last
        self.update_reply_button()
        self.entry.grab_focus()

    def on_key_press(self, _widget, event):
        if event.keyval == Gdk.KEY_Escape:
            Gtk.main_quit()
            return True
        return False

    def refresh_bootstrap(self):
        try:
            req = urllib.request.Request(
                f"{SERVER_URL}/api/bootstrap", headers=api_headers(), method="GET"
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
            "text": text,
            "projectId": self.project_combo.get_active_id() or "default",
            "useAi": True,
        }

        if self.reply_to_last:
            latest = self.get_latest_note_in_project()
            if latest:
                payload["parentId"] = latest["id"]

        remind_label = ""
        if remind_preset == "custom":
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
                    remind_label = f" • Auto-reminder {dt.strftime('%H:%M')}"
            save_state(self.state)
            kind_msg = "Comment saved" if payload.get("parentId") else "Note saved"
            notify(f"ZeroNote — {kind_msg}{remind_label}", text[:120])
            GLib.idle_add(Gtk.main_quit)
        except Exception as exc:
            GLib.idle_add(self.show_error, f"Could not save: {exc}")

    def show_error(self, msg):
        self.submitting = False
        self.save_btn.set_sensitive(True)
        self.status_label.set_text(msg)
        self.status_label.show()
        return False


def main():
    toggle_single_instance()
    win = ZeroNoteCaptureWindow()
    win.show_all()
    win.entry.grab_focus()
    Gtk.main()


if __name__ == "__main__":
    main()
