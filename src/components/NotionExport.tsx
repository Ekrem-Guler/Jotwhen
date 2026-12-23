import { useState } from "react";
import type { ClientNote } from "@/lib/serializers";
import { notionMarkdown } from "@/lib/notion.mjs";

import { isRawOnly } from "@/lib/note-policy";
import { notionAction, notionStatus } from "./NotionSettings";

export function NotionExport({notes,refresh}:{notes:ClientNote[];refresh:()=>Promise<void>}) {
  const [status,setStatus]=useState<Awaited<ReturnType<typeof notionStatus>>>();
  const [title,setTitle]=useState("");
  const [archive,setArchive]=useState(false);
  const [includeRaw,setIncludeRaw]=useState(false);
  const [busy,setBusy]=useState(false);
  const pending=notes.filter(n=>!status?.receipts.some(r=>r.noteId===n.id));
  const raw=pending.filter(isRawOnly).length;
  const receipts=[...new Map(status?.receipts.map(r=>[r.batch,r])).values()];
  const revision=notes.length===1 && receipts[0]?.url && notes[0].updatedAt>receipts[0].startedAt ? receipts[0] : null;
  async function run(action:"open"|"send"|"revise"|"release",batch?:string) {
    if (action==="release" && !confirm("Only unlock this batch if you checked Notion and no page was created. Unlock?")) return;
    setBusy(true);
    setMessage("");
    setIncludeRaw(false);
    setArchive(false);
    try {
      if (action==="revise" && revision) {
        await notionAction({action,id:notes[0].id,updatedAt:notes[0].updatedAt,includeRaw,
          url:revision.url,destination:status?.target?.destination});
        setMessage("Revision added to the original Notion page.");
      }
      if (action==="send") {
        const result=await notionAction({action,title,archive,includeRaw,destination:status?.target?.destination,
          items:pending.map(({id,updatedAt})=>({id,updatedAt}))});
        setMessage(archive ? "Sent · Archived "+result.archived+" of "+pending.length : "Sent to Notion");
        if (archive) await refresh();
      }
      if (action==="release") await notionAction({action,batch});
    } catch(e) { setMessage((e as Error).message); }
    try {
      const next=await notionStatus(notes.map(n=>n.id));
      const remaining=notes.filter(n=>!next.receipts.some(r=>r.noteId===n.id));
      setStatus(next);
      setTitle(remaining.length===1 ? (remaining[0].title || remaining[0].rawText).split("\n")[0].slice(0,120) : "ZeroNote · "+remaining.length+" notes");
    } catch { setMessage("Cannot verify delivery. Check Notion and reopen."); setStatus(undefined); }
    finally { setBusy(false); }
  }
  const [message,setMessage] = useState("");
  function copy() {
    const markdown = notionMarkdown(notes);
    navigator.clipboard.writeText(markdown).then(()=>setMessage("Copied · Paste into Notion")).catch(()=>setMessage("Clipboard unavailable. Download the file instead."));
  }
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([notionMarkdown(notes)],{type:"text/markdown;charset=utf-8"}));
    link.download = "zeronote-"+new Date().toISOString().slice(0,10)+".md";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  return <div className="flex flex-wrap items-center gap-3 text-xs text-blue-700">
    <button type="button" disabled={busy || !notes.length} aria-expanded={!!status}
      onClick={()=>status ? setStatus(undefined) : notes.length>40 ? setMessage("Select up to 40 notes.") : run("open")}>
      {busy?"Working…":status?"Close":"Send to Notion"}
    </button>
    <button type="button" onClick={copy}>Copy for Notion</button>
    <button type="button" onClick={download}>Download .md</button>
    <span role="status" className="text-zinc-500">{message}</span>
    {status && <div className="w-full space-y-3 border-t pt-3 text-zinc-700">
      {receipts.map((r,i)=>r.url ?
        <a key={r.batch} href={r.url} target="_blank" rel="noreferrer" className="block underline">Open in Notion ↗ {receipts.length>1 ? i+1 : ""}</a> :
        <p key={r.batch}>Delivery unconfirmed. Check Notion first. <button type="button" disabled={busy} className="underline" onClick={()=>run("release",r.batch)}>Unlock batch after 1 min</button></p>)}
      {revision && !status.target && <p>Reconnect Notion in Settings → Integrations to append a revision.</p>}
      {revision && status.target && <div className="space-y-2">
        <p>Add the current version at the bottom of the linked page. Existing content stays intact.</p>
        {isRawOnly(notes[0]) && <label className="block"><input type="checkbox" checked={includeRaw} onChange={e=>setIncludeRaw(e.target.checked)}/> Share this Raw Only revision</label>}
        <button type="button" className="underline disabled:opacity-50" disabled={busy || (isRawOnly(notes[0]) && !includeRaw)} onClick={()=>run("revise")}>Append revision to Notion</button>
      </div>}
      {!revision && !!status.receipts.length && <p>{status.receipts.length} already sent or pending. Excluded from this export.</p>}
      {!!pending.length && (status.target ? <>
        <p>Create one page in <strong>{status.target.name}</strong> with {pending.length} original {pending.length===1?"note":"notes"} and any summaries.</p>
        <input aria-label="New Notion page title" className="w-full rounded border p-2" value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/>
        {!!raw && <label className="block"><input type="checkbox" checked={includeRaw} onChange={e=>setIncludeRaw(e.target.checked)}/> Share Raw Only notes ({raw}) with Notion</label>}
        <label className="block"><input type="checkbox" checked={archive} onChange={e=>setArchive(e.target.checked)}/> Archive originals after sending</label>
        <button className="underline disabled:opacity-50" type="button" disabled={busy || !title.trim() || (!!raw && !includeRaw)} onClick={()=>run("send")}>Create page in Notion</button>
      </> : <p>Connect Notion in Settings → Integrations to send directly.</p>)}
    </div>}
  </div>;
}
