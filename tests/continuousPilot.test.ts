import { expect, it } from "vitest";
import { continuousPilot, identity, postOpening } from "@/lib/continuousPilot";
import { parseScript, planChunks, splitStory } from "@/lib/storyScript";

const config = { available:["Charon","Achird"], pauses:{}, notes:{} };
function scriptFor(text:string) {
  return parseScript(JSON.stringify({
    characters:[{ id:"friend", name:"বন্ধু", gender:"male", age:"young" }],
    speakers:[{line:3,speaker:"friend"},{line:6,speaker:"friend"}],
  }),splitStory(text));
}
const opening = scriptFor('আম্মা। পোস্ট।\n“পোস্টের কথা।”\nপ্রথম কমেন্ট সজীব।\n“দোস্ত!”\nহাসলাম।\nবললাম, “আমার আম্মাকে দেখব।”\nসজীব কমেন্ট ডিলিট করল।\nপরের অংশ।');
it("keeps the first post and the four closing segments together even if the reply was miscast", () => {
  const end = postOpening(opening)!.end;
  const selected = planChunks(opening).filter(c => c.segIds[0] <= end);
  const takes = continuousPilot(opening,selected,config);
  expect(takes.map(t=>t.segIds)).toEqual([[0,1],[2],[3],[4,5,6,7]]);
  expect(takes.map(t=>t.voice)).toEqual(["Charon","Charon","Achird","Charon"]);
  expect(takes.map(t=>t.pauseAfterMs)).toEqual([300,250,250,0]);
  expect(takes[2].direction).toBeUndefined();
  for (const i of [0,1,3]) expect(takes[i].direction).toContain(identity);
  expect(takes.at(-1)?.direction).toContain("lingering warmth");
  expect(takes.map(t=>t.text).join(" ")).toEqual(opening.segments.slice(0,8).map(s=>s.text).join(" "));
  expect(continuousPilot(opening,planChunks(opening),config)[3].pauseAfterMs).toBe(700);
});
it("does not override different delivery notes or explicit pauses in ordinary narration", () => {
  const s = scriptFor("এক।\nদুই।\nতিন।\nচার।");
  const takes = continuousPilot(s,planChunks(s),{...config,pauses:{1:850},notes:{3:"smile"}});
  expect(takes.map(t=>t.segIds)).toEqual([[0,1],[2],[3]]);
  expect(takes[0].pauseAfterMs).toBe(850);
  expect(takes[2].direction).toContain("smile");
});
it("counts Unicode code points and keeps selected boundaries", () => {
  const s = scriptFor("ক".repeat(299)+"\n"+"খ".repeat(300)+"\nতিন।");
  const takes = continuousPilot(s,planChunks(s),config);
  expect(takes.map(t=>t.segIds)).toEqual([[0,1],[2]]);
  expect([...takes[0].text]).toHaveLength(600);
  expect(continuousPilot(s,planChunks(s).slice(0,1),config)[0].segIds).toEqual([0]);
});

it("changes only Rafi's reply, keeping the other voice requests reusable", () => {
  const chunks = planChunks(opening);
  const old = continuousPilot(opening,chunks,config);
  const next = continuousPilot(opening,chunks,{...config,expressive:true});
  expect(next.filter((_,i)=>i!==3)).toEqual(old.filter((_,i)=>i!==3));
  expect(next[3].text.split("\n")).toEqual(opening.segments.slice(4,8).map(s=>s.text));
  expect(next[3].direction).toContain("Line 3: Speak directly");
  expect(next[3].voice).toBe("Charon");
});
it("respects manual notes and avoids referring to absent lines in a split reply", () => {
  const takes = continuousPilot(opening,planChunks(opening),{...config,expressive:true,notes:{6:"Steady and clear"},pauses:{5:800}});
  expect(takes[3].pauseAfterMs).toBe(800);
  expect(takes[3].direction).not.toContain("Speak directly");
  expect(takes[4].direction).toContain("Line 1: Steady and clear");
  expect(takes[4].direction).not.toContain("Speak directly");
  expect(takes[4].direction).toContain("Line 2: He understood");
});
