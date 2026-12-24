import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(),"zero-question-")), "local.db");
process.env.APP_PASSWORD = "";

const post = (body: object) => new Request("http://localhost/", {method:"POST",body:JSON.stringify(body)});

test("a note without a time is asked about, several days run in turn", async t => {
  const notes = await import("../src/app/api/notes/route");
  const detail = await import("../src/app/api/notes/[id]/route");
  const due = await import("../src/app/api/reminders/due/route");
  const tasks = await import("../src/app/api/tasks/route");
  const backup = await import("../src/app/api/export/route");
  const restore = await import("../src/app/api/restore/route");
  const { getDbClient } = await import("../src/db/index");
  const client = getDbClient();
  t.after(() => client.close());
  const timeZone = "Europe/Istanbul";
  const create = async (text: string, extra = {}) => (await notes.POST(post({text,timeZone,mode:"raw",...extra}))).json();
  const patch = (id: string, body: object) => detail.PATCH(post(body),{params:Promise.resolve({id})});
  const read = async (id: string) => {
    const row = (await client.execute({sql:"select * from notes where id=?",args:[id]})).rows[0];
    return { at:row.remind_at as number | null, sent:row.reminded_at, meta:JSON.parse(String(row.metadata_json)) };
  };

  // Asking, answering and declining
  const asked = await create("sınav başvurusu için beni uyar");
  assert.equal(asked.ask.question, "Ne zaman hatırlatayım?");
  assert.equal(asked.note.metadata.needsTime, true);
  assert.equal(asked.note.spaceId, "tasks");
  assert.equal((await patch(asked.note.id,{remindText:"bilmem"})).status, 400);
  assert.equal((await read(asked.note.id)).meta.needsTime, true);
  const answered = await (await patch(asked.note.id,{remindText:"yarın ve pazartesi 9'da",timeZone})).json();
  assert.equal(answered.note.metadata.needsTime, undefined);
  assert.equal(answered.note.metadata.repeat.dates.length, 2);
  assert.equal(answered.note.remindAt, answered.note.metadata.repeat.dates[0]);
  const declined = await create("remind me about the application");
  await patch(declined.note.id,declined.ask.choices.at(-1).set);
  assert.deepEqual([(await read(declined.note.id)).at,(await read(declined.note.id)).meta.needsTime], [null,undefined]);
  assert.equal((await create("bunu hatırlat",{disableReminder:true})).ask, undefined);
  assert.equal((await create("bunu hatırlat",{remindInMinutes:15})).ask, undefined);
  assert.equal((await create("süt al")).ask, undefined);

  // Two days: the first is delivered, the second follows, then it ends
  const { note } = await create("24 ve 25 şubatta 8'de başvuru hatırlat");
  const [first,second] = [Date.now()-60000,Date.now()+86400000];
  const rule = { ...note.metadata.repeat, dates:[first,second] };
  const seed = (at: number, repeat: object) => client.execute({sql:"update notes set remind_at=?, reminded_at=null, metadata_json=? where id=?",
    args:[at,JSON.stringify({...note.metadata,repeat}),note.id]});
  await seed(first,rule);
  await due.POST(post({id:note.id,remindAt:first}));
  assert.deepEqual([(await read(note.id)).at,(await read(note.id)).sent], [second,null]);
  assert.equal((await tasks.POST(post({id:note.id,remindAt:first}))).status, 200);
  assert.equal((await read(note.id)).at, second);

  // A backup keeps a rule whose last day is the scheduled one
  const saved = await (await backup.GET(new Request("http://localhost/"))).json();
  assert.equal((await restore.POST(post(saved))).status, 200);
  assert.deepEqual((await read(note.id)).meta.repeat.dates, [first,second]);
  const broken = structuredClone(saved);
  const copy = broken.notes.find((n: { id: string }) => n.id === note.id);
  copy.metadataJson = JSON.stringify({...JSON.parse(copy.metadataJson),repeat:{...rule,dates:[second,first]}});
  assert.equal((await restore.POST(post(broken))).status, 400);

  await seed(second-2*86400000,{...rule,dates:[first-86400000,second-2*86400000]});
  await due.POST(post({id:note.id,remindAt:second-2*86400000}));
  assert.equal((await read(note.id)).meta.repeat, undefined);
  assert.ok((await read(note.id)).sent);

  // Moving one day keeps the other, or moves its hour too
  const day = 86400000, start = Math.floor(Date.now()/day)*day + 2*day;
  const edit = async (extra: object) => {
    await seed(start,{...rule,lastSent:undefined,lastDone:undefined,dates:[start,start+day]});
    const { updated_at } = (await client.execute({sql:"select updated_at from notes where id=?",args:[note.id]})).rows[0];
    const res = await patch(note.id,{action:"edit",updatedAt:updated_at,rawText:note.rawText,title:note.title,summary:"",...extra});
    assert.equal(res.status, 200);
    return (await read(note.id));
  };
  assert.deepEqual((await edit({remindAt:start+3600000})).meta.repeat.dates, [start+3600000,start+day]);
  assert.deepEqual((await edit({remindAt:start+3600000,series:true})).meta.repeat.dates, [start+3600000,start+day+3600000]);
  const swapped = await edit({remindAt:start+2*day});
  assert.deepEqual([swapped.at,swapped.meta.repeat.dates], [start+day,[start+day,start+2*day]]);
  assert.equal((await edit({remindAt:null})).meta.repeat, undefined);
});
