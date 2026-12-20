import type { Script } from "./storyScript";
import { splitStory } from "./storyScript";
import { episodes } from "./storyDesk";
import { isTone, type Score } from "./emotions";
import { readingError,type Reading } from "./spoken";

export const SESSION = "golpo.voice.session.v1";
export interface Session {
  story: string;
  script: Script | null;
  voices: Record<string,string>;
  presetId: string;
  minutes?: number;
  selected?: number;
  notes?: Record<number,string>;
  pilot?: number;
  directed?: boolean;
  concise?: boolean;
  joined?:boolean;
  autoRead?:boolean;
  casual?:boolean;
  rules?: Reading[];
  overrides?: Score;
  speeds?: Record<number,number>;
  pauses?: Record<number,number>;
}

export function parseDraft(raw:string):Session {
  const d=JSON.parse(raw);
  const fail=()=>{throw Error("Invalid Golpo Voice file.");};
  if (!d || typeof d.story!=="string" || !d.story.trim() || d.story.length>2000000 ||
      typeof d.presetId!=="string" || !d.voices || typeof d.voices!=="object") fail();
  for(const n of [d.minutes,d.selected,d.pilot]) if (n!==undefined && (!Number.isSafeInteger(n)||n<0)) fail();
  if(d.pilot===0) fail();
  if (!Array.isArray(d.rules??[]) || (d.rules?.length??0)>500) fail();
  const rules:Reading[]=[];
  for(const rule of d.rules??[]) {
    if(typeof rule?.word!=="string" || typeof rule.say!=="string" || readingError(rule,rules)) fail();
    rules.push({word:rule.word,say:rule.say});
  }
  for(const [map,valid] of [
    [d.notes,(v:unknown)=>typeof v==="string" && v.length<=180],
    [d.speeds,(v:unknown)=>typeof v==="number" && [0.9,0.95,1,1.05,1.1].includes(v)],
    [d.pauses,(v:unknown)=>typeof v==="number" && Number.isInteger(v) && v>=0 && v<=5000],
    [d.overrides,isTone],[d.script?.score,isTone],
  ] as const) {
    if(map!==undefined && (!map || typeof map!=="object" || Object.entries(map).some(([k,v])=>!/^\d+$/.test(k)||!valid(v)))) fail();
  }
  const voices:Record<string,string>={};
  let script:Script|null=null;
  if (d.script) {
    const s=d.script;
    const episode=episodes(d.story,d.minutes??0)[d.selected??0];
    if(!episode || [...episode].length>40000 || !Array.isArray(s.characters) || !Array.isArray(s.segments)) fail();
    const segments=splitStory(episode);
    if(segments.length!==s.segments.length || segments.some(seg=>s.segments[seg.id]?.text!==seg.text)) fail();
    const ids=new Set<string>();
    const chars:Script["characters"]=[];
    for(const c of s.characters) {
      if(typeof c?.id!=="string" || !/^[a-z][a-z0-9_-]{0,30}$/.test(c.id) || ids.has(c.id) ||
        typeof c.name!=="string" || !["male","female"].includes(c.gender) ||
        !["young","adult","child","old"].includes(c.age) || (c.note!==undefined && typeof c.note!=="string")) fail();
      ids.add(c.id);
      chars.push({id:c.id,name:c.name,gender:c.gender,age:c.age,note:c.note});
      if(typeof d.voices[c.id]==="string") voices[c.id]=d.voices[c.id];
    }
    if(!ids.has("narrator")) fail();
    const speakers:Script["speakers"]={};
    for(const seg of segments){
      const who=s.speakers?.[seg.id];
      if(!ids.has(who)) fail();
      speakers[seg.id]=who;
    }
    script={segments,characters:chars,speakers,score:s.score};
  }
  return {story:d.story,script,voices,presetId:d.presetId,minutes:d.minutes,selected:d.selected,notes:d.notes,
    pilot:d.pilot,directed:d.directed===true,concise:d.concise===true,joined:d.joined===true,autoRead:d.autoRead===true,casual:d.casual===true,rules,speeds:d.speeds,overrides:d.overrides,pauses:d.pauses};
}
