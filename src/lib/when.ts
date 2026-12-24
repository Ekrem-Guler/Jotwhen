import { parseReminder } from "./reminder-parser";

const words = (text: string) => Array.from(text.matchAll(/\S+/g), m => ({ start: m.index, end: m.index + m[0].length }));
const dayPart = /^(sabah|öğle|akşam|gece|morning|noon|evening|night)/i;
const same = (a: ReturnType<typeof parseReminder>, b: typeof a) =>
  a?.at === b?.at && a?.repeat?.label === b?.repeat?.label;

// The words a reminder hangs on: take one away, or change its number, and the
// time changes. This asks the reminder reader itself, so the marks can never
// disagree with it.
export function timeWords(text: string, reference: number): [number, number][] {
  const list = words(text);
  if (!list.length || list.length > 40) return [];
  const whole = parseReminder(text, reference);
  if (!whole) return [];
  const without = (w: { start: number; end: number }, instead = "") =>
    !same(whole, parseReminder(text.slice(0, w.start) + instead + text.slice(w.end), reference));
  const lit = list.map(w => {
    const word = text.slice(w.start, w.end);
    // "Tomorrow at 9" means the same without the 9, which is the usual hour.
    return without(w) || (/\d/.test(word) && without(w, word.replace(/\d+/, n => String(+n > 1 ? +n - 1 : 2))));
  });
  const ranges: [number, number][] = [];
  let last = -9;
  list.forEach((w, i) => {
    if (!lit[i]) return;
    // "Friday at 3pm" is one time, so a single short word in between joins in.
    // So does the part of the day in "tomorrow morning at 9", which 9 already says.
    const joins = list.slice(last + 1, i).every(g => {
      const gap = text.slice(g.start, g.end);
      return gap.length < 4 || dayPart.test(gap);
    }) && i - last < 4;
    if (joins && ranges.length) ranges[ranges.length - 1][1] = w.end;
    else ranges.push([w.start, w.end]);
    last = i;
  });
  return ranges;
}

const HOUR = 3600000;
export const clockTime = (at: number) => new Date(at).toTimeString().slice(0, 5);

function daysApart(at: number, now: number) {
  const day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.round((day(at) - day(now)) / (24 * HOUR));
}

function dayName(at: number, now: number) {
  const days = daysApart(at, now);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Date(at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

function fromNow(at: number, now: number) {
  const minutes = Math.max(0, Math.round((at - now) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (hours < 10) return `in ${hours} h` + (rest ? ` ${rest} min` : "");
  if (hours < 24) return `in ${Math.round(minutes / 60)} h`;
  const days = daysApart(at, now);
  if (days < 60) return `in ${days} days`;
  return `in ${Math.round(days / 30.4)} months`;
}

// Space above a note grows with the wait before it. Each doubling adds the same
// step, so an hour and a month both fit on one line.
export const gapBefore = (from: number, at: number) =>
  Math.min(60, Math.round(6 + 7 * Math.log2(1 + Math.max(0, at - from) / HOUR)));

export function whenLine(at: number, now: number, repeat?: string) {
  const day = dayName(at, now);
  return [day, day !== "Tomorrow" && fromNow(at, now), repeat && "↻ " + repeat].filter(Boolean).join(" · ");
}
