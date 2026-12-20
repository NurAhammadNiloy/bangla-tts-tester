import { normalizeSpeech } from "./banglaReadings";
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
export function makeReader(rules: Reading[],auto=false,spoken=false) {
  const clean=(text:string)=>normalizeSpeech(text,auto,spoken);
  if (!rules.length) return clean;
  const dict = new Map(rules.map(r=>[key(r.word),r.say.trim()]));
  const keys = [...dict.keys()].filter(Boolean).sort((a,b)=>b.length-a.length);
  const esc = keys.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|");
  const word = "[\\p{L}\\p{M}\\p{N}\\u200c\\u200d]";
  const pattern = new RegExp("(^|[^"+word.slice(1,-1)+"])("+esc+")(?!"+word+")","gu");
  return (text:string) => {
    const normalized = text.normalize("NFC");
    let end=0, out="";
    for(const found of normalized.matchAll(pattern)){
      const start=found.index!+found[1].length;
      out+=clean(normalized.slice(end,start))+dict.get(found[2]);
      end=start+found[2].length;
    }
    return end ? out+clean(normalized.slice(end)) : clean(text);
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
  "dhaka-memory":"soft Dhaka cadence",
  emotional:"intimate", horror:"suspenseful", comedy:"wry", drama:"dramatic", narrator:"measured"
};

export function shortDirection(t:Chunk, preset:string, score:Score, notes:Record<number,string>, preceding?:Tone) {
  const role = t.speaker==="narrator" ? "personal storytelling" : "casual conversation";
  const base = ["Spoken Bangladeshi Bengali",role,styles[preset]].filter(Boolean).join(", ");
  const changes = t.segIds.map(id=>notes[id]?.trim() || cues[score[id] ?? "natural"]);
  const steps = changes.flatMap((cue,i)=>i && cue===changes[i-1] ? [] : [i ? "line "+(i+1)+" "+cue : cue]);
  const first=t.segIds[0], mood=score[first];
  if(preceding && !notes[first]?.trim()){
    if(["amused","joy","tease"].includes(preceding) && ["grief","hurt","tender"].includes(mood))
      steps[0]="let a lingering smile fade, "+steps[0];
    if(["fear","tension"].includes(preceding) && mood==="relief")
      steps[0]="release the held breath, settle into relief";
  }
  return pilotDirection(undefined,base+". "+steps.join(", then ")+".");
}
