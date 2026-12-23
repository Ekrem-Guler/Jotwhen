import { and, count, eq, inArray, lt } from "drizzle-orm";
import { z } from "zod";
import { ensureDbReady } from "@/db";
import { notes } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { serializeNote } from "@/lib/serializers";
import { readUsage } from "@/lib/usage";

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const ids = z.array(z.string().max(100)).min(1).max(50)
    .safeParse(await request.json().catch(() => null));
  if (!ids.success) return new Response(null, { status: 400 });
  const db = await ensureDbReady();
  const selected = inArray(notes.id, ids.data);
  const cutoff = Date.now() - 80_000;
  const rows = await db.select().from(notes).where(selected);
  if (rows.some(n => n.status === "processing" && n.updatedAt < cutoff)) {
    await db.update(notes).set({
      status: "error", updatedAt: Date.now(),
      summary: "AI processing timed out. Choose Re-analyze with AI to retry.",
    }).where(and(selected, eq(notes.status, "processing"), lt(notes.updatedAt, cutoff)));
    return Response.json({ updates: [] });
  }
  const updates = rows.filter(n => n.status !== "processing").map(serializeNote);
  const missing = ids.data.filter(id => !rows.some(n => n.id === id));
  const usage = updates.length ? await readUsage((await db.select({ value: count() }).from(notes))[0].value) : null;
  return Response.json({ updates, missing, usage });
}
