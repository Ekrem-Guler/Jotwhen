/**
 * Lightweight natural-language reminder parser (Turkish & English).
 * Extracts explicit reminder times like:
 * - "15 dk sonra hatırlat", "3 saat sonra", "2 gün sonra"
 * - "in 15 minutes", "in 3 hours", "in 30m", "in 2h"
 * - "yarın 14:30", "bugün 18:00", "tomorrow 10:00", "at 17:30"
 */

export function parseNaturalReminderMs(
  text: string,
  nowMs = Date.now()
): number | null {
  const lower = text.toLowerCase();

  // 1. Relative Turkish: "3 saat sonra", "15 dk sonra", "5 dakikaya", "2 saate", "20 dk'ya"
  const trRel = lower.match(
    /(\d+)\s*(saniye|sn|dakika|dk|saat|gün|gun)(?:\s*sonra|['’]?(?:ya|ye|a|e)\b)/i
  );
  if (trRel) {
    const amount = Number(trRel[1]);
    const unit = trRel[2]!;
    if (Number.isFinite(amount) && amount > 0) {
      if (unit === "saniye" || unit === "sn") return nowMs + amount * 1_000;
      if (unit === "dakika" || unit === "dk") return nowMs + amount * 60_000;
      if (unit === "saat") return nowMs + amount * 3_600_000;
      if (unit === "gün" || unit === "gun") return nowMs + amount * 86_400_000;
    }
  }

  // 2. Relative English: "in 15 min", "in 3 hours", "in 2h", "in 30m", "in 2 days"
  const enRel = lower.match(
    /\bin\s+(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)\b/i
  );
  if (enRel) {
    const amount = Number(enRel[1]);
    const unit = enRel[2]!;
    if (Number.isFinite(amount) && amount > 0) {
      if (unit.startsWith("s")) return nowMs + amount * 1_000;
      if (unit.startsWith("m")) return nowMs + amount * 60_000;
      if (unit.startsWith("h")) return nowMs + amount * 3_600_000;
      if (unit.startsWith("d")) return nowMs + amount * 86_400_000;
    }
  }

  // 3. Explicit clock time with optional tomorrow/today ("yarın 14:30", "23 33'de", "23.33'te", "saat 18:30 hatırlat")
  const hasReminderCue =
    /(hatırlat|hatirlat|bildirim|alarm|remind|notify|alert)/i.test(lower);
  const timeMatch =
    lower.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/) ||
    (hasReminderCue
      ? lower.match(/\b([01]?\d|2[0-3])\s+([0-5]\d)(?:['’]?(?:da|de|ta|te))?\b/)
      : null);
  const isTomorrow = /\b(yarın|yarin|tomorrow)\b/i.test(lower);

  if (timeMatch && (hasReminderCue || isTomorrow || /\b(bugün|bugun|today|saat|at)\b/i.test(lower))) {
    const hours = Number(timeMatch[1]);
    const mins = Number(timeMatch[2]);
    const target = new Date(nowMs);
    if (isTomorrow) {
      target.setDate(target.getDate() + 1);
    }
    target.setHours(hours, mins, 0, 0);
    if (!isTomorrow && target.getTime() <= nowMs) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }

  // 4. "yarın hatırlat" / "remind me tomorrow" without clock time -> tomorrow 09:00
  if (isTomorrow && hasReminderCue) {
    const target = new Date(nowMs);
    target.setDate(target.getDate() + 1);
    target.setHours(9, 0, 0, 0);
    return target.getTime();
  }

  return null;
}
