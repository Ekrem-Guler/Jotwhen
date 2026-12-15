import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, sprints } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { serializeSprint } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "complete";
    name?: string;
    goal?: string;
  };

  const db = await ensureDbReady();
  const rows = await db.select().from(sprints).where(eq(sprints.id, id));
  const sprint = rows[0];
  if (!sprint) {
    return NextResponse.json({ error: "Sprint not found." }, { status: 404 });
  }

  const now = Date.now();
  if (body.action === "complete") {
    // Move unfinished notes in this sprint back to backlog (sprintId = null)
    await db
      .update(notes)
      .set({ sprintId: null, updatedAt: now })
      .where(and(eq(notes.sprintId, id), ne(notes.boardStage, "done")));

    await db
      .update(sprints)
      .set({ status: "completed", completedAt: now })
      .where(eq(sprints.id, id));
  } else {
    await db
      .update(sprints)
      .set({
        name: body.name?.trim().slice(0, 48) || sprint.name,
        goal:
          typeof body.goal === "string"
            ? body.goal.trim().slice(0, 160)
            : sprint.goal,
      })
      .where(eq(sprints.id, id));
  }

  const updated = await db.select().from(sprints).where(eq(sprints.id, id));
  return NextResponse.json({ sprint: serializeSprint(updated[0]!) });
}
