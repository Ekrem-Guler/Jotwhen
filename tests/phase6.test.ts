import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { formatOverlaps } from "../src/lib/overlaps";

test("overlap references are distinct, optional and limited to submitted sources",()=>{
  const format=(sources:number[])=>formatOverlaps(JSON.stringify({matches:[{sources,reason:"Same audience and workflow."}]}),3);
  assert.equal(format([1,3]),"[1] [3] Same audience and workflow.");
  assert.throws(()=>format([1,4]));
  assert.throws(()=>format([1,1]));
  assert.throws(()=>format([2]));
  assert.equal(formatOverlaps('{"matches":[]}',2),"No clear overlaps found.");
});

test("review suggestions, weekly digest, merge and conversion",async t=>{
  process.env.DATABASE_URL="file:"+join(mkdtempSync(join(tmpdir(),"zero6-")),"test.db");
  process.env.APP_PASSWORD="";
  const {POST:capture}=await import("../src/app/api/notes/route");
  const {POST:act}=await import("../src/app/api/review/ideas/route");
  const {POST:review}=await import("../src/app/api/review/route");
  const {GET:read}=await import("../src/app/api/bootstrap/route");
  const {getDbClient}=await import("../src/db/index");
  const {encryptSecret}=await import("../src/lib/crypto");
  const url="http://localhost/";
  const req=(body:unknown)=>new Request(url,{method:"POST",body:JSON.stringify(body)});
  const make=async(text:string,mode="auto")=>(await (await capture(req({text,mode}))).json()).note;
  const a=await make("Catalog films");
  const b=await make("Movie catalog");
  const raw=await make("Personal catalog","raw");
  const db=getDbClient();
  await db.execute({sql:"update app_settings set encrypted_groq_key=?,active_provider='groq'",args:[encryptSecret("test-only")]});
  let content='{"matches":[{"sources":[1,2],"reason":"Both catalog movies."}]}';
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({
    id:"mock",object:"chat.completion",created:1,model:"mock",
    choices:[{index:0,message:{role:"assistant",content},finish_reason:"stop"}],
    usage:{prompt_tokens:10,completion_tokens:5,total_tokens:15}
  }));
  const ask=(mode:string,ids=[a.id,b.id])=>review(req({mode,ids,question:"",provider:"groq"}));
  assert.equal((await ask("overlaps",[a.id,raw.id])).status,400);
  assert.equal((await (await ask("overlaps")).json()).text,"[1] [2] Both catalog movies.");
  assert.equal((await (await ask("overlaps")).json()).cached,true);
  content="Try a film catalog [1].";
  assert.equal((await (await ask("weekly")).json()).question,"Weekly review");
  assert.equal(mock.mock.callCount(),2);
  const merge={action:"merge",sources:[a,raw],title:"Collection",text:"Merged catalog"};
  assert.equal((await act(req({...merge,sources:[a,{...raw,updatedAt:0}]}))).status,409);
  const result=await (await act(req(merge))).json();
  assert.ok(result.id);
  assert.equal((await act(req(merge))).status,409);
  assert.equal((await act(req({action:"task",sources:[b]}))).status,200);
  const notes=(await (await read(new Request(url))).json()).notes;
  const get=(id:string)=>notes.find((n:{id:string})=>n.id===id);
  assert.equal(notes.length,4);
  assert.equal(get(b.id).spaceId,"tasks");
  assert.equal(get(a.id).metadata.reviewState,"archived");
  assert.equal(get(raw.id).rawText,raw.rawText);
  assert.equal(get(result.id).metadata.rawOnly,true);
  assert.deepEqual(get(result.id).metadata.mergedFrom,[a.id,raw.id]);
  assert.equal(mock.mock.callCount(),2);
  db.close();
});
