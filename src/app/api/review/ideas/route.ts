import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import { notes } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { hiddenFromMcp, isRawOnly } from "@/lib/note-policy";
import { serializeNote } from "@/lib/serializers";

const source = z.object({ id:z.string().min(1).max(256), updatedAt:z.int() });
const action = z.discriminatedUnion("action", [
  z.object({ action:z.literal("task"), sources:z.array(source).min(1).max(40) }),
  z.object({ action:z.literal("merge"), sources:z.array(source).min(2).max(40),
    title:z.string().trim().min(1).max(100), text:z.string().trim().min(1).max(500) }),
]);

export async function POST(request:Request) {
  if (!await isAuthenticated(request)) return new Response(null,{status:401});
  const parsed = action.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return Response.json({error:"Check the selection and text length."},{status:400});
  const data = parsed.data;
  const db = await ensureDbReady();
  const result = await db.transaction(async tx=>{
    const ids = data.sources.map(n=>n.id);
    const rows = await tx.select().from(notes).where(inArray(notes.id,ids));
    const ideas = rows.map(serializeNote);
    if (ideas.length !== ids.length || ideas.some(n=>n.projectId!==ideas[0].projectId ||
      n.spaceId!=="ideas" || n.status==="processing" || n.metadata.reviewState==="archived" ||
      n.updatedAt!==data.sources.find(s=>s.id===n.id)?.updatedAt)) return null;
    const now = Date.now();
    const task = data.action==="task";
    for (const idea of ideas) {
      const meta = {...idea.metadata,reviewAfter:undefined,reviewState:task?"reviewed":"archived"};
      await tx.update(notes).set({
        ...(task ? {spaceId:"tasks",boardStage:"todo" as const} : {}),
        metadataJson:JSON.stringify(task ? {...meta,manualSpace:true,isCompleted:false,
          promotedToSpace:!!idea.parentId || meta.promotedToSpace} : meta),
        updatedAt:Math.max(now,idea.updatedAt+1),
      }).where(eq(notes.id,idea.id));
    }
    if (data.action==="task") return {count:ideas.length};
    // Keep the originals intact in Archive. Never relax a source's privacy settings.
    const id = crypto.randomUUID();
    await tx.insert(notes).values({
      id,projectId:ideas[0].projectId,spaceId:"ideas",status:"completed",providerUsed:"manual",
      title:data.title,rawText:data.text,summary:data.text,createdAt:now,updatedAt:now,
      metadataJson:JSON.stringify({mergedFrom:ids,rawOnly:ideas.some(isRawOnly),
        hideFromMcp:ideas.some(hiddenFromMcp),manualSpace:true}),
    });
    return {id};
  });
  return result ? Response.json(result) : Response.json({error:"Ideas changed. Refresh and select them again."},{status:409});
}
