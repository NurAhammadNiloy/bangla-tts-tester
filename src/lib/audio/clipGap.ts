// Look only at quiet edges. Leave at least 30 ms of room near audible
// samples. Never cut into a breath, a quiet take or a pause within speech.
export function clipGap(left: Float32Array, right: Float32Array, rate: number, ms: number) {
  const edge = (clip: Float32Array, reverse: boolean) => {
    let n = 0;
    while (n < clip.length && Math.abs(clip[reverse ? clip.length-1-n : n]) < 0.001) n++;
    return n === clip.length ? 0 : n;
  };
  const tail = edge(left,true), head = edge(right,false);
  const delta = Math.round(rate*ms/1000) - tail - head;
  const guard = Math.round(rate*0.03);
  const trimLeft = Math.min(Math.max(0,-delta), Math.max(0,tail-guard));
  const trimRight = Math.min(Math.max(0,-delta-trimLeft), Math.max(0,head-guard));
  return { trimLeft, trimRight, pad: Math.max(0,delta) };
}
