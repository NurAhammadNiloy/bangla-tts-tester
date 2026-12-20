import {mkdirSync,writeFileSync} from "node:fs";
import {it,expect} from "vitest";
import {POST as speak} from "@/app/api/tts/route";
import {listSpeechModels} from "@/lib/openrouter/client";
import {pickDefaultSpeechModel} from "@/lib/voiceDirector";
import {splitStory,parseScript} from "@/lib/storyScript";
import {directedChunks} from "@/lib/performance";
import {makeReader,shortDirection} from "@/lib/spoken";
import type {Score} from "@/lib/emotions";

function plan(){
  const script=parseScript("{}",splitStory(`গতকাল রাত ১১টায় ফেসবুকে একটা পোস্ট দিলাম।
“মোহাম্মদপুরের রূপসী পার্লারে যাঁরা বিয়ের দিন সেজেছিলেন, আপনাদের বিয়ের ভিডিওটা একটু দেখতে পারি?”
পাঁচ মিনিটও যায়নি। আমার বন্ধু সজীব কমেন্ট করে বসল।
“বন্ধুর প্রশ্ন”
পড়ে এমন হাসি পেল, চায়ের কাপটা নামিয়ে রাখতে হলো।
তারপর ওকে লিখলাম,
“আম্মা ওই পার্লারে কাজ করত রে। একবার যদি আম্মাকে দেখতে পেতাম।”
সজীব আর কিছু লিখল না। একটু পর দেখি, কমেন্টটাও নেই।`));
  script.speakers[3]="friend";
  const score:Score={0:"natural",1:"natural",2:"amused",3:"tease",4:"amused",5:"natural",6:"tender",7:"hurt"};
  const read=makeReader([],true);
  return directedChunks(script,score,{},{},true,read).filter(t=>t.speaker==="narrator").map(t=>({
    text:read(t.text), instructions:shortDirection(t,"dhaka-memory",score,{},score[t.segIds[0]-1])
  }));
}
it("keeps the friend's existing audio outside the two narrator takes",()=>{
  const parts=plan();
  expect(parts).toHaveLength(2);
  expect(parts[0].text).toContain("এগারোটায়");
  expect(parts.every(p=>p.instructions.includes("Dhaka")&&!p.text.includes("বন্ধুর প্রশ্ন"))).toBe(true);
});
it.skipIf(process.env.VOICE_AUDITION!=="one-time"||process.env.GITHUB_ACTIONS!=="true")("compare three narrators",async()=>{
  const key=process.env.OPENROUTER_API_KEY;
  if(!key||process.env.OPENROUTER_BASE_URL)throw Error("Missing live configuration");
  const parts=plan();
  if(parts.length!==2)throw Error("Unexpected plan");
  const models=await listSpeechModels();
  const google=models.filter(m=>/^google\/gemini-.*tts/.test(m.id));
  const gem=google.find(m=>m.id===pickDefaultSpeechModel(google.map(x=>x.id)));
  const el=models.find(m=>m.bengaliDocumented&&m.id==="elevenlabs/eleven-v3");
  const cast=[gem,gem,el].map((model,i)=>({model,voice:model?.voices.find(v=>v.toLowerCase()===["charon","sadaltager","george"][i])}));
  mkdirSync("audition",{recursive:true});
  let count=0;
  for(const [i,{model,voice}] of cast.entries()){
    if(!model||!voice)continue;
    for(const [j,p] of parts.entries()){
      const body={model:model.id,text:p.text,voice,sampleRate:24000,...(i===2?{format:"mp3",elevenLabsLanguageCode:"bn"}:{format:"pcm",instructions:p.instructions})};
      const response=await speak(new Request("https://localhost/",{method:"POST",headers:{"x-openrouter-key":key,"Content-Type":"application/json"},body:JSON.stringify(body)}));
      if(!response.ok){console.log("Speech status",i,response.status);break;}
      const bytes=new Uint8Array(await response.arrayBuffer());
      const ext=i===2?"mp3":"wav";
      if(response.headers.get("x-audio-format")!==ext||bytes.length<4000)break;
      writeFileSync("audition/"+(2*i+j)+"."+ext,bytes);
      writeFileSync("audition/"+i+"-model.txt",model.id+" "+voice);
      count++;
    }
  }
  expect(count).toBe(6);
},480000);
