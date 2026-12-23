import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { notionConnection } from "@/db/schema";
import type { ClientNote } from "./serializers";
import { notionMarkdown } from "./notion.mjs";

export class NotionError extends Error {
  constructor(message:string, public uncertain=false) { super(message); }
}

// Keep the key separate from the database even on a fresh local install.
export function notionKey() {
  if (process.env.ENCRYPTION_SECRET)
    return createHash("sha256").update("notion:"+process.env.ENCRYPTION_SECRET).digest();
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith("file:"))
    throw new NotionError("Configure ENCRYPTION_SECRET on your server before connecting.");
  const dir = join(process.cwd(),"data");
  const file = join(dir,"notion.key");
  mkdirSync(dir,{recursive:true,mode:0o700});
  try { writeFileSync(file,randomBytes(32),{flag:"wx",mode:0o600}); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
  const key = readFileSync(file);
  if (key.length!==32) throw new NotionError("Check the local Notion encryption key.");
  return key;
}

const uuid = /[a-f\d]{8}-?[a-f\d]{4}-?[a-f\d]{4}-?[a-f\d]{4}-?[a-f\d]{12}/i;
export function destinationId(value:string) {
  let path=value.trim();
  if (path.startsWith("https://")) {
    const url=URL.canParse(path) ? new URL(path) : null;
    if (!url || !/(^|\.)notion\.(so|site|com)$/.test(url.hostname)) throw new NotionError("Use a Notion page or database link.");
    path=url.pathname.split("/").filter(Boolean).pop() ?? "";
  }
  else if (path.length!==32 && path.length!==36) throw new NotionError("Paste a full Notion link or ID.");
  const match=path.match(new RegExp(uuid.source+"$","i"));
  if (!match) throw new NotionError("Paste a full Notion link or ID.");
  return match[0].replaceAll("-","").toLowerCase();
}

async function notion(token:string,path:string,body?:unknown,method=body?"POST":"GET") {
  const response=await fetch("https://api.notion.com/v1/"+path,{
    method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),
    headers:{"Content-Type":"application/json","Notion-Version":"2026-12-01",Authorization:"Bearer "+token},
    body:body?JSON.stringify(body):undefined,
  });
  if (response.status===404 && !body) return null;
  if (!response.ok) {
    const message:Record<number,string>={
      401:"Check your Notion connection token.",
      403:"Grant Read content and Insert content in Notion.",
      404:"Destination unavailable. Reconnect the page in Settings.",
      429:"Notion is busy. Try again later.",
    };
    throw new NotionError(message[response.status] ?? "Notion rejected the request. Check the destination and permissions.", response.status>=500);
  }
  return response.json() as Promise<unknown>;
}

const richTitle=z.array(z.object({plain_text:z.string()})).optional();
const pageSchema=z.object({
  properties:z.record(z.string(),z.object({type:z.string(),title:richTitle.catch(undefined)})),
  title:richTitle, archived:z.boolean().optional(),in_trash:z.boolean().optional(),
});
export async function resolveDestination(token:string,link:string) {
  let destination=destinationId(link);
  const page=await notion(token,"pages/"+destination);
  const kind=page?"page_id" as const:"data_source_id" as const;
  if (!page) {
    const database=await notion(token,"databases/"+destination);
    if (database) {
      const {data_sources}=z.object({data_sources:z.array(z.object({id:z.string()}))}).parse(database);
      if (data_sources.length!==1) throw new NotionError("This database has several sources. Paste the specific data source ID.");
      destination=destinationId(data_sources[0].id);
    }
  }
  const result=page || await notion(token,"data_sources/"+destination);
  if (!result) throw new NotionError("In Notion, add your connection to the destination via ••• → Connections, then retry.");
  const target=pageSchema.parse(result);
  if (target.archived || target.in_trash) throw new NotionError("Choose a destination outside Trash.");
  const title=Object.entries(target.properties).find(([,v])=>v.type==="title");
  if (!title) throw new NotionError("Cannot find the destination title property.");
  const name=(target.title ?? title[1].title)?.map(t=>t.plain_text).join("") || "Untitled";
  return {kind,destination,titleKey:page?"title":title[0],name:name.slice(0,120)};
}

const text=(content:string)=>({type:"text",text:{content}});
export async function createNotionPage(token:string, target:typeof notionConnection.$inferSelect, items:ClientNote[], title:string) {
  const children=items.flatMap(n=>{
    const heading=(n.title || n.rawText).split("\n")[0].slice(0,120);
    const body=notionMarkdown([n]).split("\n").slice(1).join("\n").trim();
    const chunks=body.match(/[\s\S]{1,1800}/gu) ?? [];
    return [
      ...(items.length>1 || heading!==title ? [{type:"heading_2",heading_2:{rich_text:[text(heading)]}}] : []),
      ...(body ? [{type:"paragraph",paragraph:{rich_text:chunks.map(text)}}] : []),
    ];
  });
  const result=await notion(token,"pages",{
    parent:{type:target.kind,[target.kind]:target.destination},
    properties:{[target.titleKey]:{title:[text(title)]}},
    ...(children.length ? {children} : {}),
  });
  const {url}=z.object({url:z.string().url()}).parse(result);
  if (!/^https:\/\/([\w-]+\.)*notion\.(so|site|com)\//i.test(url)) throw new NotionError("Unexpected page link.",true);
  return url;
}

// Add a version to the existing page without deleting user-authored Notion blocks.
export async function appendNotionRevision(token:string,url:string,note:ClientNote) {
  const id=destinationId(url);
  const chunks=notionMarkdown([note]).trim().match(/[\s\S]{1,1600}/gu) ?? [];
  if (chunks.length>90) throw new NotionError("This revision is too long.");
  await notion(token,"blocks/"+id+"/children",{children:[
    {type:"heading_2",heading_2:{rich_text:[text("Updated · "+new Date(note.updatedAt).toISOString())]}},
    {type:"paragraph",paragraph:{rich_text:chunks.map(text)}}
  ]},"PATCH");
}
