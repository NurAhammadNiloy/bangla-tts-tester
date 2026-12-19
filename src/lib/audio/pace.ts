/** Waveform-similarity overlap-add. Use original samples (no pitch resampling)
 * and align overlapping frames before blending. Designed for small changes. */
export function paceSpeech(input:Float32Array,rate:number,speed:number) {
  const hop=Math.round(rate*0.02);
  const search=Math.round(rate*0.007);
  if(![0.9,0.95,1.05,1.1].includes(speed) || hop<8 || input.length<6*hop)return input;
  const n=Math.round(input.length/speed);
  const out=new Float32Array(n);
  out.set(input.subarray(0,2*hop));
  for(let dest=hop;dest<n-hop;dest+=hop){
    const len=Math.min(n-dest,2*hop);
    const last=input.length-len;
    const target=Math.min(last,Math.round(dest*speed));
    let best=target, high=-Infinity;
    if(len===2*hop && dest+3*hop<n){
      let norm=0;
      for(let j=0;j<hop;j+=4)norm+=out[dest+j]**2;
      if(norm>1e-5){
        for(let i=Math.max(0,target-search);i<=Math.min(last,target+search);i++){
          let cross=0,power=0;
          for(let j=0;j<hop;j+=4){
            const v=input[i+j];
            cross+=v*out[dest+j];
            power+=v*v;
          }
          const sim=cross/Math.sqrt(norm*power+1e-16)-0.02*Math.abs(i-target)/search;
          if(sim>high){high=sim;best=i;}
        }
      }
    } else best=Math.max(0,input.length-(n-dest));
    for(let j=0;j<hop;j++)out[dest+j]+=(input[best+j]-out[dest+j])*j/hop;
    out.set(input.subarray(best+hop,best+len),dest+hop);
  }
  return out;
}
