import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { and, eq, gte, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { appSettings, aiUsage, type AILanguageMode, type AIProviderName } from "@/db/schema";
import { decryptSecret } from "./crypto";

const GEMINI_FALLBACK_MODELS = Array.from(
  new Set([
    ...(process.env.GEMINI_MODEL?.trim()
      ? [process.env.GEMINI_MODEL.trim()]
      : []),
    "gemini-3-flash-preview",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
  ])
);
export const OPENAI_MODEL = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
const DEFAULT_HF_MODEL =
  process.env.HF_MODEL?.trim() || "meta-llama/Llama-3.1-8B-Instruct";
export const HF_ROUTER_BASE_URL = "https://router.huggingface.co/v1";
const DEFAULT_GROQ_MODEL =
  process.env.GROQ_MODEL?.trim() || "qwen/qwen3.8-27b";
export const GROQ_FALLBACK_MODELS = ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"];
export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
export const FREE_MONTHLY_AI_LIMIT = Math.max(
  1,
  Number(process.env.FREE_MONTHLY_AI_LIMIT || "15") || 15
);

export function isRetriableModelError(err: unknown): boolean {
  const name = err instanceof Error ? err.name.toLowerCase() : "";
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    name.includes("abort") ||
    name.includes("timeout") ||
    msg.includes("aborted") ||
    msg.includes("timed out") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("not found") ||
    msg.includes("does not exist") ||
    msg.includes("decommissioned") ||
    msg.includes("404") ||
    msg.includes("is not supported") ||
    msg.includes("deprecated")
  );
}

export async function runWithGeminiFallback<T>(
  apiKey: string,
  fn: (
    modelId: string,
    google: ReturnType<typeof createGoogleGenerativeAI>
  ) => Promise<T>
): Promise<{ value: T; modelUsed: string }> {
  const google = createGoogleGenerativeAI({ apiKey });
  let lastError: unknown;
  for (const modelId of GEMINI_FALLBACK_MODELS) {
    try {
      const value = await fn(modelId, google);
      return { value, modelUsed: modelId };
    } catch (err) {
      lastError = err;
      if (!isRetriableModelError(err)) {
        throw err;
      }
    }
  }
  throw lastError ?? new Error("All Gemini models are currently overloaded.");
}

export interface ResolvedCredentials {
  subscription?: "claude" | "codex";
  provider: AIProviderName;
  apiKey: string;
  hfModel: string;
  groqModel: string;
  aiLanguage: AILanguageMode;
  usedByok: boolean;
  budgetExceeded: boolean;
  freeQuotaExceeded: boolean;
  userContext: string;
}

export async function getCurrentMonthFreeUsage(): Promise<{
  count: number;
  spendUsd: number;
}> {
  const db = await ensureDbReady();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const rows = await db
    .select({
      count: sql<number>`SUM(CASE WHEN ${aiUsage.kind} != 'Transcription' THEN 1 ELSE 0 END)`,
      total: sql<number>`COALESCE(SUM(${aiUsage.costUsd}), 0)`,
    })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.usedByok, false),
        gte(aiUsage.createdAt, monthStart)
      )
    );

  return {
    count: Number(rows[0]?.count ?? 0),
    spendUsd: Number(rows[0]?.total ?? 0),
  };
}

