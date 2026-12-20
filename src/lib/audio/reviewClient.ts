import {differences,verdict,wav64,type Listening} from "./listening";
import type {Tone} from "../emotions";

// Cache the judgement by audio bytes and cue sequence. A retake with the same
// text has different samples. Neither the key nor the script goes to storage.
export async function listen(key:string,pcm:Float32Array,reference:Float32Array|undefined,moods:Tone[],expected:string):Promise<Listening>{
  if(pcm.length>2549000/2)throw Error("Clip too long");
  const body=JSON.stringify({audio:wav64(pcm),reference:reference?wav64(reference):undefined,moods});
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body));
  const id="golpo.review.1."+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  const unpack=(raw:unknown)=>{
    const r=verdict(raw);
    return {...r,compared:!!reference,diff:differences(expected,r.transcript)};
  };
  try{const cached=localStorage.getItem(id);if(cached)return unpack(JSON.parse(cached));}catch{}
  const res=await fetch("/api/voice-review",{method:"POST",headers:{"Content-Type":"application/json","x-openrouter-key":key},body});
  if(!res.ok)throw Error("No review");
  const r=verdict(await res.json());
  try{localStorage.setItem(id,JSON.stringify(r));}catch{}
  return unpack(r);
}
