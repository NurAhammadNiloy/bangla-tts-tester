import type { Segment } from "./storyScript";

export const tones = {
  natural: ["স্বাভাবিক", "Talk easily to someone close. Keep the thought moving."],
  tender: ["মমতা", "Soften the onset, linger on the person you care about and release gently."],
  amused: ["হালকা হাসি", "Let a real smile brighten the vowels and pick up the pace slightly."],
  tease: ["খুনসুটি", "Address a close friend with a mischievous lift, land the joke lightly."],
  joy: ["আনন্দ", "Brighten and lean forward, with a quick spontaneous lift on the good news."],
  hurt: ["অভিমান", "Try to sound fine. Tighten briefly on the word that hurts, then pull back."],
  grief: ["চাপা কষ্ট", "The smile goes. Slow down, catch slightly on the hardest word, finish quietly without sobbing."],
  fear: ["ভয়", "Narrow the voice slightly, quicken the breath, stay alert and audible."],
  tension: ["উৎকণ্ঠা", "Hold back the answer. Build pressure through quicker connected phrases."],
  anger: ["রাগ", "Firm attack and clipped stressed words, controlled volume."],
  surprise: ["বিস্ময়", "Let the realization interrupt the rhythm briefly, then recover."],
  relief: ["স্বস্তি", "Release tension on the first words and settle into an easier rhythm."],
  resolve: ["দৃঢ়তা", "Make the decision audible. Stress the decisive word and land firmly."],
} as const;
export type Tone = keyof typeof tones;
export type Score = Record<number, Tone>;
export function isTone(value: unknown): value is Tone {
  return typeof value === "string" && Object.hasOwn(tones,value);
}

export function readScore(raw: unknown, segments: Segment[]): Score {
  const score: Score = {};
  if (Array.isArray(raw)) for (const row of raw.slice(0,64)) {
    if (Number.isInteger(row?.line) && segments[row.line] && isTone(row.tone)) score[row.line] = row.tone;
  }
  return score;
}
