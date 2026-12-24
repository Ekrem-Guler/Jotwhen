import { captureTime, captureTarget } from "@/lib/capture-time";
import { capturePolicy, parseCapture } from "@/lib/capture-policy";
import { recordUsage } from "@/lib/usage";
import { eq } from "drizzle-orm";
import { parseReminder } from "@/lib/reminder-parser";
import { reminderQuestion } from "@/lib/reminder-question";
import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { ensureDbReady } from "@/db";
import { notes } from "@/db/schema";
import { isAuthenticated } from "@/lib/auth";
import { processAndEnrichNote, transcribeVoiceNote } from "@/lib/ai-agent";
import { checkRateLimit, clientAddress, SECURITY_LIMITS } from "@/lib/rate-limit";
import { serializeNote } from "@/lib/serializers";

export async function POST(request: Request) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const rl = checkRateLimit(`notes:${clientAddress(request)}`);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Rate limit reached. Please wait ${rl.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  const formData = await request.formData().catch(() => null);
  const mode = formData?.get("mode") ?? (formData?.get("useAi") === "false" ? "raw" : "auto");
  const time = Number(formData?.get("remindAt"));
  const requestId = String(formData?.get("id") || "");
  const id = /^[a-f0-9-]{36}$/i.test(requestId) ? requestId : crypto.randomUUID();
  const db = await ensureDbReady();
  const [existing] = await db.select().from(notes).where(eq(notes.id, id));
  if (existing) return NextResponse.json({ note: serializeNote(existing) });
  const audioFile = formData?.get("audio");
  const projectId =
    (typeof formData?.get("projectId") === "string"
      ? (formData.get("projectId") as string).trim()
      : "") || "default";
  const parentId =
    (typeof formData?.get("parentId") === "string"
      ? (formData.get("parentId") as string).trim()
      : "") || null;

  if (!audioFile || !(audioFile instanceof Blob)) {
    return NextResponse.json(
      { error: "Audio file not found." },
      { status: 400 }
    );
  }

  if (audioFile.size === 0) {
    return NextResponse.json({ error: "Audio recording is empty." }, { status: 400 });
  }

  if (audioFile.size > SECURITY_LIMITS.MAX_AUDIO_BYTES) {
    return NextResponse.json(
      {
        error: `Audio file is too large (max ${SECURITY_LIMITS.MAX_AUDIO_SECONDS} seconds).`,
      },
      { status: 400 }
    );
  }

  try {
    const arrayBuffer = await audioFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const mimeType = audioFile.type || "audio/webm";

    const tr = await transcribeVoiceNote(bytes, mimeType);
    const logVoice = (kind:string) => recordUsage(kind, tr.providerUsed, tr.usedByok, tr.costUsd, tr.inputTokens, tr.outputTokens);
    if (!tr.transcript) {
      await logVoice("Transcription");
      return NextResponse.json(
        { error: "No clear speech detected in the recording." },
        { status: 422 }
      );
    }

    const now = captureTime(Number(formData?.get("capturedAt")));

    const disabled = formData?.get("disableReminder") === "true";
    const manual = Number.isFinite(time) && time > 0 ? time : null;
    const parsed = manual || disabled ? null : parseReminder(tr.transcript, now, String(formData?.get("timeZone") || ""));
    const remindAt = disabled ? null : manual ?? parsed?.at ?? null;
    const ask = remindAt === null && !disabled && !!reminderQuestion(tr.transcript);
    const { useAi, spaceId, rawOnly } = capturePolicy(parseCapture(tr.transcript, mode, false), remindAt,
      String(formData?.get("preferredSpaceId") || "") || undefined, ask);
    // One free credit per note. Enriched voice notes count at analysis time.
    await logVoice(useAi ? "Transcription" : "Voice note");
    const initialRow: typeof notes.$inferInsert = {
      id,
      userId: "owner",
      ...await captureTarget(projectId,parentId,spaceId),
      remindAt,
      rawText: tr.transcript,
      inputType: "voice",
      status: useAi ? "processing" : "completed",
      title:
        tr.transcript.length > 60
          ? `${tr.transcript.slice(0, 57)}...`
          : tr.transcript,
      summary: useAi ? "Voice note transcribed, AI agent is structuring..." : "",
      metadataJson: JSON.stringify({ manualSpace: !useAi, rawOnly, repeat: parsed?.repeat, manualReminder: disabled, needsTime: ask || undefined }),
      suggestedSpace: null,
      providerUsed: tr.providerUsed,
      usedByok: tr.usedByok,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: tr.costUsd,
      createdAt: now,
      updatedAt: Date.now(),
    };

    await db.insert(notes).values(initialRow);

    if (useAi) after(async () => {
      await processAndEnrichNote(id, tr.transcript, tr.costUsd);
    });

    return NextResponse.json(
      { note: serializeNote(initialRow as typeof notes.$inferSelect) },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process voice note.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
