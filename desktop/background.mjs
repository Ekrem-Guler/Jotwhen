// Runs the ZeroNote server and its reminders in the background on Windows and
// macOS. Started at sign-in by: npm run setup -- --desktop
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { checkReminders, notify } from "./reminders.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

if (process.argv.includes("--test")) {
  await notify("ZeroNote", "Reminders will appear here.");
  console.log("Test notification sent.");
  process.exit();
}

let child;
function serve() {
  child = spawn(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", "3000"],
    { cwd: root, stdio: "inherit", windowsHide: true });
  child.on("exit", () => setTimeout(serve, 5000));
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { child?.kill(); process.exit(); });
serve();

function password() {
  if (process.env.ZERONOTE_PASSWORD) return process.env.ZERONOTE_PASSWORD;
  for (const name of [".env.local", ".env"]) {
    const file = join(root, name);
    const value = existsSync(file) && parseEnv(readFileSync(file, "utf8")).APP_PASSWORD;
    if (value) return value;
  }
}
const secret = password();
const headers = secret ? { "x-zeronote-password": secret } : {};
const pending = new Set();
for (;;) {
  await new Promise(resolve => setTimeout(resolve, 15000));
  await checkReminders({ server: "http://127.0.0.1:3000", headers, pending })
    .catch(error => console.error("Reminder check failed:", error.name));
}
