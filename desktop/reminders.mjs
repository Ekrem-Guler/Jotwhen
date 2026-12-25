// Reminder delivery for Windows and macOS, and for Linux without jotwhen-notifier.py.
import { execFile } from "node:child_process";

// Windows shows toasts only for registered apps, so borrow PowerShell's registration.
const toast = [
  "$ErrorActionPreference='Stop'",
  "[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]",
  "[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom,ContentType=WindowsRuntime]",
  "$xml=New-Object Windows.Data.Xml.Dom.XmlDocument",
  "$xml.LoadXml($env:JOTWHEN_TOAST)",
  "$app='{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
  "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))",
].join("; ");

const text = (value, max) => [...value.toWellFormed().replace(/[^\t\n\r -\u{10ffff}]|[\ufffe\uffff]/gu, "")].slice(0, max).join("");
const xml = value => value.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

// Note text travels as an argument or environment value, never as part of a script.
export function notification(platform, title, body, page = "http://localhost:3000") {
  if (platform === "darwin") return { file: "/usr/bin/osascript", env: {}, args: [
    "-e", "on run argv", "-e", "display notification (item 3 of argv) with title (item 2 of argv)", "-e", "end run", "jotwhen", title, body] };
  // Linux notification services read the body as markup, but not the title.
  if (platform === "linux") return { file: "notify-send", env: {}, args: ["-a", "Jotwhen", "--", title, xml(body)] };
  const open = 'activationType="protocol"';
  return { file: "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", toast], env: { JOTWHEN_TOAST:
    `<toast scenario="reminder" ${open} launch="${page}"><visual><binding template="ToastGeneric"><text>${xml(title)}</text><text>${xml(body)}</text></binding></visual>` +
    `<actions><action content="Open" ${open} arguments="${page}"/><action content="Dismiss" activationType="system" arguments="dismiss"/></actions></toast>` } };
}

export function notify(title, body, page) {
  const { file, args, env } = notification(process.platform, title, body, page);
  return new Promise((resolve, reject) => execFile(file, args, { env: { ...process.env, ...env }, timeout: 15000, windowsHide: true },
    error => error ? reject(error) : resolve()));
}

// Acknowledges a reminder only after it was shown. `pending` holds the ones
// that were shown but not yet acknowledged, so a retry does not repeat them.
export async function checkReminders({ server, headers = {}, pending, send = notify, request = fetch }) {
  const call = async options => {
    const response = await request(server + "/api/reminders/due", { redirect: "error", signal: AbortSignal.timeout(5000), ...options });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  };
  const { reminders } = await call({ headers });
  const key = note => note.id + "|" + note.remindAt;
  const due = new Set(reminders.map(key));
  for (const old of pending) if (!due.has(old)) pending.delete(old);
  for (const note of reminders) {
    try {
      if (!pending.has(key(note))) {
        const repeat = note.metadata?.repeat ? note.metadata.repeat.label + " · " : "";
        await send(text((note.title || note.rawText || "Reminder").trim(), 90), text(repeat + (note.summary || note.rawText || "").replaceAll("**", ""), 200));
        pending.add(key(note));
      }
      await call({ method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ id: note.id, remindAt: note.remindAt }) });
      pending.delete(key(note));
    } catch (error) {
      // The message can contain the note, so log only the kind of failure.
      console.error("Reminder delivery pending:", error.name);
    }
  }
}
