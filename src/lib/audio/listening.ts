import {normalizeSpeech} from "../banglaReadings";
import type {Score} from "../emotions";
import type {Chunk} from "../storyScript";
import type {CheckInput} from "./voiceCheck";
import {pcm16ToWav} from "./wav";

export type Verdict={transcript:string;delivery:"fits"|"flat"|"overacted"|"wrong"|"unclear";voice:"same"|"changed"|"unclear";reason:string};
export type Listening=Verdict & {diff:string[]; compared:boolean};
export function verdict(value:unknown):Verdict{
  if(!value||typeof value!=="object")throw Error("No review");
  const v=value as Verdict;
  if(typeof v.transcript!=="string"||v.transcript.length>4000||typeof v.reason!=="string"||
    !["fits","flat","overacted","wrong","unclear"].includes(v.delivery)||
    !["same","changed","unclear"].includes(v.voice))throw Error("Incomplete review");
  return {transcript:v.transcript.trim(),delivery:v.delivery,voice:v.voice,reason:v.reason.slice(0,200)};
}

function tokens(text:string){
  return normalizeSpeech(text.normalize("NFC").toLowerCase(),true,false)
    .replace(/[\u200c\u200d]/g,"").match(/[\p{L}\p{M}\p{N}]+/gu)?.slice(0,750)??[];
}

// Minimal word edits. A transcript disagreement is evidence to replay a clip,
// not proof of a reading error. Ignore punctuation, case and canonical forms.
export function differences(expected:string,heard:string){
  const a=tokens(expected),b=tokens(heard);
  const d=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=0;i<=a.length;i++)d[i][0]=i;
  for(let j=0;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)
    d[i][j]=a[i-1]===b[j-1]?d[i-1][j-1]:1+Math.min(d[i-1][j-1],d[i-1][j],d[i][j-1]);
  const out:string[]=[];
  let i=a.length,j=b.length;
  while(i||j){
    if(i&&j&&a[i-1]===b[j-1]){i--;j--;}
    else if(i&&j&&d[i][j]===d[i-1][j-1]+1)out.push(a[--i]+" → "+b[--j]);
    else if(i&&d[i][j]===d[i-1][j]+1)out.push("− "+a[--i]);
    else out.push("+ "+b[--j]);
  }
  return out.reverse();
}

export function cues(t:Chunk,score:Score){
  return t.segIds.map(id=>score[id]??"natural").filter((m,i,a)=>m!==a[i-1]);
}

export function referenceFor(i:number,rows:CheckInput[],clips:Float32Array[]){
  // Fixed initial reference for each cast member. Never compare across roles.
  const k=rows.findIndex((r,k)=>r.group===rows[i].group && r.level!==null && !r.clipped && clips[k].length>=60000);
  return k<0||k===i?undefined:clips[k].subarray(0,144000);
}

export function reviewFlags(r:Listening){
  const flags:string[]=[];
  if(r.diff.length)flags.push("Check words");
  if(r.compared && r.voice==="changed")flags.push("Voice may differ");
  if(r.delivery!=="fits")flags.push("Delivery: "+r.delivery);
  return flags;
}
export function risk(r?:Listening){
  if(!r)return 0;
  const speech=!r.transcript?65:r.diff.length===1?2:Math.min(32,r.diff.length*4);
  return speech+(r.compared&&r.voice==="changed"?12:0)+({fits:0,flat:5,overacted:6,wrong:9,unclear:0})[r.delivery];
}
export function wav64(samples:Float32Array){
  const pcm=new Int16Array(samples.length);
  for(let i=0;i<samples.length;i++)pcm[i]=Math.round(Math.max(-1,Math.min(1,samples[i]))*32767);
  const bytes=pcm16ToWav(new Uint8Array(pcm.buffer),24000);
  let s="";
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(s);
}
