import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, projects, reviews, trash } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { serializeProject } from "@/lib/serializers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
  };

  const db = await ensureDbReady();
  const existing = await db.select().from(projects).where(eq(projects.id, id));
  const row = existing[0];
  if (!row) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const nextName = body.name?.trim().slice(0, 40) || row.name;
  const nextDesc =
    typeof body.description === "string"
      ? body.description.trim().slice(0, 200)
      : row.description;

  await db
    .update(projects)
    .set({ name: nextName, description: nextDesc })
    .where(eq(projects.id, id));

  const updated = await db.select().from(projects).where(eq(projects.id, id));
  return NextResponse.json({ project: serializeProject(updated[0]!) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "move";
  const targetProjectId =
    url.searchParams.get("targetProjectId")?.trim() || "default";

  const db = await ensureDbReady();
  const rows = await db.select().from(projects).where(eq(projects.id, id));
  const project = rows[0];

  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  if (project.isDefault || id === "default") {
    return NextResponse.json(
      { error: "The default project cannot be deleted." },
      { status: 400 }
    );
  }

  const moved = await db.transaction(async tx => {
    if (mode === "delete_all") {
      const rows = await tx.select().from(notes).where(eq(notes.projectId, id));
      const history = await tx.delete(reviews).where(eq(reviews.projectId, id)).returning();
      await tx.insert(trash).values({
        id, title: project.name, deletedAt: Date.now(), payload: { rows, project, reviews: history },
      });
      await tx.delete(notes).where(eq(notes.projectId, id));
    } else {
      const target = targetProjectId === id ? "default" : targetProjectId;
      if (!(await tx.select().from(projects).where(eq(projects.id, target))).length) return false;
      await tx.update(reviews).set({ projectId: target }).where(eq(reviews.projectId, id));
      await tx.update(notes).set({ projectId: target, updatedAt: Date.now() }).where(eq(notes.projectId, id));
    }
    await tx.delete(projects).where(eq(projects.id, id));
    return true;
  });
  return NextResponse.json({ ok: moved }, { status: moved ? 200 : 409 });
}
