export type VoiceStats = {pitch:number|null; level:number|null; silence:number; clipped:boolean};
export type CheckInput = VoiceStats & {group:string; expressive:boolean};
function median(xs:number[]){
  const sorted=xs.slice().sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
}

// Estimate a range for review, not a speaker identity. Downsample to 8 kHz,
// then check periodicity on up to 100 short windows per take.
export function voiceStats(data:Float32Array,rate:number):VoiceStats{
  const hop=Math.max(1,Math.round(rate*.01));
  let quiet=0,longest=0,rail=0,rails=0,maxRail=0;
  const levels:number[]=[], pitches:number[]=[];
  const stride=Math.max(1,Math.round(rate/8000)), hz=rate/stride;
  const len=Math.round(.026*hz), low=Math.ceil(hz/360), high=Math.floor(hz/70);
  const frame=new Float32Array(len+high);
  const step=Math.max(4,Math.ceil(data.length/hop/100));
  for(let i=0;i<data.length;i+=hop){
    let energy=0;
    for(let j=i;j<Math.min(i+hop,data.length);j++){
      energy+=data[j]*data[j];
      rail=Math.abs(data[j])>=.9998 ? rail+1:0;
      if(rail===5)rails++;
      maxRail=Math.max(maxRail,rail);
    }
    const rms=Math.sqrt(energy/hop);
    if(rms<.005){quiet++;longest=Math.max(longest,quiet);continue;}
    quiet=0;
    if(rms<.012)continue;
    levels.push(20*Math.log10(rms));
    if(i/hop%step || i+frame.length*stride>data.length)continue;
    let mean=0;
    for(let n=0;n<frame.length;n++){
      let total=0;
      for(let j=0;j<stride;j++)total+=data[i+n*stride+j];
      frame[n]=total/stride;
      mean+=frame[n];
    }
    mean/=frame.length;
    for(let n=0;n<frame.length;n++)frame[n]-=mean;
    let best=0, lag=0;
    for(let k=low;k<=high;k++){
      let xy=0,den=0;
      for(let n=0;n<len;n++){
        const a=frame[n],b=frame[n+k];
        xy+=2*a*b;
        den+=a*a+b*b;
      }
      const similarity=xy/(den+1e-10);
      if(similarity>best+.015){best=similarity;lag=k;}
    }
    if(best>.72 && lag)pitches.push(hz/lag);
  }
  return {pitch:pitches.length>=6?Math.round(median(pitches)):null,
    level:levels.length>=8?Math.round(median(levels)):null,silence:longest*10,clipped:rails>=3||maxRail>=rate*.005};
}

export function reviewClips(rows:CheckInput[]){
  const groups=new Map<string,{p:number[];v:number[]}>();
  for(const row of rows){
    if(row.expressive)continue;
    const g=groups.get(row.group)??{p:[],v:[]};
    if(row.pitch!==null)g.p.push(row.pitch);
    if(row.level!==null)g.v.push(row.level);
    groups.set(row.group,g);
  }
  const anchors=new Map([...groups].map(([key,g])=>[key,{
    pitch:g.p.length>=3 ? median(g.p):null,level:g.v.length>=3 ? median(g.v):null
  }]));
  return rows.map(r=>{
    const checks:string[]=[];
    const anchor=anchors.get(r.group);
    if(r.level===null)checks.push("Very little speech");
    if(r.clipped)checks.push("Possible clipping");
    if(r.silence>=1400)checks.push("Long pause");
    if(!r.expressive && r.pitch && anchor?.pitch && Math.abs(12*Math.log2(r.pitch/anchor.pitch))>4)checks.push("Pitch shift");
    if(!r.expressive && r.level!==null && anchor?.level!=null && Math.abs(r.level-anchor.level)>=8)checks.push("Level shift");
    return checks;
  });
}
