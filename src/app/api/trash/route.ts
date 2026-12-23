import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { notes, projects, reviews, spaces, trash } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";

const cutoff = () => Date.now() - 30 * 86400000;

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const db = await ensureDbReady();
  await db.delete(trash).where(lt(trash.deletedAt, cutoff()));
  return Response.json(await db.select({
    id: trash.id, title: trash.title, deletedAt: trash.deletedAt,
  }).from(trash).orderBy(desc(trash.deletedAt)), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const id = (await request.json().catch(() => null))?.id;
  if (typeof id !== "string") return new Response(null, { status: 400 });
  const db = await ensureDbReady();
  const restored = await db.transaction(async tx => {
    const [item] = await tx.select().from(trash).where(eq(trash.id, id));
    if (!item || item.deletedAt < cutoff()) return false;
    const { project, rows, children } = item.payload;
    if (project) await tx.insert(projects).values(project).onConflictDoNothing();
    for (const review of item.payload.reviews ?? []) await tx.insert(reviews).values(review).onConflictDoNothing();
    const projectIds = new Set((await tx.select().from(projects)).map(p => p.id));
    const spaceIds = new Set((await tx.select().from(spaces)).map(s => s.id));
    const restoredIds = new Set(rows.map(n => n.id));
    for (const row of rows) {
      if (!projectIds.has(row.projectId)) row.projectId = "default";
      if (!spaceIds.has(row.spaceId)) row.spaceId = "ideas";
      if (row.parentId && !restoredIds.has(row.parentId)) {
        const [parent] = await tx.select().from(notes).where(eq(notes.id, row.parentId));
        if (parent?.projectId !== row.projectId) row.parentId = null;
      }
      if (row.status === "processing") {
        row.status = "error";
        row.summary = "Analysis interrupted. Re-analyze to retry.";
      }
      await tx.insert(notes).values({ ...row, updatedAt: Date.now() }).onConflictDoNothing();
    }
    for (const child of children ?? []) {
      await tx.update(notes).set({ parentId: rows[0].id, updatedAt: Date.now() }).where(and(
        eq(notes.id, child), eq(notes.projectId, rows[0].projectId), isNull(notes.parentId)
      ));
    }
    await tx.delete(trash).where(eq(trash.id, id));
    return true;
  });
  return Response.json({ restored }, { status: restored ? 200 : 404 });
}
