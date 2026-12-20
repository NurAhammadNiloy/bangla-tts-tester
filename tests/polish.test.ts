import { describe, expect, it } from "vitest";
import { polishTake } from "@/lib/audio/polish";

const run = (ms: number, level = 0) => new Float32Array(ms * 24).fill(level);
const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap(p => [...p]));

describe("local voice polish", () => {
  it("keeps explicit silent parts, outer silence and short pauses intact", () => {
    expect(polishTake(run(1200), 24000)).toHaveLength(28800);
    const input = join(run(800),run(100,.1),run(520),run(100,.1),run(700));
    expect(polishTake(input,24000)).toHaveLength(input.length);
  });
  it("shortens only the middle of sustained gaps across multiple phrases", () => {
    const input = join(run(100,.1),run(1000),run(100,-.2),run(1000),run(100,.4));
    const out = polishTake(input,24000);
    const gap = 470*24 + Math.round(480*24*.16);
    expect(out.length).toBe(300*24 + 2*gap);
    expect(out[150*24+gap]).toBeLessThan(0);
    expect(out[out.length-1]).toBeCloseTo(.4);
  });
  it("preserves audible breaths and avoids boosting faint noise", () => {
    const input = join(run(200,.1),run(450),run(100,.025),run(430),run(200,.2));
    const out = polishTake(input,24000);
    expect(out.length).toEqual(input.length);
    expect(out[700*24]).toBeCloseTo(.025);
  });
  it("narrows volume differences with limited gain and peak headroom", () => {
    const out = polishTake(join(run(200,.08),run(300),run(200,1)),24000);
    expect(out[2400]).toBeGreaterThan(.08);
    expect(out[2400]).toBeLessThan(.116);
    expect(out[14400]).toBeLessThan(.9);
    expect(out.every(v => Math.abs(v)<=1)).toBe(true);
  });
});

it("lifts a sustained soft phrase more than a brief sound without clipping", () => {
  const spoken = run(1200,.04);
  spoken[3000]=.12;
  const out = polishTake(spoken,24000);
  expect(out[10000]).toBeGreaterThan(.08);
  expect(out[10000]).toBeLessThan(.097);
  expect(out[3000]).toBeLessThan(.29);
  const noise = run(1200,.004);
  expect(polishTake(noise,24000)[3000]).toBeCloseTo(.004);
});

it("keeps a faint voiced sound in the middle of an otherwise silent pause", () => {
  const tone = run(100).map((_, i) => .006 * Math.sin(2 * Math.PI * 200 * i / 24000));
  const input = join(run(200,.1),run(450),tone,run(450),run(200,.2));
  const out = polishTake(input,24000);
  expect(out.length).toBe(1400 * 24);
  expect(out.slice(650 * 24,750 * 24)).toEqual(tone);
});

it("still shortens a pause with steady low background noise", () => {
  const noise = run(1000).map((_, i) => .002 * Math.sin(2 * Math.PI * 200 * i / 24000));
  const out = polishTake(join(run(200,.1),noise,run(200,.1)),24000);
  expect(out.length).toBe(870*24 + Math.round(480*24*.16));
});
