import { gte, sql } from "drizzle-orm";
import { ensureDbReady } from "@/db";
import { aiUsage, type AIProviderName } from "@/db/schema";
import type { UsageStats } from "./serializers";
import { FREE_MONTHLY_AI_LIMIT } from "./providers";

export async function readUsage(totalNotesCount: number): Promise<UsageStats> {
  const db = await ensureDbReady();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const spendRows = await db
    .select({
      usedByok: aiUsage.usedByok,
      credits: sql<number>`SUM(CASE WHEN ${aiUsage.kind} != 'Transcription' THEN 1 ELSE 0 END)`,
      total: sql<number>`COALESCE(SUM(${aiUsage.costUsd}), 0)`,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, monthStart))
    .groupBy(aiUsage.usedByok);

  let monthlySystemSpendUsd = 0;
  let monthlyByokSpendUsd = 0;
  for (const row of spendRows) {
    if (row.usedByok) {
      monthlyByokSpendUsd += Number(row.total);
    } else {
      monthlySystemSpendUsd += Number(row.total);
    }
  }

  const credits = Number(spendRows.find(row => !row.usedByok)?.credits ?? 0);
  const freeCreditsRemaining = Math.max(
    0,
    FREE_MONTHLY_AI_LIMIT - credits
  );

  return {
    monthlySystemSpendUsd: Number(monthlySystemSpendUsd.toFixed(4)),
    monthlyByokSpendUsd: Number(monthlyByokSpendUsd.toFixed(4)),
    totalNotesCount,
    freeCreditsUsed: credits,
    freeCreditsLimit: FREE_MONTHLY_AI_LIMIT,
    freeCreditsRemaining,
  };

}

export function estimateCostUsd(
  provider: AIProviderName,
  inputTokens: number,
  outputTokens: number,
  usedSearch: boolean
): number {
  // Conservative unit-cost estimates
  const inRatePerMillion = provider === "huggingface" ? 0.05 : 0.15;
  const outRatePerMillion = provider === "huggingface" ? 0.15 : 0.6;
  const tokenCost =
    (inputTokens / 1_000_000) * inRatePerMillion +
    (outputTokens / 1_000_000) * outRatePerMillion;
  const searchCost = usedSearch ? 0.002 : 0;
  return Number((tokenCost + searchCost).toFixed(6));
}

export async function recordUsage(kind: string, model: string, usedByok: boolean,
  costUsd: number, inputTokens = 0, outputTokens = 0) {
  const db = await ensureDbReady();
  await db.insert(aiUsage).values({
    id: crypto.randomUUID(), kind, model, usedByok, costUsd, inputTokens, outputTokens, createdAt: Date.now(),
  });
}
