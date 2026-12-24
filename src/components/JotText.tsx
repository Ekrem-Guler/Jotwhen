"use client";

import { useEffect, useState, type TextareaHTMLAttributes, type Ref } from "react";
import { timeWords } from "@/lib/when";

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value"> & {
  value: string; reference: number; marked: boolean; ref?: Ref<HTMLTextAreaElement>;
};

/** A text box that lights up the words it reads as a time. */
export function JotText({ value, reference, marked, ref, ...rest }: Props) {
  const [found, setFound] = useState<{ text: string; ranges: [number, number][] }>({ text: "", ranges: [] });
  useEffect(() => {
    if (!marked) return;
    // Reading a long note word by word takes a moment, so wait for a pause.
    const timer = setTimeout(() => setFound({ text: value, ranges: timeWords(value, reference) }), 160);
    return () => clearTimeout(timer);
  }, [value, reference, marked]);
  // Marks stay while typing goes on after them, and never land on other words.
  const lit = marked ? found.ranges.filter(([, end]) => value.slice(0, end) === found.text.slice(0, end)) : [];
  return <div className="jot-text">
    <div aria-hidden>
      {lit.map(([start, end], i) => <span key={start}>{value.slice(i ? lit[i - 1][1] : 0, start)}<mark>{value.slice(start, end)}</mark></span>)}
      {value.slice(lit.length ? lit[lit.length - 1][1] : 0)}{"\u200b"}
    </div>
    <textarea ref={ref} value={value} rows={1} {...rest}/>
  </div>;
}
