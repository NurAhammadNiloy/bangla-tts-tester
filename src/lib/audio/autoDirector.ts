import {risk,type Listening} from "./listening";
import type { Chunk } from "../storyScript";
import type { Score } from "../emotions";
import { reviewClips, type CheckInput } from "./voiceCheck";

// Distribution measured on the supplied 345 s mixed reference, not a voiceprint.
// Music can hide quiet passages. Only compare rhythm, never force a match.
export const referenceGapMs=260;

export function rhythm(parts: Float32Array[], rate:number) {
  const size=Math.max(1,Math.round(rate*.02));
  const levels:number[]=[];
  let sum=0,n=0;
  for(const part of parts)for(let i=0;i<part.length;i++){
    sum+=part[i]*part[i];
    if(++n===size){levels.push(10*Math.log10(sum/n+1e-12));sum=0;n=0;}
  }
  const sorted=levels.slice().sort((a,b)=>a-b);
  const gate=sorted[Math.floor(.85*sorted.length)]-21;
  const gaps:number[]=[];
  let quiet=0;
  for(const db of levels){
    if(db<gate)quiet+=20;
    else { if(quiet>=180)gaps.push(quiet); quiet=0; }
  }
  gaps.sort((a,b)=>a-b);
  return {count:gaps.length,median:gaps.length>=3 ? gaps[Math.floor(gaps.length/2)] : null};
}

export const MAX_ALTERNATES=2;

export function chooseTargets(list:Chunk[],score:Score, rows:CheckInput[], reviews:(Listening|undefined)[]=[]){
  const flags=reviewClips(rows);
  return list.map((take,i)=>{
    const moods=take.segIds.map(id=>score[id]??"natural");
    const turning=moods.some(m=>["grief","hurt","fear","tender","relief","anger"].includes(m));
    const priority=risk(reviews[i])*3+(rows[i].level===null?100:0)+(rows[i].clipped?50:0)+
      (flags[i].some(f=>f.endsWith("shift"))?20:0)+(turning?6:0)+
      (turning && new Set(moods).size>1?4:0)+(rows[i].silence>=1400?2:0);
    return {i,priority};
  }).filter(x=>x.priority>0).sort((a,b)=>b.priority-a.priority).slice(0,MAX_ALTERNATES).map(x=>x.i);
}

// Compare technical quality against other takes of the same role. Emotion is
// directed by the script, not inferred from loudness or a higher pitch.
export function takePenalty(row:CheckInput, others:CheckInput[],seconds:number,words:number){
  if(row.level===null)return 10000;
  const peers=others.filter(r=>r.group===row.group && !r.clipped && r.level!==null);
  const center=(values:number[])=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
  const levels=peers.map(r=>r.level!);
  const pitches=peers.flatMap(r=>r.pitch?[r.pitch]:[]);
  const distance=levels.length ? Math.abs(row.level-center(levels)) : Math.abs(row.level+18);
  const shift=row.pitch && pitches.length>=2 ? Math.abs(12*Math.log2(row.pitch/center(pitches))) : 0;
  return (row.clipped?100:0)+(words>=5 && seconds<words/5.5?80:0)+
    Math.max(0,distance-2)+Math.max(0,shift-(row.expressive?5:3))*2+
    Math.max(0,row.silence-(row.expressive?1050:750))/250;
}

export function secondDirection(base:string){
  return base+" Keep the wording exact. Use a connected second reading with quieter reactions and short natural breaths.";
}
