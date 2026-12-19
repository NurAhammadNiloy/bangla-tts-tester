import { expect, it } from "vitest";
import { episodes, inspectEpisode } from "@/lib/storyDesk";
import { clipGap } from "@/lib/audio/clipGap";
import { DHAKA, pilotDirection } from "@/lib/pilot";

it("keeps explicit cuts and quoted speech intact", () => {
  expect(episodes('আমি।\r\n\r\n“কেন?”\r\n---\r\nশেষ।',0)).toEqual(['আমি।\n\n“কেন?”','শেষ।']);
  expect(episodes("---\n---",5)).toEqual([]);
});
it("balances lines without changing words", () => {
  const line = "কথা ".repeat(65).trim();
  const lines = [line,line,line,line];
  expect(episodes(lines.join("\n"),1)).toEqual([line+"\n"+line,line+"\n"+line]);
});
it("identifies misplaced quotes, spoken length and overflow", () => {
  expect(inspectEpisode('বলি, “কেমন আছ?”').dialogues).toBe(1);
  expect(inspectEpisode('আম্মা\n“আছি').warning).toContain("2");
  expect(inspectEpisode('ক'.repeat(40001)).error).toBeTruthy();
  expect(inspectEpisode("কথা ".repeat(130)).seconds).toBe(60);
});
it("adds only missing silence", () => {
  const a = new Float32Array(61); a[0]=1;
  expect(clipGap(a,a.slice().reverse(),1000,150)).toEqual({trimLeft:0,trimRight:0,pad:30});
});
it("removes excess edge silence but preserves quiet speech and guards", () => {
  const a = new Float32Array(601); a[0]=0.005;
  const g = clipGap(a,a.slice().reverse(),1000,300);
  expect(g.trimLeft+g.trimRight).toBe(900);
  expect(g.trimLeft).toBeLessThanOrEqual(570);
  expect(g.pad).toBe(0);
});
it("keeps ordinary cache instructions stable and isolates acting notes", () => {
  const c = {id:"narrator",name:"রাফি",gender:"male",age:"adult"} as const;
  expect(pilotDirection(c,"existing")).toBe("existing");
  expect(pilotDirection(c,DHAKA.instructions,"smile")).toContain("Delivery: smile");
  expect(new TextEncoder().encode(pilotDirection(c,"a","ক".repeat(4000))).length).toBeLessThanOrEqual(4000);
});
