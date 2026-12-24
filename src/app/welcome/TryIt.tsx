"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Clock } from "@/components/Clock";
import { JotText } from "@/components/JotText";
import { Stem } from "@/components/Stem";
import { parseReminder, switchPeriod } from "@/lib/reminder-parser";
import { clockTime, whenLine } from "@/lib/when";

const examples = [
  ["take the bread out in 40 minutes", ""],
  ["yarın akşam 8'de annemi ara", "That one says “call Mum tomorrow at 8 in the evening”. It reads Turkish too."],
  ["renew the passport on March 3 at 10am", "The gap above a note grows with the wait."],
];

/** The visitor's own words, read by the same code as the app. */
export function TryIt({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(0);
  const [shown, setShown] = useState<{ id: string; at: number; sentence: string; note: string }[]>([]);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    // Read once per visit, so the examples stay put while the clock moves on.
    const start = setTimeout(() => {
      tick();
      setShown(examples.flatMap(([sentence, note], i) => {
        const time = parseReminder(sentence);
        return time ? [{ id: "example" + i, at: time.at, sentence, note }] : [];
      }));
    }, 0), timer = setInterval(tick, 30000);
    return () => { clearTimeout(start); clearInterval(timer); };
  }, []);
  const [text, setText] = useState("");
  const [reference, setReference] = useState(0);
  const [flip, setFlip] = useState(false);
  const [kept, setKept] = useState<{ id: number; text: string; at?: number; repeat?: string }[]>([]);

  const read = text.trim() && reference ? parseReminder(text, reference) : null;
  const other = read && switchPeriod(read, reference);
  const found = flip && other ? other : read;
  const switchTo = flip ? read : other;

  function write(value: string) {
    setText(value); setReference(Date.now()); setFlip(false);
  }
  function keep() {
    if (!text.trim()) return;
    setKept(list => [...list, { id: list.length, text: text.trim(), at: found?.at, repeat: found?.repeat?.label }]);
    setText("");
  }

  const box = <form className="jot-panel" onSubmit={e => { e.preventDefault(); keep(); }}>
    <JotText value={text} reference={reference} marked={!!found} maxLength={200} spellCheck={false}
      aria-label="Try a note" placeholder="What, and when?"
      onChange={e => write(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); keep(); } }}/>
    <div className="try-row">
      {text ? <span aria-live="polite">{found ? whenLine(found.at, now, found.repeat?.label) : "No time in it"}</span>
        : <button type="button" onClick={() => write("Call Jamie on Friday at 8")}>Call Jamie on Friday at 8</button>}
      {switchTo && <button type="button" onClick={() => setFlip(!flip)}>Switch to {clockTime(switchTo.at)}</button>}
      <button title="Send" disabled={!text.trim()}>{found ? "Hang it at " + clockTime(found.at) : "Add it"}</button>
    </div>
  </form>;

  return <>
    <div className="jot">
      <Clock now={now} at={found?.at}/>
      <h1 className="font-editorial">Jot it.<br/>Say when.</h1>
    </div>
    <Stem now={now} lead={<>
      {box}
      <p>Most notes don’t need a time. The ones that do usually say it themselves, so Jotwhen reads it off the sentence.
        This is the app’s own reader, running in your browser. What you type here is gone when you close the page.</p>
    </>}
      items={[
        ...shown.map(({ id, at, sentence, note }) => ({ id, at, note: <><p className="said">{sentence}</p>
          <p className="hung-when">{whenLine(at, now)}</p>{note && <p className="aside">{note}</p>}</> })),
        ...kept.flatMap(k => k.at ? [{ id: "kept" + k.id, at: k.at, note: <><p className="said">{k.text}</p><p className="hung-when">{whenLine(k.at, now, k.repeat)}</p></> }] : []),
        ...(found ? [{ id: "draft", at: found.at, draft: true, note: <p>{text}</p> }] : []),
      ]}>
      <h2 className="font-editorial">Whenever you have a minute</h2>
    </Stem>
    <ul className="loose">
      {kept.filter(k => !k.at).map(k => <li key={k.id}><i className="unset" aria-hidden/><p className="said">{k.text}</p></li>)}
      {children}
    </ul>
  </>;
}
