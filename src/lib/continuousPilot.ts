import { DHAKA, pilotDirection } from "./pilot";
import type { Chunk, Script } from "./storyScript";

export const timing = {
  sameParagraphPauseMs: 130, newParagraphPauseMs: 300,
  dialogueTransitionMs: 250, emotionalPauseMs: 700,
  preserveBreathing: true, mergeBySpeaker: true, mergeCompatibleEmotions: true,
  preferContinuousNarration: true, automaticAudioTags: false,
} as const;

export const identity = `VOICE CONSISTENCY — HIGH PRIORITY
Maintain a consistent vocal identity throughout every generation.
Preserve the same perceived age, vocal texture, resonance, baseline pitch, accent and microphone distance across all passages.
Emotional changes should primarily affect timing, word emphasis and subtle intonation.
Maintain the narrator's recognizable vocal identity during both narration and quoted personal speech.
Each passage belongs to one continuous recording.
Begin naturally without restarting the narrator's performance or introducing a new vocal personality.
Avoid sudden changes in vocal depth, brightness, breathiness and speaking register.`;

export type Take = Chunk & { direction?: string; voice?: string };
type Settings = { expressive?: boolean; notes: Record<number,string>; pauses: Record<number,number>; available: string[] };

// Locate the post, its introduction to the joke, the friend's comment and
// the reply by their text, independent of how the helper assigned quotes.
export function postOpening(script: Script) {
  const s = script.segments;
  if (!s[0]?.text.includes("আম্মা") || !s.slice(0,2).some(x => x.text.includes("পোস্ট"))) return null;
  const intro = s.findIndex(x => /প্রথম কমেন্ট/.test(x.text) && x.text.includes("সজীব"));
  if (intro < 2 || !s[intro+1]?.text.startsWith("দোস্ত")) return null;
  const end = s.findIndex(x => /সজীব.*কমেন্ট.*ডিলিট/.test(x.text));
  const reply = s.slice(intro+2,end).find(x => x.text.includes("আমার আম্মাকে"));
  if (end <= intro+2 || !reply) return null;
  return { intro, friend: intro+1, end, reply: reply.text };
}

export function continuousPilot(script: Script, selected: Chunk[], settings: Settings): Take[] {
  const opening = postOpening(script);
  const takes: Take[] = [];
  const s = script.segments;
  const narrator = script.characters.find(c => c.id === "narrator");
  const findVoice = (name: string) => settings.available.find(v => v.toLowerCase() === name);
  const role = (id: number) => !opening || id > opening.end ? "other"
    : id < opening.intro ? "post" : id === opening.intro ? "intro"
    : id === opening.friend ? "friend" : "reply";

  for (const chunk of selected) {
    // A selected V2 line may combine consecutive quotes. Respect the pilot endpoint.
    for (const id of chunk.segIds) {
      const part = role(id);
      const featured = part !== "other" && part !== "friend";
      const speaker = featured ? "narrator" : chunk.speaker;
      const prev = takes.at(-1);
      const prevId = prev?.segIds.at(-1);
      const note = settings.notes[id]?.trim() ?? "";
      const text = s[id].text;
      if (prev && prevId !== undefined && prev.speaker === speaker && role(prevId) === part &&
          speaker === "narrator" && settings.pauses[prevId] === undefined &&
          (featured || (settings.notes[prev.segIds[0]]?.trim() ?? "") === note) &&
          [...prev.text].length + [...text].length + 1 <= 600) {
        prev.text += (featured && (settings.expressive && part === "reply" || prev.segIds.some(k => settings.notes[k]?.trim()) || note) ? "\n" : " ") + text;
        prev.segIds.push(id);
        continue;
      }
      const take: Take = { speaker, text, segIds:[id], pauseAfterMs:0 };
      if (featured) take.voice = findVoice("charon");
      if (part === "friend") {
        take.voice = findVoice("achird");
        if (speaker === "narrator") {
          take.direction = DHAKA.instructions + " Speak as the playful college friend teasing his close friend.";
        }
      } else if (speaker === "narrator") {
        let delivery = note;
        if (part === "post") delivery = "Reflective opening, continuous phrasing, no dramatic hesitation. Keep the first sentence together. Read your own post a little faster, in the same voice.";
        if (part === "intro") delivery = "Introduce your friend's comment with a slight amused smile.";
        if (part === "reply" && opening) delivery = `Begin with the lingering warmth of a genuine smile, slightly slower.
Gradually let that smile fade as Rafi remembers what he wrote to his friend.
Deliver “${opening.reply}” with quiet, personal tenderness and restrained sadness.
Finish the final sentence with understated realization. Connect the name to the next word, ending on a lower inflection.
Maintain one continuous vocal identity throughout. No theatrical crying or exaggerated pauses.`;
        const persona = featured ? " You are Rafi, a 32-year-old man from Mohammadpur, Dhaka." : "";
        take.direction = pilotDirection(narrator, DHAKA.instructions + persona + "\n" + identity, delivery);
      }
      takes.push(take);
    }
  }

  // Direct the actual selected lines only, even after a manual pause splits the scene.
  for (const take of takes) {
    if (!opening || take.segIds[0] > opening.end || take.speaker !== "narrator" || role(take.segIds[0]) === "friend") continue;
    const scene = settings.expressive && role(take.segIds[0]) === "reply";
    const cues = take.segIds.map((id, i) => {
      let cue = settings.notes[id]?.trim();
      if (!cue && scene) {
        if (id === opening.end) cue = "He understood. Say the whole sentence in one breath, letting the last word fall.";
        else if (s[id].text === opening.reply) cue = "Speak directly to your best friend. Let the voice catch slightly on আম্মাকে, then release the last word gently. Stay audible.";
        else if (id === opening.friend + 1) cue = "His joke genuinely got you. Let us hear the smile, stretch the memory of laughing for the first time in months.";
        else cue = "The smile fades as you remember why you wrote the post. Slow down just a little.";
      }
      return cue ? `Line ${i+1}: ${cue}` : "";
    }).filter(Boolean);
    if (!cues.length) continue;
    const base = scene
      ? "You are Rafi, 32, from Mohammadpur, Dhaka. Tell one close friend a memory in everyday Bangladeshi Bengali. Your mother died eleven months ago. Your friend joked without knowing why you needed the video. Keep the same natural speaking voice throughout. Let the change in feeling be audible. No sobbing or added sounds. Read only the supplied words, in order."
      : take.direction ?? DHAKA.instructions;
    take.direction = pilotDirection(narrator, base, cues.join("\n"));
  }

  takes.forEach((take,i) => {
    const next = takes[i+1];
    if (!next) return;
    const last = take.segIds.at(-1)!;
    const first = next.segIds[0];
    take.pauseAfterMs = settings.pauses[last] ?? (last === opening?.end ? timing.emotionalPauseMs
      : take.speaker !== next.speaker || role(last) === "friend" || role(first) === "friend" ? timing.dialogueTransitionMs
      : s[last].para === s[first].para ? timing.sameParagraphPauseMs : timing.newParagraphPauseMs);
  });
  return takes;
}
