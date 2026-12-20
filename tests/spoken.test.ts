import { it,expect } from "vitest";
import { makeReader,readingError,shortDirection } from "@/lib/spoken";

it("pronounces full words without cascading or editing an unrelated cache key",()=>{
  const read=makeReader([{word:"মা",say:"আম্মা"},{word:"আম্মা",say:"আম্মু"},{word:"মা মণি",say:"সোনা"},{word:"A.B",say:"এ বি"}]);
  expect(read("মা, মা! আমাদের আমার মামা মাকে মা মণি। A.B AxB")).toBe("আম্মা, আম্মা! আমাদের আমার মামা মাকে সোনা। এ বি AxB");
  expect(read("বাড়ি ফিরি।")).toBe("বাড়ি ফিরি।");
  expect(readingError({word:"মা",say:"[sad]"},[])).toBeTruthy();
});
it("uses a short reusable style without changing voice identity",()=>{
  const c={speaker:"narrator",text:"এক",segIds:[0],pauseAfterMs:0};
  const base=shortDirection(c,"dhaka-memory",{0:"natural"},{});
  expect(shortDirection({...c,text:"দুই",segIds:[6]},"dhaka-memory",{6:"natural"},{})).toBe(base);
  expect(base.length).toBeLessThan(90);
  expect(base).toContain("Dhaka");
  expect(shortDirection({...c,speaker:"friend"},"dhaka-memory",{0:"tease"},{})).toContain("Dhaka");
  expect(shortDirection(c,"comedy",{0:"natural"},{})).not.toContain("Dhaka");
  expect(shortDirection({...c,segIds:[0,1]},"dhaka-memory",{0:"amused",1:"grief"},{})).toContain("line 2 restrained sadness");
  expect(shortDirection(c,"dhaka-memory",{0:"natural"},{0:"pause lightly"})).toContain("pause lightly");
});

import { monoBlob } from "@/lib/audio/monoBlob";
import { toWav } from "@/lib/audio/mix/wav";
it("packs long masters without changing header, joins or individual samples",async()=>{
  const pcm=Float32Array.from({length:140000},(_,i)=>Math.sin(i/50)*1.1);
  const wav=monoBlob([pcm.subarray(0,69999),pcm.subarray(69999)],24000);
  expect(Buffer.from(await wav.arrayBuffer()).equals(Buffer.from(toWav([pcm],24000)))).toBe(true);
});

import { paceSpeech } from "@/lib/audio/pace";
import { parseDraft } from "@/lib/voiceDraft";
import { parseScript,splitStory } from "@/lib/storyScript";
it("slows or speeds up a tone without shifting its frequency",()=>{
  const tone=Float32Array.from({length:24000},(_,i)=>Math.sin(i*Math.PI*2*200/24000));
  for(const speed of [0.9,0.95,1.05,1.1]){
    const result=paceSpeech(tone,24000,speed);
    expect(result.length).toBe(Math.round(24000/speed));
    const cycles=result.filter((v,i)=>i>0&&v>=0&&result[i-1]<0).length;
    expect(Math.abs(cycles*24000/result.length-200)).toBeLessThan(3);
    expect(result.every(Number.isFinite)).toBe(true);
  }
});
it("restores the original episode and rejects corrupt or unrelated speaker data",()=>{
  const story="মা হাসলেন।";
  const script=parseScript("{}",splitStory(story));
  const draft={story,script,voices:{narrator:"Charon"},presetId:"dhaka-memory",speeds:{0:.9},extra:"omit"};
  const result=parseDraft(JSON.stringify(draft));
  expect(result.story).toBe(story);
  expect(result.speeds?.[0]).toBe(.9);
  expect(result).not.toHaveProperty("extra");
  expect(()=>parseDraft(JSON.stringify({...draft,story:"অন্য গল্প।"}))).toThrow();
  expect(()=>parseDraft(JSON.stringify({...draft,speeds:{0:-1}}))).toThrow();
});