export async function resolveCredentials(): Promise<ResolvedCredentials> {
  const db = await ensureDbReady();
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, "owner"));
  const settings = rows[0];

  const preferredProvider: AIProviderName = settings?.activeProvider || "gemini";
  const aiLanguage: AILanguageMode = settings?.aiLanguage || "auto";
  const userContext = settings?.userContext?.trim() || "";
  const hfModel = settings?.hfModel?.trim() || DEFAULT_HF_MODEL;
  const groqModel = settings?.groqModel?.trim() || DEFAULT_GROQ_MODEL;
  if (settings?.engine === "claude" || settings?.engine === "codex") {
    return {subscription:settings.engine,provider:preferredProvider,apiKey:"",aiLanguage,userContext,hfModel,groqModel,
      usedByok:false,budgetExceeded:false,freeQuotaExceeded:false};
  }
  const byokGemini = decryptSecret(settings?.encryptedGeminiKey);
  const byokOpenai = decryptSecret(settings?.encryptedOpenaiKey);
  const byokHf = decryptSecret(settings?.encryptedHfKey);
  const byokGroq = decryptSecret(settings?.encryptedGroqKey);
  const sysGemini = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() || "";
  const sysOpenai = process.env.OPENAI_API_KEY?.trim() || "";
  const sysGroq = process.env.GROQ_API_KEY?.trim() || "";
  const sysHf =
    process.env.HF_TOKEN?.trim() ||
    process.env.HUGGINGFACE_API_KEY?.trim() ||
    "";

  const getKeyByProvider = (
    p: AIProviderName,
    map: Record<AIProviderName, string>
  ) => map[p] || "";

  const byokMap: Record<AIProviderName, string> = {
    gemini: byokGemini,
    groq: byokGroq,
    huggingface: byokHf,
    openai: byokOpenai,
  };
  const sysMap: Record<AIProviderName, string> = {
    gemini: sysGemini,
    groq: sysGroq,
    huggingface: sysHf,
    openai: sysOpenai,
  };

  // 1. Prefer BYOK for the selected provider first
  const chosenByokKey = getKeyByProvider(preferredProvider, byokMap);
  const chosenSystemKey = getKeyByProvider(preferredProvider, sysMap);

  if (settings?.preferByok !== false) {
    if (chosenByokKey) {
      return {
        provider: preferredProvider,
        apiKey: chosenByokKey,
        hfModel,
        groqModel,
        aiLanguage,
        usedByok: true,
        budgetExceeded: false,
        freeQuotaExceeded: false,
        userContext,
      };
    }
    if (!chosenSystemKey) {
      const otherOrder: AIProviderName[] = [
        "groq",
        "huggingface",
        "gemini",
        "openai",
      ];
      for (const p of otherOrder) {
        if (byokMap[p]) {
          return {
            provider: p,
            apiKey: byokMap[p],
            hfModel,
            groqModel,
            aiLanguage,
            usedByok: true,
            budgetExceeded: false,
            freeQuotaExceeded: false,
            userContext,
          };
        }
      }
    }
  }

  // 2. Built-in Free Tier (Server System Key with Note Count Limit + Monthly USD Cap)
  const systemOrder: AIProviderName[] = [
    preferredProvider,
    "groq",
    "huggingface",
    "gemini",
    "openai",
  ];
  const matchedSystemProvider = systemOrder.find((p) => Boolean(sysMap[p]));

  if (!matchedSystemProvider) {
    return {
      provider: preferredProvider,
      apiKey: "",
      hfModel,
      groqModel,
      aiLanguage,
      usedByok: false,
      budgetExceeded: false,
      freeQuotaExceeded: false,
      userContext,
    };
  }

  const resolvedSystemProvider = matchedSystemProvider;
  const systemKey = sysMap[matchedSystemProvider];

  const budgetCap = settings?.monthlySystemBudgetUsd ?? 2.0;
  const { count: freeUsedCount, spendUsd: spentThisMonth } =
    await getCurrentMonthFreeUsage();

  if (freeUsedCount >= FREE_MONTHLY_AI_LIMIT) {
    return {
      provider: resolvedSystemProvider,
      apiKey: "",
      hfModel,
      groqModel,
      aiLanguage,
      usedByok: false,
      budgetExceeded: false,
      freeQuotaExceeded: true,
      userContext,
    };
  }

  if (spentThisMonth >= budgetCap) {
    return {
      provider: resolvedSystemProvider,
      apiKey: "",
      hfModel,
      groqModel,
      aiLanguage,
      usedByok: false,
      budgetExceeded: true,
      freeQuotaExceeded: false,
      userContext,
    };
  }

  return {
    provider: resolvedSystemProvider,
    apiKey: systemKey,
    hfModel,
    groqModel,
    aiLanguage,
    usedByok: false,
    budgetExceeded: false,
    freeQuotaExceeded: false,
    userContext,
  };
}

