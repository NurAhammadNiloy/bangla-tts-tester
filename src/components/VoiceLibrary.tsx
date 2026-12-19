import { useState } from "react";
import { parseDraft,SESSION,type Session } from "@/lib/voiceDraft";
import Info from "./Info";

type Entry = {id:string;title:string;draft:Session};
async function shelf(action:"list"|"save"|"remove",item?:Entry) {
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open("golpo-voice-library",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("stories",{keyPath:"id"});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  try {
    return await new Promise<Entry[]>((resolve,reject)=>{
      const tx=db.transaction("stories",action==="list"?"readonly":"readwrite");
      const store=tx.objectStore("stories");
      if(action==="save" && item) store.put(item);
      if(action==="remove" && item) store.delete(item.id);
      const all=store.getAll();
      tx.oncomplete=()=>resolve(all.result.reverse());
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}

export default function VoiceLibrary({draft,busy}:{draft:Session;busy:boolean}){
  const [list,setList]=useState<Entry[]>([]);
  const [msg,setMsg]=useState("");
  const [title,setTitle]=useState("");
  const fallback=draft.story.trim().split("\n")[0].slice(0,55);
  const snapshot=()=>({id:String(Date.now()),title:title.trim()||fallback,draft});
  async function update(action:"list"|"save"|"remove",item?:Entry){
    try {
      setList(await shelf(action,item));
      setMsg(action==="save"?"Story saved on this device.":"");
    } catch {setMsg("Browser storage unavailable. Export a file instead.");}
  }
  async function open(raw:string){
    try {
      const session=parseDraft(raw);
      if(draft.story.trim()){
        if(!confirm("Save the current draft and open another story?")) return;
        await shelf("save",snapshot());
      }
      localStorage.setItem(SESSION,JSON.stringify(session));
      location.reload();
    }catch{setMsg("Could not open this file or save the current draft. Your story is unchanged.");}
  }
  function download(){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(draft)],{type:"application/json"}));
    a.download=(title.trim()||fallback||"story")+".golpo.json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  return <details className="mb-3 text-sm" onToggle={e=>{if(e.currentTarget.open)void update("list");}}>
    <summary className="cursor-pointer py-2 font-semibold">Saved stories</summary>
    <fieldset disabled={busy} className="min-w-0 space-y-2 border-y border-line py-3">
      <p className="text-muted">গল্প, কণ্ঠ আর নির্দেশ সেভ হবে। অডিও আর API key ফাইলে যাবে না।</p>
      <input aria-label="Story name" className="input w-full" value={title} onChange={e=>setTitle(e.target.value)} placeholder={fallback||"Story name"} maxLength={70}/>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-secondary min-h-11" disabled={!fallback} onClick={()=>update("save",snapshot())}>Save copy</button>
        <button className="min-h-11 underline" disabled={!fallback} onClick={download}>Export</button>
        <label className="flex min-h-11 cursor-pointer items-center underline">Import<input className="sr-only" type="file" accept=".json" onChange={async e=>{
          const file=e.target.files?.[0];e.target.value="";
          if(!file)return;
          if(file.size>8000000)return setMsg("File exceeds 8 MB.");
          try {await open(await file.text());}catch{setMsg("Could not read the file.");}
        }}/></label>
        <Info title="Saved stories">Save a snapshot in this browser. Export a JSON file for another device. Recordings stay on the original device. Opening a story saves your current draft first.</Info>
      </div>
      {msg && <p role="status">{msg}</p>}
      {list.map(item=><div key={item.id} className="flex items-center gap-3 border-t border-line">
        <button className="min-h-11 min-w-0 flex-1 truncate text-left" onClick={()=>open(JSON.stringify(item.draft))}>{item.title} · {new Date(Number(item.id)).toLocaleString()}</button>
        <button className="min-h-11 text-muted" onClick={()=>{if(confirm("Delete this saved copy?"))void update("remove",item);}}>Delete</button>
      </div>)}
    </fieldset>
  </details>;
}
