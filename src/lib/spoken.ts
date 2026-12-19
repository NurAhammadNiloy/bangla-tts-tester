import type { Chunk } from "./storyScript";
import type { Score, Tone } from "./emotions";
import { pilotDirection } from "./pilot";

export type Reading = {word:string; say:string};
const key = (s:string) => s.normalize("NFC").trim();
export function readingError(r:Reading, others:Reading[]) {
  if (!key(r.word) || !key(r.say)) return "Enter both spellings.";
  if (![r.word,r.say].every(v => /^[\p{L}\p{M}\p{N} .’'\u200c\u200d-]{1,80}$/u.test(v) && /[\p{L}\p{N}]/u.test(v)))
    return "Use words, spaces, dots or hyphens only.";
  if (key(r.word) === key(r.say)) return "The spellings are the same.";
  if (others.some(x=>key(x.word)===key(r.word))) return "Remove the old spelling first.";
  return "";
}

// Single pass. Replacements never trigger more substitutions. Unicode marks
// and joiners are part of Bangla words, so JS word boundaries aren't suitable.
export function makeReader(rules: Reading[]) {
  if (!rules.length) return (text:string) => text;
  const dict = new Map(rules.map(r=>[key(r.word),r.say.trim()]));
  const keys = [...dict.keys()].filter(Boolean).sort((a,b)=>b.length-a.length);
  const esc = keys.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
  const word = "[\\p{L}\\p{M}\\p{N}\\u200c\\u200d]";
  const pattern = new RegExp("(^|[^"+word.slice(1,-1)+"])("+esc+")(?!"+word+")","gu");
  return (text:string) => {
    const normalized = text.normalize("NFC");
    let changed = false;
    const out = normalized.replace(pattern,(_,left:string,match:string)=>{
      changed=true;
      return left+dict.get(match);
    });
    return changed ? out : text;
  };
}

const cues: Record<Tone,string> = {
  natural:"conversational", tender:"gentle, affectionate", amused:"smiling, lightly amused",
  tease:"playful teasing", joy:"bright, delighted", hurt:"trying to hide hurt",
  grief:"restrained sadness, soft but clear", fear:"afraid, slightly breathless",
  tension:"tense, expectant", anger:"controlled anger", surprise:"caught by surprise",
  relief:"relieved, relaxing", resolve:"calm and firm"
};
const styles:Record<string,string> = {
  emotional:"intimate", horror:"suspenseful", comedy:"wry", drama:"dramatic", narrator:"measured"
};

export function shortDirection(t:Chunk, preset:string, score:Score, notes:Record<number,string>) {
  const role = t.speaker==="narrator" ? "personal storytelling" : "casual conversation";
  const base = ["Spoken Bangladeshi Bengali",role,styles[preset]].filter(Boolean).join(", ");
  const changes = t.segIds.map(id=>notes[id]?.trim() || cues[score[id] ?? "natural"]);
  const steps = changes.flatMap((cue,i)=>i && cue===changes[i-1] ? [] : [i ? "line "+(i+1)+" "+cue : cue]);
  return pilotDirection(undefined,base+". "+steps.join(", then ")+".");
}
