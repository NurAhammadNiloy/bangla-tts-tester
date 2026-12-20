import {mkdirSync,writeFileSync} from "node:fs";
import {it,expect} from "vitest";
import {POST as speak} from "@/app/api/tts/route";
import {listSpeechModels} from "@/lib/openrouter/client";
import {pickDefaultSpeechModel} from "@/lib/voiceDirector";
import {splitStory,parseScript} from "@/lib/storyScript";
import {POST as analyze} from "@/app/api/script/route";
import {castVoices,type Script} from "@/lib/storyScript";
import {voiceStats} from "@/lib/audio/voiceCheck";
import {chooseTargets,secondDirection} from "@/lib/audio/autoDirector";
import {deliveryMap,directedChunks} from "@/lib/performance";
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
it.skipIf(process.env.VOICE_AUDITION!=="one-time"||process.env.GITHUB_ACTIONS!=="true")("one short automatic scene",async()=>{
  const key=process.env.OPENROUTER_API_KEY;
  if(!key||process.env.OPENROUTER_BASE_URL)throw Error("Missing live configuration");
  const request=(body:object)=>new Request("https://localhost/",{method:"POST",headers:{"x-openrouter-key":key,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const text=`রাত ১১টায় আম্মার পুরোনো ফোনটা চালু করলাম। আমার ছোট বোন মিতু হেসে বলল,
“ভাইয়া, এখনো তোর নামের পাশে ওই রাগী ছবিটা আছে?”
আমি হেসে ফেললাম। তারপর খেয়াল করলাম, আম্মা আমার নম্বরটা কী নামে সেভ করে রেখেছিল।
বাবা।
ফোনটা মিতুর হাতে দিয়ে জানালার কাছে গিয়ে দাঁড়ালাম।`;
  const models=(await listSpeechModels()).filter(m=>/^google\/gemini-.*tts/.test(m.id));
  const model=models.find(m=>m.id===pickDefaultSpeechModel(models.map(x=>x.id)));
  if(!model)throw Error("No live model");
  const analysis=await analyze(request({text,analyzeSolo:true}));
  if(!analysis.ok)throw Error("Analysis unavailable "+analysis.status);
  const script:Script=await analysis.json();
  const score=deliveryMap(script),read=makeReader([],true);
  const list=directedChunks(script,score,{},{},true,read);
  const cast=castVoices(script.characters,model.voices);
  if(list.length!==3||list[1].speaker==="narrator"||list.some(t=>!cast[t.speaker]))throw Error("Unexpected cast");
  mkdirSync("audition",{recursive:true});
  const rows=[];
  const files:{index:number;alt:boolean}[]=[];
  async function record(index:number,alt=false){
    if(files.length>=4)throw Error("Limit");
    const t=list[index],voice=cast[t.speaker];
    const cue=shortDirection(t,"dhaka-memory",score,{},priorMood(t,script.speakers,score,{}),voice);
    const response=await speak(request({model:model!.id,text:read(t.text),voice,sampleRate:24000,format:"pcm",instructions:alt?secondDirection(cue):cue}));
    if(!response.ok)throw Error("Speech status "+response.status);
    const bytes=await response.arrayBuffer();
    if(response.headers.get("x-audio-format")!=="wav"||bytes.byteLength<4000)throw Error("Invalid clip");
    writeFileSync("audition/"+files.length+".wav",new Uint8Array(bytes));
    files.push({index,alt});
    const mono=Float32Array.from(new Int16Array(bytes,44),v=>v/32768);
    return {...voiceStats(mono,24000),group:t.speaker+"|"+voice,expressive:t.segIds.some(id=>score[id]!=="natural")};
  }
  for(const [i] of list.entries())rows.push(await record(i));
  const [target]=chooseTargets(list,score,rows);
  if(target!==undefined)await record(target,true);
  writeFileSync("audition/pilot.json",JSON.stringify({model:model.id,text,script:{characters:script.characters,segments:script.segments,speakers:script.speakers,score:script.score},cast,files}));
},480000);
