import { advance } from "@/lib/recurrence";
import { NextResponse } from "next/server";
import { and, isNotNull, isNull, lte, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { serializeNote } from "@/lib/serializers";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) {
    return withCors(
      request,
      NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    );
  }

  const db = await ensureDbReady();
  const now = Date.now();

  const dueRows = await db
    .select()
    .from(notes)
    .where(
      and(
        isNotNull(notes.remindAt),
        lte(notes.remindAt, now),
        isNull(notes.remindedAt)
      )
    );

  return withCors(request, NextResponse.json(
    { reminders: dueRows.map(serializeNote).filter(n => !n.metadata.isCompleted) }, { headers: { "Cache-Control": "no-store" } }
  ));
}

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string" || !Number.isSafeInteger(body.remindAt))
    return new Response(null, { status: 400 });
  const now = Date.now();
  const db = await ensureDbReady();
  await db.transaction(async tx => {
    const due = and(eq(notes.id, body.id), eq(notes.remindAt, body.remindAt),
      lte(notes.remindAt, now), isNull(notes.remindedAt));
    const [row] = await tx.select().from(notes).where(due);
    if (!row) return;
    const meta = serializeNote(row).metadata;
    if (meta.isCompleted) return;
    const updatedAt = Math.max(now, row.updatedAt + 1);
    if (meta.repeat) {
      meta.repeat.lastSent = body.remindAt;
      const next = advance(meta.repeat, now);
      if (!next) delete meta.repeat;
      await tx.update(notes).set({
        remindAt: next ?? row.remindAt, remindedAt: next ? null : now,
        metadataJson: JSON.stringify(meta), updatedAt,
      }).where(due);
    } else {
      await tx.update(notes).set({ remindedAt: now, updatedAt }).where(due);
    }
  });
  return withCors(request, NextResponse.json({ ok: true }));
}
