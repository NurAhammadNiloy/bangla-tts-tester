import {expect,it} from "vitest";
import {extendPauses,sceneCues,videoJoin} from "@/lib/audio/cinematic";
import {finishAudio} from "@/components/VoiceFinish";

const take=()=>new Float32Array(3000).fill(.1,0,1000).fill(-.1,2000);
it("leaves room for reaction without shortening speech or an existing longer pause",()=>{
  const x=take();
  const result=extendPauses(x,1000,[{at:1.5,seconds:2.5}]);
  expect(result.holds).toEqual([{start:1,end:3.5,added:1.5}]);
  expect(result.samples.slice(-1000)).toEqual(x.slice(-1000));
  expect(extendPauses(x,1000,[{at:1.5,seconds:.8}]).samples).toBe(x);
});
it("never inserts into speech, outer silence, or a distant gap",()=>{
  for(const x of [take().fill(.1),take().fill(0,1000),take().fill(0,0,1000),take()]){
    expect(extendPauses(x,1000,[{at:4,seconds:2}]).samples).toBe(x);
  }
  expect(extendPauses(take().fill(.1),1000,[{at:1,seconds:2}]).holds).toEqual([]);
});
it("distinguishes dialogue, emotional joins, and scene cues",()=>{
  expect(videoJoin(250,true)).toBe(450);
  expect(videoJoin(300,false,"grief")).toBe(1800);
  expect(sceneCues("বাইরে কেউ নেই। আমি ফিরলাম।",3)[0].seconds).toBe(2.2);
  expect(sceneCues("আমি ফিরলাম।",3)).toEqual([]);
});
it("renders cinematic audio with absolute hold times while preserving manual pads and the original",()=>{
  const clip=()=>new Float32Array(72000).fill(.1,0,24000).fill(-.1,48000);
  const pair=finishAudio([clip(),new Float32Array(60000),clip()],24000,[],false,
    [{text:"আজ আমি ফিরলাম।",emotional:false},{text:"",emotional:false},{text:"বাইরে কেউ নেই। আমি ফিরলাম।",emotional:true}]);
  expect(pair.original.seconds).toBe(8.5);
  expect(pair.polished.seconds).toBe(9.7);
  expect(pair.holds[0].start).toBe(6.5);
  URL.revokeObjectURL(pair.original.url); URL.revokeObjectURL(pair.polished.url);
});

it("places each reaction once and offsets later holds by previously added time",()=>{
  const x=new Float32Array(6000);
  x.set(take()); x.set(take(),3000);
  const cues=[1.5,1.6,4.5].map(at=>({at,seconds:2}));
  expect(extendPauses(x,1000,cues).holds).toEqual([
    {start:1,end:3,added:1},{start:5,end:7,added:1},
  ]);
});
