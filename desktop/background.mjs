// Runs the Jotwhen server and its reminders in the background. Started by the
// jotwhen command, or on Windows and macOS at sign-in by: npm run setup -- --desktop
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { address, answers, chosenPort, cleanEnv, firstPort, folder, packaged, page, root, state, stateFile, version } from "./launch.mjs";
import { checkReminders, notify } from "./reminders.mjs";
import { refreshStartup } from "./startup.mjs";

if (process.argv.includes("--test")) {
  await notify("Jotwhen", "Reminders will appear here.", page(firstPort));
  console.log("Test notification sent.");
  process.exit();
}

const id = randomUUID();
let port = firstPort, server, notifier, capture, closing = false;

function close(code = 0) {
  closing = true;
  server?.kill();
  notifier?.kill();
  capture?.kill();
  if (packaged && state()?.id === id) rmSync(stateFile, { force: true });
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => close());

const free = candidate => new Promise(resolve => {
  const probe = createServer();
  probe.once("error", () => resolve(false));
  probe.listen(candidate, "127.0.0.1", () => probe.close(() => resolve(true)));
});
const save = flag => writeFileSync(stateFile, JSON.stringify({ id, pid: process.pid, port, version }), { flag, mode: 0o600 });
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; } };

// Two assistants can start Jotwhen at the same moment. Only one may win, or
// every reminder would appear twice.
async function claim() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { save("wx"); return true; } catch (error) { if (error.code !== "EEXIST") throw error; }
    const other = state();
    const recent = Date.now() - (statSync(stateFile, { throwIfNoEntry: false })?.mtimeMs ?? 0) < 60000;
    if (other?.port && await answers(other.port) || recent && other?.pid && alive(other.pid)) return false;
    rmSync(stateFile, { force: true });
  }
  return false;
}

if (packaged) {
  if (!await claim()) process.exit();
  while (!await free(port)) {
    if (chosenPort || ++port >= firstPort + 20) {
      console.error("Port " + firstPort + " is in use. Set JOTWHEN_PORT to a free port.");
      close(1);
    }
  }
  save("w");
  setInterval(() => { const now = state(); if (!now || now.id && now.id !== id) close(); }, 1000);
}

try { refreshStartup(); } catch (error) { console.error("Start at sign-in:", error.message); }

const bin = join(root, "bin/jotwhen.mjs");
function serve() {
  server = packaged
    ? spawn(process.execPath, [join(root, "app/server.js")],
      { cwd: join(root, "app"), stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true, env: { ...cleanEnv(), JOTWHEN_DATA: folder, JOTWHEN_BIN: bin, NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port) } })
    : spawn(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)],
      { cwd: root, stdio: "inherit", windowsHide: true, env: { ...process.env, JOTWHEN_BIN: bin } });
  server.on("exit", () => { if (!closing) setTimeout(serve, 5000); });
}
serve();

function password() {
  if (process.env.JOTWHEN_PASSWORD) return process.env.JOTWHEN_PASSWORD;
  if (packaged) return;
  for (const name of [".env.local", ".env"]) {
    const file = join(root, name);
    const value = existsSync(file) && parseEnv(readFileSync(file, "utf8")).APP_PASSWORD;
    if (value) return value;
  }
}

async function remind() {
  const secret = password();
  const headers = secret ? { "x-jotwhen-password": secret } : {};
  const pending = new Set();
  for (;;) {
    await new Promise(resolve => setTimeout(resolve, 15000));
    await checkReminders({ server: address(port), headers, pending, send: (title, body) => notify(title, body, page(port)) })
      .catch(error => console.error("Reminder check failed:", error.name));
  }
}

// The Alt+N window on Windows. It ends with this process.
function openCapture(tries = 5) {
  capture = spawn("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "RemoteSigned", "-WindowStyle", "Hidden", "-File", join(root, packaged ? "app/desktop" : "desktop", "jotwhen-capture.ps1")], {
    stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
    env: { ...cleanEnv(), JOTWHEN_URL: address(port), JOTWHEN_PAGE: page(port), JOTWHEN_PARENT: String(process.pid), JOTWHEN_DATA: folder, JOTWHEN_PASSWORD: password() ?? "",
      JOTWHEN_ICON: join(root, packaged ? "app/public" : "public", "icon-192.png"), JOTWHEN_ZONE: Intl.DateTimeFormat().resolvedOptions().timeZone },
  }).on("error", error => console.error("Alt+N window:", error.message))
    .on("exit", () => { if (!closing && tries) setTimeout(openCapture, 10000, tries - 1); });
}
if (process.platform === "win32") openCapture();

// On Linux the Python notifier adds Complete and snooze buttons. It needs
// PyGObject, which most desktops have. Without it, plain notifications.
const python = "/usr/bin/python3";
if (process.platform === "linux" && packaged && spawnSync(python, ["-c", "from gi.repository import Gio, GLib"]).status === 0) {
  notifier = spawn(python, ["-B", join(root, "app/desktop/jotwhen-notifier.py")], { stdio: "inherit", env: { ...process.env, JOTWHEN_URL: address(port), JOTWHEN_PARENT: String(process.pid) } });
  notifier.on("exit", () => { if (!closing) remind(); });
} else remind();
