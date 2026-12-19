import { describe, expect, it } from "vitest";
import { castVoices, directionFor, parseScript, planChunks, splitStory } from "@/lib/storyScript";
import { isOpen } from "@/proxy";

const STORY = `প্রথম কমেন্টটা করল আমার বন্ধু সজীব।

“দোস্ত, এটা কবে থেকে?”

আম্মা হাসতে হাসতে বললেন, “আমার পোলার পছন্দ হয় নাই। তাইলে বাদ।”`;

describe("splitStory", () => {
  it("keeps every word and separates quoted dialogue", () => {
    const s = splitStory(STORY);
    expect(s.map((x) => x.kind)).toEqual(["narration", "dialogue", "narration", "dialogue"]);
    expect(s[1].text).toBe("দোস্ত, এটা কবে থেকে?");
    expect(s[2].text).toBe("আম্মা হাসতে হাসতে বললেন,");
    expect(s.map((x) => x.para)).toEqual([0, 1, 2, 2]);
  });
});

describe("parseScript", () => {
  const segs = splitStory(STORY);
  it("uses the model only for speakers and drops bad answers", () => {
    const raw = JSON.stringify({
      characters: [
        { id: "narrator", name: "আমি", gender: "male", age: "adult", note: "" },
        { id: "sajib", name: "সজীব", gender: "male", age: "young", note: "joking friend" },
        { id: "amma", name: "আম্মা", gender: "female", age: "adult", note: "warm mother" },
        { id: "ghost", name: "x", gender: "male", age: "adult", note: "" },
      ],
      speakers: [
        { line: 1, speaker: "sajib" },
        { line: 3, speaker: "amma" },
        { line: 0, speaker: "amma" }, // narration can't be reassigned
        { line: 99, speaker: "amma" },
      ],
    });
    const sc = parseScript(raw, segs);
    expect(sc.speakers).toEqual({ 0: "narrator", 1: "sajib", 2: "narrator", 3: "amma" });
    expect(sc.characters.map((c) => c.id)).toEqual(["narrator", "sajib", "amma"]);
  });
  it("adds a narrator and rejects non-JSON", () => {
    expect(parseScript('{"characters":[],"speakers":[]}', segs).characters[0].id).toBe("narrator");
    expect(() => parseScript("not json", segs)).toThrow();
  });
});

describe("planChunks and casting", () => {
  const segs = splitStory(STORY);
  const sc = parseScript(
    JSON.stringify({
      characters: [
        { id: "narrator", name: "আমি", gender: "male", age: "adult", note: "" },
        { id: "amma", name: "আম্মা", gender: "female", age: "adult", note: "" },
      ],
      speakers: [{ line: 3, speaker: "amma" }],
    }),
    segs,
  );
  it("merges same speaker in a paragraph and pauses longer between paragraphs", () => {
    const ch = planChunks(sc);
    expect(ch.map((c) => c.speaker)).toEqual(["narrator", "narrator", "narrator", "amma"]);
    expect(ch[0].pauseAfterMs).toBe(300);
    expect(ch[2].pauseAfterMs).toBe(150);
    expect(ch[3].pauseAfterMs).toBe(0);
  });
  it("gives different, gender-matched voices that exist", () => {
    const v = castVoices(sc.characters, ["Charon", "Kore", "Sulafat", "Orus"]);
    expect(v.narrator).toBe("Charon");
    expect(v.amma).toBe("Kore");
    expect(directionFor(sc.characters[1], "BASE")).toContain("আম্মা");
    expect(directionFor(sc.characters[0], "BASE")).toBe("BASE");
  });
});

describe("proxy", () => {
  it("keeps only the voice pages and voice APIs open", () => {
    expect(isOpen("/voice")).toBe("page");
    expect(isOpen("/voice/lab")).toBe("page");
    expect(isOpen("/api/tts")).toBe("api");
    expect(isOpen("/api/script")).toBe("api");
    expect(isOpen("/create")).toBeNull();
    expect(isOpen("/api/episode")).toBeNull();
    expect(isOpen("/")).toBeNull();
  });
});
