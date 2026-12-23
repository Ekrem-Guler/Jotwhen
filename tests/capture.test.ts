import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { capturePolicy, parseCapture } from "../src/lib/capture-policy";

test("Auto and one-off mode overrides", () => {
  const long = "bir iki üç dört beş altı yedi sekiz dokuz";
  assert.equal(capturePolicy(parseCapture(long, "auto"), null).useAi, true);
  assert.equal(capturePolicy(parseCapture(long, "auto"), 123).useAi, false);
  assert.equal(capturePolicy(parseCapture(long, "auto"), null, "tasks").useAi, false);
  assert.equal(capturePolicy(parseCapture("/raw " + long, "ai"), null).useAi, false);
  assert.equal(capturePolicy(parseCapture("/ai test", "auto"), null).useAi, true);
  assert.equal(capturePolicy(parseCapture("/task test", "ai"), null).spaceId, "tasks");
  assert.equal(capturePolicy(parseCapture("Kahve iç", "auto"), null).spaceId, "tasks");
});

test("capture, task completion, duplicate action and raw-only exclusion", async t => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(), "zero-tasks-")), "test.db");
  process.env.APP_PASSWORD = "";
  const notes = await import("../src/app/api/notes/route");
  const tasks = await import("../src/app/api/tasks/route");
  const review = await import("../src/app/api/review/route");
  const { getDbClient } = await import("../src/db/index");
  t.after(() => getDbClient().close());
  const url = "http://localhost/api/tasks";
  const post = (body: object) => new Request(url, {method:"POST", body: JSON.stringify(body)});
  const list = async () => (await (await tasks.GET(new Request(url))).json()).tasks;
  const { note } = await (await notes.POST(post({ text: "15 dk sonra kahve iç" }))).json();
  assert.equal(note.providerUsed, "raw-only");
  assert.equal(note.spaceId, "tasks");
  assert.equal((await list()).length, 1);
  assert.equal((await tasks.POST(post({id:note.id,remindAt:1}))).status, 409);
  for (let i=0; i<2; i++) assert.equal((await tasks.POST(post({id:note.id}))).status, 200);
  assert.equal((await list()).length, 0);
  const { note: raw } = await (await notes.POST(post({ text: "/raw test" }))).json();
  assert.equal(raw.rawText, "test");
  const res = await review.POST(post({ ids:[raw.id], provider:"groq", question:"" }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Raw Only/);
});
