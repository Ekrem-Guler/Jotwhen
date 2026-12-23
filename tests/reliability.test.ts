import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mergeAnalysis } from "../src/lib/merge-analysis";
import type { NoteRow } from "../src/db/schema";

test("analysis preserves user overrides and stable checklist IDs", () => {
  const state = {
    reviewState: "later", rawOnly: true, manualReminder: true, manualSpace: true, promotedToSpace: true, isCompleted: true,
    showRawOnly: true, subtasks: [{ id: "old", done: true, text: "Keep" }],
  };
  const result = mergeAnalysis({
    metadataJson: JSON.stringify(state), spaceId: "custom", remindAt: null, updatedAt: 100,
  } as NoteRow, {
    spaceId: "ideas", remindAt: 7000,
    metadataJson: JSON.stringify({ subtasks: [], isCompleted: false, tags: ["new"] }),
  }, false);
  assert.equal(result.spaceId, "custom");
  assert.equal(result.remindAt, null);
  assert.deepEqual(JSON.parse(result.metadataJson), { ...state, tags: ["new"] });
});

test("move, trash, restore, sync and reminder acknowledgements", async t => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(), "zero-phase-")), "test.db");
  process.env.APP_PASSWORD = "";
  const { ensureDbReady, getDbClient } = await import("../src/db/index");
  const { GET } = await import("../src/app/api/bootstrap/route");
  const note = await import("../src/app/api/notes/[id]/route");
  const project = await import("../src/app/api/projects/[id]/route");
  const trash = await import("../src/app/api/trash/route");
  const due = await import("../src/app/api/reminders/due/route");
  await ensureDbReady();
  const client = getDbClient();
  t.after(() => client.close());
  const request = new Request("http://localhost/api/bootstrap");
  const post = (body: object) => new Request(request.url, { method: "POST", body: JSON.stringify(body) });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const { version } = await (await GET(request)).json();
  const sync = new Request(request.url + "?since=" + version);
  assert.equal((await GET(sync)).status, 204);
  await client.execute("insert into projects(id,name,created_at) values ('p','Other',1)");
  await client.execute(`insert into notes(id,raw_text,space_id,created_at,updated_at,parent_id,status)
    values ('a','one','ideas',1,1,null,'completed'),('b','two','ideas',2,2,'a','completed'),
    ('c','three','ideas',3,3,'b','completed')`);
  assert.equal((await GET(sync)).status, 200);
  assert.equal((await note.PATCH(post({ projectId: "p" }), ctx("a"))).status, 200);
  assert.equal((await client.execute("select id from notes where project_id='p'")).rows.length, 3);
  await note.DELETE(request, ctx("a"));
  assert.equal((await trash.POST(post({ id: "a" }))).status, 200);
  assert.equal((await client.execute("select parent_id from notes where id='b'")).rows[0].parent_id, "a");
  await project.DELETE(new Request(request.url + "?mode=delete_all"), ctx("p"));
  assert.equal((await client.execute("select id from notes")).rows.length, 0);
  assert.equal((await trash.POST(post({ id: "p" }))).status, 200);
  assert.equal((await client.execute("select id from notes where project_id='p'")).rows.length, 3);
  await client.execute("update notes set remind_at=3 where id='b'");
  const count = async () => (await (await due.GET(request)).json()).reminders.length;
  assert.equal(await count(), 1);
  await due.POST(post({ id: "b", remindAt: 2 }));
  assert.equal(await count(), 1);
  await due.POST(post({ id: "b", remindAt: 3 }));
  assert.equal(await count(), 0);
});
