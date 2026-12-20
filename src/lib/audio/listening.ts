import {normalizeSpeech} from "../banglaReadings";
import type {Score} from "../emotions";
import type {Chunk} from "../storyScript";
import type {CheckInput} from "./voiceCheck";
import {pcm16ToWav} from "./wav";

export type Verdict={transcript:string;delivery:"fits"|"flat"|"overacted"|"wrong"|"unclear";voice:"same"|"changed"|"unclear";reason:string};
export type Listening=Verdict & {diff:string[]; compared:boolean; referenceTail?:boolean};
export function verdict(value:unknown):Verdict{
  if(!value||typeof value!=="object")throw Error("No review");
  const v=value as Verdict;
  if(typeof v.transcript!=="string"||v.transcript.length>4000||typeof v.reason!=="string"||
    !["fits","flat","overacted","wrong","unclear"].includes(v.delivery)||
    !["same","changed","unclear"].includes(v.voice))throw Error("Incomplete review");
  return {transcript:v.transcript.trim(),delivery:v.delivery,voice:v.voice,reason:v.reason.slice(0,200)};
}

function tokens(text:string){
  const equivalent:Record<string,string>={"কি":"কী","কিভাবে":"কীভাবে","পুরনো":"পুরোনো","উপর":"ওপর","তখনো":"তখনও","তাকালো":"তাকাল","হাসলো":"হাসল","চাপলো":"চাপল","করতো":"করত","বাজলো":"বাজল","দেড়শো":"একশো পঞ্চাশ","দেড়শ":"একশো পঞ্চাশ"};
  return normalizeSpeech(text.normalize("NFC").toLowerCase(),true,false)
    .normalize("NFC").replace(/[\p{L}\p{M}]+/gu,w=>Object.hasOwn(equivalent,w)?equivalent[w]:w)
    .replace(/[\u200c\u200d]/g,"").match(/[\p{L}\p{M}\p{N}]+/gu)?.slice(0,750)??[];
}

// Minimal word edits. A transcript disagreement is evidence to replay a clip,
// not proof of a reading error. Ignore punctuation, case and canonical forms.
export function differences(expected:string,heard:string){
  return edits(tokens(expected),tokens(heard));
}

// Remove a reference tail only if at least four of its opening words match
// an extra suffix and the target's ending is present immediately before it.
export function compareHeard(expected:string,heard:string,reference?:string){
  const a=tokens(expected),b=tokens(heard),ref=tokens(reference??"");
  if(ref.length>=4 && a.length>=2){
    for(let i=Math.max(2,b.length-32);i<=b.length-4;i++){
      if(a.at(-1)!==b[i-1] || a.at(-2)!==b[i-2])continue;
      if(!ref.slice(0,4).every((word,k)=>word===b[i+k]))continue;
      const suffix=b.slice(i),prefix=ref.slice(0,suffix.length);
      if(edits(prefix,suffix).length>Math.floor(suffix.length/4))continue;
      const diff=edits(a,b.slice(0,i));
      if(diff.length+3<=edits(a,b).length)return {diff,referenceTail:true};
    }
  }
  return {diff:edits(a,b),referenceTail:false};
}

function edits(a:string[],b:string[]){
  if(a.join("")===b.join(""))return [];
  const d=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=0;i<=a.length;i++)d[i][0]=i;
  for(let j=0;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=a[i-1]===b[j-1]?d[i-1][j-1]:1+Math.min(d[i-1][j-1],d[i-1][j],d[i][j-1]);
    if(i>1 && a[i-2]+a[i-1]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-1]);
    if(j>1 && b[j-2]+b[j-1]===a[i-1])d[i][j]=Math.min(d[i][j],d[i-1][j-2]);
  }
  const out:string[]=[];
  let i=a.length,j=b.length;
  while(i||j){
    if(i&&j&&a[i-1]===b[j-1]){i--;j--;}
    else if(i>1&&j&&a[i-2]+a[i-1]===b[j-1]&&d[i][j]===d[i-2][j-1]){i-=2;j--;}
    else if(j>1&&i&&b[j-2]+b[j-1]===a[i-1]&&d[i][j]===d[i-1][j-2]){j-=2;i--;}
    else if(i&&j&&d[i][j]===d[i-1][j-1]+1)out.push(a[--i]+" → "+b[--j]);
    else if(i&&d[i][j]===d[i-1][j]+1)out.push("− "+a[--i]);
    else out.push("+ "+b[--j]);
  }
  return out.reverse();
}

export function cues(t:Chunk,score:Score){
  return t.segIds.map(id=>score[id]??"natural").filter((m,i,a)=>m!==a[i-1]);
}

export function referenceIndex(i:number,rows:CheckInput[],clips:Float32Array[]){
  // Fixed initial reference for each cast member. Never compare across roles.
  const k=rows.findIndex((r,k)=>r.group===rows[i].group && r.level!==null && !r.clipped && clips[k].length>=60000);
  return k===i?-1:k;
}
export function referenceFor(i:number,rows:CheckInput[],clips:Float32Array[]){
  const k=referenceIndex(i,rows,clips);
  return k<0?undefined:clips[k].subarray(0,144000);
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
export const maxReviewSamples=2549000;
// Only the listening copy is reduced to 12 kHz when the 24 kHz WAV would
// exceed the route budget. Use a low-pass FIR before decimation by two.
export function wav64(input:Float32Array){
  if(input.length>maxReviewSamples)throw Error("Clip too long");
  const shrink=input.length>maxReviewSamples/2;
  let samples=input;
  if(shrink){
    const coeff=Array.from({length:31},(_,i)=>{
      const x=i-15;
      return (x===0?.45:Math.sin(.45*Math.PI*x)/(Math.PI*x))*(.54+.46*Math.cos(Math.PI*x/15));
    });
    samples=new Float32Array(Math.ceil(input.length/2));
    for(let i=0;i<samples.length;i++){
      let total=0;
      for(let j=0;j<31;j++)total+=coeff[j]*(input[2*i+j-15]??0);
      samples[i]=total;
    }
  }
  const pcm=new Int16Array(samples.length);
  for(let i=0;i<samples.length;i++)pcm[i]=Math.round(Math.max(-1,Math.min(1,samples[i]))*32767);
  const bytes=pcm16ToWav(new Uint8Array(pcm.buffer),shrink?12000:24000);
  let s="";
  for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(s);
}
