"use client";
import {useState} from "react";
import {parseReminder,switchPeriod} from "@/lib/reminder-parser";

export function ReminderDemo() {
  const [text,setText]=useState("Call Jamie tomorrow at 8am");
  const [reference,setReference]=useState(0);
  const [flip,setFlip]=useState(false);
  const parsed=reference ? parseReminder(text,reference) : null;
  const other=parsed && switchPeriod(parsed,reference);
  const current=flip ? other : parsed;
  const alternate=flip ? parsed : other;
  const time=(at:number)=>new Date(at).toTimeString().slice(0,5);
  return <div className="mt-9 max-w-xl border-l-4 border-amber-300 bg-blue-50 p-5 shadow-sm">
    <label className="text-xs">Try a reminder · Nothing is saved
      <input className="mt-2 block w-full py-2 text-lg font-medium" value={text} maxLength={500}
        onChange={event=>{setText(event.target.value);setReference(Date.now());setFlip(false);}}/>
    </label>
    <div aria-live="polite" className="mt-3 flex flex-wrap justify-between gap-3 border-t border-blue-900/15 pt-3 text-sm">
      {current ? new Date(current.at).toLocaleDateString("en",{weekday:"short",month:"short",day:"numeric"})+" · "+time(current.at)
        : reference ? "Try “every Friday at 3pm”" : "Tomorrow · "+(flip?"20:00":"08:00")}
      {(!reference || alternate) && <button type="button" className="cursor-pointer underline underline-offset-4" onClick={()=>setFlip(!flip)}>
        Switch to {alternate ? time(alternate.at) : flip?"08:00":"20:00"}
      </button>}
    </div>
  </div>;
}
