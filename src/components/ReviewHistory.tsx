import { useEffect, useState } from "react";
import type { SavedReview } from "@/db/schema";
import type { ClientNote } from "@/lib/serializers";

type Props = { notes: ClientNote[]; open: (id: string) => void };

export function SavedAnswer({ review, notes, open }: Props & { review: SavedReview }) {
  const sources = review.sourceIds.map(id => notes.find(n => n.id === id));
  return <div className="space-y-3 text-sm leading-6">
    <div className="whitespace-pre-wrap break-words">
      {review.text.split(/(\[\d+\])/).map((part, i) => {
        if (i % 2 === 0) return part;
        const source = sources[Number(part.slice(1,-1)) - 1];
        return source
          ? <button type="button" key={i} title={source.title} onClick={() => open(source.id)}
              className="font-semibold text-blue-700 hover:underline">{part}</button>
          : <span key={i} title="Source unavailable" className="text-zinc-400">{part}</span>;
      })}
    </div>
    <details>
      <summary className="cursor-pointer text-xs font-medium text-zinc-500">{sources.length} sources</summary>
      {sources.map((n, i) => <button key={i} type="button" disabled={!n}
        className="block w-full truncate text-left text-xs leading-6 text-blue-700 disabled:text-zinc-400"
        onClick={() => n && open(n.id)}>[{i+1}] {n?.title || n?.rawText || "Source unavailable"}</button>)}
    </details>
  </div>;
}

export function ReviewHistory({ projectId, notes, open }: Props & { projectId: string }) {
  const [items, setItems] = useState<SavedReview[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/review?project=" + encodeURIComponent(projectId), {
      signal: controller.signal, cache: "no-store",
    }).then(res => {
      if (!res.ok) throw new Error();
      return res.json();
    }).then(setItems).catch(() => {
      if (!controller.signal.aborted) setError("Could not load saved reviews.");
    });
    return () => controller.abort();
  }, [projectId]);

  async function remove(id: string) {
    if (!confirm("Delete this saved response? Your notes will be kept.")) return;
    try {
      const res = await fetch("/api/review?id=" + id, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setItems(prev => prev?.filter(r => r.id !== id) ?? []);
      setError("");
    } catch { setError("Could not delete this response."); }
  }

  return <div className="space-y-3">
    <p className="text-xs text-zinc-500">Saved summaries and answers for this project across all spaces. These stay here until you delete them.</p>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p>Loading…</p>}
    {items?.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No saved reviews yet.</p>}
    {items?.map(r => <details key={r.id} className="rounded-2xl border border-zinc-200 p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        {r.question || "Summary"} · {r.sourceIds.length} notes
        <span className="ml-2 text-xs font-normal text-zinc-500">{new Date(r.createdAt).toLocaleString()}</span>
      </summary>
      <div className="mt-3"><SavedAnswer review={r} notes={notes} open={open}/></div>
      <button onClick={() => remove(r.id)} className="mt-3 text-xs text-rose-700">Delete response</button>
    </details>)}
  </div>;
}
