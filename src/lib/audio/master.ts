// Light rumble filter, dynamic high-frequency attenuation and peak control.
// Run only on the auto mix, after archiving the original.
export function finishSpeech(x:Float32Array,rate:number){
  const high=Math.exp(-2*Math.PI*62/rate),low=Math.exp(-2*Math.PI*4800/rate);
  const release=Math.exp(-1/(.045*rate)), follow=Math.exp(-1/(.003*rate));
  let last=0,hp=0,body=0,energy=0,bright=0,env=0;
  for(let i=0;i<x.length;i++){
    const current=x[i];
    hp=high*(hp+current-last);last=current;
    body=low*body+(1-low)*hp;
    const hiss=hp-body;
    energy=follow*energy+(1-follow)*hp*hp;
    bright=follow*bright+(1-follow)*hiss*hiss;
    const reduce=bright>.0008 ? Math.min(.38,Math.max(0,bright/(energy+1e-8)-.25)) : 0;
    const sample=hp-reduce*hiss;
    env=Math.max(Math.abs(sample),env*release);
    const gain=env>.52?Math.pow(.52/env,.32):1;
    x[i]=Math.max(-.89,Math.min(.89,sample*gain));
  }
  return x;
}
