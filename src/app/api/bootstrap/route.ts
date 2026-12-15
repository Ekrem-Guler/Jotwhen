import { NextResponse } from "next/server";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { appSettings, notes, projects, spaces, sprints } from "@/db/schema";
import { isAuthenticated, isPasswordProtectionEnabled } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { decryptSecret, maskApiKey } from "@/lib/crypto";
import {
  FREE_MONTHLY_AI_LIMIT,
  getCurrentMonthFreeUsage,
} from "@/lib/ai-agent";
import {
  serializeNote,
  serializeProject,
  serializeSpace,
  serializeSprint,
  type ClientSettings,
  type UsageStats,
} from "@/lib/serializers";

export async function OPTIONS(request: Request) {
  return handleCorsPreflight(request);
}

export async function GET(request: Request) {
  if (!(await isAuthenticated(request))) {
    return withCors(
      request,
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  const db = await ensureDbReady();

  // Watchdog: recover any note stuck in "processing" for > 45 seconds
  const staleCutoff = Date.now() - 45_000;
  await db
    .update(notes)
    .set({
      status: "error",
      summary:
        "AI processing timed out. Open the ••• menu and click Re-analyze with AI to try again.",
      updatedAt: Date.now(),
    })
    .where(and(eq(notes.status, "processing"), lt(notes.updatedAt, staleCutoff)));

  const [projectRows, sprintRows, spaceRows, noteRows, settingsRows] =
    await Promise.all([
      db
        .select()
        .from(projects)
        .orderBy(asc(projects.position), asc(projects.createdAt)),
      db.select().from(sprints).orderBy(desc(sprints.createdAt)),
      db
        .select()
        .from(spaces)
        .orderBy(asc(spaces.position), asc(spaces.createdAt)),
      db.select().from(notes).orderBy(desc(notes.createdAt)).limit(400),
      db.select().from(appSettings).where(eq(appSettings.id, "owner")),
    ]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const spendRows = await db
    .select({
      usedByok: notes.usedByok,
      total: sql<number>`COALESCE(SUM(${notes.costUsd}), 0)`,
    })
    .from(notes)
    .where(gte(notes.createdAt, monthStart))
    .groupBy(notes.usedByok);

  let monthlySystemSpendUsd = 0;
  let monthlyByokSpendUsd = 0;
  for (const row of spendRows) {
    if (row.usedByok) {
      monthlyByokSpendUsd += Number(row.total);
    } else {
      monthlySystemSpendUsd += Number(row.total);
    }
  }

  const cfg = settingsRows[0];
  const rawGemini = decryptSecret(cfg?.encryptedGeminiKey);
  const rawOpenai = decryptSecret(cfg?.encryptedOpenaiKey);
  const rawHf = decryptSecret(cfg?.encryptedHfKey);
  const rawGroq = decryptSecret(cfg?.encryptedGroqKey);
  const hasSystemKey = Boolean(
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GROQ_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.HF_TOKEN?.trim() ||
      process.env.HUGGINGFACE_API_KEY?.trim()
  );

  const settings: ClientSettings = {
    userContext: cfg?.userContext || "",
    activeProvider: cfg?.activeProvider || "gemini",
    aiLanguage: cfg?.aiLanguage || "auto",
    preferByok: cfg?.preferByok ?? true,
    hasGeminiByok: Boolean(rawGemini),
    maskedGeminiKey: maskApiKey(rawGemini),
    hasOpenaiByok: Boolean(rawOpenai),
    maskedOpenaiKey: maskApiKey(rawOpenai),
    hasHfByok: Boolean(rawHf),
    maskedHfKey: maskApiKey(rawHf),
    hfModel:
      cfg?.hfModel ||
      process.env.HF_MODEL?.trim() ||
      "meta-llama/Llama-3.1-8B-Instruct",
    hasGroqByok: Boolean(rawGroq),
    maskedGroqKey: maskApiKey(rawGroq),
    groqModel:
      cfg?.groqModel ||
      process.env.GROQ_MODEL?.trim() ||
      "llama-3.3-70b-versatile",
    hasSystemKey,
    monthlySystemBudgetUsd: cfg?.monthlySystemBudgetUsd ?? 2.0,
    passwordProtectionEnabled: isPasswordProtectionEnabled(),
  };

  const freeUsage = await getCurrentMonthFreeUsage();
  const freeCreditsRemaining = Math.max(
    0,
    FREE_MONTHLY_AI_LIMIT - freeUsage.count
  );

  const usageStats: UsageStats = {
    monthlySystemSpendUsd: Number(monthlySystemSpendUsd.toFixed(4)),
    monthlyByokSpendUsd: Number(monthlyByokSpendUsd.toFixed(4)),
    totalNotesCount: noteRows.length,
    freeCreditsUsed: freeUsage.count,
    freeCreditsLimit: FREE_MONTHLY_AI_LIMIT,
    freeCreditsRemaining,
  };

  return withCors(
    request,
    NextResponse.json({
      projects: projectRows.map(serializeProject),
      sprints: sprintRows.map(serializeSprint),
      spaces: spaceRows.map(serializeSpace),
      notes: noteRows.map(serializeNote),
      settings,
      usageStats,
    })
  );
}
