// Installs dist/*.tgz like a stranger would and uses it through MCP, with its
// own notes folder and port: npm run pack && npm run try-package
import assert from "node:assert/strict";
import { execFile, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

const began = Date.now(), seconds = () => ((Date.now() - began) / 1000).toFixed(1) + " s";
const archive = readdirSync("dist").filter(name => name.endsWith(".tgz")).map(name => resolve("dist", name)).at(-1);
assert.ok(archive, "Run npm run pack first.");
// Spaces, accents and #: real user folders have them. (npm itself cannot install into a # folder.)
const home = realpathSync(mkdtempSync(join(tmpdir(), "jotwhen try ş "))), notes = join(home, "notes #1 ğ");
const port = await new Promise(done => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => done(port)); }); });
// A database address left over from another project must be ignored. The home
// folder keeps notes this computer has waiting offline out of the trial.
const env = { ...process.env, JOTWHEN_DATA: notes, JOTWHEN_PORT: String(port), JOTWHEN_WAVE: "0", HOME: home, XDG_CONFIG_HOME: join(home, ".config"), DATABASE_URL: "postgres://other-project" };

writeFileSync(join(home, "package.json"), "{}");
const install = spawnSync(process.execPath, [process.env.npm_execpath, "install", archive, "--no-audit", "--no-fund"], { cwd: home, encoding: "utf8" });
assert.equal(install.status, 0, install.stderr);
const command = join(home, "node_modules/jotwhen/bin/jotwhen.mjs");
const run = (...args) => spawnSync(process.execPath, [command, ...args], { cwd: home, env, encoding: "utf8", timeout: 60000 });
console.log("installed", seconds());

function assistant() {
  const child = spawn(process.execPath, [command, "mcp"], { cwd: home, env, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout }), waiting = new Map();
  lines.on("line", line => { const reply = JSON.parse(line); waiting.get(reply.id)?.(reply.result ?? reply.error); });
  let id = 0;
  const send = (method, params) => new Promise(done => { waiting.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  return {
    async open() {
      const hello = await send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "try", version: "1" } });
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      return hello;
    },
    async call(name, args = {}) {
      const result = await send("tools/call", { name, arguments: args });
      assert.ok(!result.isError, name + ": " + result.content?.[0]?.text);
      return JSON.parse(result.content[0].text);
    },
    close: () => child.kill(),
  };
}

try {
  assert.match(run("status").stdout, /Not running/);
  // Two assistants open at once while the app is closed.
  const one = assistant(), two = assistant();
  const [hello] = await Promise.all([one.open(), two.open()]);
  assert.equal(hello.serverInfo.name, "jotwhen");
  console.log("assistant connected", seconds());
  const [saved] = await Promise.all([one.call("add_note", { text: "yarın akşam 8de annemi ara" }), two.call("add_note", { text: "buy milk" })]);
  assert.equal(new Date(saved.remindAt).getHours(), 20);
  assert.equal((await two.call("search_notes", { query: "" })).total, 2);
  console.log("notes saved with the app closed at first", seconds());
  one.close(); two.close();

  assert.match(run("status").stdout, new RegExp("Running at http://localhost:" + port));
  assert.ok(existsSync(join(notes, "local.db")));
  const html = await (await fetch("http://127.0.0.1:" + port)).text();
  for (const [, path] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css)[^"]*)"/g)) assert.equal((await fetch("http://127.0.0.1:" + port + path.replaceAll("&amp;", "&"))).status, 200, path);

  // Start with the computer: ask the page, look at what the system got, run it.
  const desktop = async body => (await fetch("http://127.0.0.1:" + port + "/api/desktop", body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  assert.deepEqual((await desktop()).startup, { on: false, asked: false });
  if (process.platform === "win32") {
    // Not spawnSync: connections that close meanwhile must be noticed.
    const keys = await promisify(execFile)("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "RemoteSigned", "-File", resolve("tests/try-capture.ps1"), ...(process.env.PICTURES ? ["-Pictures", process.env.PICTURES] : [])],
      { timeout: 120000, env: { ...env, JOTWHEN_URL: "http://127.0.0.1:" + port } });
    console.log(keys.stdout.trim(), seconds());
    assert.doesNotMatch(readFileSync(join(notes, "jotwhen.log"), "utf8"), /Alt\+N window/);
  }
  // On Windows this is the real registry, so only on a computer made for tests.
  if (process.platform !== "win32" || process.env.CI) {
    const result = await desktop({ startup: true });
    assert.deepEqual(result.startup, { on: true, asked: true }, JSON.stringify(result));
    const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const entry = process.platform === "win32" ? spawnSync("reg.exe", ["query", key, "/v", "Jotwhen"], { encoding: "utf8" }).stdout.split("REG_SZ")[1].trim()
      : process.platform === "darwin" ? join(home, "Library/LaunchAgents/local.jotwhen.plist") : join(home, ".config/autostart/jotwhen.desktop");
    assert.match(run("stop").stdout, /stopped/);
    const quiet = { cwd: home, stdio: "ignore", timeout: 30000, env: { ...env, JOTWHEN_DATA: "", JOTWHEN_PORT: "" } };
    const login = process.platform === "win32" ? spawnSync(entry, { ...quiet, shell: true })
      : process.platform === "darwin" ? (spawnSync("launchctl", ["bootstrap", "gui/" + process.getuid(), entry]), { status: 0 })
      : spawnSync("gio", ["launch", entry], quiet);
    assert.equal(login.status, 0);
    console.log("sign-in command finished", seconds());
    for (let i = 0; i < 80 && !/Running/.test(run("status").stdout); i++) await new Promise(done => setTimeout(done, 250));
    assert.match(run("status").stdout, new RegExp("Running at http://localhost:" + port));
    // The notes are the same and the process that started it is gone.
    const check = assistant(); await check.open();
    assert.ok((await check.call("search_notes", { query: "" })).total >= 2);
    await check.call("start_with_computer", { enabled: false });
    check.close();
    if (process.platform === "darwin") spawnSync("launchctl", ["bootout", "gui/" + process.getuid() + "/local.jotwhen"]);
    assert.deepEqual((await desktop()).startup, { on: false, asked: true });
    if (process.platform !== "win32") assert.ok(!existsSync(entry));
    console.log("starts at sign-in", seconds());
  }

  assert.match(run("stop").stdout, /stopped/);
  assert.ok(!existsSync(join(notes, "running.json")));
  await assert.rejects(fetch("http://127.0.0.1:" + port));

  const again = assistant();
  await again.open();
  assert.equal((await again.call("search_notes", { query: "" })).total, process.platform === "win32" ? 5 : 2);
  again.close();
  console.log("notes survive a stop and a new start", seconds());
} catch (error) {
  if (existsSync(join(notes, "jotwhen.log"))) console.error(readFileSync(join(notes, "jotwhen.log"), "utf8").slice(-3000));
  throw error;
} finally {
  run("stop");
  // Windows frees the database file a moment after the process ends.
  try { rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { console.warn("Left behind: " + home); }
}
console.log("The package works", seconds());
