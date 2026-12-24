"use client";

import { useState } from "react";
import { Bell, X } from "lucide-react";
import type { ClientNote } from "@/lib/serializers";
import { reminderRequest } from "@/lib/reminder-parser";
import { askTime, parseReminderAnswer } from "@/lib/reminder-question";

export type ReminderAsk = {
  note: ClientNote;
  onAnswer: (payload: Record<string, unknown>) => void;
  onLater: () => void;
};

// Shown when a saved note asks for a reminder but names no time.
export function ReminderQuestion({ note, onAnswer, onLater }: ReminderAsk) {
  const language = reminderRequest(note.rawText) ?? (/[çğışöü]/i.test(note.rawText) ? "tr" : "en");
  const [ask, setAsk] = useState(() => askTime(language));
  const [answer, setAnswer] = useState("");
  const [unclear, setUnclear] = useState(false);
  return <form className="reminder-question mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900"
    onSubmit={e => {
      e.preventDefault();
      if (!answer.trim()) return;
      if (!parseReminderAnswer(answer)) return setUnclear(true);
      onAnswer({ remindText:answer, timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone });
    }}>
    <div className="flex items-center gap-2">
      <Bell size={13} className="shrink-0"/>
      <strong className="shrink-0" role="status">{ask.question}</strong>
      <span className="min-w-0 truncate text-amber-800">{note.title || note.rawText}</span>
      <button type="button" className="ml-auto shrink-0 p-1" title="Ask later" aria-label="Ask later" onClick={onLater}><X size={13}/></button>
    </div>
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      {ask.choices.map(({ label }) => <button key={label} type="button"
        className="rounded-full border border-amber-300 bg-white px-3 py-1 font-medium hover:bg-amber-100"
        onClick={() => {
          // The question can stay open for hours, so read the clock again.
          const now = askTime(language);
          const choice = now.choices.find(c => c.label === label);
          if (choice) onAnswer(choice.set);
          else setAsk(now);
        }}>{label}</button>)}
      <input value={answer} aria-label={ask.question} placeholder={ask.hint} maxLength={200}
        className="min-w-[150px] flex-1 rounded-full border border-amber-300 bg-white px-3 py-1 focus:border-amber-500 focus:outline-none"
        onChange={e => { setAnswer(e.target.value); setUnclear(false); }}/>
    </div>
    {unclear && <p role="alert" className="mt-1.5 text-rose-700">{ask.retry}</p>}
  </form>;
}
