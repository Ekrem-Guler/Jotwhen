// The public offline capture page writes the same record format. The store
// keeps the app's first name so that waiting captures are not left behind.
type Pending = {id:string; blocked?:string; capturedAt:number; json?:string; form?:[string,FormDataEntryValue][]};

function transaction<T>(mode:IDBTransactionMode, action:(store:IDBObjectStore)=>IDBRequest<T>) {
  return new Promise<T>((resolve,reject)=>{
    const open = indexedDB.open("zeronote-outbox",1);
    open.onupgradeneeded = ()=>open.result.createObjectStore("captures",{keyPath:"id"});
    open.onerror = ()=>reject(open.error);
    open.onsuccess = ()=>{
      const db = open.result;
      try {
        const tx = db.transaction("captures",mode);
        tx.onabort = ()=>reject(tx.error);
        const request = action(tx.objectStore("captures"));
        tx.oncomplete = ()=>resolve(request.result);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
export const pending = async ():Promise<Pending[]> =>
  (await transaction("readonly",s=>s.getAll())).sort((a,b)=>a.capturedAt-b.capturedAt);
export const blockPending = (item:Pending,blocked:string)=>transaction("readwrite",s=>s.put({...item,blocked}));
export const removePending = (id:string)=>transaction("readwrite",s=>s.delete(id));

export function sendPending(item:Pending) {
  if (item.form) {
    const body = new FormData();
    for (const [k,v] of item.form) body.append(k,v);
    return fetch("/api/notes/voice",{method:"POST",body});
  }
  return fetch("/api/notes",{method:"POST",headers:{"Content-Type":"application/json"},body:item.json});
}

export async function captureOrQueue(payload:FormData | Record<string,unknown>) {
  const item:Pending = payload instanceof FormData
    ? {id:String(payload.get("id")),capturedAt:Number(payload.get("capturedAt")),form:Array.from(payload.entries())}
    : {id:String(payload.id),capturedAt:Number(payload.capturedAt),json:JSON.stringify(payload)};
  try {
    const response = await sendPending(item);
    if (![502,503,504].includes(response.status)) return response;
  } catch { /* Persist before clearing the draft. */ }
  await transaction("readwrite",s=>s.put(item));
  window.dispatchEvent(new Event("jotwhen-queued"));
  return null;
}
