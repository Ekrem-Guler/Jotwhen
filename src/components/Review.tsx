import type { ReviewState, SavedReview } from "@/db/schema";
import { SavedAnswer, ReviewHistory } from "./ReviewHistory";
import { IdeaActions } from "./IdeaActions";
import { NotionExport } from "./NotionExport";
import { isRawOnly, reviewState } from "@/lib/note-policy";
import { useMemo, useState } from "react";
import { Archive, Check, Clock, RotateCcw, Sparkles } from "lucide-react";
import type { ClientNote } from "@/lib/serializers";
import { relatedNotes } from "@/lib/review";

type Props = { notes: ClientNote[]; open: (id: string) => void };

export function Related({ note, notes, open }: Props & { note: ClientNote }) {
  const items = useMemo(() => relatedNotes(note, notes), [note, notes]);
  if (!items.length) return null;
  return (
    <section className="space-y-2 border-t border-zinc-200 pt-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Related notes</h2>
      {items.map(n => (
        <button key={n.id} onClick={() => open(n.id)} className="block w-full truncate text-left text-sm text-blue-700 hover:underline">
          {n.title || n.rawText}
        </button>
      ))}
    </section>
  );
}

const labels = {
  week:"7 days", new: "New", later: "Later", reviewed: "Reviewed", archived: "Archive", all: "All", saved: "Saved",
};
type Tab = keyof typeof labels;
const actions = [
  ["reviewed", "Reviewed", Check], ["later", "Later", Clock],
  ["archived", "Archive", Archive], ["new", "Back to New", RotateCcw],
] as const;
type ReviewProps = Props & {
  now:number; archive:boolean; provider?: string; projectId: string; projectNotes: ClientNote[]; refresh: () => Promise<void>;
};

export function Review({ notes, open, provider, projectId, projectNotes, refresh, now, archive }: ReviewProps) {
  const [tab, setTab] = useState<Tab>(archive?"archived":"new");
  const counts = { new: 0, later: 0, reviewed: 0, archived: 0, all: notes.length };
  for (const n of notes) counts[reviewState(n,now)]++;
  return <section className="space-y-4 pb-4">
    {!archive && <nav className="review-tabs" aria-label="Review filters">
      {(["new","week","later","reviewed","all","saved"] as Tab[]).map(key =>
        <button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>
          {labels[key]}{(key==="new" || key==="later") && <span>{counts[key]}</span>}
        </button>)}
    </nav>}
    {tab === "saved" ? <ReviewHistory projectId={projectId} notes={projectNotes} open={open}/>
      : <Queue key={tab} {...{ open, provider, projectId, projectNotes, refresh, tab, now, archive }}
          notes={notes.filter(n => tab==="week"
            ? n.createdAt >= now-7*86400000 && n.metadata.reviewState!=="archived"
            : tab === "all" || reviewState(n,now) === tab)}/>}
  </section>;
}

