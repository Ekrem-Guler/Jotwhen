import { useEffect, useState } from "react";

type Connection = {
  target: {name:string;destination:string}|null;
  receipts: {noteId:string;startedAt:number;batch:string;url:string|null}[];
};

export async function notionStatus(ids:string[]=[]):Promise<Connection> {
  const response=await fetch("/api/notion?"+new URLSearchParams(ids.map(id=>["id",id])),{cache:"no-store"});
  if (!response.ok) throw Error("Cannot load Notion settings.");
  return response.json();
}

export async function notionAction(body:unknown) {
  const response=await fetch("/api/notion",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result=await response.json();
  if (!response.ok) throw Error(result.error || "Request failed.");
  return result;
}

export function NotionSettings() {
  const [target,setTarget]=useState<Connection["target"]>();
  const [token,setToken]=useState("");
  const [link,setLink]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{
    notionStatus().then(status=>setTarget(status.target)).catch(()=>setMessage("Could not load connection."));
  },[]);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result=await notionAction(target ? {action:"disconnect"} : {action:"connect",token,link});
      setTarget(result.target ?? null);
      setToken("");
      setLink("");
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 border-t border-zinc-200 pt-4 text-xs leading-relaxed">
    <h3 className="font-semibold text-sm">Notion</h3>
    {target ? <p>Sending to <strong>{target.name}</strong>. Disconnect to change destinations. Existing pages and links will stay intact.</p> :
      target===null ? <>
        <ol className="list-decimal pl-4 space-y-1">
          <li><a className="underline" href="https://www.notion.so/my-integrations" target="_blank" rel="noreferrer">Create an internal Notion connection</a> with Read content and Insert content.</li>
          <li>Open the destination page or database in Notion. Under ••• → Connections, add your connection.</li>
          <li>Paste the token and destination below. The token is encrypted on this server.</li>
        </ol>
        <input className="w-full border rounded p-2" type="password" autoComplete="off" aria-label="Notion token" placeholder="Internal connection token" value={token} onChange={e=>setToken(e.target.value)}/>
        <input className="w-full border rounded p-2" aria-label="Notion destination" placeholder="Page or database link, or data source ID" value={link} onChange={e=>setLink(e.target.value)}/>
      </> : null}
    <button type="button" className="underline disabled:opacity-50" disabled={busy || (!target && (!token.trim() || !link.trim()))} onClick={save}>
      {busy?"Working…":target?"Disconnect Notion":"Verify and connect"}
    </button>
    {message && <p role="alert">{message}</p>}
    <p>Use Send to Notion on a note or in Review. Nothing syncs automatically.</p>
    <details className="border-t pt-3">
      <summary className="cursor-pointer font-semibold">Use ZeroNote and Notion together via MCP</summary>
      <p className="my-2">Optional. Run the command for your assistant, then authorize Notion in your browser. This connection uses your personal Notion permissions, independently of the token above. Skip clients already connected.</p>
      {["codex mcp add notion --url https://mcp.notion.com/mcp && codex mcp login notion",
        "claude mcp add --scope user --transport http notion https://mcp.notion.com/mcp",
        "Review my unreviewed ZeroNote ideas. Search Notion for related projects. Show me the matches and ask before writing anything."].map((snippet,index)=>
          <div className="mb-2" key={snippet}>
            <strong>{["Codex","Claude Code · authorize with /mcp","Try this prompt"][index]}</strong>
            <code className="block select-all break-words">{snippet}</code>
            <button type="button" className="underline" onClick={()=>navigator.clipboard.writeText(snippet).then(()=>setMessage("Copied.")).catch(()=>setMessage("Select the text to copy it manually."))}>Copy</button>
          </div>)}
      <a className="underline" href="https://www.notion.com/help/notion-mcp" target="_blank" rel="noreferrer">Notion MCP guide ↗</a>
    </details>
  </section>;
}
