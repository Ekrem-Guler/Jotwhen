import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";

// Settings of the computer Jotwhen runs on. The jotwhen command does the work,
// so the page, the terminal and the assistant all behave the same.
async function run(request: Request, change: { startup?: boolean; shortcut?: string }) {
  if (!(await isAuthenticated(request))) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  // Set by desktop/background.mjs. A hosted copy has no computer to set up.
  const bin = process.env.JOTWHEN_BIN;
  if (!bin) return NextResponse.json({ startup: null, shortcut: null });
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [bin, "desktop", JSON.stringify(change)], { timeout: 15000, windowsHide: true });
    return NextResponse.json(JSON.parse(stdout), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const reason = (error as { stderr?: string }).stderr?.trim().split("\n").at(-1);
    return NextResponse.json({ error: reason || "Could not change this setting." }, { status: 500 });
  }
}

export const GET = (request: Request) => run(request, {});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return run(request, {
    ...(typeof body?.startup === "boolean" ? { startup: body.startup } : {}),
    ...(typeof body?.shortcut === "string" ? { shortcut: body.shortcut } : {}),
  });
}
