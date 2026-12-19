import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { POST as analyze } from "@/app/api/script/route";
import { POST as speak } from "@/app/api/tts/route";
import { listSpeechModels } from "@/lib/openrouter/client";
import { castVoices, type Script } from "@/lib/storyScript";
import { DHAKA, pilotDirection } from "@/lib/pilot";
import { deliveryMap, directedChunks, directTake } from "@/lib/performance";
import { pickDefaultSpeechModel } from "@/lib/voiceDirector";

// Only the one-time workflow may opt in. No prompts, keys or server errors in logs.
it.skipIf(process.env.VOICE_AUDITION !== "one-time" || process.env.GITHUB_ACTIONS !== "true")("audition", async () => {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key || process.env.OPENROUTER_BASE_URL) throw Error("No live configuration");
  const request = (body: object) => new Request("https://localhost/", {
    method:"POST", headers:{"x-openrouter-key":key,"Content-Type":"application/json"}, body:JSON.stringify(body)
  });
  const available = (await listSpeechModels()).filter(m=>/^google\/gemini-.*tts/.test(m.id));
  const model = available.find(m=>m.id===pickDefaultSpeechModel(available.map(x=>x.id)));
  if (!model?.voices.length) throw Error("Voice list unavailable");
  const text = "আমার ছোট বোন মিতু ফোন করে হেসে বলল,\n“ভাইয়া, তুই আজও দুটো টিকিট কাটছিস?”\nআমিও হেসে ফেললাম।\nতারপর হঠাৎ মনে পড়ল, আব্বা তো আর কোনোদিন আমার পাশে বসবে না।";
  const result = await analyze(request({text}));
  if (!result.ok) throw Error("Analysis failed: "+result.status);
  const script: Script = await result.json();
  const score = deliveryMap(script);
  const takes = directedChunks(script,score,{},{});
  const voices = castVoices(script.characters,model.voices);
  console.log(model.id, score, takes.map(t=>voices[t.speaker]));
  if (takes.length!==3 || takes.some(t=>!voices[t.speaker])) throw Error("Unexpected cast");
  const files: Uint8Array[] = [];
  mkdirSync("audition",{recursive:true});
  for (const [i,t] of [...takes,takes[2]].entries()) {
    const actor = script.characters.find(c=>c.id===t.speaker)!;
    const instructions = i===3 ? pilotDirection(actor,DHAKA.instructions) : directTake(t,actor,DHAKA.instructions,score,{});
    const res = await speak(request({model:model.id,text:t.text,voice:voices[t.speaker],format:"pcm",instructions,sampleRate:24000}));
    if (!res.ok) throw Error("Speech failed: "+res.status);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (res.headers.get("x-audio-format")!=="wav" || bytes.length < 24044) throw Error("Invalid recording");
    files.push(bytes);
    writeFileSync("audition/"+["opening","sister","directed","classic"][i]+".wav",bytes);
    console.log("Recorded",i+1,((bytes.length-44)/48000).toFixed(2));
  }
  if (files.length!==4) throw Error("Missing audio");
},480000);
