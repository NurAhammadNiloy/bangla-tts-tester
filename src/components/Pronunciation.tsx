import { useState } from "react";
import Info from "./Info";
import { readingError, type Reading } from "@/lib/spoken";

export default function Pronunciation({rules,change,preview,children}:{children?:React.ReactNode;rules:Reading[];change:(r:Reading[])=>void;preview:string[]}) {
  const [word,setWord] = useState("");
  const [say,setSay] = useState("");
  const [error,setError] = useState("");
  return <details className="mb-3 border-y border-line py-3 text-sm">
    <summary className="cursor-pointer font-medium">Pronunciation · {rules.length}</summary>
    <p className="my-3 text-muted">শুধু অডিওতে উচ্চারণ বদলাবে। গল্পের লেখা একই থাকবে। পুরো শব্দ বা নাম লিখো।</p>
    {children}
    <form onSubmit={e=>{
      e.preventDefault();
      const entry = {word:word.trim(),say:say.trim()};
      const problem = readingError(entry,rules);
      setError(problem);
      if (!problem) {change([...rules,entry]); setWord(""); setSay("");}
    }}>
      <div className="grid grid-cols-2 gap-2">
        <label>Written<input className="input mt-1 w-full" maxLength={80} placeholder="২০০৭" value={word} onChange={e=>setWord(e.target.value)}/></label>
        <label>Say it as<input className="input mt-1 w-full" maxLength={80} placeholder="দুই হাজার সাত" value={say} onChange={e=>setSay(e.target.value)}/></label>
      </div>
      <div className="my-2 flex items-center gap-1"><button className="btn-secondary min-h-11">Add pronunciation</button><Info title="Pronunciation">Matches whole words with the same spelling. A changed clip will need a fresh recording. Other clips stay saved.</Info></div>
      {error && <p role="alert" className="text-bad">{error}</p>}
    </form>
    {rules.map((r,i)=><div key={i} className="flex items-center justify-between gap-2 border-t border-line">
      <span className="min-w-0 break-words">{r.word} → {r.say}</span>
      <button className="min-h-11 underline" onClick={()=>change(rules.filter(x=>x!==r))}>Remove</button>
    </div>)}
    {(rules.length>0||preview.length>0) && <p className="my-2 text-muted">{preview.length} {preview.length===1?"clip":"clips"} affected</p>}
    {preview.slice(0,4).map((text,i)=><p key={i} className="mb-1 break-words story-text">{text}</p>)}
  </details>;
}
