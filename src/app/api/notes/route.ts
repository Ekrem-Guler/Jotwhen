import { eq } from "drizzle-orm";
import { captureTime, captureTarget } from "@/lib/capture-time";
import { capturePolicy, parseCapture } from "@/lib/capture-policy";
import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { ensureDbReady } from "@/db";
import { notes } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { processAndEnrichNote } from "@/lib/ai-agent";
import { checkRateLimit, clientAddress, SECURITY_LIMITS } from "@/lib/rate-limit";
import { parseReminder, switchPeriod } from "@/lib/reminder-parser";
import { reminderQuestion } from "@/lib/reminder-question";
import { serializeNote } from "@/lib/serializers";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) {
    return withCors(
      request,
      NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    );
  }

  const rl = checkRateLimit(`notes:${clientAddress(request)}`);
  if (!rl.allowed) {
    return withCors(
      request,
      NextResponse.json(
        {
          error: `Rate limit reached (max ${SECURITY_LIMITS.RATE_LIMIT_MAX_REQUESTS} notes/min). Please wait ${rl.retryAfterSeconds}s.`,
        },
        { status: 429 }
      )
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    capturedAt?: number;
    text?: string;
    projectId?: string;
    parentId?: string | null;
    preferredSpaceId?: string;
    skipAnalysis?: boolean;
    useAi?: boolean;
    mode?: string;
    timeZone?: string;
    previewTime?: number;
    previewAt?: number;
    switchPeriod?: boolean;
    disableReminder?: boolean;
    remindAt?: number | null;
    remindInMinutes?: number | null;
  };

  const capture = parseCapture(typeof body.text === "string" ? body.text : "",
    body.mode ?? (body.useAi === false ? "raw" : "auto"), body.useAi !== false);
  const trimmed = capture.text;
  if (!trimmed) {
    return withCors(
      request,
      NextResponse.json({ error: "Note cannot be empty." }, { status: 400 })
    );
  }
  if (trimmed.length > SECURITY_LIMITS.MAX_TEXT_CHARS) {
    return withCors(
      request,
      NextResponse.json(
        {
          error: `Quick notes are limited to ${SECURITY_LIMITS.MAX_TEXT_CHARS} characters.`,
        },
        { status: 400 }
      )
    );
  }

  const db = await ensureDbReady();
  const now = captureTime(body.capturedAt);
  const id = typeof body.id === "string" && /^[a-f0-9-]{36}$/i.test(body.id) ? body.id : crypto.randomUUID();
  const projectId = body.projectId?.trim() || "default";
  const parentId = body.parentId?.trim() || null;

  const manual =
    typeof body.remindAt === "number" && Number.isFinite(body.remindAt)
      ? Math.round(body.remindAt)
      : typeof body.remindInMinutes === "number" &&
          Number.isFinite(body.remindInMinutes) &&
          body.remindInMinutes > 0
        ? now + Math.round(body.remindInMinutes * 60_000)
        : null;
  // Read the text at the time the preview used, even when the device clock runs ahead.
  const reference=body.previewTime && Number.isSafeInteger(body.previewTime) && body.previewTime>0 &&
    body.previewTime<=now+86400000 ? body.previewTime : now;
  let parsed = manual || body.disableReminder ? null : parseReminder(trimmed, reference, body.timeZone);
  if (parsed && body.switchPeriod===true) parsed=switchPeriod(parsed,reference,body.timeZone);
  if (!manual && !body.disableReminder && (body.switchPeriod || body.previewAt!==undefined) &&
      (!parsed || parsed.at!==body.previewAt || parsed.at<=now))
    return withCors(request,NextResponse.json({error:"Reminder changed or expired. Check the time and retry."},{status:409}));
  const remindAt = body.disableReminder ? null : manual ?? parsed?.at ?? null;

  const ask = remindAt === null && !body.disableReminder ? reminderQuestion(trimmed, Date.now(), body.timeZone) : null;

  const { useAi: shouldAnalyze, spaceId, rawOnly } = capturePolicy(capture, remindAt, body.preferredSpaceId, !!ask);
  const useAi = shouldAnalyze && !body.skipAnalysis;
  const initialRow: typeof notes.$inferInsert = {
    id,
    userId: "owner",
    ...await captureTarget(projectId,parentId,spaceId),
    rawText: trimmed,
    inputType: "text",
    status: useAi ? "processing" : "completed",
    title:
      useAi && trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed,
    summary: useAi ? "AI agent is analyzing..." : "",
    metadataJson: JSON.stringify({ rawOnly, repeat: parsed?.repeat, manualReminder: body.disableReminder === true, needsTime: ask ? true : undefined }),
    suggestedSpace: null,
    providerUsed: useAi ? "pending" : "raw-only",
    usedByok: false,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    remindAt,
    remindedAt: null,
    createdAt: now,
    updatedAt: Date.now(),
  };

  const [inserted] = await db.insert(notes).values(initialRow).onConflictDoNothing().returning({id:notes.id});
  if (!inserted) {
    const [existing] = await db.select().from(notes).where(eq(notes.id,id));
    return withCors(request, NextResponse.json({note:serializeNote(existing)}));
  }

  if (useAi) {
    after(async () => {
      await processAndEnrichNote(id, trimmed);
    });
  }

  const saved = {
    ...initialRow,
    suggestedSpace: null,
  };

  const note = serializeNote(saved as typeof notes.$inferSelect);
  return withCors(
    request,
    NextResponse.json(
      { note, ask: note.metadata.needsTime && ask ? ask : undefined },
      { status: 201 }
    )
  );
}
