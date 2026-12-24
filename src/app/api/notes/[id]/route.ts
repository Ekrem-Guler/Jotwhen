import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import type { NoteRow } from "@/db/schema";
import { isRawOnly } from "@/lib/note-policy";
import { z } from "zod";
import { dateRule, localTime, completeOccurrence } from "@/lib/recurrence";
import { parseReminderAnswer } from "@/lib/reminder-question";
import { after, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, projects, spaces, trash, type BoardStage, type NoteMetadata } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { processAndEnrichNote } from "@/lib/ai-agent";
import { checkRateLimit } from "@/lib/rate-limit";
import { serializeNote } from "@/lib/serializers";

// A short-lived sealed snapshot stays with this client, outside the note store.
const undoKey=randomBytes(32);
function undoToken(row:NoteRow, version:number) {
  const {rawText,title,summary,metadataJson,spaceId,suggestedSpace,remindAt,remindedAt,boardStage}=row;
  return encryptSecret(JSON.stringify({id:row.id,version,expires:Date.now()+30000,
    fields:{rawText,title,summary,metadataJson,spaceId,suggestedSpace,remindAt,remindedAt,boardStage}}),undoKey);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await ensureDbReady();
  const existing = await db.select().from(notes).where(eq(notes.id, id));
  const row = existing[0];
  if (!row) {
    return NextResponse.json({ error: "Note not found." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    projectId?: string;
    spaceId?: string;
    occurrence?: number;
    toggleCompleted?: boolean;
    toggleShowRaw?: boolean;
    togglePromotedToSpace?: boolean;
    toggleSubtaskId?: string;
    dismissSuggestion?: boolean;
    remindAt?: number | null;
    remindInMinutes?: number | null;
    remindText?: string;
    timeZone?: string;
    boardStage?: BoardStage;

    action?: "reprocess" | "edit" | "undo";
    token?:string;
    hideFromMcp?: boolean;
    includeRaw?: boolean;
  };

  if (body.action==="undo") {
    const raw=typeof body.token==="string" && decryptSecret(body.token,undoKey);
    const snapshot=raw && JSON.parse(raw);
    if (!snapshot || snapshot.id!==id || snapshot.version!==row.updatedAt || snapshot.expires<Date.now())
      return NextResponse.json({error:"Undo expired or note changed."},{status:409});
    const [restored]=await db.update(notes).set({...snapshot.fields,updatedAt:Math.max(Date.now(),row.updatedAt+1)})
      .where(and(eq(notes.id,id),eq(notes.updatedAt,row.updatedAt))).returning();
    return restored ? NextResponse.json({note:serializeNote(restored)}) : new Response(null,{status:409});
  }

  if (body.action === "edit") {
    const edit = z.object({
      updatedAt: z.number().int(),
      rawText: z.string().trim().min(1).max(Math.max(10000, row.rawText.length)),
      title: z.string().trim().min(1).max(Math.max(10000, row.title.length)),
      summary: z.string().max(Math.max(20000, row.summary.length)),
      remindAt: z.number().int().max(253402300799999).nullable().optional(),
      series: z.boolean().optional(),
    }).safeParse(body);
    const fail = (error:string,status=400) => NextResponse.json({error},{status});
    if (!edit.success) return fail("Check the text, title and reminder.");
    const { updatedAt, rawText, title, summary, remindAt, series } = edit.data;
    let reminder = remindAt;
    if (updatedAt !== row.updatedAt || row.status === "processing")
      return fail("Note changed. Reopen the editor to load the latest version.",409);
    const meta = serializeNote(row).metadata;
    const scheduleChanged = remindAt !== undefined && remindAt !== row.remindAt;
    if (scheduleChanged) {
      if (meta.repeat) delete meta.repeat.resumeAt;
      if (remindAt !== null && remindAt <= Date.now()) return fail("Choose a future time.");
      if (remindAt !== null && meta.isCompleted) return fail("Reopen this task before scheduling a reminder.");
      meta.manualReminder = true;
      delete meta.needsTime;
      if (remindAt === null) delete meta.repeat;
      else if (meta.repeat?.dates) {
        // Move this date, keep the later ones.
        const { dates, zone, lastSent, lastDone } = meta.repeat;
        const clock = localTime(remindAt,zone).toPlainTime();
        const later = dates.filter(at => at > row.remindAt!)
          .map(at => series ? localTime(at,zone).withPlainTime(clock).epochMilliseconds : at);
        const rule = dateRule([remindAt,...later],zone);
        reminder = rule.dates![0];
        if (rule.dates!.length > 1) meta.repeat = { ...rule, lastSent, lastDone };
        else delete meta.repeat;
      }
      else if (meta.repeat) {
        const rule = meta.repeat;
        if (rule.until && remindAt > rule.until) return fail("Choose a time before the series ends.");
        if (series) {
          if (rule.intervalMs || rule.clocks) return fail("Only the next occurrence can be changed.");
          rule.clock = localTime(remindAt,rule.zone).toPlainTime().toString();
        }
      }
    }
    const [changed] = await db.update(notes).set({
      rawText, title, summary,
      ...(scheduleChanged ? {remindAt:reminder, remindedAt:null, metadataJson:JSON.stringify(meta)} : {}),
      updatedAt: Math.max(Date.now(), row.updatedAt + 1),
    }).where(and(eq(notes.id,id),eq(notes.updatedAt,updatedAt))).returning();
    if (!changed) return fail("Note changed. Reopen the editor.",409);
    return NextResponse.json({note:serializeNote(changed),undo:undoToken(row,changed.updatedAt)});
  }

  if (body.action === "reprocess") {
    if (isRawOnly(serializeNote(row)) && body.includeRaw !== true) return new Response(null,{status:400});
    if (row.status === "processing") return new Response(null, { status: 409 });
    const rl = checkRateLimit("reprocess:owner");
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Please wait ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    await db
      .update(notes)
      .set({
        status: "processing",
        summary: "Re-analyzing...",
        updatedAt: Date.now(),
      })
      .where(eq(notes.id, id));

    after(async () => {
      await processAndEnrichNote(id, row.rawText, row.costUsd, true);
    });

    const refreshed = await db.select().from(notes).where(eq(notes.id, id));
    return NextResponse.json({ note: serializeNote(refreshed[0]!) });
  }

  if (body.projectId && body.projectId !== row.projectId) {
    const moved = await db.transaction(async tx => {
      if (!(await tx.select().from(projects).where(eq(projects.id, body.projectId!))).length) return false;
      await tx.run(sql`WITH RECURSIVE tree(id) AS (
        SELECT id FROM notes WHERE id = ${id}
        UNION SELECT n.id FROM notes n JOIN tree ON n.parent_id = tree.id
      ) UPDATE notes SET project_id = ${body.projectId},
        parent_id = CASE WHEN id = ${id} THEN NULL ELSE parent_id END,
        updated_at = ${Date.now()} WHERE id IN (SELECT id FROM tree)`);
      return true;
    });
    return NextResponse.json({ moved }, { status: moved ? 200 : 409 });
  }

  if (body.spaceId && body.spaceId !== row.spaceId &&
    !(await db.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, body.spaceId))).length)
    return NextResponse.json({ error: "Space not found." }, { status: 400 });

  let meta: NoteMetadata = {};
  try {
    meta = JSON.parse(row.metadataJson || "{}") as NoteMetadata;
  } catch {
    meta = {};
  }

  if (typeof body.hideFromMcp === "boolean") meta.hideFromMcp = body.hideFromMcp;
  let nextBoardStage: BoardStage = row.boardStage || "todo";
  if (body.boardStage) {
    nextBoardStage = body.boardStage;
    meta.isCompleted = body.boardStage === "done";
  } else if (body.toggleCompleted && !meta.repeat) {
    meta.isCompleted = !meta.isCompleted;
    nextBoardStage = meta.isCompleted ? "done" : "todo";
  }

  if (body.spaceId) meta.manualSpace = true;
  const answer = typeof body.remindText === "string"
    ? parseReminderAnswer(body.remindText.slice(0,200), Date.now(), body.timeZone) : undefined;
  if (answer === null) return NextResponse.json({ error: "Time not recognized." }, { status: 400 });
  if (answer && meta.isCompleted)
    return NextResponse.json({ error: "Reopen this task before scheduling a reminder." }, { status: 400 });
  if ("remindAt" in body || body.remindInMinutes || answer) {
    meta.manualReminder = true;
    delete meta.needsTime;
    delete meta.repeat;
    if (answer?.repeat) meta.repeat = answer.repeat;
  }
  if (body.toggleShowRaw) {
    meta.showRawOnly = !meta.showRawOnly;
  }

  if (body.togglePromotedToSpace) {
    meta.promotedToSpace = !meta.promotedToSpace;
  }

  if (body.toggleSubtaskId && Array.isArray(meta.subtasks)) {
    meta.subtasks = meta.subtasks.map((st) =>
      st.id === body.toggleSubtaskId ? { ...st, done: !st.done } : st
    );
  }

  let nextRemindAt = row.remindAt;
  let nextRemindedAt = row.remindedAt;
  if (answer) {
    nextRemindAt = answer.at;
    nextRemindedAt = null;
  } else if ("remindAt" in body) {
    nextRemindAt =
      typeof body.remindAt === "number" && Number.isFinite(body.remindAt)
        ? Math.round(body.remindAt)
        : null;
    nextRemindedAt = null;
  } else if (
    typeof body.remindInMinutes === "number" &&
    Number.isFinite(body.remindInMinutes) &&
    body.remindInMinutes > 0
  ) {
    nextRemindAt = Date.now() + Math.round(body.remindInMinutes * 60_000);
    nextRemindedAt = null;
  }

  if (body.toggleCompleted && meta.repeat && nextRemindAt) {
    if (!Number.isSafeInteger(body.occurrence)) return new Response(null, { status: 409 });
    const upcoming = completeOccurrence(meta.repeat, nextRemindAt, Date.now(), body.occurrence);
    if (upcoming === undefined) return new Response(null, { status: 409 });
    if (upcoming === null) {
      delete meta.repeat;
      meta.isCompleted = true;
      nextBoardStage = "done";
    } else nextRemindAt = upcoming;
  }
  if (nextRemindAt && meta.isCompleted) nextRemindedAt ??= Date.now();
  if (body.toggleCompleted && !meta.isCompleted && nextRemindAt && nextRemindAt > Date.now())
    nextRemindedAt = null;
  const changed = await db
    .update(notes)
    .set({
      spaceId: body.spaceId ?? row.spaceId,
      suggestedSpace: body.dismissSuggestion
        ? null
        : body.spaceId
          ? null
          : row.suggestedSpace,
      metadataJson: JSON.stringify(meta),
      remindAt: nextRemindAt,
      remindedAt: nextRemindedAt,
      boardStage: nextBoardStage,
      updatedAt: Math.max(Date.now(), row.updatedAt + 1),
    })
    .where(and(eq(notes.id, id), eq(notes.updatedAt, row.updatedAt))).returning();
  if (!changed.length) return NextResponse.json({ error: "Note changed. Retry." }, { status: 409 });

  return NextResponse.json({ note: serializeNote(changed[0]), undo:undoToken(row,changed[0].updatedAt) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const db = await ensureDbReady();
  await db.transaction(async tx => {
    const [row] = await tx.select().from(notes).where(eq(notes.id, id));
    if (!row) return;
    const children = await tx.update(notes).set({ parentId: null, updatedAt: Date.now() })
      .where(eq(notes.parentId, id)).returning({ id: notes.id });
    await tx.insert(trash).values({
      id, title: row.title || row.rawText, deletedAt: Date.now(),
      payload: { rows: [row], children: children.map(child => child.id) },
    });
    await tx.delete(notes).where(eq(notes.id, id));
  });
  return NextResponse.json({ ok: true });
}
