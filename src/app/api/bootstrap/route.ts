import { installedClients } from "@/lib/subscription";
import { NextResponse } from "next/server";
import { asc, desc, eq, gt, inArray, count } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { appSettings, noteChanges, notes, projects, revisions, spaces } from "@/db/schema";
import { isAuthenticated, isPasswordProtectionEnabled } from "@/lib/auth";
import { handleCorsPreflight, withCors } from "@/lib/cors";
import { decryptSecret, maskApiKey } from "@/lib/crypto";
import { readUsage } from "@/lib/usage";
import {
  serializeNote,
  serializeProject,
  serializeSpace,
  type ClientSettings,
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

  const capture = new URL(request.url).searchParams.get("capture");
  if (capture === "desktop" || capture === "extension") {
    const [projectRows, recent] = await Promise.all([
      db.select().from(projects).orderBy(asc(projects.position), asc(projects.createdAt)),
      db.select({ id: notes.id, projectId: notes.projectId, title: notes.title, rawText: notes.rawText })
        .from(notes).orderBy(desc(notes.createdAt)).limit(capture === "desktop" ? 40 : 60),
    ]);
    return withCors(request, NextResponse.json({ projects: projectRows.map(serializeProject), notes: recent }));
  }

  const [{ version }] = await db.select().from(revisions);
  if (new URL(request.url).searchParams.get("since") === String(version))
    return new NextResponse(null, { status: 204 });

  const since = Number(new URL(request.url).searchParams.get("delta"));
  const changes = Number.isSafeInteger(since) && since > 0 && since < version
    ? await db.select({id:noteChanges.id}).from(noteChanges).where(gt(noteChanges.version,since)).limit(201)
    : null;
  const changedIds = changes && changes.length <= 200 ? changes.map(row=>row.id) : null;
  const [projectRows, spaceRows, noteRows, settingsRows] =
    await Promise.all([
      db
        .select()
        .from(projects)
        .orderBy(asc(projects.position), asc(projects.createdAt)),
      db
        .select()
        .from(spaces)
        .orderBy(asc(spaces.position), asc(spaces.createdAt)),
      db.select().from(notes).where(changedIds ? inArray(notes.id,changedIds) : undefined).orderBy(desc(notes.createdAt)),
      db.select().from(appSettings).where(eq(appSettings.id, "owner")),
    ]);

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
    installed: installedClients(),
    mcpHiddenProjects:cfg?.mcpHiddenProjects ?? [],
    engine: cfg?.engine ?? "api",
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
      "qwen/qwen3.8-27b",
    hasSystemKey,
    monthlySystemBudgetUsd: cfg?.monthlySystemBudgetUsd ?? 2.0,
    passwordProtectionEnabled: isPasswordProtectionEnabled(),
  };

  const total = changedIds ? (await db.select({total:count()}).from(notes))[0].total : noteRows.length;
  const usageStats = await readUsage(total);

  return withCors(
    request,
    NextResponse.json({
      version, changedIds,
      projects: projectRows.map(serializeProject),
      spaces: spaceRows.map(serializeSpace),
      notes: noteRows.map(serializeNote),
      settings,
      usageStats,
    })
  );
}
