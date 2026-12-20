import {it,expect} from "vitest";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {POST} from "@/app/api/voice-review/route";
import {cues,referenceFor,verdict,wav64} from "@/lib/audio/listening";
import {deliveryMap,directedChunks} from "@/lib/performance";
import {makeReader} from "@/lib/spoken";
import {voiceStats} from "@/lib/audio/voiceCheck";
import type {Script} from "@/lib/storyScript";

it.skipIf(process.env.RECOVER_AUDIO!=="one-time"||process.env.GITHUB_ACTIONS!=="true")("review two preserved clips without new voice generation",async()=>{
 const key=process.env.OPENROUTER_API_KEY;
 if(!key||process.env.OPENROUTER_BASE_URL)throw Error("No live configuration");
 const d=JSON.parse(readFileSync("saved-pilot/pilot.json","utf8"));
 const s:Script=d.script;
 const score=deliveryMap(s),list=directedChunks(s,score,{},{},true,makeReader([],true));
 const clips=list.map((_,i)=>{
   const b=readFileSync("saved-pilot/"+i+".wav");
   return Float32Array.from(new Int16Array(b.buffer,b.byteOffset+44,(b.length-44)/2),v=>v/32768);
 });
 const rows=list.map((t,i)=>({...voiceStats(clips[i],24000),group:t.speaker,expressive:false}));
 mkdirSync("audition",{recursive:true});
 for(const i of [6,7]){
   if(!d.heard[i]?.error)continue;
   const ref=referenceFor(i,rows,clips);
   const body={audio:wav64(clips[i]),reference:ref?wav64(ref):undefined,moods:cues(list[i],score)};
   const res=await POST(new Request("https://localhost/",{method:"POST",headers:{"x-openrouter-key":key,"Content-Type":"application/json"},body:JSON.stringify(body)}));
   d.heard[i]=res.ok?verdict(await res.json()):{error:res.status};
   writeFileSync("audition/pilot.json",JSON.stringify(d));
 }
 expect([6,7].every(i=>d.heard[i].transcript)).toBe(true);
},300000);
