import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("archive, export, polling and deletion preserve older notes and children", async (t) => {
  process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(), "zero-test-")), "test.db");
  process.env.APP_PASSWORD = "";
  const { ensureDbReady, getDbClient } = await import("../src/db/index");
  const { GET } = await import("../src/app/api/bootstrap/route");
  const { GET: backup } = await import("../src/app/api/export/route");
  const { POST: status } = await import("../src/app/api/notes/status/route");
  const { DELETE } = await import("../src/app/api/notes/[id]/route");
  await ensureDbReady();
  const client = getDbClient();
  await client.execute(`WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i < 412)
    INSERT INTO notes(id,user_id,project_id,space_id,raw_text,created_at,updated_at,status,parent_id)
    SELECT CAST(i AS TEXT),'owner','default','ideas','test',i,i,
      CASE WHEN i=3 THEN 'processing' ELSE 'completed' END,
      CASE WHEN i=2 THEN '1' ELSE NULL END FROM seq`);
  const req = new Request("http://localhost/api/bootstrap");
  const data = await (await GET(req)).json();
  assert.equal(data.notes.length, 412);
  assert.equal(data.usageStats.totalNotesCount, 412);
  assert.equal(data.notes.at(-1).id, "1");
  const copy = await (await backup(req)).json();
  assert.equal(copy.notes.length, 412);
  assert.equal(copy.settings, undefined);
  const poll = async () => (await status(new Request(req.url, {
    method: "POST", body: JSON.stringify(["3","4","missing"]),
  }))).json();
  await poll();
  const result = await poll();
  assert.deepEqual(result.missing, ["missing"]);
  assert.equal(result.updates.length, 2);
  assert.equal(result.updates.find((n: {id: string}) => n.id === "3").status, "error");
  assert.equal((await DELETE(req, { params: Promise.resolve({ id: "1" }) })).status, 200);
  const rows = await client.execute("select parent_id from notes where id in ('1','2')");
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].parent_id, null);
  const recent = await GET(new Request(req.url + "?capture=desktop"));
  assert.equal((await recent.json()).notes.length, 40);

  const { POST: review } = await import("../src/app/api/review/route");
  const { encryptSecret } = await import("../src/lib/crypto");
  await client.execute({
    sql: "UPDATE app_settings SET active_provider='groq', encrypted_groq_key=? WHERE id='owner'",
    args: [encryptSecret("dummy-test-only")],
  });
  const ask = (ids: string[]) => review(new Request(req.url, {
    method: "POST", body: JSON.stringify({ provider: "groq", question: "What overlaps?", ids }),
  }));
  assert.equal((await ask(["2","missing"])).status, 409);
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({
    id: "fake", object: "chat.completion", created: 1, model: "fake",
    choices: [{ index: 0, message: { role: "assistant", content: "Shared topic [1] [2]" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 6, total_tokens: 16 },
  }));
  const answer = await ask(["2","4"]);
  assert.equal((await answer.json()).text, "Shared topic [1] [2]");
  const reviewApi = await import("../src/app/api/review/route");
  const decide = (ids: string[], state: string) => reviewApi.PATCH(new Request(req.url, {
    method: "PATCH", body: JSON.stringify({ projectId: "default", ids, state }),
  }));
  const history = async () => (await reviewApi.GET(new Request(req.url + "?project=default"))).json();
  assert.equal((await decide(["2", "4"], "reviewed")).status, 204);
  assert.equal((await decide(["2", "no-longer-there"], "later")).status, 409);
  assert.equal((await decide(["4"], "archived")).status, 204);
  const latest = await (await GET(req)).json();
  const state = (id: string) => latest.notes.find((n: {id:string}) => n.id === id).metadata.reviewState;
  assert.equal(state("2"), "reviewed");
  assert.equal(state("4"), "archived");
  assert.equal(state("5"), undefined);
  assert.equal((await (await ask(["2","4"])).json()).cached, true);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal((await (await backup(req)).json()).usageHistory.filter((e: {kind:string})=>e.kind==="Question").length, 1);
  const saved = await history();
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].sourceIds, ["2","4"]);
  assert.equal((await (await backup(req)).json()).savedReviews.length, 1);
  assert.equal((await decide(["4"], "new")).status, 204);
  await reviewApi.DELETE(new Request(req.url + "?id=" + saved[0].id, {method:"DELETE"}));
  assert.equal((await history()).length, 0);
  client.close();
});
