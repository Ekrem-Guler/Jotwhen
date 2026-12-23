import { asc, desc, inArray, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import { appSettings, notes, projects, reviews, type NoteRow } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { serializeNote } from "@/lib/serializers";
import { hiddenFromMcp, reviewState } from "@/lib/note-policy";
import { activeOccurrence } from "@/lib/recurrence";

function permitted(row:NoteRow) {
  const n = serializeNote(row);
  return !hiddenFromMcp(n);
}

// This view deliberately omits provider settings, private context and Raw Only notes.
export async function GET(request:Request) {
  if (!await isAuthenticated(request)) return new Response(null,{status:401});
  const db = await ensureDbReady();
  const [cfg] = await db.select({hidden:appSettings.mcpHiddenProjects}).from(appSettings).where(eq(appSettings.id,"owner"));
  const allProjects = await db.select({id:projects.id,name:projects.name}).from(projects).orderBy(asc(projects.position));
  const projectRows = allProjects.filter(p=>!cfg.hidden.includes(p.id));
  const rows = await db.select().from(notes).where(inArray(notes.projectId,projectRows.map(p=>p.id))).orderBy(desc(notes.createdAt));
  const items = rows.filter(permitted).map(row=>{
    const n = serializeNote(row);
    return {id:n.id,projectId:n.projectId,spaceId:n.spaceId,title:n.title,rawText:n.rawText,
      summary:n.summary,status:n.status,createdAt:n.createdAt,remindAt:n.remindAt,
      occurrence:activeOccurrence(n.metadata.repeat,n.remindAt),metadata:{...n.metadata,reviewState:reviewState(n,Date.now())}};
  });
  return Response.json({projects:projectRows,notes:items},{headers:{"Cache-Control":"no-store"}});
}

const schema = z.object({
  sourceIds:z.array(z.string().min(1).max(100)).min(1).max(40),
  question:z.string().max(300).default(""),text:z.string().trim().min(1).max(12000),
});
export async function POST(request:Request) {
  if (!await isAuthenticated(request)) return new Response(null,{status:401});
  const data = schema.safeParse(await request.json().catch(()=>null));
  if (!data.success) return new Response(null,{status:400});
  const db = await ensureDbReady();
  const saved = await db.transaction(async tx=>{
    const rows = await tx.select().from(notes).where(inArray(notes.id,data.data.sourceIds));
    if (rows.length !== data.data.sourceIds.length || !rows.every(r=>permitted(r) && r.projectId===rows[0].projectId)) return null;
    const [cfg] = await tx.select({hidden:appSettings.mcpHiddenProjects}).from(appSettings).where(eq(appSettings.id,"owner"));
    if (cfg.hidden.includes(rows[0].projectId)) return null;
    const id = crypto.randomUUID();
    await tx.insert(reviews).values({...data.data,id,projectId:rows[0].projectId,createdAt:Date.now()});
    return {id};
  });
  return saved ? Response.json(saved) : new Response(null,{status:409});
}
