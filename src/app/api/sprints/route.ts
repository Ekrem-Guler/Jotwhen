import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { sprints } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { serializeSprint } from "@/lib/serializers";

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    projectId?: string;
    name?: string;
    goal?: string;
    durationDays?: number;
  };

  const projectId = body.projectId?.trim() || "default";
  const durationDays =
    typeof body.durationDays === "number" &&
    body.durationDays >= 1 &&
    body.durationDays <= 30
      ? Math.round(body.durationDays)
      : 7;

  const db = await ensureDbReady();
  const existing = await db
    .select()
    .from(sprints)
    .where(eq(sprints.projectId, projectId));

  // Ensure only one active sprint per project
  const active = existing.find((s) => s.status === "active");
  if (active) {
    return NextResponse.json({ sprint: serializeSprint(active) });
  }

  const now = Date.now();
  const nextNumber = existing.length + 1;
  const name = (body.name || `Sprint ${nextNumber}`).trim().slice(0, 48);
  const goal = (body.goal || "").trim().slice(0, 160);

  const newSprint: typeof sprints.$inferInsert = {
    id: `spr_${crypto.randomUUID().slice(0, 8)}`,
    userId: "owner",
    projectId,
    name,
    goal,
    status: "active",
    startsAt: now,
    endsAt: now + durationDays * 86_400_000,
    completedAt: null,
    createdAt: now,
  };

  await db.insert(sprints).values(newSprint);
  return NextResponse.json(
    { sprint: serializeSprint(newSprint as typeof sprints.$inferSelect) },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing sprint id." }, { status: 400 });
  }
  const db = await ensureDbReady();
  await db
    .delete(sprints)
    .where(and(eq(sprints.id, id), eq(sprints.userId, "owner")));
  return NextResponse.json({ ok: true });
}
