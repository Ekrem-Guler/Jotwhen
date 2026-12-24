import { Temporal } from "@js-temporal/polyfill";

export type RepeatRule = {
  zone: string;
  label: string;
  intervalMs?: number;
  until?: number;
  remaining?: number;
  clocks?: string[];
  /** Fixed reminder times in order, for "Feb 24 and Feb 25". */
  dates?: number[];
  window?: [number,number];
  unit?: "day" | "week" | "month" | "year";
  step: number;
  anchor: string;
  clock: string;
  days?: number[];
  monthDay?: number;
  ordinal?: number;
  resumeAt?: number;
  lastSent?: number;
  lastDone?: number;
};

export function localTime(now: number, zone?: string) {
  const instant = Temporal.Instant.fromEpochMilliseconds(now);
  try {
    return instant.toZonedDateTimeISO(zone || Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return instant.toZonedDateTimeISO("UTC");
  }
}

export function dateRule(times: number[], zone: string): RepeatRule {
  const dates = [...new Set(times)].sort((a,b) => a-b);
  const local = dates.map(at => localTime(at,zone));
  const clocks = local.map(d => d.toPlainTime().toString().slice(0,5));
  const sameClock = new Set(clocks).size === 1;
  const label = local.map((d,i) => d.toLocaleString("en-US",{month:"short",day:"numeric"}) + (sameClock ? "" : " "+clocks[i])).join(", ");
  return { zone, label, step:1, anchor:local[0].toPlainDate().toString(), clock:local[0].toPlainTime().toString(), dates };
}

// Compute from the original calendar anchor, never from delivery time. This
// preserves e.g. the 31st after February and wall-clock hours across DST.
export function nextOccurrence(rule: RepeatRule, after: number): number {
  if (rule.dates) return rule.dates.find(at => at > after) ?? Infinity;
  if (rule.intervalMs) {
    const anchor = Number(rule.anchor);
    const next = anchor + Math.max(1, Math.floor((after - anchor) / rule.intervalMs) + 1) * rule.intervalMs;
    if (!rule.window && !rule.days) return next;
    const local = localTime(after, rule.zone);
    for (let i=0;i<8;i++) {
      const date = local.toPlainDate().add({days:i});
      if (rule.days && !rule.days.includes(date.dayOfWeek)) continue;
      if (!rule.window) {
        const future = localTime(next, rule.zone);
        if (rule.days?.includes(future.dayOfWeek)) return next;
        if (Temporal.PlainDate.compare(date,future.toPlainDate()) > 0)
          return date.toZonedDateTime(rule.zone).epochMilliseconds;
        continue;
      }
      const [low,high] = rule.window;
      const start = date.toPlainDateTime({hour:Math.floor(low/60), minute:low%60}).toZonedDateTime(rule.zone);
      const end = date.toPlainDateTime({hour:Math.floor(high/60), minute:high%60}).toZonedDateTime(rule.zone);
      const ticks = Math.max(0, Math.floor((after-start.epochMilliseconds)/rule.intervalMs)+1);
      const candidate = start.epochMilliseconds + ticks*rule.intervalMs;
      if (candidate <= end.epochMilliseconds) return candidate;
    }
    return next;
  }
  const origin = Temporal.PlainDate.from(rule.anchor);
  const today = localTime(after, rule.zone).toPlainDate();
  const clocks = (rule.clocks ?? [rule.clock]).map(t => Temporal.PlainTime.from(t));
  const elapsed = origin.until(today).days;
  const months = (today.year - origin.year) * 12 + today.month - origin.month;
  const step = rule.step;
  const monthStep = step * (rule.unit === "year" ? 12 : 1);
  const weekStart = origin.subtract({ days: origin.dayOfWeek - 1 });
  const weeks = Math.floor(weekStart.until(today).days / 7);
  const start = rule.unit === "day" ? Math.floor(elapsed / step)
    : rule.unit === "week" ? Math.floor(weeks / step) : Math.floor(months / monthStep);
  for (let i = Math.max(start, 0); i < Math.max(start, 0) + 5; i++) {
    let dates: Temporal.PlainDate[];
    if (rule.unit === "day") dates = [origin.add({ days: i * step })];
    else if (rule.unit === "week") {
      const monday = weekStart.add({ weeks: i * step });
      dates = (rule.days ?? [origin.dayOfWeek]).map(d => monday.add({ days: d - 1 }));
    } else {
      const first = origin.with({ day: 1 }).add({ months: i * monthStep });
      const last = first.with({ day: first.daysInMonth });
      if (rule.ordinal && rule.days) {
        const dow = rule.days[0];
        dates = [rule.ordinal === -1 ? last.subtract({ days: (last.dayOfWeek - dow + 7) % 7 })
          : first.add({ days: (dow - first.dayOfWeek + 7) % 7 + (rule.ordinal - 1) * 7 })];
      } else {
        dates = [rule.monthDay === -1 ? last : first.with({ day: Math.min(rule.monthDay ?? origin.day, first.daysInMonth) })];
      }
    }
    for (const date of dates) {
      if (Temporal.PlainDate.compare(date, origin) < 0) continue;
      for (const clock of clocks) {
        const at = date.toPlainDateTime(clock).toZonedDateTime(rule.zone).epochMilliseconds;
        if (at > after) return at;
      }
    }
  }
  throw new Error("Invalid recurrence");
}

export function advance(rule: RepeatRule, after: number) {
  // Re-delivery of a snoozed notification must not consume another repeat.
  if (rule.resumeAt) {
    const resume=rule.resumeAt;
    delete rule.resumeAt;
    if (resume>after) return resume;
  }
  if (rule.remaining !== undefined && --rule.remaining <= 0) return null;
  const next = nextOccurrence(rule, after);
  return next === Infinity || (rule.until !== undefined && next > rule.until) ? null : next;
}

export function activeOccurrence(rule: RepeatRule | undefined, scheduled: number | null) {
  if (!rule) return undefined;
  return rule.lastSent && rule.lastDone !== rule.lastSent ? rule.lastSent : scheduled;
}

// Delivery schedules the next occurrence. Completing a delivered occurrence
// must not also skip the next one. Early completion advances only one slot.
export function completeOccurrence(rule: RepeatRule, scheduled: number, now: number, occurrence?: number) {
  const active = activeOccurrence(rule, scheduled)!;
  const target = occurrence ?? active;
  if (target === rule.lastDone) return scheduled;
  if (target !== active) return undefined;
  rule.lastDone = target;
  return target === scheduled ? advance(rule, Math.max(now, scheduled)) : scheduled;
}
