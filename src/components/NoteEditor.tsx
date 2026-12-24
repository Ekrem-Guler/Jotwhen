import { useState } from "react";
import { Bell, Pencil } from "lucide-react";
import type { ClientNote } from "@/lib/serializers";

function localStamp(time:number) {
  const date=new Date(time);
  return new Date(time-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

type Props={note:ClientNote;onSave:(updated:ClientNote,undo:string)=>void};

export function NoteEditor({note,onSave,initialEdit}:Props & {initialEdit:boolean}) {
  const [draft,setDraft]=useState<ClientNote|undefined>(initialEdit && note.status!=="processing" ? note : undefined);
  const [focusTime,setFocusTime]=useState(false);
  if (draft) return <EditForm note={draft} focusTime={focusTime} close={()=>setDraft(undefined)}
    onSave={(updated,token)=>{onSave(updated,token);setDraft(undefined);}}/>;
  function open(time:boolean) {
    setFocusTime(time);
    setDraft(note);
  }
  const processing=note.status==="processing";
  return <div className="flex flex-wrap gap-3 items-center text-xs text-zinc-600">
    <button type="button" className="inline-flex items-center gap-1 py-1" data-edit-note disabled={processing} onClick={()=>open(false)}>
      <Pencil size={13}/> {processing?"Processing…":"Edit note"}
    </button>
    <button type="button" disabled={processing} onClick={()=>open(true)}
      className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-amber-900">
      <Bell size={13}/>
      {note.metadata.repeat && "↻ "+note.metadata.repeat.label+" · "}
      {note.remindAt ? (note.remindedAt?"Sent · ":"")+localStamp(note.remindAt).replace("T"," ") : "Add reminder"}
    </button>
  </div>;
}

function EditForm({note,onSave,close,focusTime}:Props & {close:()=>void;focusTime:boolean}) {
  const initial=note.remindAt ? localStamp(note.remindAt) : "";
  const [stamp,setStamp]=useState(()=>initial || (focusTime ? localStamp(Date.now()+3600000) : ""));
  const [removed,setRemoved]=useState(false);
  const [text,setText]=useState(note.rawText);
  const [title,setTitle]=useState(note.title);
  const [summary,setSummary]=useState(note.summary);
  const [series,setSeries]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const rule=note.metadata.repeat;
  const linked=!note.title || note.title===note.rawText;
  const flipped=stamp && String((Number(stamp.slice(11,13))+12)%24).padStart(2,"0")+stamp.slice(13);
  const field="block w-full mt-1 border border-zinc-300 rounded p-2 text-sm bg-white";
  async function save() {
    if (busy) return;
    const remindAt=stamp ? new Date(stamp).getTime() : null;
    if (stamp && (!remindAt || localStamp(remindAt)!==stamp)) return setError("Choose a valid local time.");
    setBusy(true);
    setError("");
    try {
      const res=await fetch("/api/notes/"+encodeURIComponent(note.id),{
        method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"edit",updatedAt:note.updatedAt,rawText:text,title:linked?text:title,summary,
          ...(stamp!==initial ? {remindAt,series} : {})}),
      });
      const result=await res.json();
      if (!res.ok) throw Error(result.error || "Could not save changes.");
      onSave(result.note,result.undo);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <form className="space-y-3 text-xs text-zinc-700 border-y py-4" onSubmit={e=>{e.preventDefault();void save();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if (e.key==="Escape" && !busy) close();
      if ((e.metaKey || e.ctrlKey) && e.key==="Enter") { e.preventDefault(); e.currentTarget.requestSubmit(); }
    }}>
    <fieldset disabled={busy} className="space-y-3 min-w-0">
      <div className="flex flex-wrap gap-3 items-end">
        <label>Reminder · local time
          <input type="datetime-local" className={field} autoFocus={focusTime} value={stamp} required={!!initial && !removed} onChange={e=>{setStamp(e.target.value);setRemoved(false);}}/>
        </label>
        {stamp && <button type="button" className="py-2 underline" onClick={()=>setStamp(stamp.slice(0,11)+flipped)}>Switch to {flipped}</button>}
        {(stamp || (initial && !removed)) && <button type="button" className="py-2" onClick={()=>{setStamp("");setRemoved(true);}}>{rule && !rule.dates?"Stop repeating":"Remove reminder"}</button>}
      </div>
      {rule && stamp && stamp!==initial && (rule.intervalMs || rule.clocks ?
        <p>Only the next reminder will change.</p> :
        <label><input type="checkbox" checked={series} onChange={e=>setSeries(e.target.checked)}/> {rule.dates?"Use this time on the other days too":"Use this time for future repeats too"} ({rule.zone})</label>)}
      {!linked && <label className="block">Title<input required value={title} className={field} onChange={e=>setTitle(e.target.value)}/></label>}
      <label className="block">Note<textarea required rows={3} className={field} autoFocus={!focusTime} value={text} onChange={e=>setText(e.target.value)}/></label>
      {note.summary && <label className="block">Summary<textarea rows={3} className={field} value={summary} onChange={e=>setSummary(e.target.value)}/></label>}
      <p>Editing text won’t reschedule reminders or run AI.</p>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button type="submit" className="rounded bg-blue-600 text-white py-2 px-4">{busy?"Saving…":"Save changes"}</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </fieldset>
  </form>;
}
