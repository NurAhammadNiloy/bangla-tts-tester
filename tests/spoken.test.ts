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
  expect(shortDirection({...c,segIds:[0,1]},"dhaka-memory",{0:"amused",1:"grief"},{})).toContain("line 2 restrained sadness");
  expect(shortDirection(c,"dhaka-memory",{0:"natural"},{0:"pause lightly"})).toContain("pause lightly");
});