function Queue({ notes, open, provider, projectId, projectNotes, refresh, tab, now }: ReviewProps & { tab: Tab }) {
  const [later,setLater] = useState<ClientNote[]>([]);
  const [days,setDays] = useState(1);
  const [page, setPage] = useState(0);
  const [ids, setIds] = useState<string[]>([]);
  const [includeRaw, setIncludeRaw] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<(SavedReview & { cached?: boolean }) | null>(null);
  const [notice,setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const current = Math.min(page, Math.max(0, Math.ceil(notes.length / 40) - 1));
  const start = current * 40;
  const batch = useMemo(() => notes.slice(start, start + 40), [notes, start]);
  const selected = batch.filter(n => ids.includes(n.id));
  const sources = selected.filter(n => includeRaw || !isRawOnly(n));
  const rawCount = selected.filter(isRawOnly).length;

  function select(items: ClientNote[], checked: boolean) {
    const keys = items.map(n => n.id);
    setIncludeRaw(false);
    setIds(prev => checked ? [...new Set([...prev, ...keys])] : prev.filter(id => !keys.includes(id)));
  }

  async function decide(items: ClientNote[], state: ReviewState) {
    if (busy || !items.length) return;
    setBusy(true); setError("");
    try {
      const changed = items.map(n => n.id);
      const res = await fetch("/api/review", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, ids: changed, state,
          reviewAfter: state==="later" ? now+days*86400000 : undefined }),
      });
      if (!res.ok) throw new Error();
      setLater([]);
      setIds(prev => prev.filter(id => !changed.includes(id)));
      setIncludeRaw(false);
      await refresh();
    } catch { setError("Could not update these notes. Refresh and retry."); }
    finally { setBusy(false); }
  }

  async function ask(mode?:"overlaps"|"weekly") {
    if (busy || !sources.length) return;
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, provider, includeRaw, ids: sources.map(n => n.id), question: question.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.text) setError(data.error || "Could not review notes.");
      else { setAnswer(data); setIncludeRaw(false); }
    } catch { setError("Could not reach the review service."); }
    finally { setBusy(false); }
  }

  function buttons(items: ClientNote[], compact = false) {
    return actions.map(([state, name, Icon]) => items.every(n => reviewState(n,now) === state) ? null :
      <button key={state} title={name} aria-label={name} disabled={busy}
        onClick={() => state==="later"?setLater(items):decide(items, state)}
        className="inline-flex items-center gap-1 rounded-lg p-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-blue-700">
        <Icon size={15}/>{!compact && name}
      </button>);
  }

  return <div className="space-y-4">
    {tab==="week" && <p className="text-xs text-zinc-600">Last 7 days · {notes.length} unarchived notes. Select notes for a weekly review.</p>}
    {notice && <p role="status" className="text-sm text-blue-700">{notice}</p>}
    {later.length>0 && <div className="snooze" role="group" aria-label="Schedule review">
      <span>Review {later.length} again</span>
      <select aria-label="Return to New" value={days} onChange={e=>setDays(Number(e.target.value))}>
        <option value={1}>Tomorrow</option><option value={3}>In 3 days</option><option value={7}>In a week</option>
      </select>
      <button disabled={busy} onClick={()=>decide(later,"later")}>Schedule</button>
      <button onClick={()=>setLater([])}>Cancel</button>
    </div>}
    {answer && <article className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/40 p-4">
      <header className="flex items-center justify-between gap-2 text-xs text-blue-800">
        <strong>{answer.question || "Summary"} · {answer.cached ? "Reused saved response" : "Saved"}</strong>
        <button onClick={() => setAnswer(null)}>Close</button>
      </header>
      <SavedAnswer review={answer} notes={projectNotes} open={open}/>
      {answer.question==="Possible overlaps" && answer.text.split("\n\n").map((line,i)=>{
        const keys=Array.from(line.matchAll(/\[(\d+)\]/g),m=>answer.sourceIds[Number(m[1])-1]);
        if (keys.length<2 || !keys.every(id=>batch.some(n=>n.id===id))) return null;
        return <button key={i} className="mr-4 text-xs font-semibold text-blue-700"
          onClick={()=>{setIds(keys);setIncludeRaw(false);setLater([])}}>
          Select {line.match(/^([\[\]0-9 ]+)/)?.[0]}
        </button>;
      })}
    </article>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {!batch.length ? <p className="rounded-2xl bg-zinc-50 p-8 text-center text-sm text-zinc-500">
      {tab === "new" ? "All caught up. Check Later or revisit a saved summary." : "Nothing here yet."}
    </p> : <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={selected.length === batch.length} disabled={busy}
            onChange={e => select(batch, e.target.checked)}/>
          {selected.length ? selected.length+" selected" : "Select all "+batch.length}
        </label>
        {notes.length > 40 && <div className="flex gap-3">
          <button disabled={!current || busy} onClick={() => { select(batch,false); setPage(current-1); }}>Newer</button>
          {start+1}–{start+batch.length}
          <button disabled={start+40 >= notes.length || busy} onClick={() => { select(batch,false); setPage(current+1); }}>Older</button>
        </div>}
      </div>
      {selected.length > 0 && <div className="review-selection space-y-2 border-y border-zinc-200 py-2">
        <div className="flex flex-wrap gap-1">
          {buttons(selected)}
          <IdeaActions selected={selected} disabled={busy} onDone={async id=>{
            setIds([]); setIncludeRaw(false); setLater([]); setAnswer(null);
            await refresh();
            if (id) open(id);
            else setNotice("Moved to Tasks.");
          }}/>
        </div>
        <NotionExport refresh={refresh} key={selected.map(n=>n.id).join(",")} notes={selected}/>
        {provider ? <form onSubmit={e=>{e.preventDefault();void ask(tab==="week" && !question.trim()?"weekly":undefined)}} className="space-y-2 border-t border-zinc-100 pt-3">
          {rawCount > 0 && <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" disabled={busy} checked={includeRaw} onChange={e => setIncludeRaw(e.target.checked)}/>
            Include {rawCount} Raw Only notes in this request
          </label>}
          <div className="flex flex-wrap gap-2">
            <input aria-label="Question about notes" disabled={busy} maxLength={300}
              value={question} onChange={e => setQuestion(e.target.value)}
              placeholder={tab==="week"?"Ask or leave blank for a weekly review":"Ask a question or leave blank for a digest"}
              className="min-w-0 flex-1 basis-60 rounded-xl border border-zinc-200 px-3 py-2 text-sm"/>
            <button disabled={busy || !sources.length} className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50">
              <Sparkles size={15}/>{busy ? "Working…" : question.trim() ? "Ask" : tab==="week" ? "Weekly review" : "Summarize"} · {sources.length}
            </button>
          </div>
          {sources.length>1 && !question.trim() && <button type="button" disabled={busy} onClick={()=>void ask("overlaps")}
            className="text-xs font-semibold text-blue-700">Find overlaps with AI · {sources.length}</button>}
          <p className="text-xs text-zinc-500">Uses {provider} with your {provider==="codex" || provider==="claude" ? "subscription" : "key"}. Selected titles and raw text may be sent. Results are saved.</p>
        </form> : <p className="text-xs text-zinc-500">Select a subscription or your own key in Context & AI for summaries and questions.</p>}
      </div>}
      <section className="review-list">
        {batch.map(n => <div key={n.id} className="flex items-center gap-3 border-t border-zinc-100 px-4 py-2">
            <input type="checkbox" disabled={busy} aria-label={`Select ${n.title}`} checked={ids.includes(n.id)}
              onChange={e => select([n],e.target.checked)}/>
            <button onClick={() => open(n.id)} title={n.rawText} className="min-w-0 flex-1 text-left text-sm hover:text-blue-700">
              <span className="line-clamp-2 break-words">{n.title || n.rawText}</span>
              {tab==="later" && n.metadata.reviewAfter && <small className="text-zinc-500">Returns {new Date(n.metadata.reviewAfter).toLocaleDateString()}</small>}
              {tab === "all" && <small className="text-zinc-500">{labels[reviewState(n,now)]}</small>}
            </button>
            <div className="flex shrink-0">{buttons([n],true)}</div>
          </div>)}
      </section>
    </>}
  </div>;
}
