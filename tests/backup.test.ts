import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DAY = 86400000;
test("the daily copy is written once a day, kept apart from others and restorable", async () => {
  const root = mkdtempSync(join(tmpdir(), "jotwhen ş #"));
  delete process.env.DATABASE_URL;
  process.env.JOTWHEN_DATA = root;
  process.env.APP_PASSWORD = "";
  const { getDbClient, ensureDbReady } = await import("../src/db/index");
  const { backupPlaces, backupStatus, dailyBackup, setBackupFolder } = await import("../src/lib/backup");
  const { POST } = await import("../src/app/api/backup/route");
  const { POST: restore } = await import("../src/app/api/restore/route");
  await ensureDbReady();
  const add = (id: string) => getDbClient().execute({ sql: "INSERT INTO notes(id,space_id,raw_text,status,created_at,updated_at) VALUES(?,'ideas','süt al','completed',1,1)", args: [id] });
  const cloud = join(root, "Dropbox"), folder = join(cloud, "Jotwhen backups");
  const names = () => readdirSync(folder).sort();

  // A missing drive is reported and nothing is remembered.
  await assert.rejects(setBackupFolder(folder), /not there/);
  await assert.rejects(setBackupFolder("notes"), /full path/);
  assert.equal(backupStatus().asked, false);
  await dailyBackup();

  mkdirSync(cloud);
  assert.deepEqual(backupPlaces(root, {}, "linux"), [{ name: "Dropbox", folder }]);
  await add("a");
  const start = new Date(2027, 0, 1, 12).getTime();
  await setBackupFolder(folder, start);
  assert.equal(names().length, 1);
  assert.match(names()[0], /^jotwhen-[0-9a-f]{6}-2027-01-01\.json$/);

  // Another computer's copy in the same folder is never touched.
  const other = "jotwhen-abcdef0-2026-01-01.json";
  writeFileSync(join(folder, other), "theirs");
  await dailyBackup(start + DAY);
  assert.equal(names().length, 2, "no new copy without changes");
  for (let i = 1; i <= 20; i++) { await add("n" + i); await dailyBackup(start + (i + 1) * DAY); }
  const mine = names().filter(name => name !== other);
  assert.equal(mine.length, 14);
  assert.match(mine.at(-1)!, /2027-01-22/);
  assert.equal(readFileSync(join(folder, other), "utf8"), "theirs");

  // The newest copy brings everything back.
  await getDbClient().execute("DELETE FROM notes");
  const result = await restore(new Request("http://localhost/api/restore", { method: "POST", body: readFileSync(join(folder, mine.at(-1)!)) }));
  assert.equal((await result.json()).notes, 21);

  // A drive that went missing is tried again and the message goes away.
  rmSync(cloud, { recursive: true });
  await add("later");
  await dailyBackup(start + 30 * DAY);
  assert.match(backupStatus().error!, /not there/);
  mkdirSync(cloud);
  await dailyBackup(start + 30 * DAY + 1000);
  assert.equal(backupStatus().error, null);
  assert.equal(names().length, 1);

  const post = (body: unknown, headers = {}) => POST(new Request("http://localhost/api/backup", { method: "POST", headers, body: JSON.stringify(body) }));
  assert.equal((await post({ folder: "/tmp" }, { origin: "https://evil.example" })).status, 401);
  assert.equal((await post({})).status, 400);
  assert.equal((await (await post({ folder: null })).json()).folder, null);
  await add("off");
  await dailyBackup(start + 40 * DAY);
  assert.equal(names().length, 1);
});
