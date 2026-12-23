import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import { notes, notionConnection, notionExports } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { isRawOnly } from "@/lib/note-policy";
import { serializeNote } from "@/lib/serializers";
import { appendNotionRevision, createNotionPage, notionKey, NotionError, resolveDestination } from "@/lib/notion-api";

const error = (error:string,status=400) => Response.json({error},{status});
const input = z.discriminatedUnion("action",[
  z.object({action:z.literal("connect"),token:z.string().trim().min(1).max(512),link:z.string().trim().max(2048)}),
  z.object({action:z.literal("disconnect")}),
  z.object({action:z.literal("revise"),id:z.string(),updatedAt:z.number().int(),
    includeRaw:z.boolean(),url:z.string(),destination:z.string()}),
  z.object({action:z.literal("release"),batch:z.string().uuid()}),
  z.object({
    action:z.literal("send"),title:z.string().trim().min(1).max(160),destination:z.string(),
    items:z.array(z.object({id:z.string(),updatedAt:z.number().int()})).min(1).max(40),
    archive:z.boolean().default(false),includeRaw:z.boolean().default(false)
  })
]);

export async function GET(request:Request) {
  if (!await isAuthenticated(request)) return error("Unauthorized",401);
  const db=await ensureDbReady();
  const [target]=await db.select({name:notionConnection.name,destination:notionConnection.destination}).from(notionConnection);
  const ids=new URL(request.url).searchParams.getAll("id").slice(0,40);
  const receipts=ids.length ? await db.select().from(notionExports).where(inArray(notionExports.noteId,ids)) : [];
  return Response.json({target:target ?? null,receipts},{headers:{"Cache-Control":"no-store"}});
}

export async function POST(request:Request) {
  if (!await isAuthenticated(request)) return error("Unauthorized",401);
  if (request.headers.get("content-type")?.split(";")[0]!=="application/json") return error("Expected JSON",415);
  const parsed=input.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return error("Check the fields and select up to 40 notes.");
  const data=parsed.data;
  const db=await ensureDbReady();
  try {
    if (data.action==="disconnect") {
      await db.delete(notionConnection);
      return Response.json({ok:true});
    }
    if (data.action==="connect") {
      const target=await resolveDestination(data.token,data.link);
      const row={...target,secret:encryptSecret(data.token,notionKey())};
      await db.insert(notionConnection).values({...row,id:"owner"}).onConflictDoUpdate({target:notionConnection.id,set:row});
      return Response.json({target});
    }
    if (data.action==="release") {
      const removed=await db.delete(notionExports).where(and(eq(notionExports.batch,data.batch),
        isNull(notionExports.url),lt(notionExports.startedAt,Date.now()-60000))).returning();
      if (!removed.length) return error("Wait one minute after submitting, then check Notion again.",409);
      return Response.json({ok:true});
    }
    const [target]=await db.select().from(notionConnection);
    if (!target || target.destination!==data.destination) return error("Destination changed. Reopen the export.",409);
    const token=decryptSecret(target.secret,notionKey());
    if (!token) return error("Reconnect Notion in Settings.");
    if (data.action==="revise") {
      const [row]=await db.select().from(notes).where(eq(notes.id,data.id));
      const [receipt]=await db.select().from(notionExports).where(eq(notionExports.noteId,data.id));
      if (!row || row.updatedAt!==data.updatedAt || !receipt?.url || receipt.url!==data.url ||
          receipt.startedAt>=row.updatedAt) return error("No new revision. Refresh before updating.",409);
      const item=serializeNote(row);
      if (isRawOnly(item) && !data.includeRaw) return error("Confirm sharing Raw Only notes first.");
      const startedAt=row.updatedAt;
      const reserved=await db.update(notionExports).set({startedAt}).where(and(
        eq(notionExports.noteId,item.id),eq(notionExports.url,receipt.url),
        eq(notionExports.startedAt,receipt.startedAt))).returning();
      if (!reserved.length) return error("Revision already in progress.",409);
      try {
        await appendNotionRevision(token,receipt.url,item);
        return Response.json({ok:true});
      } catch (err) {
        if (!(err instanceof NotionError) || err.uncertain)
          return error("Delivery uncertain. Check the original Notion page before editing again.",502);
        await db.update(notionExports).set({startedAt:receipt.startedAt}).where(and(
          eq(notionExports.noteId,item.id),eq(notionExports.startedAt,startedAt)));
        throw err;
      }
    }
    const ids=data.items.map(item=>item.id);
    const rows=await db.select().from(notes).where(inArray(notes.id,ids));
    const byId=new Map(rows.map(row=>[row.id,serializeNote(row)]));
    if (rows.length!==ids.length || new Set(ids).size!==ids.length ||
      data.items.some(item=>byId.get(item.id)?.updatedAt!==item.updatedAt))
      return error("Selection changed. Refresh and try again.",409);
    const items=ids.map(id=>byId.get(id)!);
    if (new Set(items.map(item=>item.projectId)).size!==1) return error("Choose one project.");
    if (!data.includeRaw && items.some(isRawOnly)) return error("Confirm sharing Raw Only notes first.");
    const batch=crypto.randomUUID();
    // One atomic insert reserves the entire selection, even across concurrent requests.
    const reserved=await db.transaction(async tx=>{
      const inserted=await tx.insert(notionExports).values(ids.map(noteId=>({noteId,batch,startedAt:Date.now()})))
        .onConflictDoNothing().returning();
      if (inserted.length===ids.length) return true;
      await tx.delete(notionExports).where(eq(notionExports.batch,batch));
      return false;
    });
    if (!reserved) return error("Already sent or awaiting confirmation. Check Notion.",409);
    let url:string;
    try {
      url=await createNotionPage(token,target,items,data.title);
      await db.update(notionExports).set({url}).where(eq(notionExports.batch,batch));
    } catch (err) {
      if (!(err instanceof NotionError) || err.uncertain) return error("Delivery uncertain. Check Notion before retrying.",502);
      await db.delete(notionExports).where(eq(notionExports.batch,batch));
      throw err;
    }
    let archived=0;
    if (data.archive) {
      for (const item of items) {
        const metadataJson=JSON.stringify({...item.metadata,reviewState:"archived",reviewAfter:undefined});
        const changed=await db.update(notes).set({metadataJson,updatedAt:Date.now()})
          .where(and(eq(notes.id,item.id),eq(notes.updatedAt,item.updatedAt))).returning({id:notes.id}).catch(()=>[]);
        archived+=changed.length;
      }
    }
    return Response.json({url,archived});
  } catch (err) {
    return err instanceof NotionError ? error(err.message) : error("Could not complete the Notion request. Check your connection.",502);
  }
}
