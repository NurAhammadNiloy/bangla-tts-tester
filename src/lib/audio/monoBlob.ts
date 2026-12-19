import { pcm16ToWav } from "./wav";

// Encode bounded blocks without a second full-duration Float32Array or PCM copy.
export function monoBlob(parts:Float32Array[], rate:number) {
  const size=parts.reduce((sum,p)=>sum+2*p.length,0);
  if (size>0xffffffff-36) throw new RangeError("Recording too long for WAV");
  const header = new Uint8Array(pcm16ToWav(new Uint8Array(),rate));
  const view = new DataView(header.buffer);
  view.setUint32(4,size+36,true);
  view.setUint32(40,size,true);
  const blocks: BlobPart[]=[header];
  for (const part of parts) {
    for(let i=0;i<part.length;i+=65536) {
      const n=Math.min(65536,part.length-i);
      const data=new DataView(new ArrayBuffer(n*2));
      for(let j=0;j<n;j++){
        const v=Math.max(-1,Math.min(1,part[i+j] || 0));
        data.setInt16(j*2,Math.round(v<0?v*32768:v*32767),true);
      }
      blocks.push(new Blob([data.buffer]));
    }
  }
  return new Blob(blocks,{type:"audio/wav"});
}
