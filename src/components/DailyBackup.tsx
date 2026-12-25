import { useEffect, useState } from "react";

type Status = { available: false } | { available: true; asked: boolean; folder: string | null; lastAt: number | null;
  error: string | null; places: { name: string; folder: string }[] };

function useBackup() {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetch("/api/backup", { cache: "no-store" }).then(async r => { if (r.ok) setStatus(await r.json()); }).catch(() => {});
    // The question and the menu are on the page together. Keep them the same.
    const other = (e: Event) => setStatus((e as CustomEvent<Status>).detail);
    addEventListener("backup-status", other);
    return () => removeEventListener("backup-status", other);
  }, []);
  async function choose(folder: string | null) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder }) });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      dispatchEvent(new CustomEvent("backup-status", { detail: result }));
    } catch (reason) { setError((reason as Error).message || "Could not save this choice."); }
    finally { setBusy(false); }
  }
  return { status, error, busy, choose };
}

function FolderForm({ places, busy, button, choose }: { places: { name: string; folder: string }[]; busy: boolean; button: string; choose: (folder: string) => void }) {
  const [place, setPlace] = useState(places[0]?.folder ?? "");
  const [typed, setTyped] = useState("");
  return <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); choose(place || typed); }}>
    <select aria-label="Folder for backups" className="min-w-0 max-w-full rounded-lg border border-zinc-200 bg-white px-2 py-1.5" value={place} onChange={e => setPlace(e.target.value)}>
      {places.map(p => <option key={p.folder} value={p.folder}>{p.name}</option>)}
      <option value="">Another folder…</option>
    </select>
    {!place && <input required aria-label="Full path of the folder" placeholder="Full path of the folder" value={typed} onChange={e => setTyped(e.target.value)}
      className="min-w-[180px] flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5"/>}
    <button disabled={busy} className="rounded-full bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-60">{busy ? "Working…" : button}</button>
  </form>;
}

// Asked once, when there is something worth keeping.
export function BackupQuestion({ noteCount }: { noteCount: number }) {
  return noteCount < 5 ? null : <Question/>;
}
function Question() {
  const { status, error, busy, choose } = useBackup();
  const [chosen, setChosen] = useState(false);
  if (!status?.available || status.asked && !chosen) return null;
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-blue-50 px-4 py-2 text-xs text-blue-900">
    {status.folder ? <p role="status" className="break-all">Backed up. The copies are in {status.folder}</p> : <>
      <p className="min-w-[220px] flex-1"><strong>Back up your notes every day?</strong> Pick a folder that is also kept online, and your notes survive a broken or new computer.</p>
      <FolderForm places={status.places} busy={busy} button="Back up" choose={folder => { setChosen(true); void choose(folder); }}/>
      <button type="button" disabled={busy} className="rounded-full px-2 py-1 underline" onClick={() => { setChosen(false); void choose(null); }}>No</button>
    </>}
    {error && <p role="alert" className="w-full text-rose-700">{error}</p>}
  </div>;
}

export function DailyBackup() {
  const { status, error, busy, choose } = useBackup();
  if (!status?.available) return null;
  return <section className="space-y-2 border-t border-zinc-200 pt-4 text-xs">
    <h3 className="text-sm font-medium">Every day</h3>
    {status.folder ? <>
      <p className="break-all text-zinc-600">{status.lastAt && <>Last backup {new Date(status.lastAt).toLocaleString()}. </>}Copies from the last 14 days with changes are in {status.folder}</p>
      {status.error && <p role="alert" className="text-rose-700">The last try failed. {status.error}</p>}
      <div className="flex gap-3">
        <button disabled={busy} className="text-blue-700 underline" onClick={() => void choose(status.folder)}>{busy ? "Working…" : "Back up now"}</button>
        <button disabled={busy} className="text-blue-700 underline" onClick={() => void choose(null)}>Turn off</button>
      </div>
    </> : <>
      <p className="text-zinc-600">Jotwhen puts a copy in a folder you choose. If the folder is also kept online, like Dropbox or OneDrive, your notes survive a broken or new computer.</p>
      <FolderForm places={status.places} busy={busy} button="Turn on" choose={folder => void choose(folder)}/>
    </>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </section>;
}
