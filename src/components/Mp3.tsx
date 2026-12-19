import { useState,useEffect,useRef } from "react";
import Info from "./Info";

// Generated masters have a canonical PCM16 mono header. Consume the Blob
// incrementally so exporting a long story does not allocate another master.
export default function Mp3({wav,name}:{wav:Blob;name:string}) {
  const [percent,setPercent] = useState<number|null>(null);
  const [error,setError] = useState(false);
  const [url,setUrl] = useState("");
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  const guard = useRef(false);
  useEffect(()=>{guard.current=false;return ()=>{guard.current=true;};},[guard]);
  async function encode() {
    setPercent(0);
    setError(false);
    try {
      const {Mp3Encoder} = await import("@breezystack/lamejs");
      const encoder=new Mp3Encoder(1,24000,96);
      const blocks: BlobPart[]=[];
      const size=1152*2*32;
      for(let pos=44;pos<wav.size;pos+=size){
        if(guard.current) return;
        const samples=new Int16Array(await wav.slice(pos,pos+size).arrayBuffer());
        blocks.push(new Uint8Array(encoder.encodeBuffer(samples)));
        setPercent(Math.floor(100*Math.min(wav.size,pos+size)/wav.size));
      }
      blocks.push(new Uint8Array(encoder.flush()));
      if(!guard.current) setUrl(URL.createObjectURL(new Blob(blocks,{type:"audio/mpeg"})));
    } catch {setError(true);}
    finally {setPercent(null);}
  }
  return <div>
    <div className="mt-2 flex items-center gap-1">
      {url ? <a href={url} download={name+".mp3"} className="btn-primary min-h-11 flex-1">Download MP3</a> :
        <button className="btn-secondary min-h-11 flex-1" disabled={percent!==null} onClick={encode}>{percent===null?"Prepare MP3":`Encoding · ${percent}%`}</button>}
      <Info title="MP3">Smaller file for sharing. Encoded locally with <a className="underline" href="https://lame.sourceforge.io/">LAME</a> via <a className="underline" href="https://www.npmjs.com/package/@breezystack/lamejs">lamejs</a>. No extra voice credits.</Info>
    </div>
    {error && <p role="alert">Could not encode MP3. The WAV is still available.</p>}
  </div>;
}
