import { expect,it } from "vitest";
import { reviewClips,voiceStats } from "@/lib/audio/voiceCheck";
import { makeReader, priorMood, shortDirection } from "@/lib/spoken";
import { parseScript,splitStory } from "@/lib/storyScript";
import { directedChunks } from "@/lib/performance";

it("normalizes Bangla years, counts and abbreviations and gives manual rules priority",()=>{
  const read=makeReader([{word:"CD",say:"কমপ্যাক্ট ডিস্ক"}],true);
  expect(read("১১ মাস, ২০০৭ সালে DVD ও CD।")).toBe("এগারো মাস, দুই হাজার সাত সালে ডিভিডি ও কমপ্যাক্ট ডিস্ক।");
  expect(read("2022 সালে ৪০০০ টাকা")).toBe("দুই হাজার বাইশ সালে চার হাজার টাকা");
  expect(read("১১:১৭ ১৬.১২.০৬ ১,২০০ +৮৮০ ০১৭৩ ৩.১৪ A12")).toBe("১১:১৭ ১৬.১২.০৬ ১,২০০ +৮৮০ ০১৭৩ ৩.১৪ A12");
});
it("does not change written tense and requires opt-in for spoken variants",()=>{
  expect(makeReader([],true)("করছি বলেছিল")).toBe("করছি বলেছিল");
  expect(makeReader([],true,true)("করছি বলেছিল")).toBe("করতেছি বলেছিল");
});
it("joins self quotes, preserves pauses, reacts to a preceding joke and respects a manual delivery",()=>{
  const script=parseScript("{}",splitStory('লিখলাম,\n“মা।”\nচুপ করলাম।'));
  const takes=directedChunks(script,{},{1:800},{},true);
  expect(takes.map(t=>t.segIds)).toEqual([[0,1],[2]]);
  expect(takes[0].pauseAfterMs).toBe(800);
  expect(shortDirection(takes[1],"dhaka-memory",{2:"grief"},{},"tease")).toContain("smile fade");
  expect(shortDirection(takes[1],"dhaka-memory",{2:"grief"},{2:"firm"},"tease")).not.toContain("smile");
});
it("estimates pitch and silence on a known signal",()=>{
  const samples=Float32Array.from({length:72000},(_,i)=>i<24000?.25*Math.sin(i*Math.PI*2*150/24000):0);
  const stats=voiceStats(samples,24000);
  expect(Math.abs(stats.pitch!-150)).toBeLessThan(5);
  expect(stats.silence).toBe(2000);
  expect(stats.level).toBe(-15);
  expect(voiceStats(new Float32Array(40000),24000).pitch).toBeNull();
});
it("checks independent baselines, excluding acted and short passages",()=>{
  const base={group:"a",expressive:false,level:-20,pitch:125,clipped:false,silence:0};
  const shifted={...base,pitch:210,level:-30};
  expect(reviewClips([base,base,base,shifted,{...shifted,expressive:true},{...shifted,group:"b"}]))
    .toEqual([[],[],[],["Pitch shift","Level shift"],[],[]]);
  expect(reviewClips([base,shifted])).toEqual([[],[]]);
  expect(reviewClips([{...base,pitch:null,level:null,clipped:true,silence:1800}])[0]).toHaveLength(3);
});

it("keeps speaker changes separate and softens only the narrator's own emotional turn",()=>{
  const take={speaker:"narrator",segIds:[1,2,3,4],text:"",pauseAfterMs:0};
  const score={0:"tease",1:"amused",2:"natural",3:"tender",4:"hurt"} as const;
  expect(priorMood(take,{0:"friend"},score,{})).toBeUndefined();
  expect(priorMood(take,{0:"narrator"},score,{})).toBe("tease");
  expect(priorMood(take,{0:"narrator"},score,{0:"firm"})).toBeUndefined();
  const cue=shortDirection(take,"dhaka-memory",score,{},undefined,"Charon");
  expect(cue).toContain("same natural pitch");
  expect(cue).toContain("line 3 gentle, affectionate, let the smile fade");
  expect(cue.match(/smile fade/g)).toHaveLength(1);
  expect(shortDirection(take,"dhaka-memory",score,{3:"steady"})).not.toContain("smile fade");
  expect(shortDirection({...take,speaker:"friend"},"dhaka-memory",score,{},undefined,"Charon")).not.toContain("same natural pitch");
});
