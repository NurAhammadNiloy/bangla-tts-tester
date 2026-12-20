import {expect,it} from "vitest";
import {chooseTargets, rhythm, takePenalty,secondDirection} from "@/lib/audio/autoDirector";
import {finishSpeech} from "@/lib/audio/master";
import {finishAudio} from "@/components/VoiceFinish";
import type {CheckInput} from "@/lib/audio/voiceCheck";
const base:CheckInput={pitch:130,level:-18,silence:380,clipped:false,expressive:false,group:"n"};
const list=[0,1,2,3].map(i=>({text:"কথা",speaker:"n",segIds:[i],pauseAfterMs:250}));
it("reserves the capped alternatives for unusable takes before emotional beats",()=>{
  expect(chooseTargets(list,{0:"hurt",1:"fear"},[base,base,{...base,level:null},{...base,clipped:true}])).toEqual([2,3]);
  expect(chooseTargets(list,{},list.map(()=>base))).toEqual([]);
  expect(chooseTargets(list,{2:"tender"},list.map(()=>base))).toEqual([2]);
  expect(secondDirection("one")).toMatch(/^one /);
});
it("prefers clean takes and respects other speakers and intentional variations",()=>{
  const rank=(r:CheckInput)=>takePenalty(r,[base,base,{...base,group:"other",pitch:255}],4,10);
  expect(rank(base)).toBeLessThan(rank({...base,silence:1800}));
  expect(rank({...base,clipped:true})).toBeLessThan(rank({...base,level:null}));
  expect(rank({...base,pitch:170,expressive:true})).toBeLessThan(rank({...base,pitch:170}));
  expect(takePenalty(base,[],1,12)).toBeGreaterThan(rank(base));
});
it("measures gaps across chunk boundaries, withholds tiny samples",()=>{
  const block=(n:number,v=0)=>new Float32Array(n*24).fill(v);
  expect(rhythm([block(500,1),block(200),block(500,1)],24000).median).toBeNull();
  expect(rhythm([block(500,1),block(200),block(500,1),block(130),block(130),block(500,1),block(400),block(500,1)],24000)).toEqual({count:3,median:260});
});
it("controls peaks, removes DC and preserves the original download",async()=>{
  const x=new Float32Array(24000).fill(1);
  const y=finishSpeech(x.slice(),24000);
  expect(Math.abs(y[23999])).toBeLessThan(.001);
  expect(y.every(v=>Number.isFinite(v)&&Math.abs(v)<=.891)).toBe(true);
  const result=finishAudio([x],24000,[],true);
  expect(new DataView(await result.original.wav!.arrayBuffer()).getInt16(200,true)).toBe(32767);
  expect(result.polished.seconds).toBe(1);
  URL.revokeObjectURL(result.original.url); URL.revokeObjectURL(result.polished.url);
});
