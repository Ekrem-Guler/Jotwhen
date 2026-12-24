"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { clockTime, gapBefore } from "@/lib/when";

export type Hung = { id: string; at: number; draft?: boolean; note: ReactNode };

/** The body of the j. Notes hang on it in the order their time comes. */
export function Stem({ now, items, lead, empty, children }: {
  now: number; items: Hung[]; lead?: ReactNode; empty?: ReactNode; children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const draftAt = items.find(item => item.draft)?.at;
  useEffect(() => {
    // Keep the place it is about to hang in sight.
    if (draftAt) root.current?.querySelector("[data-draft]")?.scrollIntoView({ block: "nearest",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [draftAt]);
  const sorted = [...items].sort((a, b) => a.at - b.at);
  return <div className="stem" ref={root}>
    {lead && <div className="stem-lead">{now > 0 && <time>{clockTime(now)}</time>}{lead}</div>}
    {sorted.length ? <ol>
      {sorted.map((item, i) => <li key={item.id} data-draft={item.draft || undefined}
        style={{ paddingTop: gapBefore(i ? sorted[i - 1].at : now, item.at) }}>
        <time dateTime={new Date(item.at).toISOString()}>{clockTime(item.at)}</time>
        <div className="hung">{item.note}</div>
      </li>)}
    </ol> : empty && <div className="stem-empty">{empty}</div>}
    <div className="stem-end">
      <svg className="tail" viewBox="0 0 31 21" aria-hidden><path d="M25 0A15 15 0 0 1 10 15H6"/></svg>
      <svg className="tail short" viewBox="0 0 23 17" aria-hidden><path d="M17 0A11 11 0 0 1 6 11"/></svg>
      <div>{children}</div>
    </div>
  </div>;
}
