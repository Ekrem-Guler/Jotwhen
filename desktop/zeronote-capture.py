#!/usr/bin/env python3
"""
ZeroNote Global Quick Capture (Ubuntu / GNOME GTK3)
Works everywhere on your desktop via global Alt+N shortcut.
"""

import json
import os
import subprocess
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

CSS = b"""
window {
    background-color: #ffffff;
    border: 1px solid #d4d4d8;
    border-radius: 16px;
}
.zn-container {
    padding: 14px 16px 12px 16px;
}
.zn-entry {
    font-size: 15px;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid #e4e4e7;
    background-color: #f8fafc;
    color: #18181b;
}
.zn-entry:focus {
    border-color: #2563eb;
    background-color: #ffffff;
}
.zn-btn {
    font-size: 12px;
    padding: 5px 12px;
    border-radius: 999px;
    border: 1px solid #e4e4e7;
    background-color: #ffffff;
    color: #3f3f46;
}
.zn-btn:hover {
    background-color: #f4f4f5;
}
.zn-btn-active {
    background-color: #2563eb;
    border-color: #2563eb;
    color: #ffffff;
}
.zn-save {
    font-size: 12px;
    font-weight: 600;
    padding: 5px 14px;
    border-radius: 999px;
    border: none;
    background-color: #18181b;
    color: #ffffff;
}
.zn-save:hover {
    background-color: #2563eb;
}
.zn-hint {
    font-size: 11px;
    color: #71717a;
}
.zn-error {
    font-size: 11px;
    color: #be123c;
}
"""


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


class ZeroNoteCaptureWindow(Gtk.Window):
    def __init__(self):
        super().__init__(title="ZeroNote Quick Capture")
        self.set_default_size(500, -1)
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

        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10)
        root.get_style_context().add_class("zn-container")
        self.add(root)

        # Input box
        self.entry = Gtk.Entry()
        self.entry.set_max_length(500)
        self.entry.set_placeholder_text("Quick note... (Enter to save, Esc to close)")
        self.entry.get_style_context().add_class("zn-entry")
        self.entry.connect("activate", self.on_submit)
        root.pack_start(self.entry, False, False, 0)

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

        # Reminder preset selector
        self.remind_combo = Gtk.ComboBoxText()
        self.remind_combo.append("", "No reminder")
        self.remind_combo.append("15", "🔔 15m")
        self.remind_combo.append("60", "🔔 1h")
        self.remind_combo.append("180", "🔔 3h")
        self.remind_combo.append("tomorrow", "🔔 Tomorrow 09:00")
        self.remind_combo.set_active_id("")
        bar.pack_start(self.remind_combo, False, False, 0)

        # Spacer
        bar.pack_start(Gtk.Box(), True, True, 0)

        # Save button
        self.save_btn = Gtk.Button(label="Save ↵")
        self.save_btn.get_style_context().add_class("zn-save")
        self.save_btn.connect("clicked", self.on_submit)
        bar.pack_end(self.save_btn, False, False, 0)

        self.connect("key-press-event", self.on_key_press)
        self.connect("focus-out-event", self.on_focus_out)
        self.connect("destroy", Gtk.main_quit)

        self.update_reply_button()
        threading.Thread(target=self.refresh_bootstrap, daemon=True).start()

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
            self.entry.set_placeholder_text("Quick note... (Enter to save, Esc to close)")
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
            self.entry.set_placeholder_text("Quick note... (Enter to save, Esc to close)")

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

    def on_focus_out(self, _widget, _event):
        # Do not close while a ComboBox dropdown popup is active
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
        self.submitting = True
        self.save_btn.set_sensitive(False)
        self.status_label.hide()

        project_id = self.project_combo.get_active_id() or "default"
        parent_id = None
        if self.reply_to_last:
            latest = self.get_latest_note_in_project()
            if latest:
                parent_id = latest["id"]

        remind_preset = self.remind_combo.get_active_id() or ""
        payload = {
            "text": text,
            "projectId": project_id,
            "useAi": True,
        }
        if parent_id:
            payload["parentId"] = parent_id

        remind_label = ""
        if remind_preset == "tomorrow":
            tmrw = (datetime.now() + timedelta(days=1)).replace(
                hour=9, minute=0, second=0, microsecond=0
            )
            payload["remindAt"] = int(tmrw.timestamp() * 1000)
            remind_label = " • Reminder tomorrow 09:00"
        elif remind_preset:
            payload["remindInMinutes"] = int(remind_preset)
            remind_label = f" • Reminder in {remind_preset}m"

        threading.Thread(
            target=self.send_note_request,
            args=(payload, project_id, text, remind_label),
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
            if data.get("note"):
                self.notes.insert(0, data["note"])
                self.state["notes"] = self.notes[:40]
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
    win = ZeroNoteCaptureWindow()
    win.show_all()
    win.entry.grab_focus()
    Gtk.main()


if __name__ == "__main__":
    main()
