import { useEffect, useState } from "react";
import { paceSpeech } from "@/lib/audio/pace";
import { polishTake } from "@/lib/audio/polish";
import { monoBlob } from "@/lib/audio/monoBlob";
import { finishSpeech } from "@/lib/audio/master";
import { rhythm } from "@/lib/audio/autoDirector";
import Mp3 from "./Mp3";

type Track = { wav?: Blob; url: string; seconds: number };
export type Comparison = { original: Track; polished: Track };

function track(parts: Float32Array[], rate: number): Track {
  const wav = monoBlob(parts,rate);
  return { wav: rate===24000 ? wav : undefined, url: URL.createObjectURL(wav), seconds:(wav.size-44)/(2*rate) };
}

export function finishAudio(parts: Float32Array[], rate: number, speeds:number[] = [],auto=false) {
  const original = track(parts,rate);
  try {
    const processed=parts.map((p,i)=>{
      const result=paceSpeech(polishTake(p,rate),rate,speeds[i]??1);
      return auto ? finishSpeech(result,rate) : result;
    });
    const polished = track(processed,rate);
    const timing=auto ? rhythm(processed,rate) : undefined;
    return { original, polished, timing };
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

export function VoiceFinish({ pair, name, auto=false }: { pair: Comparison; name: string; auto?:boolean }) {
  const [clean, setClean] = useState(auto);
  const picked = clean ? pair.polished : pair.original;
  return <div className="my-3">
    <div className="mb-3 grid grid-cols-2 gap-2">
      {[false,true].map(on => <button key={String(on)} type="button" aria-pressed={clean === on}
        onClick={() => setClean(on)} className={clean === on ? "btn-primary" : "btn-secondary"}>
        {on ? "Polished" : "Original"} · {(on ? pair.polished : pair.original).seconds.toFixed(1)}s
      </button>)}
    </div>
    <audio key={picked.url} controls src={picked.url} className="w-full"/>
    <p className="my-2 text-sm text-muted">Polished অডিওতে বিরতি, ভলিউম আর গতি ঠিক করা হয়। এতে নতুন ক্রেডিট লাগে না।</p>
    <a href={picked.url} download={name+(clean ? "-polished" : "")+".wav"} className="btn-secondary min-h-11 w-full">Download WAV</a>
    {picked.wav && <Mp3 key={"mp3-"+picked.url} wav={picked.wav} name={name+(clean ? "-polished" : "")}/>}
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
        const polished = track([polishTake(buf.getChannelData(0),ctx.sampleRate)],ctx.sampleRate);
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
