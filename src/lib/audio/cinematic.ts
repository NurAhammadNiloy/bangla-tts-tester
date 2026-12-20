// Cue positions are estimates within one take. Never split voiced audio to hit a time.
export type Cue = { at: number; seconds: number };
export type Hold = { start: number; end: number; added: number };

export function sceneCues(text: string, duration: number, emotional = false): Cue[] {
  const cues: Cue[] = [];
  let last = 0;
  for (const match of text.matchAll(/[।!?…]+[”"]?\s*/gu)) {
    const end = match.index + match[0].length;
    if (end === text.length) break;
    const phrase = text.slice(last, end);
    last = end;
    const after = text.slice(end);
    const seconds = /কেউ নেই|চুপচাপ|নিস্তব্ধ|নীরব|থেমে গেল|কেঁদে ফেল|স্তব্ধ|হাতেই রয়ে গেল/.test(phrase) ? 2.2
      : /হঠাৎ|থেমে|অপেক্ষা|পরপর|তাকিয়ে|ফিরে তাকাল|চোখে পানি/.test(phrase) ? 1.5
      : /^(পরদিন|সেই রাতে|তারপরের দিন|গতকাল|কিছুক্ষণ পর|পরের দিন)/.test(after) ? 1.8
      : phrase.includes("\n") ? 1.2
      : emotional && /[?!…]/.test(phrase) ? 1.1 : 0;
    if (seconds) cues.push({ at: duration * end / text.length, seconds });
  }
  return cues;
}

export function videoJoin(ms:number, differentSpeaker:boolean, tone?:string) {
  if (tone === "grief" || tone === "hurt") return Math.max(ms,1800);
  if (tone === "tension" || tone === "fear" || tone === "surprise") return Math.max(ms,1200);
  return Math.max(ms,differentSpeaker ? 450 : 850);
}

export function extendPauses(x:Float32Array, rate:number, cues:Cue[], tolerance=1.5) {
  const holds:Hold[]=[];
  if (!cues.length) return { samples:x, holds };
  const win=Math.max(1,Math.round(rate*.01));
  const gaps: {start:number;end:number}[]=[];
  let start=-1;
  for(let i=0;i+win<=x.length;i+=win) {
    let peak=0, energy=0;
    for(let j=i;j<i+win;j++){
      peak=Math.max(peak,Math.abs(x[j]));
      energy+=x[j]*x[j];
    }
    if(peak<.012 && energy<win*.000025) {
      if(start<0) start=i;
    } else {
      if(start>0 && i-start>=rate*.42) gaps.push({start,end:i});
      start=-1;
    }
  }
  const edits:{cut:number;length:number}[]=[];
  let extra=0, cursor=0;
  for(const cue of cues) {
    let best=-1, distance=tolerance*rate;
    for(let i=cursor;i<gaps.length;i++){
      const gap=gaps[i], mid=(gap.start+gap.end)/2;
      if(mid>cue.at*rate+distance) break;
      if(Math.abs(mid-cue.at*rate)<=distance){
        best=i; distance=Math.abs(mid-cue.at*rate);
      }
    }
    if(best<0) continue;
    cursor=best+1;
    const {start,end}=gaps[best];
    const length=Math.round(rate*cue.seconds)-(end-start);
    if(length<=0) continue;
    // Insert at the quietest 10 ms near the middle, away from consonants.
    const mid=Math.floor((start+end)/2);
    let cut=mid, min=Infinity;
    for(let i=mid-8*win;i<=mid+8*win;i+=win){
      let energy=0;
      for(let j=i;j<i+win;j++) energy+=x[j]*x[j];
      if(energy<min){ min=energy; cut=i+Math.floor(win/2); }
    }
    if(min>win*.0025**2) continue;
    edits.push({cut,length});
    holds.push({start:(start+extra)/rate,end:(end+extra+length)/rate,added:length/rate});
    extra+=length;
  }
  if(!extra) return { samples:x, holds };
  const samples=new Float32Array(x.length+extra);
  let read=0,write=0;
  for(const {cut,length} of edits){
    samples.set(x.subarray(read,cut),write);
    write+=cut-read+length;
    read=cut;
  }
  samples.set(x.subarray(read),write);
  return {samples,holds};
}
