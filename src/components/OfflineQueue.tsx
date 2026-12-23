import { useCallback, useEffect, useRef, useState } from "react";
import { blockPending, pending, removePending, sendPending } from "@/lib/outbox";

export function OfflineQueue({refresh}:{refresh:()=>Promise<void>}) {
  const [count,setCount] = useState(0);
  const [message,setMessage] = useState("");
  const [blocked,setBlocked] = useState("");
  const active = useRef(false);
  const sync = useCallback(async (retry?:Event | string)=>{
    if (active.current) return;
    active.current = true;
    async function drain() {
      const items = await pending();
      setCount(items.length);
      setBlocked("");
      if (!items.length) return;
      setMessage("Syncing…");
      let saved = 0;
      for (const item of items) {
        try {
          if (item.blocked && retry !== item.id) {
            setBlocked(item.id);
            setMessage(item.blocked);
            continue;
          }
          const res = await sendPending(item);
          const data = await res.json().catch(()=>null);
          if (!res.ok || data?.note?.id !== item.id) {
            setMessage(data?.error || "Sync paused. Will retry.");
            if ([400,409,413,422].includes(res.status)) {
              await blockPending(item,data?.error || "Manual retry required.");
              setBlocked(item.id);
              continue;
            }
            break;
          }
          await removePending(item.id);
          saved++;
        } catch {
          setMessage("Waiting for connection");
          break;
        }
      }
      setCount((await pending()).length);
      if (saved) await refresh();
    }
    try {
      if (navigator.locks) await navigator.locks.request("zeronote-sync",drain);
      else await drain();
    } catch { setMessage("Offline storage unavailable."); }
    finally { active.current = false; }
  },[refresh]);

  useEffect(()=>{
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(()=>{});
    const update = ()=>void pending().then(items=>{
      setCount(items.length);
      setMessage("Waiting for connection");
    }).catch(()=>{});
    window.addEventListener("zeronote-queued",update);
    window.addEventListener("online",sync);
    window.addEventListener("focus",sync);
    const timer = setInterval(sync,20000);
    const initial = setTimeout(sync,0);
    return ()=>{
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("online",sync);
      window.removeEventListener("focus",sync);
      window.removeEventListener("zeronote-queued",update);
    };
  },[sync]);

  if (!count) return null;
  return <div role="status" className="rounded-xl bg-amber-50 px-4 py-2 text-xs text-amber-900">
    {count} saved on this device · Reminders start after sync · {message}
    <button className="ml-3 underline" onClick={()=>void sync(blocked)}>Retry</button>
    {blocked && <button className="ml-3 underline" onClick={async ()=>{
      const item = (await pending()).find(i=>i.id===blocked);
      if (item && confirm("Discard this unsynced capture?\n"+(item.json?JSON.parse(item.json).text:"Voice recording"))) {
        await removePending(blocked);
        await sync();
      }
    }}>Discard failed capture</button>}
  </div>;
}
