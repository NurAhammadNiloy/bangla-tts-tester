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

export function priorMood(t:Chunk, speakers:Record<number,string>, score:Score, notes:Record<number,string>){
  const previous=t.segIds[0]-1;
  return speakers[previous]===t.speaker && !notes[previous]?.trim() ? score[previous] : undefined;
}

export function shortDirection(t:Chunk, preset:string, score:Score, notes:Record<number,string>, preceding?:Tone, voice?:string) {
  const role = t.speaker==="narrator" ? "personal storytelling" : "casual conversation";
  const base = ["Spoken Bangladeshi Bengali",role,styles[preset]].filter(Boolean).join(", ");
  const memory = voice?.toLowerCase()==="charon" && t.speaker==="narrator" && preset==="dhaka-memory";
  const anchor = memory ? " Tell one friend. Keep the same natural pitch and timbre, even in quotes. Connect phrases. No added laughs." : "";
  const steps:string[]=[];
  let previous=preceding;
  for(const [i,id] of t.segIds.entries()){
    const mood=score[id]??"natural", note=notes[id]?.trim();
    if(i && !note && previous===mood)continue;
    let cue=note||cues[mood];
    // Let one neutral linking line carry a smile into a quieter reply.
    const beforeBridge=i>=2 && previous==="natural" && !notes[t.segIds[i-2]]?.trim()
      ? score[t.segIds[i-2]] : undefined;
    if(!note && ["amused","joy","tease"].includes(beforeBridge??previous??"") && ["grief","hurt","tender"].includes(mood))
      cue+=", let the smile fade";
    if(!note && (previous==="fear"||previous==="tension") && mood==="relief")
      cue="release the held breath, settle into relief";
    steps.push((i ? "line "+(i+1)+" " : "")+cue);
    previous=note ? undefined : mood;
  }
  return pilotDirection(undefined,base+"."+anchor+" "+steps.join(", then ")+".");
}
