// Finds, starts and stops Jotwhen on this computer. Shared by the jotwhen
// command, the MCP server and the background process.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dataDir } from "../src/lib/paths.mjs";

export const root = fileURLToPath(new URL("../", import.meta.url));
// The npm package carries a ready-made app. A source checkout is built and
// started by npm run setup, so it is never started from here.
export const packaged = existsSync(join(root, "app/server.js"));
export const version = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
export const folder = dataDir({ cwd: packaged ? join(root, "app") : root });
export const stateFile = join(folder, "running.json");
export const logFile = join(folder, "jotwhen.log");

// 5689 is "jotw" on a phone keypad. 3000 belongs to half of all web projects.
export const chosenPort = Number(process.env.JOTWHEN_PORT) || undefined;
export const firstPort = chosenPort ?? (packaged ? 5689 : 3000);
if (!Number.isInteger(firstPort) || firstPort < 1 || firstPort > 65535) throw new Error("JOTWHEN_PORT must be a number from 1 to 65535.");

export const address = port => "http://127.0.0.1:" + port;
export const page = port => "http://localhost:" + port;
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function answers(port) {
  try {
    const response = await fetch(address(port) + "/api/ping", { redirect: "error", signal: AbortSignal.timeout(2000) });
    return response.ok && (await response.json()).app === "jotwhen";
  } catch { return false; }
}

// Null means there is no file. An unreadable one is being written right now.
export function state() {
  try { return JSON.parse(readFileSync(stateFile, "utf8")); }
  catch (error) { return error.code === "ENOENT" ? null : {}; }
}

// 3000 comes last for people who also run Jotwhen from source.
export async function find() {
  for (const port of new Set(chosenPort ? [chosenPort] : [state()?.port, firstPort, 3000]))
    if (port && await answers(port)) return port;
}

// Settings of the project someone happens to be working on. Its database or AI
// key must not end up in their notes app.
export const foreign = ["DATABASE_URL", "DATABASE_AUTH_TOKEN", "APP_PASSWORD", "ENCRYPTION_SECRET", "GROQ_API_KEY", "GROQ_MODEL",
  "GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_MODEL", "OPENAI_API_KEY", "OPENAI_MODEL", "HF_TOKEN", "HUGGINGFACE_API_KEY", "HF_MODEL", "NODE_OPTIONS"];
/** @param {Record<string, string | undefined>} [env] */
export const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([name]) => !foreign.includes(name.toUpperCase())));

const newer = (a, b) => a.localeCompare(b, "en", { numeric: true }) > 0;

let starting;
// Returns the port. Starts the app first when it is not running.
export function start() {
  return starting ??= launch().finally(() => { starting = undefined; });
}
async function launch() {
  const found = await find();
  const current = state();
  const outdated = packaged && found && current?.port === found && current.version && newer(version, current.version);
  if (found && !outdated) return found;
  if (!packaged) throw new Error("Jotwhen is not running. Start it with npm run setup in " + root);
  if (outdated) await stop();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const log = openSync(logFile, "w", 0o600);
  // Its own process: reminders keep coming after the terminal or assistant closes.
  let failed = false;
  spawn(process.execPath, [join(root, "desktop/background.mjs")], {
    cwd: folder, detached: true, windowsHide: true, stdio: ["ignore", log, log], env: { ...cleanEnv(), JOTWHEN_DATA: folder },
  }).on("exit", code => { failed = code !== 0; }).on("error", () => { failed = true; }).unref();
  closeSync(log);
  for (let i = 0; i < 100; i++) {
    await wait(250);
    const port = await find();
    if (port) return port;
    if (failed) break;
  }
  const reason = readFileSync(logFile, "utf8").match(/^(Port .+)$/m)?.[1];
  throw new Error(reason ?? "Jotwhen did not start. Details are in " + logFile);
}

// The background process exits when its file is gone. Works the same on every
// system and never ends an unrelated process that reused the number.
export async function stop() {
  const port = state()?.port;
  if (!port || !await answers(port)) return false;
  rmSync(stateFile, { force: true });
  for (let i = 0; i < 60; i++) {
    await wait(250);
    if (!await answers(port)) return true;
  }
  throw new Error("Jotwhen is still running on port " + port + ".");
}
