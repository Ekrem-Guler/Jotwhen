import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parseReply } from "../src/lib/subscription";
import { notionMarkdown } from "../src/lib/notion.mjs";

test("CLI output only accepts successful completed turns",()=>{
  assert.deepEqual(parseReply("claude",'{"is_error":false,"result":"OK","usage":{"input_tokens":8,"output_tokens":1}}'),
    {text:"OK",input:8,output:1});
  const event='{"type":"item.completed","item":{"type":"agent_message","text":"OK"}}';
  assert.throws(()=>parseReply("codex",event));
  assert.equal(parseReply("codex",event+'\n{"type":"turn.completed","usage":{"input_tokens":9}}').input,9);
  assert.throws(()=>parseReply("claude",'{"is_error":true,"result":"no"}'));
});

test("MCP filters raw notes, stores reviews and never starts a second analysis",async()=>{
  process.env.DATABASE_URL="file:"+join(mkdtempSync(join(tmpdir(),"zn-mcp-")),"test.db");
  process.env.APP_PASSWORD="";
  const {ensureDbReady,getDbClient}=await import("../src/db/index");
  const {GET,POST}=await import("../src/app/api/mcp/route");
  const {POST:capture}=await import("../src/app/api/notes/route");
  const {resolveCredentials}=await import("../src/lib/providers");
  const {getCurrentMonthFreeUsage}=await import("../src/lib/providers");
  const {recordUsage}=await import("../src/lib/usage");
  await ensureDbReady();
  const db=getDbClient();
  const url="http://localhost/";
  const post=(data:unknown)=>new Request(url,{method:"POST",body:JSON.stringify(data)});
  const raw=(await (await capture(post({text:"private",mode:"raw"}))).json()).note;
  const note=(await (await capture(post({text:"Design a library for sharing and tracking small items between neighbors",skipAnalysis:true}))).json()).note;
  assert.equal(note.status,"completed");
  const view=await (await GET(new Request(url))).json();
  assert.deepEqual(view.notes.map((n:{id:string})=>n.id),[note.id]);
  assert.equal(view.settings,undefined);
  assert.match(notionMarkdown(view.notes),/^# Design a library/);
  assert.equal((await POST(post({sourceIds:[raw.id],text:"No"}))).status,409);
  assert.equal((await POST(post({sourceIds:[note.id],text:"Yes"}))).status,200);
  await db.execute("UPDATE app_settings SET engine='codex'");
  const creds=await resolveCredentials();
  assert.equal(creds.subscription,"codex");
  assert.equal(creds.apiKey,"");
  await recordUsage("Question","subscription:codex",true,0,100,5);
  assert.equal((await getCurrentMonthFreeUsage()).count,0);
  db.close();
});
