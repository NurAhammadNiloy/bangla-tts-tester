import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { POST as analyze } from "@/app/api/script/route";
import { POST as speak } from "@/app/api/tts/route";
import { listSpeechModels } from "@/lib/openrouter/client";
import { castVoices, type Script } from "@/lib/storyScript";
import { shortDirection,makeReader } from "@/lib/spoken";
import { deliveryMap, directedChunks } from "@/lib/performance";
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
  const text = `শুক্রবার সকালে পুরোনো বাসাটা ছাড়তে গিয়ে একটা চাবি পেলাম। ছোট বোন মিতুকে দেখাতেই ও হেসে বলল,
“ভাইয়া, এখনো তুই সাইকেলের চাবিটা রেখে দিয়েছিস?”
আমি বললাম না যে চাবিটা আমার পকেটেই থাকত। সাইকেলটা বিক্রি করে দিয়েছিলাম ২০০৭ সালে। ওই টাকায় মিতুর কলেজে ভর্তির ফি দিয়েছিলাম।
মিতু ব্যাগ থেকে একটা খাম বের করে বলল,
“ভাইয়া, তোর জন্য একটা জিনিস কিনেছি। নিচে চল।”
গলির মুখে একটা লাল সাইকেল দাঁড়িয়ে ছিল।
একই রঙের। হ্যান্ডেলে সেই রকম একটা কালো ঘণ্টা।
ঘণ্টাটা বাজিয়ে হেসে ফেললাম।
মিতু আমার দিকে তাকিয়ে ছিল।
আমি ওকে কী বলব বুঝতে পারছিলাম না। এত বছর পর আজ প্রথম মনে হলো, সেদিন সাইকেলটা বিক্রি করে আমার খুব কষ্ট হয়েছিল।`;
  const read = makeReader([{word:"২০০৭",say:"দুই হাজার সাত"}]);
  const result = await analyze(request({text}));
  if (!result.ok) throw Error("Analysis failed: "+result.status);
  const script: Script = await result.json();
  const score = deliveryMap(script);
  const takes = directedChunks(script,score,{},{});
  const voices = castVoices(script.characters,model.voices);
  console.log(model.id, score, takes.map(t=>voices[t.speaker]));
  if (takes.length!==6 || takes.some(t=>!voices[t.speaker])) throw Error("Unexpected cast");
  const files: Uint8Array[] = [];
  mkdirSync("audition",{recursive:true});
  for (const [i,t] of takes.entries()) {

    const instructions = shortDirection(t,"dhaka-memory",score,{});
    const res = await speak(request({model:model.id,text:read(t.text),voice:voices[t.speaker],format:"pcm",instructions,sampleRate:24000}));
    if (!res.ok) throw Error("Speech failed: "+res.status);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (res.headers.get("x-audio-format")!=="wav" || bytes.length < 24044) throw Error("Invalid recording");
    files.push(bytes);
    writeFileSync("audition/"+String(i)+".wav",bytes);
    console.log("Recorded",i+1,((bytes.length-44)/48000).toFixed(2));
  }
  if (files.length!==6) throw Error("Missing audio");
},480000);
