import { useEffect, useRef, useState } from "react";
import { paceSpeech } from "@/lib/audio/pace";
import { polishTake } from "@/lib/audio/polish";
import { monoBlob } from "@/lib/audio/monoBlob";
import { finishSpeech } from "@/lib/audio/master";
import { rhythm } from "@/lib/audio/autoDirector";
import { extendPauses, sceneCues, type Hold } from "@/lib/audio/cinematic";
import Mp3 from "./Mp3";

type Track = { wav?: Blob; url: string; seconds: number };
export type Comparison = { original: Track; polished: Track; holds?: Hold[] };

function track(parts: Float32Array[], rate: number): Track {
  const wav = monoBlob(parts,rate);
  return { wav: rate===24000 ? wav : undefined, url: URL.createObjectURL(wav), seconds:(wav.size-44)/(2*rate) };
}

export function finishAudio(parts: Float32Array[], rate: number, speeds:number[] = [],auto=false, scenes: {text:string; emotional:boolean}[] = []) {
  const original = track(parts,rate);
  try {
    const holds:Hold[]=[];
    let elapsed=0;
    const processed=parts.map((p,i)=>{
      const paced=paceSpeech(polishTake(p,rate,true),rate,speeds[i]??1);
      const scene=scenes[i];
      const cues=scene ? sceneCues(scene.text,paced.length/rate,scene.emotional) : [];
      const { samples:result, holds:local }=extendPauses(paced,rate,cues);
      for(const h of local) holds.push({...h,start:h.start+elapsed,end:h.end+elapsed});
      elapsed+=result.length/rate;
      return auto ? finishSpeech(result,rate) : result;
    });
    const polished = track(processed,rate);
    const timing=auto ? rhythm(processed,rate) : undefined;
    return { original, polished, timing, holds };
  } catch (e) {
    URL.revokeObjectURL(original.url);
    throw e;
  }
}

export function useComparison(value: Comparison | null) {
  useEffect(() => () => {
    if (!value) return;
    URL.revokeObjectURL(value.original.url);
    URL.revokeObjectURL(value.polished.url);
  }, [value]);
}

export function VoiceFinish({ pair, name }: { pair: Comparison; name: string }) {
  const [clean, setClean] = useState(true);
  const player=useRef<HTMLAudioElement>(null);
  const picked = clean ? pair.polished : pair.original;
  return <div className="my-3">
    <div className="mb-3 grid grid-cols-2 gap-2">
      {[false,true].map(on => <button key={String(on)} type="button" aria-pressed={clean === on}
        onClick={() => setClean(on)} className={clean === on ? "btn-primary" : "btn-secondary"}>
        {on ? "Cinematic" : "Original"} · {(on ? pair.polished : pair.original).seconds.toFixed(1)}s
      </button>)}
    </div>
    <audio ref={player} key={picked.url} controls src={picked.url} className="w-full"/>
    <p className="my-2 text-sm text-muted">ভিডিওর জন্য স্বাভাবিক বিরতি রাখা হয়েছে। দৃশ্যের সময় মিলিয়ে শুনে নাও।</p>
    {clean && !!pair.holds?.length && <details className="mb-3 text-sm">
      <summary>দৃশ্যের জন্য বাড়ানো বিরতি · {pair.holds.length}</summary>
      <p>শব্দ ও নীরবতা থেকে আনুমানিক জায়গা বেছে নেওয়া হয়েছে।</p>
      <a className="block py-2 underline" download={name+"-holds.csv"}
        href={"data:text/csv;charset=utf-8,"+encodeURIComponent(["start_s,end_s,added_s",...pair.holds.map(h=>[h.start,h.end,h.added].map(n=>n.toFixed(3)).join(","))].join("\n"))}>
        Download timing CSV
      </a>
      {pair.holds.map(h=><button type="button" className="block min-h-11 underline" key={h.start} onClick={()=>{
        const el=player.current;
        if(!el)return;
        el.currentTime=Math.max(0,h.start-2);
        void el.play().catch(()=>{});
      }}>▶ {h.start.toFixed(2)}–{h.end.toFixed(2)} s · +{h.added.toFixed(2)} s</button>)}
    </details>}
    <a href={picked.url} download={name+(clean ? "-cinematic" : "")+".wav"} className="btn-secondary min-h-11 w-full">Download WAV</a>
    {picked.wav && <Mp3 key={"mp3-"+picked.url} wav={picked.wav} name={name+(clean ? "-cinematic" : "")}/>}
  </div>;
}

export function LocalWav() {
  const [pair, setPair] = useState<Comparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useComparison(pair);
  async function load(file: File) {
    setError("");
    setPair(null);
    if (file.size > 32000000) return setError("Choose a WAV under 32 MB.");
    setBusy(true);
    try {
      const ctx = new AudioContext({ sampleRate: 24000 });
      try {
        const bytes = await file.arrayBuffer();
        const header = new TextDecoder().decode(bytes.slice(0,12));
        if (!header.startsWith("RIFF") || !header.endsWith("WAVE")) throw new Error();
        const buf = await ctx.decodeAudioData(bytes);
        if (buf.numberOfChannels !== 1) return setError("Choose a mono voice recording.");
        // Preserve the imported original. Only the polished export is re-encoded.
        const polished = track([polishTake(buf.getChannelData(0),ctx.sampleRate,true)],ctx.sampleRate);
        setPair({ original: { url: URL.createObjectURL(file), seconds: buf.duration }, polished });
      } finally { await ctx.close(); }
    } catch { setError("Could not read this recording. Choose a mono WAV file."); }
    finally { setBusy(false); }
  }
  return <details className="mt-5 border-t border-line py-3 text-sm">
    <summary className="cursor-pointer font-semibold">Polish an existing WAV</summary>
    <p className="my-3 text-muted">শুধু ভয়েস আছে এমন mono WAV বেছে নাও। ফাইল এই ডিভাইসেই থাকবে।</p>
    <input type="file" aria-label="Voice WAV" className="w-full file:mr-3 file:rounded-lg file:border file:border-line file:p-2" accept=".wav,audio/wav" disabled={busy}
      onChange={e => {const f = e.target.files?.[0]; if(f) void load(f); e.target.value = "";}} />
    {busy && <p role="status">Processing…</p>}
    {error && <p role="alert" className="text-bad">{error}</p>}
    {pair && <VoiceFinish key={pair.original.url} pair={pair} name="golpo-voice"/>}
  </details>;
}
