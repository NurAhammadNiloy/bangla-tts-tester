import { useState } from "react";
import type { Character,Script } from "@/lib/storyScript";
import Info from "./Info";

export default function Speakers({script,apply}:{script:Script;apply:(s:Script,added?:Character)=>void}){
  const [name,setName]=useState("");
  const [gender,setGender]=useState<Character["gender"]>("female");
  const [age,setAge]=useState<Character["age"]>("adult");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("narrator");
  const [ids,setIds]=useState<number[]>([]);
  const [msg,setMsg]=useState("");
  const choices=script.characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>);
  function assign(merge:boolean){
    const changed=merge?script.segments.filter(s=>script.speakers[s.id]===from).map(s=>s.id):ids;
    if(!changed.length && !merge)return;
    const speakers={...script.speakers};
    for(const id of changed)speakers[id]=to;
    const characters=merge?script.characters.filter(c=>c.id!==from):script.characters;
    apply({...script,speakers,characters});
    setMsg(changed.length+" lines updated.");
    setIds([]);setFrom("");
  }
  return <details className="mb-3 border-b border-line pb-3 text-sm">
    <summary className="cursor-pointer py-1 font-medium">Add or fix speakers</summary>
    <form className="mt-3 space-y-2" onSubmit={e=>{
      e.preventDefault();
      if(!name.trim() || script.characters.some(c=>c.name===name.trim()))return setMsg("Enter a new speaker name.");
      const actor={id:"cast"+Date.now(),name:name.trim(),age,gender};
      apply({...script,characters:[...script.characters,actor]},actor);
      setTo(actor.id); setName("");setMsg("Speaker added. Choose their lines below.");
    }}>
      <input className="input w-full" aria-label="Speaker name" placeholder="Speaker name" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/>
      <div className="flex flex-wrap gap-2">
        <select className="input flex-1" aria-label="Gender" value={gender} onChange={e=>setGender(e.target.value as Character["gender"])}><option value="female">Female</option><option value="male">Male</option></select>
        <select className="input flex-1" aria-label="Age" value={age} onChange={e=>setAge(e.target.value as Character["age"])}>{["child","young","adult","old"].map(v=><option key={v}>{v}</option>)}</select>
        <button className="btn-secondary min-h-11">Add speaker</button>
      </div>
    </form>
    <label className="mt-4 block">Assign to<select className="input mt-1 w-full" value={to} onChange={e=>setTo(e.target.value)}>{choices}</select></label>
    <div className="my-2 max-h-48 divide-y divide-line overflow-y-auto">{script.segments.map(s=>
      <label key={s.id} className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5 shrink-0 accent-ink" checked={ids.includes(s.id)} onChange={e=>setIds(e.target.checked?[...ids,s.id]:ids.filter(i=>i!==s.id))}/>
        <span className="truncate">{s.id+1}. {s.text}</span>
      </label>)}</div>
    <button className="btn-secondary min-h-11" disabled={!ids.length} onClick={()=>assign(false)}>Assign selected ({ids.length})</button>
    <div className="mt-3 flex items-center gap-2">
      <select className="input min-w-0 flex-1" aria-label="Duplicate speaker" value={from} onChange={e=>setFrom(e.target.value)}>
        <option value="">Duplicate speaker</option>
        {script.characters.filter(c=>c.id!=="narrator").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <button className="btn-secondary min-h-11" disabled={!from||from===to} onClick={()=>{if(confirm("Move every line to the chosen speaker and remove the duplicate?"))assign(true);}}>Merge</button>
      <Info title="Speakers">Assign changes only checked lines. Merge moves all lines from the duplicate to the speaker under Assign to. Check the voice and emotion after editing.</Info>
    </div>
    {msg && <p className="mt-2" role="status">{msg}</p>}
  </details>;
}
