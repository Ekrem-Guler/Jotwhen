import { NextResponse } from "next/server";

export function getExtensionCorsHeaders(
  request: Request
): Record<string, string> {
  const origin = request.headers.get("origin") || "";
  const isAllowed =
    origin.startsWith("moz-extension://") ||
    origin.startsWith("chrome-extension://") ||
    origin === "http://localhost:3000" ||
    origin === "http://127.0.0.1:3000";

  if (!isAllowed) return {};

  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-zeronote-password",
    Vary: "Origin",
  };
}

// Browsers send Origin with every cross-site write, including the "simple"
// requests that skip a CORS preflight. Native clients send no Origin.
export function isCrossSiteWrite(request: Request): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  const origin = request.headers.get("origin");
  if (!origin || getExtensionCorsHeaders(request)["Access-Control-Allow-Origin"]) return false;
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export function withCors(
  request: Request,
  response: NextResponse
): NextResponse {
  const headers = getExtensionCorsHeaders(request);
  for (const [k, v] of Object.entries(headers)) {
    response.headers.set(k, v);
  }
  return response;
}

export function handleCorsPreflight(request: Request): NextResponse {
  const headers = getExtensionCorsHeaders(request);
  return new NextResponse(null, { status: 204, headers });
}
