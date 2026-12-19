import { describe, expect, it } from "vitest";
import { memoryPreviewStore, PREVIEW_TEXT, previewKey, previewKeyPrefixMatch, shortHash } from "@/lib/voicePreview";

describe("voice previews", () => {
  it("sample is Bangla and short", () => {
    expect(/[\u0980-\u09FF]/.test(PREVIEW_TEXT)).toBe(true);
    expect(PREVIEW_TEXT.length).toBeLessThan(120);
  });

  it("key depends on model, voice and mood, not voice case", () => {
    const a = previewKey("google/gemini-x", "Charon", "sad");
    expect(previewKey("google/gemini-x", "charon", "sad")).toBe(a);
    expect(previewKey("google/gemini-x", "Charon", "happy")).not.toBe(a);
    expect(previewKey("google/gemini-y", "Charon", "sad")).not.toBe(a);
    expect(previewKey("google/gemini-x", "Puck", "sad")).not.toBe(a);
    expect(previewKey("google/gemini-x", "Charon", "  sad ")).toBe(a);
  });

  it("prefix match finds keys of the same model and mood only", () => {
    const k = previewKey("m", "v", "note");
    expect(previewKeyPrefixMatch(k, "m", "note")).toBe(true);
    expect(previewKeyPrefixMatch(k, "m", "other")).toBe(false);
    expect(previewKeyPrefixMatch(k, "n", "note")).toBe(false);
  });

  it("hash is stable", () => {
    expect(shortHash("abc")).toBe(shortHash("abc"));
    expect(shortHash("abc")).not.toBe(shortHash("abd"));
  });

  it("memory store saves and lists clips", async () => {
    const s = memoryPreviewStore();
    const clip = { blob: new Blob(["x"]), ext: "mp3" as const, createdAt: 1 };
    await s.put("k", clip);
    expect(await s.get("k")).toBe(clip);
    expect(await s.keys()).toEqual(["k"]);
    await s.clear();
    expect(await s.get("k")).toBeUndefined();
  });
});

import { READY_SAMPLES, readySampleUrl } from "@/lib/voicePreview";
import { existsSync } from "node:fs";
import { join } from "node:path";

describe("ready-made samples", () => {
  it("every listed sample has its file", () => {
    for (const [fam, list] of Object.entries(READY_SAMPLES))
      for (const v of list) expect(existsSync(join(process.cwd(), "public/voice-samples", fam, `${v}.mp3`))).toBe(true);
  });
  it("unknown model or voice has no ready sample", () => {
    expect(readySampleUrl("openai/tts", "alloy")).toBeNull();
    expect(readySampleUrl("google/gemini-3-flash-tts", "nosuchvoice")).toBeNull();
  });
});
