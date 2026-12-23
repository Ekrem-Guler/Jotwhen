import { NextResponse } from "next/server";
import {
  computeSessionToken,
  getSessionCookieOptions,
  isPasswordProtectionEnabled,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit, clientAddress } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const rl = checkRateLimit(`auth:${clientAddress(request)}`);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many attempts. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  if (!isPasswordProtectionEnabled()) {
    return NextResponse.json({ ok: true });
  }

  const body = (await request.json().catch(() => ({}))) as {
    password?: string;
  };
  const password = body.password || "";

  if (!verifyPassword(password)) {
    return NextResponse.json({ error: "Invalid password." }, { status: 401 });
  }

  const token = computeSessionToken(process.env.APP_PASSWORD!);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
