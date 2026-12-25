import { installedClients } from "@/lib/subscription";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { appSettings, type AILanguageMode, type AIProviderName } from "@/db/schema";
import { isAuthenticated, isPasswordProtectionEnabled } from "@/lib/auth";
import { canEncrypt, decryptSecret, encryptSecret, maskApiKey } from "@/lib/crypto";
import type { ClientSettings } from "@/lib/serializers";

export async function PUT(request: Request) {
  if (!(await isAuthenticated(request))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    mcpHiddenProjects?: string[];
    engine?: ClientSettings["engine"];
    userContext?: string;
    activeProvider?: AIProviderName;
    aiLanguage?: AILanguageMode;
    preferByok?: boolean;
    geminiApiKey?: string;
    clearGeminiKey?: boolean;
    openaiApiKey?: string;
    clearOpenaiKey?: boolean;
    hfApiKey?: string;
    clearHfKey?: boolean;
    hfModel?: string;
    groqApiKey?: string;
    clearGroqKey?: boolean;
    groqModel?: string;
    monthlySystemBudgetUsd?: number;
  };

  const db = await ensureDbReady();
  const existingRows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, "owner"));
  const current = existingRows[0];
  const mcpHiddenProjects = body.mcpHiddenProjects ?? current?.mcpHiddenProjects ?? [];
  if (!Array.isArray(mcpHiddenProjects) || !mcpHiddenProjects.every(id=>typeof id==="string" && id.length<=256))
    return NextResponse.json({error:"Invalid project selection."},{status:400});
  const nextEngine = body.engine ?? current?.engine ?? "api";
  if (nextEngine !== "api" && (nextEngine !== "claude" && nextEngine !== "codex" || !installedClients()[nextEngine]))
    return NextResponse.json({error:"Install the selected CLI first."},{status:400});

  if ([body.geminiApiKey, body.openaiApiKey, body.hfApiKey, body.groqApiKey].some(key => key?.trim()) && !canEncrypt())
    return NextResponse.json({error:"Set ENCRYPTION_SECRET or check the encryption.key file next to the database before saving an API key."},{status:400});

  let nextEncryptedGemini = current?.encryptedGeminiKey || "";
  if (body.clearGeminiKey) {
    nextEncryptedGemini = "";
  } else if (body.geminiApiKey && body.geminiApiKey.trim().length > 0) {
    nextEncryptedGemini = encryptSecret(body.geminiApiKey.trim());
  }

  let nextEncryptedOpenai = current?.encryptedOpenaiKey || "";
  if (body.clearOpenaiKey) {
    nextEncryptedOpenai = "";
  } else if (body.openaiApiKey && body.openaiApiKey.trim().length > 0) {
    nextEncryptedOpenai = encryptSecret(body.openaiApiKey.trim());
  }

  let nextEncryptedHf = current?.encryptedHfKey || "";
  if (body.clearHfKey) {
    nextEncryptedHf = "";
  } else if (body.hfApiKey && body.hfApiKey.trim().length > 0) {
    nextEncryptedHf = encryptSecret(body.hfApiKey.trim());
  }

  const nextHfModel =
    typeof body.hfModel === "string" && body.hfModel.trim().length > 0
      ? body.hfModel.trim().slice(0, 100)
      : (current?.hfModel || "meta-llama/Llama-3.1-8B-Instruct");

  let nextEncryptedGroq = current?.encryptedGroqKey || "";
  if (body.clearGroqKey) {
    nextEncryptedGroq = "";
  } else if (body.groqApiKey && body.groqApiKey.trim().length > 0) {
    nextEncryptedGroq = encryptSecret(body.groqApiKey.trim());
  }

  const nextGroqModel =
    typeof body.groqModel === "string" && body.groqModel.trim().length > 0
      ? body.groqModel.trim().slice(0, 100)
      : (current?.groqModel || "qwen/qwen3.8-27b");

  const nextProvider: AIProviderName =
    body.activeProvider === "openai" ||
    body.activeProvider === "gemini" ||
    body.activeProvider === "groq" ||
    body.activeProvider === "huggingface"
      ? body.activeProvider
      : (current?.activeProvider ?? "gemini");

  const nextLanguage: AILanguageMode =
    body.aiLanguage === "tr" ||
    body.aiLanguage === "en" ||
    body.aiLanguage === "auto"
      ? body.aiLanguage
      : (current?.aiLanguage ?? "auto");

  const nextBudget =
    typeof body.monthlySystemBudgetUsd === "number" &&
    Number.isFinite(body.monthlySystemBudgetUsd) &&
    body.monthlySystemBudgetUsd >= 0.1
      ? Number(body.monthlySystemBudgetUsd.toFixed(2))
      : (current?.monthlySystemBudgetUsd ?? 2.0);

  const nextContext =
    typeof body.userContext === "string"
      ? body.userContext.slice(0, 600)
      : (current?.userContext ?? "");

  const nextPreferByok =
    typeof body.preferByok === "boolean"
      ? body.preferByok
      : (current?.preferByok ?? true);

  await db
    .update(appSettings)
    .set({
      mcpHiddenProjects, engine:nextEngine,
      userContext: nextContext,
      activeProvider: nextProvider,
      aiLanguage: nextLanguage,
      preferByok: nextPreferByok,
      encryptedGeminiKey: nextEncryptedGemini,
      encryptedOpenaiKey: nextEncryptedOpenai,
      encryptedHfKey: nextEncryptedHf,
      hfModel: nextHfModel,
      encryptedGroqKey: nextEncryptedGroq,
      groqModel: nextGroqModel,
      monthlySystemBudgetUsd: nextBudget,
      updatedAt: Date.now(),
    })
    .where(eq(appSettings.id, "owner"));

  const rawGemini = decryptSecret(nextEncryptedGemini);
  const rawOpenai = decryptSecret(nextEncryptedOpenai);
  const rawHf = decryptSecret(nextEncryptedHf);
  const rawGroq = decryptSecret(nextEncryptedGroq);
  const hasSystemKey = Boolean(
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GROQ_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim() ||
      process.env.HF_TOKEN?.trim() ||
      process.env.HUGGINGFACE_API_KEY?.trim()
  );

  const settings: ClientSettings = {
    installed: installedClients(),
    mcpHiddenProjects, engine: nextEngine,
    userContext: nextContext,
    activeProvider: nextProvider,
    aiLanguage: nextLanguage,
    preferByok: nextPreferByok,
    hasGeminiByok: Boolean(rawGemini),
    maskedGeminiKey: maskApiKey(rawGemini),
    hasOpenaiByok: Boolean(rawOpenai),
    maskedOpenaiKey: maskApiKey(rawOpenai),
    hasHfByok: Boolean(rawHf),
    maskedHfKey: maskApiKey(rawHf),
    hfModel: nextHfModel,
    hasGroqByok: Boolean(rawGroq),
    maskedGroqKey: maskApiKey(rawGroq),
    groqModel: nextGroqModel,
    hasSystemKey,
    monthlySystemBudgetUsd: nextBudget,
    passwordProtectionEnabled: isPasswordProtectionEnabled(),
  };

  return NextResponse.json({ settings });
}
