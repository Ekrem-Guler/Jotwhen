// Builds the npm package in dist/: npm run pack
// The package carries the finished app. Only the database driver is installed
// by npm, because it is different on every system.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { foreign } from "../desktop/launch.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const built = ".next-pack", out = join("dist", "package"), app = join(out, "app");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const source = read("package.json");
const files = dir => readdirSync(dir, { recursive: true }).map(name => join(dir, name));

// Kept apart from .next, which a running Jotwhen may be using.
rmSync(built, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
// The build opens the database. Give it an empty one: the notes, address and
// keys of whoever makes the package stay out. Empty values also beat .env files.
const empty = mkdtempSync(join(tmpdir(), "jotwhen-pack-"));
const next = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: "inherit",
  env: { ...process.env, ...Object.fromEntries(foreign.map(name => [name, ""])), JOTWHEN_DATA: empty, JOTWHEN_PACK: "1" } });
rmSync(empty, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
if (next.status !== 0) throw new Error("The build failed.");

mkdirSync(app, { recursive: true });
const links = join(built, "standalone", built, "node_modules");
for (const name of ["server.js", "node_modules", built]) cpSync(join(built, "standalone", name), join(app, name), { recursive: true, verbatimSymlinks: true, filter: file => file !== links });
// Without its background process the server would keep the port and show no reminders.
appendFileSync(join(app, "server.js"), '\nprocess.on("disconnect", () => process.exit());\n');
cpSync(join(built, "static"), join(app, built, "static"), { recursive: true });
cpSync("public", join(app, "public"), { recursive: true });
for (const name of ["jotwhen-notifier.py", "jotwhen-wave.py", "jotwhen_outbox.py", "jotwhen-capture.ps1"]) cpSync(join("desktop", name), join(app, "desktop", name));
writeFileSync(join(app, "package.json"), JSON.stringify({ name: "jotwhen-app", private: true }) + "\n");

// The driver comes from npm. Sharp only resizes images, which the app never does.
const driver = "@libsql/client";
for (const name of ["@libsql", "libsql", "@neon-rs", "js-base64", "promise-limit", "ws", "detect-libc", "sharp", "@img", "@emnapi", "semver"])
  rmSync(join(app, "node_modules", name), { recursive: true, force: true });
// The build refers to the driver through a link with a generated name. npm
// drops links, so put a small module there that passes the driver on.
const linked = files(links).filter(file => lstatSync(file).isSymbolicLink()).map(file => relative(links, file).split(sep).join("/"));
for (const name of linked) {
  if (!name.startsWith(driver + "-")) throw new Error("Unexpected linked module: " + name);
  const file = join(app, built, "node_modules", name);
  mkdirSync(file, { recursive: true });
  writeFileSync(join(file, "package.json"), JSON.stringify({ name, exports: { import: "./index.mjs", require: "./index.cjs" } }) + "\n");
  writeFileSync(join(file, "index.mjs"), `export * from ${JSON.stringify(driver)};\n`);
  writeFileSync(join(file, "index.cjs"), `module.exports = require(${JSON.stringify(driver)});\n`);
}
if (!linked.length) throw new Error("The database driver was not found in the build.");
for (const file of files(app)) if (/\.(map|nft\.json)$/.test(file)) rmSync(file);

await build({
  entryPoints: ["bin/jotwhen.mjs", "mcp/server.mjs", "desktop/background.mjs"], outdir: out, outbase: ".", outExtension: { ".js": ".mjs" },
  bundle: true, platform: "node", format: "esm", target: "node22", external: ["../mcp/server.mjs"], legalComments: "none",
  banner: { js: 'import { createRequire as jotwhenRequire } from "node:module"; const require = jotwhenRequire(import.meta.url);' },
});

// Everyone whose work is inside gets their notice.
const listed = spawnSync(process.execPath, [process.env.npm_execpath, "ls", "--omit=dev", "--all", "--parseable"], { encoding: "utf8", maxBuffer: 1 << 26 });
const notices = [...new Set(listed.stdout.trim().split("\n"))].filter(dir => dir.includes("node_modules") && existsSync(join(dir, "package.json"))).map(dir => {
  const { name, version, license } = read(join(dir, "package.json"));
  const text = readdirSync(dir).filter(file => /^(licen[cs]e|notice|copying)/i.test(file) && lstatSync(join(dir, file)).isFile()).map(file => readFileSync(join(dir, file), "utf8").trim()).join("\n\n");
  return `${name} ${version} (${typeof license === "string" ? license : "see below"})\n\n${text}`;
}).sort();
if (notices.length < 20) throw new Error("The license list is incomplete.");
writeFileSync(join(out, "THIRD_PARTY_LICENSES.txt"), notices.join("\n\n" + "-".repeat(72) + "\n\n") + "\n");

for (const name of ["LICENSE", "README.md"]) cpSync(name, join(out, name));
writeFileSync(join(out, "package.json"), JSON.stringify({
  name: source.name, version: source.version, description: source.description, license: source.license,
  keywords: ["notes", "reminders", "mcp", "mcp-server", "local-first", "turkish"],
  homepage: "https://github.com/Ekrem-Guler/jotwhen#readme", repository: { type: "git", url: "git+https://github.com/Ekrem-Guler/jotwhen.git" },
  mcpName: "io.github.Ekrem-Guler/jotwhen",
  type: "commonjs", bin: { jotwhen: "bin/jotwhen.mjs" }, engines: source.engines,
  dependencies: { [driver]: read(join("node_modules", driver, "package.json")).version },
}, null, 2) + "\n");

// The build writes the folder it ran in into its files. Remove that, then make
// sure nothing private is left before anyone can publish it.
const here = root.replace(/[\\/]$/, "");
const spellings = [...new Set([here, here.replaceAll("\\", "\\\\"), here.replaceAll("\\", "/")])].sort((a, b) => b.length - a.length);
const home = basename(homedir());
for (const file of files(out)) {
  const info = lstatSync(file);
  if (info.isDirectory()) continue;
  const name = relative(out, file);
  if (info.isSymbolicLink() || /(^|[\\/])(\.env|data[\\/])|\.(db|db-wal|db-shm|key|pem|node|so|dll|dylib|map)$/i.test(name)) throw new Error("Not allowed in the package: " + name);
  const before = readFileSync(file, "latin1");
  const after = spellings.reduce((text, path) => text.replaceAll(Buffer.from(path, "utf8").toString("latin1"), "/jotwhen"), before);
  if (after !== before) writeFileSync(file, after, "latin1");
  if (home.length > 4 && new RegExp("[\\\\/]" + home.replace(/[^\w]/g, "\\$&") + "[\\\\/]").test(after)) throw new Error("A personal folder name is left in " + name);
}

const packed = spawnSync(process.execPath, [process.env.npm_execpath, "pack", "./" + out.split(sep).join("/"), "--pack-destination", "dist", "--json"], { encoding: "utf8", maxBuffer: 1 << 26 });
if (packed.status !== 0) throw new Error(packed.stderr);
const [info] = Object.values(JSON.parse(packed.stdout));
console.log(`dist/${info.filename} · ${(info.size / 1e6).toFixed(1)} MB, ${(info.unpackedSize / 1e6).toFixed(1)} MB unpacked, ${info.entryCount} files`);
