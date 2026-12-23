import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("writes wait for an open transaction instead of failing", { timeout: 20000 }, async t => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(),"zero-writes-")),"local.db");
  process.env.APP_PASSWORD = "";
  const { ensureDbReady, getDbClient } = await import("../src/db/index");
  const { notes } = await import("../src/db/schema");
  const { eq } = await import("drizzle-orm");
  const { POST: capture } = await import("../src/app/api/notes/route");
  const { POST: complete } = await import("../src/app/api/tasks/route");
  const db = await ensureDbReady();
  t.after(() => getDbClient().close());
  const row = (id: string) => ({ id, spaceId:"tasks", rawText:id, createdAt:1, updatedAt:1 });
  await db.insert(notes).values(row("a"));

  const pause = () => new Promise(resolve => setTimeout(resolve,5));
  await Promise.all(Array.from({length:40},(_,i) => i % 2
    ? db.insert(notes).values(row("n"+i))
    : db.transaction(async tx => {
        const [note] = await tx.select().from(notes).where(eq(notes.id,"a"));
        await pause();
        await tx.update(notes).set({updatedAt:note.updatedAt+1}).where(eq(notes.id,"a"));
      })));
  const rows = await db.select().from(notes);
  assert.equal(rows.length,21);
  assert.equal(rows.find(n => n.id === "a")?.updatedAt,21, "no transaction may overwrite another");

  // Reads must not wait for a writer.
  await db.transaction(async tx => {
    await tx.update(notes).set({title:"draft"}).where(eq(notes.id,"a"));
    assert.equal((await db.select().from(notes).where(eq(notes.id,"a")))[0].title,"");
  });

  // A failed transaction rolls back and lets the next write through.
  await assert.rejects(db.transaction(async tx => {
    await tx.update(notes).set({title:"lost"}).where(eq(notes.id,"a"));
    throw new Error("stop");
  }),/stop/);
  await assert.rejects(db.insert(notes).values(row("a")));
  await db.insert(notes).values(row("after"));
  assert.equal((await db.select().from(notes).where(eq(notes.id,"a")))[0].title,"draft");

  const post = (body: object) => new Request("http://localhost/",{method:"POST",body:JSON.stringify(body)});
  const [done,saved] = await Promise.all([complete(post({id:"a"})),capture(post({text:"/raw while completing"}))]);
  assert.deepEqual([done.status,saved.status],[200,201]);
});
