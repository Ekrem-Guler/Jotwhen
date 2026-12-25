import { useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { DailyBackup } from "./DailyBackup";

export function BackupMenu({refresh}:{refresh:()=>Promise<void>}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [file,setFile] = useState<File>();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);

  async function preview(input:File) {
    setFile(undefined);
    setBusy(true);
    try {
      const data = JSON.parse(await input.text());
      if (![1,2].includes(data.version) || !Array.isArray(data.notes) || !Array.isArray(data.projects))
        throw new Error();
      setMessage(`${data.notes.length} notes · ${data.projects.length} projects · ${data.savedReviews?.length ?? 0} reviews · ${new Date(data.exportedAt).toLocaleDateString()}`);
      setFile(input);
    } catch { setMessage("Choose a valid Jotwhen JSON backup."); }
    finally { setBusy(false); }
  }

  async function restore() {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch("/api/restore", {method:"POST", headers:{"Content-Type":"application/json"}, body:file});
      if (!res.ok) {
        setMessage(res.status === 400 ? "Invalid or incomplete backup. Nothing imported." : "Import failed. Please retry.");
        return;
      }
      const r = await res.json();
      setMessage(`Added ${r.notes} notes, ${r.projects} projects, ${r.spaces} spaces, ${r.reviews} reviews and ${r.usage} AI records. Skipped ${r.skipped} existing notes.`);
      setFile(undefined);
      await refresh();
    } catch { setMessage("Could not confirm import. You can safely retry."); }
    finally { setBusy(false); }
  }

  return <>
    <button title="Backup & restore" aria-label="Backup & restore" className="rounded-xl p-2 text-zinc-500 hover:bg-zinc-200" onClick={()=>dialog.current?.showModal()}><Download size={16}/></button>
    <dialog ref={dialog} className="m-auto w-[min(92vw,420px)] space-y-4 rounded-2xl p-6 text-sm shadow-xl backdrop:bg-black/30">
      <button className="float-right" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      <h2 className="text-base font-semibold">Backup &amp; restore</h2>
      <a href="/api/export" download className="inline-flex items-center gap-2 text-blue-700"><Download size={16}/> Download JSON backup</a>
      <p className="text-xs text-zinc-500">Includes projects, spaces, notes, reviews and AI usage. Excludes settings, keys, Trash and unsynced notes.</p>
      <DailyBackup/>
      <h3 className="border-t border-zinc-200 pt-4 font-medium">Restore from a file</h3>
      <p className="text-xs text-zinc-600">Only missing records will be added. Existing records stay unchanged. Imported reminders can trigger notifications.</p>
      <input type="file" aria-label="Choose backup" accept=".json" disabled={busy} className="w-full text-xs file:mr-2 file:rounded-lg file:bg-zinc-100 file:p-2"
        onChange={e=>{const input=e.target.files?.[0]; e.target.value=""; if(input) void preview(input);}}/>
      <p role="status" className="text-xs">{busy ? "Working…" : message}</p>
      {file && <button disabled={busy} className="w-full rounded-xl bg-blue-600 py-2 text-white" onClick={restore}>Restore missing records</button>}
    </dialog>
  </>;
}
