const DEFAULT_MODEL = "openai/gpt-oss-20b";

const securityHeaders = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function getEnv(name) {
  if (typeof globalThis.Netlify?.env?.get === "function") {
    return globalThis.Netlify.env.get(name)?.trim() || "";
  }
  return process.env[name]?.trim() || "";
}

export default async function handler() {
  const apiKey = getEnv("DEMO_API_KEY") || getEnv("GROQ_API_KEY");
  const model = getEnv("DEMO_MODEL") || DEFAULT_MODEL;
  return Response.json(
    { enabled: Boolean(apiKey), model },
    { status: 200, headers: securityHeaders }
  );
}

export const config = {
  path: "/api/status",
  method: "GET",
};
