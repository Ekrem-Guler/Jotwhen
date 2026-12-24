import { localTime } from "./recurrence";
import { parseReminder, reminderRequest } from "./reminder-parser";

export type ReminderQuestion = {
  saved: string;
  question: string;
  hint: string;
  retry: string;
  failed: string;
  /** Each choice carries the note update that applies it. */
  choices: { label: string; set: { remindAt: number | null } | { remindInMinutes: number } }[];
};

const words = {
  tr: { saved:"Not kaydedildi.", question:"Ne zaman hatırlatayım?", hint:"ya da yaz: yarın 9'da",
    retry:"Bunu anlayamadım. Örnek: yarın 9'da", failed:"Saat kaydedilemedi. Tekrar dene.",
    hour:"1 saat sonra", tonight:"Bu akşam 20:00", tomorrow:"Yarın 09:00", none:"Gerek yok" },
  en: { saved:"Note saved.", question:"When should I remind you?", hint:"or type: tomorrow at 9",
    retry:"I didn't get that. Example: tomorrow at 9", failed:"Could not save the time. Try again.",
    hour:"In 1 hour", tonight:"Tonight 20:00", tomorrow:"Tomorrow 09:00", none:"No reminder" },
};

export function askTime(language: "tr" | "en", now = Date.now(), zone?: string): ReminderQuestion {
  const { hour, tonight, tomorrow, none, ...text } = words[language];
  const local = localTime(now,zone);
  const at = (days: number, h: number) =>
    local.toPlainDate().add({days}).toPlainDateTime({hour:h}).toZonedDateTime(local.timeZoneId).epochMilliseconds;
  return { ...text, choices: [
    { label:hour, set:{ remindInMinutes:60 } },
    ...(local.hour < 19 ? [{ label:tonight, set:{ remindAt:at(0,20) } }] : []),
    { label:tomorrow, set:{ remindAt:at(1,9) } },
    { label:none, set:{ remindAt:null } },
  ] };
}

// A note that asks for a reminder without a time we can read gets a question
// in its own language instead of being saved silently.
export function reminderQuestion(text: string, now?: number, zone?: string) {
  const language = reminderRequest(text);
  return language && askTime(language,now,zone);
}

// Answers are short: "8", "yarın 10", "20 dk", "tomorrow 9".
export function parseReminderAnswer(answer: string, now = Date.now(), zone?: string) {
  const text = answer.trim();
  const full = /^\d+\s*(?:dk|dakika|saat|gün|hafta|ay)$/i.test(text) ? text+" sonra"
    : /^\d+\s*(?:m|min(?:ute)?s?|h|hours?|days?|weeks?)$/i.test(text) ? "in "+text
    : text.replace(/(^|[^\d:.,])(\d{1,2})$/,"$1saat $2");
  return parseReminder("hatırlat "+full,now,zone) ?? parseReminder("hatırlat "+text,now,zone);
}
