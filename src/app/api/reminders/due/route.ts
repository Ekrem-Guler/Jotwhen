import { NextResponse } from "next/server";
import { and, isNotNull, isNull, lte, inArray } from "drizzle-orm";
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

  if (dueRows.length > 0) {
    const ids = dueRows.map((r) => r.id);
    await db
      .update(notes)
      .set({ remindedAt: now, updatedAt: now })
      .where(inArray(notes.id, ids));
  }

  return withCors(
    request,
    NextResponse.json({
      reminders: dueRows.map((r) =>
        serializeNote({ ...r, remindedAt: now })
      ),
    })
  );
}
