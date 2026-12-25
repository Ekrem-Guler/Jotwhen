import { isAuthenticated } from "@/lib/auth";
import { backupStatus, setBackupFolder } from "@/lib/backup";

const status = () => Response.json(backupStatus(), { headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  return status();
}

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) return new Response(null, { status: 401 });
  const body = await request.json().catch(() => null);
  const folder = typeof body?.folder === "string" ? body.folder.trim() : body?.folder;
  if (folder !== null && !(typeof folder === "string" && folder && folder.length < 1000))
    return Response.json({ error: "Choose a folder." }, { status: 400 });
  try { await setBackupFolder(folder); }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: 400 }); }
  return status();
}
