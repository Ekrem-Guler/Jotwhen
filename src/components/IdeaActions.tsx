import { useRef, useState } from "react";
import { hiddenFromMcp, isRawOnly } from "@/lib/note-policy";
import type { ClientNote } from "@/lib/serializers";

type Action = "merge" | "task";
type Props = {
  selected: ClientNote[];
  disabled: boolean;
  onDone: (id?:string)=>Promise<void>;
};

export function IdeaActions({selected,disabled,onDone}:Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [action,setAction] = useState<Action>("task");
  const [items,setItems] = useState<ClientNote[]>([]);
  const [title,setTitle] = useState("");
  const [text,setText] = useState("");
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  if (!selected.length || selected.some(n=>n.spaceId!=="ideas" || n.status==="processing" || n.metadata.reviewState==="archived")) return null;
  function show(choice:Action) {
    setItems(selected);
    setAction(choice);
    setTitle((selected[0].title || selected[0].rawText).slice(0,100));
    const draft = selected.map(n=>n.rawText).join("\n\n");
    setText(draft.length<=500 ? draft : "");
    setError("");
    modal.current?.showModal();
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/review/ideas",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,title,text,sources:items.map(({id,updatedAt})=>({id,updatedAt}))})});
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Could not save."); return; }
      modal.current?.close();
      await onDone(data.id);
    } catch { setError("Could not confirm the change. Refresh before retrying."); }
    finally { setSaving(false); }
  }
  const merge=action==="merge";
  return <>
    <button type="button" disabled={disabled} onClick={()=>show("task")} className="px-2 py-1 text-xs font-semibold text-blue-700">
      {selected.length===1?"Make task":"Make tasks"}
    </button>
    {selected.length>1 && <button type="button" disabled={disabled} onClick={()=>show("merge")} className="px-2 py-1 text-xs font-semibold text-blue-700">Merge ideas</button>}
    <dialog ref={modal} className="m-auto max-h-[90dvh] w-[min(94vw,500px)] rounded-2xl bg-white p-5 text-sm shadow-xl backdrop:bg-black/30"
      onCancel={e=>{if(saving)e.preventDefault()}}>
      <form onSubmit={e=>{e.preventDefault();void save()}} className="space-y-4">
        <h2 className="font-editorial text-3xl">{merge?"Merge ideas":"Move to Tasks"}</h2>
        <p className="text-xs leading-relaxed text-zinc-600">{merge
          ? "Create one new idea and keep the originals in Archive. Comments and reminders stay on the originals."
          : "Each selected idea becomes an open task. Its text, comments and reminders stay attached."}</p>
        <ol className="max-h-40 list-decimal space-y-2 overflow-auto bg-zinc-50 p-3 pl-7 text-xs">
          {items.map(n=><li className="whitespace-pre-wrap break-words" key={n.id}>{n.rawText}</li>)}
        </ol>
        {merge && <>
          <input aria-label="Merged title" placeholder="Title" maxLength={100} required className="w-full rounded-lg border border-zinc-200 p-2" value={title} onChange={e=>setTitle(e.target.value)}/>
          <textarea aria-label="Merged idea" placeholder="Write one idea in up to 500 characters" maxLength={500} rows={5} required className="w-full rounded-lg border border-zinc-200 p-2" value={text} onChange={e=>setText(e.target.value)}/>
          {items.some(hiddenFromMcp) && <p className="text-xs">{items.some(isRawOnly)?"Raw Only · ":""}Hidden from MCP</p>}
        </>}
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" disabled={saving} onClick={()=>modal.current?.close()}>Cancel</button>
          <button disabled={saving || (merge && (!title.trim() || !text.trim()))} className="rounded-lg bg-blue-900 px-4 py-2 text-white disabled:opacity-50">
            {merge?"Merge and archive":"Move to Tasks"}
          </button>
        </div>
      </form>
    </dialog>
  </>;
}
