import type { Character, Chunk, Script } from "./storyScript";
import { pilotDirection } from "./pilot";

import { tones, isTone, type Score, type Tone } from "./emotions";
// Used for unscored text. Avoid treating every mention of loss as an instruction to cry.
export function localTone(text: string): Tone {
  if (/হাসতে হাসতে|প্রাণ খুলে হেস|মুচকি হাস|হেসে ফেল/.test(text)) return "amused";
  if (/গলা আটকে|কান্না আটক|চোখে পানি|কেঁদে ফেল|কান্না পেল/.test(text)) return "grief";
  if (/ভয় পেল|ভয় পেল|ভয়ে|ভয়ে|আতঙ্ক/.test(text)) return "fear";
  if (/স্বস্তির|হাঁফ ছেড়ে|হাফ ছেড়ে/.test(text)) return "relief";
  if (/আদর করে|কপালে চুমু|জড়িয়ে ধর|জড়িয়ে ধর/.test(text)) return "tender";
  return "natural";
}

export function deliveryMap(script: Script): Score {
  const result: Score = {};
  // Each speaker owns their arc. A joke must not become the listener's tone.
  const current = new Map<string,Tone>();
  for (const seg of script.segments) {
    const who = script.speakers[seg.id];
    const cue = script.score?.[seg.id];
    if (isTone(cue)) current.set(who,cue);
    result[seg.id] = current.get(who) ?? localTone(seg.text);
  }
  return result;
}

export function directedChunks(script: Script, score: Score, pauses: Record<number,number>, notes: Record<number,string>, joined=false, read:(text:string)=>string=t=>t): Chunk[] {
  const out: Chunk[] = [];
  for (const seg of script.segments) {
    const speaker = script.speakers[seg.id] ?? "narrator";
    const prev = out.at(-1);
    const last = prev?.segIds.at(-1);
    const merge = prev && last !== undefined && prev.speaker === speaker &&
      ((joined && speaker==="narrator") || (seg.kind === "narration" && script.segments[last].kind === "narration")) &&
      prev.segIds.length < (joined && speaker==="narrator" ? 8 : 4) && pauses[last] === undefined && !notes[seg.id]?.trim() &&
      [...prev.text].length + [...seg.text].length + 1 <= 600 &&
      [...read(prev.text+"\n"+seg.text)].length<=600;
    if (merge) {
      prev.text += "\n" + seg.text;
      prev.segIds.push(seg.id);
    } else out.push({speaker,text:seg.text,segIds:[seg.id],pauseAfterMs:0});
  }
  out.forEach((take,i) => {
    const next = out[i+1];
    if (!next) return;
    const end = take.segIds.at(-1)!;
    take.pauseAfterMs = pauses[end] ?? (["grief","hurt"].includes(score[end]) ? 450 :
      take.speaker !== next.speaker ? 250 : script.segments[end].para === script.segments[next.segIds[0]].para ? 130 : 300);
  });
  return out;
}

export function directTake(take: Chunk, actor: Character, style: string, score: Score, notes: Record<number,string>) {
  const role = actor.id === "narrator" ? "Tell one listener what happened, from memory." : "Speak directly to the other person.";
  const base = `${style} ${role} Use natural spoken Bangladeshi Bengali. Keep the same ${actor.age} ${actor.gender} voice, accent and mic distance. Let timing, emphasis and intonation carry the change. Speak only the transcript.`;
  const cues = take.segIds.flatMap((id,i,ids) => {
    const mood = score[id] ?? "natural";
    const note = notes[id]?.trim();
    if (i && !note && !notes[ids[i-1]]?.trim() && mood === score[ids[i-1]]) return [];
    return [(ids.length > 1 ? `Line ${i+1}: ` : "") + (note || tones[mood][1])];
  });
  return pilotDirection(actor,base,cues.join("\n"));
}
