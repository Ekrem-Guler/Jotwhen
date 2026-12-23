import { completeOccurrence, activeOccurrence } from "@/lib/recurrence";
import { NextResponse } from "next/server";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, projects } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { serializeNote } from "@/lib/serializers";

export const OPTIONS = handleCorsPreflight;

export async function GET(request: Request) {
  if (!await isAuthenticated(request)) return withCors(request, NextResponse.json({}, { status: 401 }));
  const db = await ensureDbReady();
  const rows = await db.select({ note: notes, project: projects.name }).from(notes)
    .leftJoin(projects, eq(notes.projectId, projects.id))
    .where(or(eq(notes.spaceId, "tasks"), isNotNull(notes.remindAt)))
    .orderBy(desc(notes.createdAt));
  const tasks = rows.flatMap(({ note, project }) => serializeNote(note).metadata.isCompleted ? [] : [{
    occurrence: activeOccurrence(serializeNote(note).metadata.repeat, note.remindAt),
    id: note.id, project, title: note.title || note.rawText, raw: note.rawText,
  }]);
  return withCors(request, NextResponse.json({ tasks }, { headers: { "Cache-Control": "no-store" } }));
}

export async function POST(request: Request) {
  const reply = (status: number) => withCors(request, NextResponse.json({ ok: status === 200 }, { status }));
  if (!await isAuthenticated(request)) return reply(401);
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string") return reply(400);
  const db = await ensureDbReady();
  const status = await db.transaction(async tx => {
    const [row] = await tx.select().from(notes).where(eq(notes.id, body.id));
    if (!row) return 404;
    const meta = serializeNote(row).metadata;
    if (body.snooze !== undefined) {
      const now=Date.now();
      const at=body.snooze==="tomorrow" ? body.tomorrow :
        [10,60].includes(body.snooze) ? now+body.snooze*60000 : null;
      if (!Number.isSafeInteger(at) || at<=now || at>now+36*3600000) return 400;
      if (!row.remindAt || meta.isCompleted || !Number.isSafeInteger(body.remindAt)) return 409;
      if (meta.repeat) {
        const rule=meta.repeat;
        if (rule.lastSent!==body.remindAt || rule.lastDone===body.remindAt || at>=row.remindAt) return 409;
        rule.resumeAt=row.remindAt;
        delete rule.lastSent;
      } else if (row.remindAt!==body.remindAt || !row.remindedAt) return 409;
      meta.manualReminder=true;
      const changed=await tx.update(notes).set({
        metadataJson:JSON.stringify(meta), remindAt:at, remindedAt:null, updatedAt:Math.max(now,row.updatedAt+1)
      }).where(and(eq(notes.id,row.id),eq(notes.updatedAt,row.updatedAt))).returning();
      return changed.length ? 200 : 409;
    }
    if (meta.isCompleted) return 200;
    if (row.spaceId !== "tasks" && !row.remindAt) return 409;
    if (!meta.repeat && body.remindAt !== undefined && body.remindAt !== row.remindAt) return 409;
    const now = Math.max(Date.now(), row.updatedAt + 1);
    let next = row.remindAt;
    if (meta.repeat && row.remindAt) {
      if (!Number.isSafeInteger(body.remindAt)) return 409;
      const upcoming = completeOccurrence(meta.repeat, row.remindAt, now, body.remindAt);
      if (upcoming === undefined) return 409;
      if (upcoming === null) delete meta.repeat;
      else next = upcoming;
    }
    const updated = await tx.update(notes).set(meta.repeat ? {
      metadataJson: JSON.stringify(meta), updatedAt: now, remindAt: next, remindedAt: null,
    } : {
      metadataJson: JSON.stringify({ ...meta, isCompleted: true }),
      boardStage: "done", updatedAt: now,
      remindedAt: row.remindAt ? row.remindedAt ?? now : null,
    }).where(and(eq(notes.id, row.id), eq(notes.updatedAt, row.updatedAt))).returning({ id: notes.id });
    return updated.length ? 200 : 409;
  });
  return reply(status);
}
