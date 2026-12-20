import {mkdirSync,writeFileSync} from "node:fs";
import {it,expect} from "vitest";
import {POST as speak} from "@/app/api/tts/route";
import {listSpeechModels} from "@/lib/openrouter/client";
import {pickDefaultSpeechModel} from "@/lib/voiceDirector";
import {splitStory,parseScript} from "@/lib/storyScript";
import {directedChunks} from "@/lib/performance";
import {makeReader,priorMood,shortDirection} from "@/lib/spoken";
import type {Score} from "@/lib/emotions";

function plan(restrained=false){
  const script=parseScript("{}",splitStory(`গতকাল রাত ১১টায় ফেসবুকে একটা পোস্ট দিলাম।
“মোহাম্মদপুরের রূপসী পার্লারে যাঁরা বিয়ের দিন সেজেছিলেন, আপনাদের বিয়ের ভিডিওটা একটু দেখতে পারি?”
পাঁচ মিনিটও যায়নি। আমার বন্ধু সজীব কমেন্ট করে বসল।
“বন্ধুর প্রশ্ন”
পড়ে এমন হাসি পেল, চায়ের কাপটা নামিয়ে রাখতে হলো।
তারপর ওকে লিখলাম,
“আম্মা ওই পার্লারে কাজ করত রে। একবার যদি আম্মাকে দেখতে পেতাম।”
সজীব আর কিছু লিখল না। একটু পর দেখি, কমেন্টটাও নেই।`));
  script.speakers[3]="friend";
  if(restrained){
    script.segments[4].text="কমেন্টটা পড়ে নিজের অজান্তেই একটু হেসে ফেললাম।";
    script.segments[5].text="তারপর রিপ্লাই দিতে গিয়ে আঙুলটা থেমে গেল। শেষমেশ লিখলাম,";
    script.segments[6].text="আমার আম্মাকে একটু দেখব রে।";
    script.segments[7].text="কিছুক্ষণ পর দেখি, সজীবের কমেন্টটা আর নেই।";
  }
  const score:Score={0:"natural",1:"natural",2:"amused",3:"tease",4:"amused",5:"natural",6:"tender",7:"hurt"};
  const read=makeReader([],true);
  return directedChunks(script,score,{},{},true,read).filter(t=>t.speaker==="narrator").map(t=>({
    text:read(t.text), instructions:shortDirection(t,"dhaka-memory",score,{},priorMood(t,script.speakers,score,{}),"Charon")
  }));
}
it("keeps the friend's existing audio outside the two narrator takes",()=>{
  const parts=plan();
  expect(parts).toHaveLength(2);
  expect(plan(true)[1].text).toContain("আমার আম্মাকে একটু দেখব রে");
  expect(parts[1].instructions).toContain("smile fade");
  expect(parts[1].instructions).toContain("natural pitch");
  expect(parts[0].text).toContain("এগারোটায়");
  expect(parts.every(p=>p.instructions.includes("Dhaka")&&!p.text.includes("বন্ধুর প্রশ্ন"))).toBe(true);
});
it.skipIf(process.env.VOICE_AUDITION!=="one-time"||process.env.GITHUB_ACTIONS!=="true")("Charon continuity",async()=>{
  const key=process.env.OPENROUTER_API_KEY;
  if(!key||process.env.OPENROUTER_BASE_URL)throw Error("Missing live configuration");
  const parts=plan();
  parts.push(plan(true)[1]);
  const solo=parseScript("{}",splitStory("সেদিন রাত ৯টায় বাসায় ফিরলাম। টেবিলের ওপর একটা পুরোনো ডিভিডি। খামের গায়ে শুধু একটা তারিখ লেখা। ২০০৭ সালের তেইশে ফেব্রুয়ারি।"));
  const [take]=directedChunks(solo,{},{},{},true);
  parts.push({text:makeReader([],true)(take.text),instructions:shortDirection(take,"dhaka-memory",{},{},undefined,"Charon")});
  const models=await listSpeechModels();
  const google=models.filter(m=>/^google\/gemini-.*tts/.test(m.id));
  const gem=google.find(m=>m.id===pickDefaultSpeechModel(google.map(x=>x.id)));
  const voice=gem?.voices.find(v=>v.toLowerCase()==="charon");
  if(!voice || !gem || parts.length!==4)throw Error("Invalid plan");
  mkdirSync("audition",{recursive:true});
  for(const [j,p] of parts.entries()){
    const body={model:gem.id,text:p.text,voice,sampleRate:24000,format:"pcm",instructions:p.instructions};
    const response=await speak(new Request("https://localhost/",{method:"POST",headers:{"x-openrouter-key":key,"Content-Type":"application/json"},body:JSON.stringify(body)}));
    if(!response.ok)throw Error("Speech status "+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(response.headers.get("x-audio-format")!=="wav"||bytes.length<4000)throw Error("Invalid clip");
    writeFileSync("audition/"+j+".wav",bytes);
    writeFileSync("audition/model.txt",gem.id+" "+voice);
  }
},480000);
