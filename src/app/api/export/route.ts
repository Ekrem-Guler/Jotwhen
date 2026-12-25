import { isAuthenticated } from "@/lib/auth";
import { backupData } from "@/lib/backup";

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const data = await backupData();
  return Response.json(data, { headers: {
    "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="jotwhen-${data.exportedAt.slice(0,10)}.json"`,
  } });
}
