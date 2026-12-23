import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { advance, localTime } from "../src/lib/recurrence";
import { parseReminder, switchPeriod } from "../src/lib/reminder-parser";

const zone="Europe/Istanbul";
const req=(body:unknown)=>new Request("http://localhost/",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});

test("preview stays local and 08:00 switches to 20:00 for both languages",()=>{
  const ref=Date.parse("2026-12-18T12:00:00+03:00");
  for (const text of ["Call James tomorrow at 8","yarın saat 8","every day at 8am"]) {
    const original=parseReminder(text,ref,zone)!;
    assert.equal(localTime(original.at,zone).hour,8);
    const swapped=switchPeriod(original,ref,zone)!;
    assert.equal(swapped.at-original.at,43200000);
    if (original.repeat) assert.equal(localTime(advance(swapped.repeat!,swapped.at)!,zone).hour,20);
  }
});

test("capture respects preview, undo rejects replay, snoozing keeps the next occurrence",async t=>{
  process.env.DATABASE_URL="file:"+join(mkdtempSync(join(tmpdir(),"zero8-")),"test.db");
  process.env.APP_PASSWORD="";
  process.env.ENCRYPTION_SECRET="test-secret";
  const {POST:capture}=await import("../src/app/api/notes/route");
  const {POST:preview}=await import("../src/app/api/reminders/preview/route");
  const {POST:tasks}=await import("../src/app/api/tasks/route");
  const {POST:ack}=await import("../src/app/api/reminders/due/route");
  const {PATCH}=await import("../src/app/api/notes/[id]/route");
  const {POST:notion}=await import("../src/app/api/notion/route");
  const {getDbClient}=await import("../src/db/index");
  const text="Call tomorrow at 8am";
  const input={text,timeZone:zone,mode:"raw"};
  const data=await (await preview(req(input))).json();
  const body={...input,previewTime:data.reference,previewAt:data.alternate,switchPeriod:true};
  assert.equal((await capture(req({...body,previewAt:data.at}))).status,409);
  const {note}=await (await capture(req(body))).json();
  assert.equal(note.remindAt,data.alternate);
  assert.equal(localTime(note.remindAt,zone).hour,20);
  const patch=(data:unknown)=>PATCH(req(data),{params:Promise.resolve({id:note.id})});
  const {undo}=await (await patch({remindAt:null})).json();
  const restore={action:"undo",token:undo};
  assert.equal((await (await patch(restore)).json()).note.remindAt,note.remindAt);
  assert.equal((await patch(restore)).status,409);

  const db=getDbClient();
  const past=Date.now()-60000;
  const next=Date.now()+2*3600000;
  const rule={...parseReminder("every day at 8am",Date.now(),zone)!.repeat,lastSent:past,remaining:3};
  await db.execute({sql:"UPDATE notes SET remind_at=?, metadata_json=? WHERE id=?",args:[next,JSON.stringify({repeat:rule,rawOnly:true}),note.id]});
  const snooze={id:note.id,remindAt:past,snooze:10};
  assert.equal((await tasks(req(snooze))).status,200);
  assert.equal((await tasks(req(snooze))).status,409);
  await db.execute({sql:"UPDATE notes SET remind_at=? WHERE id=?",args:[past,note.id]});
  await ack(req({id:note.id,remindAt:past}));
  const row=(await db.execute("select * from notes")).rows[0];
  assert.equal(row.remind_at,next);
  assert.equal(JSON.parse(String(row.metadata_json)).repeat.remaining,3);

  const destination="a".repeat(32);
  const url="https://www.notion.so/page-"+"b".repeat(32);
  let sent=0;
  t.mock.method(globalThis,"fetch",async (endpoint:string,options:RequestInit)=>{
    if (options.method==="GET") return Response.json({properties:{title:{type:"title",title:[{plain_text:"Test"}]}}});
    assert.equal(endpoint,"https://api.notion.com/v1/blocks/"+"b".repeat(32)+"/children");
    assert.equal(options.method,"PATCH");
    sent++;
    return Response.json({});
  });
  assert.equal((await notion(req({action:"connect",token:"test",link:destination}))).status,200);
  await db.execute({sql:"insert into notion_exports values(?,?,?,?)",args:[note.id,"batch",url,past]});
  const revision={action:"revise",destination,id:note.id,url,updatedAt:row.updated_at,includeRaw:true};
  assert.equal((await notion(req({...revision,includeRaw:false}))).status,400);
  assert.equal((await notion(req(revision))).status,200);
  assert.equal((await notion(req(revision))).status,409);
  assert.equal(sent,1);
});
