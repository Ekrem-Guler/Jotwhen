import { useState } from "react";
import type { aiUsage } from "@/db/schema";

export function UsageHistory() {
  const [data,setData] = useState<{rows:(typeof aiUsage.$inferSelect)[],more:boolean}>();
  const [page,setPage] = useState(0);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  async function load(index:number) {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/usage?page="+index,{cache:"no-store"});
      if (!response.ok) throw new Error();
      setData(await response.json());
      setPage(index);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <details className="text-xs" onToggle={e=>{if(e.currentTarget.open) void load(0);}}>
    <summary className="cursor-pointer font-medium text-blue-700">AI usage history</summary>
    <p className="my-2 text-zinc-500">Estimated costs in USD. Legacy entries use totals from older notes. Analysis includes related research.</p>
    {error && <button onClick={()=>load(page)}>Could not load. Retry</button>}
    {busy && <p>Loading…</p>}
    {data?.rows.length === 0 && <p>No AI activity yet.</p>}
    {data?.rows.map(r=><div key={r.id} className="border-t border-zinc-200 py-2">
      <div className="flex justify-between"><strong>{r.kind} · {r.model.startsWith("subscription:")?"Subscription":r.usedByok?"BYOK":"System"}</strong><span>{r.model.startsWith("subscription:")?"Plan usage":"$"+r.costUsd.toFixed(6)}</span></div>
      <div className="break-all text-zinc-600">{r.model.replace(/^subscription:/,"")} · {r.inputTokens+r.outputTokens ? `${r.inputTokens} in / ${r.outputTokens} out` : "Tokens unavailable"}</div>
      <time className="text-zinc-500">{new Date(r.createdAt).toLocaleString()}</time>
    </div>)}
    {(page>0 || data?.more) && <div className="flex justify-between text-blue-700">
      <button disabled={!page || busy} className="disabled:opacity-40" onClick={()=>load(page-1)}>Newer</button>
      <button disabled={!data?.more || busy} className="disabled:opacity-40" onClick={()=>load(page+1)}>Older</button>
    </div>}
  </details>;
}
