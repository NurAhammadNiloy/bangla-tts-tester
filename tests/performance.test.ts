import { expect, it } from "vitest";
import { deliveryMap, directedChunks, directTake, localTone } from "@/lib/performance";
import { readScore } from "@/lib/emotions";
import { parseScript, splitStory } from "@/lib/storyScript";
import { DHAKA } from "@/lib/pilot";

const story = "চিঠি এল।\nহেসে ফেললাম।\n“তোর চিঠি?”\nআমি খাম খুললাম।\nচিঠিটা আমার ছিল না।";
const segments = splitStory(story);
const script = parseScript(JSON.stringify({
  characters:[{id:"friend",name:"বন্ধু",age:"young",gender:"male"}],
  speakers:[{line:2,speaker:"friend"}],
  changes:[{line:0,tone:"natural"},{line:1,tone:"amused"},{line:2,tone:"tease"},{line:4,tone:"hurt"}]
}),segments);
const score = deliveryMap(script);
const takes = directedChunks(script,score,{},{});

it("tracks emotion by speaker without adding stage directions to speech", () => {
  expect(Object.values(score)).toEqual(["natural","amused","tease","amused","hurt"]);
  expect(takes.map(t => t.segIds)).toEqual([[0,1],[2],[3,4]]);
  expect(takes.map(t => t.text).join("\n")).toBe(segments.map(s=>s.text).join("\n"));
  expect(takes[0].pauseAfterMs).toBe(250);
  expect(directTake(takes[2],script.characters[0],DHAKA.instructions,score,{})).toContain("Line 2: Try to sound fine");
});
it("drops bogus instructions and invalid line indices", () => {
  expect(readScore([{line:-1,tone:"hurt"},{line:1,tone:"__proto__"},{line:10,tone:"joy"},{line:"1",tone:"joy"},null],segments)).toEqual({});
  expect(localTone("মৃত্যুর কথা শুনলাম।")).toBe("natural");
  expect(localTone("ভয় পেলাম।")).toBe("fear");
});
it("respects manual pauses, custom direction and byte limits", () => {
  const groups = directedChunks(script,score,{0:850},{4:"My note"});
  expect(groups[0].pauseAfterMs).toBe(850);
  expect(groups.at(-1)?.segIds).toEqual([4]);
  const prompt = directTake(groups.at(-1)!,script.characters[0],DHAKA.instructions,score,{4:"My note"});
  expect(prompt).toContain("My note");
  expect(prompt).not.toContain("Try to sound fine");
  expect(new TextEncoder().encode(prompt).length).toBeLessThan(4000);
});
it("keeps all words in long narration and long quotations", () => {
  const long = "কিছু কথা বলি। ".repeat(480).trim();
  for (const text of [long,'“'+long+'”']) {
    const pieces = splitStory(text);
    expect(pieces.map(p=>p.text).join(" ")).toEqual(long);
    expect(pieces.every(s=>[...s.text].length<=600)).toBe(true);
    expect(pieces.every(s=>s.kind===(text===long?"narration":"dialogue"))).toBe(true);
  }
});
it("works on a long solo episode with no helper result", () => {
  const solo = parseScript("{}",splitStory("হেসে ফেললাম।\nভয় পেলাম।\n".repeat(1200)));
  const map = deliveryMap(solo);
  expect(map[0]).toBe("amused");
  expect(map[1]).toBe("fear");
  expect(directedChunks(solo,map,{},{})).toHaveLength(600);
});
