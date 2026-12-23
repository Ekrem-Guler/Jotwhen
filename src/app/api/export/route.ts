import { ensureDbReady } from "@/db";
import { notes, projects, spaces, sprints, reviews, aiUsage } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const db = await ensureDbReady();
  const [projectRows, spaceRows, noteRows, legacySprints, savedReviews, usageHistory] = await db.batch([
    db.select().from(projects), db.select().from(spaces),
    db.select().from(notes), db.select().from(sprints), db.select().from(reviews), db.select().from(aiUsage),
  ]);
  const date = new Date().toISOString();
  return Response.json({
    version: 2, exportedAt: date, projects: projectRows,
    spaces: spaceRows, notes: noteRows, legacySprints, savedReviews, usageHistory,
  }, { headers: {
    "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="zeronote-${date.slice(0,10)}.json"`,
  } });
}
