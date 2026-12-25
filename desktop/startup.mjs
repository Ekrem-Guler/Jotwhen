// Choices about this computer: starting with it, and the shortcut on Windows.
// They are kept in desktop.json next to the notes, not in the database, because
// a database can be shared between computers.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, win32 } from "node:path";
import { label, plainPath, runKey } from "../scripts/autostart.mjs";
import { dataDir } from "../src/lib/paths.mjs";
import { chosenPort, folder, packaged, root } from "./launch.mjs";

export const shortcuts = ["Alt+N", "Ctrl+Alt+N", "Ctrl+Shift+Space", "off"];
const file = join(folder, "desktop.json");

export function choices() {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; }
}
function remember(change) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(file + ".new", JSON.stringify({ ...choices(), ...change }) + "\n", { mode: 0o600 });
  renameSync(file + ".new", file);
}

const xml = value => value.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);

/**
 * What each system runs at sign-in: a script, a launch agent or a desktop file.
 * @param {string} platform @param {string} node @param {string} bin @param {Record<string, string>} [env]
 */
export function signIn(platform, node, bin, env = {}) {
  const settings = Object.entries(env);
  if (platform === "win32") {
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    // Without the mark, Windows PowerShell misreads accents in folder names.
    return "\ufeff" + settings.map(([name, value]) => `$env:${name} = ${quote(value)}\r\n`).join("") + `& ${quote(node)} ${quote(bin)} login\r\n`;
  }
  if (platform === "darwin") return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>${[plainPath(node), bin, "login"].map(value => `<string>${xml(value)}</string>`).join("")}</array>
  <key>EnvironmentVariables</key><dict>${settings.map(([name, value]) => `<key>${name}</key><string>${xml(value)}</string>`).join("")}</dict>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
</dict></plist>
`;
  // Quoting for Exec, then the escaping every value in a desktop file needs.
  const quote = value => '"' + value.replace(/[\\"$`]/g, "\\$&").replaceAll("%", "%%").replaceAll("\\", "\\\\") + '"';
  return `[Desktop Entry]
Type=Application
Name=Jotwhen
Comment=Keeps reminders working
Exec=${settings.length ? "env " + settings.map(([name, value]) => quote(name + "=" + value)).join(" ") + " " : ""}${quote(node)} ${quote(bin)} login
Terminal=false
`;
}

/** @param {string} script */
export function runEntry(script) {
  const command = `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -WindowStyle Hidden -File "${script}"`;
  // Windows ignores longer entries, so the details are in the script.
  if (command.length > 260) throw new Error("Windows cannot start Jotwhen by itself, because the path of the notes folder is too long.");
  return command;
}

const place = process.platform === "win32" ? join(folder, "start.ps1") : process.platform === "darwin"
  ? join(homedir(), "Library/LaunchAgents", label + ".plist")
  : join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "autostart/jotwhen.desktop");
const reg = (...args) => spawnSync("reg.exe", args, { encoding: "utf8", windowsHide: true, timeout: 10000 });

const registered = () => process.platform === "win32" ? reg("query", runKey, "/v", "Jotwhen").status === 0 : existsSync(place);
function register() {
  const env = {};
  if (folder !== dataDir({ cwd: join(root, "app"), env: { ...process.env, JOTWHEN_DATA: undefined } })) env.JOTWHEN_DATA = folder;
  if (chosenPort) env.JOTWHEN_PORT = String(chosenPort);
  const bin = (process.platform === "win32" ? win32 : { join }).join(root, "bin", "jotwhen.mjs");
  const entry = signIn(process.platform, process.execPath, bin, env);
  const run = process.platform === "win32" && runEntry(place);
  mkdirSync(dirname(place), { recursive: true });
  writeFileSync(place, entry, { mode: 0o644 });
  if (run && reg("add", runKey, "/v", "Jotwhen", "/t", "REG_SZ", "/d", run, "/f").status !== 0) throw new Error("Windows did not accept the change.");
}

/** @param {boolean} on */
export function setStartup(on) {
  if (!packaged) throw new Error("From source, use npm run setup -- --desktop");
  if (on) register();
  else {
    if (process.platform === "win32" && registered() && reg("delete", runKey, "/v", "Jotwhen", "/f").status !== 0) throw new Error("Windows did not accept the change.");
    rmSync(place, { force: true });
  }
  remember({ startup: on });
}

// npx can keep a new version in another folder, and Node.js moves too.
// Someone who removed or paused the entry in the system's own settings meant it.
export function refreshStartup() {
  if (!packaged || choices().startup !== true) return;
  if (!registered()) return remember({ startup: false });
  if (process.platform === "linux" && /^(Hidden=true|X-GNOME-Autostart-enabled=false)/m.test(readFileSync(place, "utf8"))) return;
  register();
}

export function setShortcut(value) {
  if (!shortcuts.includes(value)) throw new Error("Choose one of: " + shortcuts.join(", "));
  remember({ shortcut: value });
}

// Null means the choice does not exist here.
export function status() {
  const { startup, shortcut = shortcuts[0] } = choices();
  let busy = false;
  // Written by the capture window: the shortcut it holds, or nothing when another program has it.
  try { busy = shortcut !== "off" && readFileSync(join(folder, "shortcut.txt"), "utf8").trim() === "busy " + shortcut; } catch {}
  return {
    startup: packaged ? { on: startup === true && registered(), asked: startup !== undefined } : null,
    shortcut: process.platform === "win32" ? { value: shortcut, options: shortcuts, busy } : null,
  };
}
