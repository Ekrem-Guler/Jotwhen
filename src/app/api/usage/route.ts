import { desc } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { aiUsage } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";

export async function GET(request: Request) {
  if (!await isAuthenticated(request)) return new Response(null, { status: 401 });
  const page = Number(new URL(request.url).searchParams.get("page"));
  if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) return new Response(null, {status:400});
  const db = await ensureDbReady();
  const rows = await db.select().from(aiUsage).orderBy(desc(aiUsage.createdAt), desc(aiUsage.id))
    .limit(11).offset(page * 10);
  return Response.json({ rows: rows.slice(0,10), more: rows.length > 10 }, { headers: { "Cache-Control": "no-store" } });
}
