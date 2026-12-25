import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { cleanEnv } from "../desktop/launch.mjs";
import { notification } from "../desktop/reminders.mjs";
import { dataDir } from "../src/lib/paths.mjs";
import { getExtensionCorsHeaders } from "../src/lib/cors";

const temp = () => mkdtempSync(join(tmpdir(),"jotwhen-paths-"));

test("notes already in the project folder stay there, new ones live outside the program", () => {
  const cwd = temp(), home = join(cwd,"home");
  assert.equal(dataDir({cwd,home,env:{},platform:"linux"}),join(home,".local","share","jotwhen"));
  assert.equal(dataDir({cwd,home,env:{XDG_DATA_HOME:join(cwd,"xdg")},platform:"linux"}),join(cwd,"xdg","jotwhen"));
  assert.equal(dataDir({cwd,home,env:{},platform:"darwin"}),join(home,"Library","Application Support","Jotwhen"));
  assert.equal(dataDir({cwd,home,env:{LOCALAPPDATA:join(cwd,"local")},platform:"win32"}),join(cwd,"local","Jotwhen"));
  mkdirSync(join(cwd,"data"));
  assert.notEqual(dataDir({cwd,home,env:{},platform:"linux"}),join(cwd,"data"));
  writeFileSync(join(cwd,"data","local.db"),"");
  for (const platform of ["linux","darwin","win32"]) assert.equal(dataDir({cwd,home,env:{},platform}),join(cwd,"data"));
  assert.equal(dataDir({cwd,home,env:{JOTWHEN_DATA:"elsewhere"},platform:"linux"}),resolve(cwd,"elsewhere"));
});

test("the database opens in a folder with spaces, # and accents", async t => {
  const before = { url:process.env.DATABASE_URL, data:process.env.JOTWHEN_DATA };
  t.after(() => {
    if (before.url === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = before.url;
    if (before.data === undefined) delete process.env.JOTWHEN_DATA; else process.env.JOTWHEN_DATA = before.data;
  });
  delete process.env.DATABASE_URL;
  const folder = process.env.JOTWHEN_DATA = join(temp(),"Gül #1 100% ş?".replace("?",process.platform === "win32" ? "" : "?"));
  const { localDataDir } = await import("../src/db/location");
  assert.equal(localDataDir(),folder);
  const { ensureDbReady } = await import("../src/db/index");
  await ensureDbReady();
  assert.ok(existsSync(join(folder,"local.db")));
});

test("settings of another project do not reach the notes app", () => {
  assert.deepEqual(cleanEnv({PATH:"/bin",DATABASE_URL:"postgres://x",OPENAI_API_KEY:"k",JOTWHEN_PORT:"1"}),{PATH:"/bin",JOTWHEN_PORT:"1"});
});

test("a program on another local port cannot read notes from the browser", () => {
  const headers = (origin: string) => getExtensionCorsHeaders(new Request("http://localhost:5689/api/bootstrap",{headers:{origin}}));
  assert.deepEqual(headers("http://localhost:3000"),{});
  assert.equal(headers("chrome-extension://abc")["Access-Control-Allow-Origin"],"chrome-extension://abc");
});

test("plain Linux notifications keep note text as text", () => {
  assert.deepEqual(notification("linux","-u <b>","a <b> & c").args,["-a","Jotwhen","--","-u <b>","a &#60;b&#62; &#38; c"]);
});
