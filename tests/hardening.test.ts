import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

process.env.DATABASE_URL = "file:" + join(mkdtempSync(join(tmpdir(),"zero-hardening-")),"local.db");
process.env.APP_PASSWORD = "";

const request = (body: unknown, headers: Record<string,string> = {}, method = "POST") =>
  new Request("http://localhost:3000/", {method, headers, body:typeof body === "string" ? body : JSON.stringify(body)});

test("link previews never reach internal addresses", async t => {
  const { extractFirstUrl, fetchSafeUrlSnippet } = await import("../src/lib/url-preview");
  for (const url of ["http://localhost:3000/","http://localhost.:3000/","http://app.localhost/","http://[::1]:3000/",
    "http://127.0.0.2/","http://2130706433/","http://[::ffff:127.0.0.1]/","http://[fe80::1]/","http://[fd00::1]/",
    "http://0.0.0.0/","http://10.0.0.1/","http://100.64.0.1/","http://169.254.169.254/","http://172.18.0.1/",
    "http://192.168.1.1/","http://printer.local/"]) assert.equal(extractFirstUrl("see "+url),null,url);
  assert.equal(extractFirstUrl("see https://example.com/a"),"https://example.com/a");

  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const page = (title: string) => new Response(`<title>${title}</title>`,{headers:{"content-type":"text/html"}});
  const redirect = (location: string) => new Response(null,{status:302,headers:{location}});
  let visited: string[] = [];
  const replies = (map: Record<string,() => Response>) => {
    visited = [];
    globalThis.fetch = (async (url: string) => { visited.push(url); return map[url](); }) as typeof fetch;
  };
  replies({"http://93.184.216.34/":() => redirect("http://127.0.0.1:3000/api/export")});
  assert.equal(await fetchSafeUrlSnippet("http://93.184.216.34/"),null);
  assert.deepEqual(visited,["http://93.184.216.34/"]);
  replies({"http://93.184.216.34/":() => redirect("/next"),"http://93.184.216.34/next":() => page("Hello")});
  assert.match(await fetchSafeUrlSnippet("http://93.184.216.34/") ?? "",/Page Title: Hello/);
  replies({"http://93.184.216.34/":() => redirect("/")});
  assert.equal(await fetchSafeUrlSnippet("http://93.184.216.34/"),null);
  assert.equal(visited.length,4);
});

test("other websites cannot write; local clients and extensions can", async () => {
  const { POST } = await import("../src/app/api/notes/route");
  const { POST: addSpace } = await import("../src/app/api/spaces/route");
  const text = JSON.stringify({text:"/raw hello"});
  for (const origin of ["https://evil.example","http://localhost:8080","null"]) {
    assert.equal((await POST(request(text,{origin,"content-type":"text/plain"}))).status,401,origin);
    assert.equal((await addSpace(request({name:"x"},{origin}))).status,401,origin);
  }
  for (const headers of [{},{origin:"http://localhost:3000"},{origin:"moz-extension://abc"},
    {origin:"https://notes.example",host:"notes.example"}] as Record<string,string>[])
    assert.equal((await POST(request(text,headers))).status,201,JSON.stringify(headers));
});

test("a made-up forwarding header does not reset the rate limit", async t => {
  const { checkRateLimit, clientAddress } = await import("../src/lib/rate-limit");
  const allowed = () => Array.from({length:8},(_,i) =>
    checkRateLimit("spoof:"+clientAddress(request("",{"x-forwarded-for":"10.0.0."+i}))).allowed).filter(Boolean).length;
  assert.equal(allowed(),6);
  process.env.VERCEL = "1";
  t.after(() => { delete process.env.VERCEL; });
  assert.equal(allowed(),8);
});

test("a device clock running ahead keeps the previewed reminder", async t => {
  t.mock.timers.enable({apis:["Date"],now:Date.now()+120000});
  const { POST } = await import("../src/app/api/notes/route");
  const { parseReminder } = await import("../src/lib/reminder-parser");
  const ahead = Date.now()+300000;
  const at = parseReminder("call Sam in 30 minutes",ahead,"Europe/Istanbul")!.at;
  const res = await POST(request({text:"call Sam in 30 minutes",capturedAt:ahead,previewTime:ahead,previewAt:at,timeZone:"Europe/Istanbul"}));
  assert.equal(res.status,201);
  assert.equal((await res.json()).note.remindAt,at);
});

test("one orphaned note does not block a restore", async () => {
  const { ensureDbReady } = await import("../src/db/index");
  const { notes } = await import("../src/db/schema");
  const { eq } = await import("drizzle-orm");
  const { GET: download } = await import("../src/app/api/export/route");
  const { POST: restore } = await import("../src/app/api/restore/route");
  const { PATCH } = await import("../src/app/api/notes/[id]/route");
  const db = await ensureDbReady();
  const row = {rawText:"x",createdAt:1,updatedAt:1};
  await db.insert(notes).values([
    {...row,id:"lost",spaceId:"gone",projectId:"gone"},
    {...row,id:"child",spaceId:"ideas",projectId:"gone",parentId:"lost"},
  ]);
  const ctx = {params:Promise.resolve({id:"lost"})};
  assert.equal((await PATCH(request({spaceId:"missing"},{},"PATCH"),ctx)).status,400);
  const backup = await (await download(new Request("http://localhost/"))).text();
  await db.delete(notes);
  assert.equal((await restore(request(backup))).status,200);
  const [lost] = await db.select().from(notes).where(eq(notes.id,"lost"));
  const [child] = await db.select().from(notes).where(eq(notes.id,"child"));
  assert.deepEqual([lost.spaceId,lost.projectId,child.projectId,child.parentId],["ideas","default","default","lost"]);
});

test("overlong AI answers are shortened instead of rejected", async () => {
  const { StructuredNoteSchema } = await import("../src/lib/ai-agent");
  const { z } = await import("zod");
  const answer = StructuredNoteSchema.parse({spaceId:"ideas",intentKind:"idea",title:"t".repeat(200),
    summary:"s".repeat(230)+" **bold text that is cut off**",subtasks:Array(9).fill("u".repeat(200)),dueDate:null,
    remindInMinutes:null,priority:null,categoryTag:null,officialUrl:null,pricingHint:null,projectUseCase:null,
    nextStep:null,tags:["a","b","c","d"],suggestedNewSpace:null});
  assert.equal(answer.title.length,80);
  assert.ok(answer.summary.length <= 240 && !answer.summary.includes("**"));
  assert.deepEqual([answer.subtasks.length,answer.subtasks[0].length,answer.tags.length],[5,90,3]);
  const json = z.toJSONSchema(StructuredNoteSchema) as { properties: Record<string,{maxLength?:number;maxItems?:number;description?:string}> };
  assert.equal(json.properties.title.maxLength,80);
  assert.equal(json.properties.subtasks.maxItems,5);
  assert.match(json.properties.title.description ?? "",/scannable title/);
});
