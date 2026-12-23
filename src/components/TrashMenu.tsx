import { useRef, useState } from "react";
import { Trash2, X } from "lucide-react";

type Entry = { id: string; title: string; deletedAt: number };

export function TrashMenu({ refresh, onError }: {
  refresh: () => Promise<void>; onError: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  async function load(id?: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/trash", id ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      } : { cache: "no-store" });
      if (!res.ok) throw new Error();
      if (id) {
        setEntries(old => old.filter(e => e.id !== id));
        await refresh();
      } else {
        setEntries(await res.json());
        dialog.current?.showModal();
      }
    } catch {
      dialog.current?.close();
      onError("Could not access Trash. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button disabled={busy} title="Trash" aria-label="Trash" onClick={() => load()} className="rounded-xl p-2 text-zinc-500 hover:bg-zinc-200"><Trash2 size={16}/></button>
    <dialog ref={dialog} className="m-auto max-h-[75vh] w-[min(92vw,480px)] rounded-2xl p-5 shadow-xl backdrop:bg-black/30">
      <button className="float-right" aria-label="Close" onClick={() => dialog.current?.close()}><X size={18}/></button>
      <h2 className="font-semibold">Trash</h2>
      <p className="mb-4 text-xs text-zinc-500">Deleted items can be restored for 30 days.</p>
      {!entries.length && <p className="text-sm">Trash is empty.</p>}
      {entries.map(e => <div key={e.id} className="flex items-center gap-3 border-t border-zinc-100 py-3 text-sm">
        <div className="min-w-0 flex-1"><p className="truncate">{e.title}</p>
          <small className="text-zinc-500">{new Date(e.deletedAt).toLocaleDateString()}</small></div>
        <button disabled={busy} className="text-blue-700" onClick={() => load(e.id)}>Restore</button>
      </div>)}
    </dialog>
  </>;
}
