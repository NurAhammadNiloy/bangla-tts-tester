"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { voiceStats,reviewClips,type CheckInput } from "@/lib/audio/voiceCheck";
import { chooseTargets, takePenalty, secondDirection, referenceGapMs, MAX_ALTERNATES } from "@/lib/audio/autoDirector";
import { listen } from "@/lib/audio/reviewClient";
import { maxReviewSamples, cues, referenceFor, referenceIndex, risk, reviewFlags, type Listening } from "@/lib/audio/listening";
import Pronunciation from "./Pronunciation";
import { makeReader, priorMood, shortDirection, type Reading } from "@/lib/spoken";
import StoryDesk from "./StoryDesk";
import { episodes, inspectEpisode } from "@/lib/storyDesk";
import { clipGap } from "@/lib/audio/clipGap";
import { validateApiKey } from "@/lib/validation";
import Info from "@/components/Info";
import { videoJoin } from "@/lib/audio/cinematic";
import { LocalWav, VoiceFinish, finishAudio, useComparison, type Comparison } from "./VoiceFinish";
import type { SpeechModel } from "@/lib/openrouter/types";
import { getKey, setKey as saveKey } from "@/lib/projects/keyStore";
import { continuousPilot, postOpening, type Take as BaseTake } from "@/lib/continuousPilot";
import { deliveryMap, directedChunks, directTake } from "@/lib/performance";
import { tones, isTone, type Score } from "@/lib/emotions";
import { DHAKA, pilotDirection } from "@/lib/pilot";
import { castVoices, planChunks, type Character, type Chunk, type Script } from "@/lib/storyScript";
import { clipStore, readySampleUrl, shortHash } from "@/lib/voicePreview";
import { STYLE_PRESETS, pickDefaultSpeechModel } from "@/lib/voiceDirector";
import { groupVoices, voiceInfo } from "@/lib/voices";

import VoiceLibrary from "./VoiceLibrary";
import Speakers from "./Speakers";
import { SESSION,type Session } from "@/lib/voiceDraft";
const RATE = 24000;
const MOODS = [DHAKA, ...STYLE_PRESETS.slice(0, 5)];
const COLORS = ["#6b6b70", "#2f6f8f", "#a04a5e", "#3f7d5a", "#7a5aa6", "#9a6a2f", "#2f7f7a", "#8a7a3a"];
const noSubscribe = () => () => {};

type Take = BaseTake & { auditionModel?:string };
type ClipState = "todo" | "making" | "done" | "error";
function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/** Rendered only in the browser: the story, key and recordings live in this browser's storage. */
export default function StoryVoice() {
  const client = useSyncExternalStore(noSubscribe, () => true, () => false);
  return client ? <StoryVoiceApp /> : <div className="mx-auto w-full max-w-2xl px-4 pt-8 text-sm text-muted">Loading…</div>;
}

function StoryVoiceApp() {
  /* ---------------- key ---------------- */

  const dialog = useRef<HTMLDialogElement>(null);
  const [keyInput, setKeyInput] = useState("");
  const [keyError, setKeyError] = useState("");
  const [continueAfterKey, setContinueAfterKey] = useState(false);
  const [apiKey, setApiKey] = useState(getKey);
  const [generate, setGenerate] = useState(false);
  const [autoAfterKey,setAutoAfterKey]=useState(false);
  const [autoJob,setAutoJob]=useState<Script|null>(null);
  const [deep,setDeep]=useState(true);
  const [phase,setPhase]=useState("");
  const started=useRef<Script|null>(null);
  function openSettings(resume = false, auto=false) {
    setAutoAfterKey(auto);
    setContinueAfterKey(resume);
    setKeyInput(apiKey);
    setKeyError("");
    dialog.current?.showModal();
  }
  function changeStep(next: boolean) {
    setGenerate(next);
    audioRef.current?.pause();
    setPlaying(null);
    window.scrollTo(0,0);
  }

  /* ---------------- models ---------------- */
  const [model, setModel] = useState<SpeechModel | null>(null);
  const [alternative,setAlternative]=useState<SpeechModel>();
  const [sampleIndex,setSampleIndex]=useState(0);
  const [modelError, setModelError] = useState("");
  useEffect(() => {
    fetch("/api/models")
      .then((r) => r.json())
      .then((j: { models?: SpeechModel[]; error?: string }) => {
        const list = j.models ?? [];
        const id = pickDefaultSpeechModel(list.filter((m) => /^google\/gemini-.*tts/.test(m.id)).map((m) => m.id));
        const m = list.find((x) => x.id === id) ?? null;
        if (!m) setModelError(j.error ?? "No Gemini voice model found on OpenRouter right now.");
        setModel(m);
        setAlternative(list.find(x=>x.bengaliDocumented && /^elevenlabs\/eleven-v3$/.test(x.id) && x.voices.length>0));
      })
      .catch(() => setModelError("Could not load the voice models."));
  }, []);

  /* ---------------- story + script (kept in this browser) ---------------- */
  const [restored] = useState(loadSession);
  const [story, setStory] = useState(restored?.story ?? "");
  const [minutes, setMinutes] = useState(restored?.minutes ?? 0);
  const [selected, select] = useState(restored?.selected ?? 0);
  const [notes, setNotes] = useState(restored?.notes ?? {});
  const [rules,setRules] = useState<Reading[]>(restored?.rules ?? []);
  const [autoRead,setAutoRead]=useState(restored?.autoRead??!restored?.script);
  const [casual,setCasual]=useState(restored?.casual??false);
  const [joined,setJoined]=useState(restored?.joined??!restored?.script);
  const read = useMemo(()=>makeReader(rules,autoRead,casual),[rules,autoRead,casual]);
  const [concise,setConcise] = useState(restored?.concise ?? !restored?.script);
  const [directed,setDirected] = useState(restored?.directed ?? !restored?.script);
  const [overrides,setOverrides] = useState<Score>(restored?.overrides ?? {});
  const [analyzeSolo,setAnalyzeSolo] = useState(false);
  const [pilot, setPilot] = useState(restored?.pilot ?? 3);
  const [speeds,setSpeeds]=useState<Record<number,number>>(restored?.speeds??{});
  const [pauses, setPauses] = useState(restored?.pauses ?? {});
  const [unsaved, setUnsaved] = useState(false);
  const parts = useMemo(() => episodes(story, minutes), [story, minutes]);
  const index = Math.max(0, Math.min(selected, parts.length - 1));
  const episode = parts[index] ?? "";
  const [script, setScript] = useState<Script | null>(restored?.script ?? null);
  const [voices, setVoices] = useState<Record<string, string>>(restored?.voices ?? {});
  const [presetId, setPresetId] = useState(restored?.presetId ?? DHAKA.id);
  const [scriptBusy, setScriptBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem(SESSION, JSON.stringify({ story, script, voices, presetId, minutes, selected: index, notes, pilot, pauses, directed, overrides, concise, rules, speeds, autoRead, casual, joined } satisfies Session));
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }, [story, script, voices, presetId, minutes, index, notes, pilot, pauses, directed, overrides, concise, rules, speeds, autoRead, casual, joined]);

  const preset = MOODS.find((p) => p.id === presetId) ?? STYLE_PRESETS[0];
  const chars = useMemo(() => script?.characters ?? [], [script]);
  const charById = useMemo(() => Object.fromEntries(chars.map((c) => [c.id, c])), [chars]);
  const color = (id: string) => COLORS[Math.max(0, chars.findIndex((c) => c.id === id)) % COLORS.length];
  const automatic = useMemo<Score>(() => script ? deliveryMap(script) : {},[script]);
  const score = useMemo<Score>(() => ({...automatic,...overrides}),[automatic,overrides]);
  const chunks = useMemo(() => {
    if(!script) return [];
    const plan=directed ? directedChunks(script,score,pauses,notes,joined,read) : planChunks(script);
    return plan.map((take,i)=>{
      const next=plan[i+1], end=take.segIds.at(-1)!;
      return next ? {...take,pauseAfterMs:pauses[end] ?? videoJoin(take.pauseAfterMs,take.speaker!==next.speaker,score[end])} : take;
    });
  }, [script,directed,score,pauses,notes,joined,read]);

  const [expressive, setExpressive] = useState(false);
  const [v3, setV3] = useState(false);
  const [sources, setSources] = useState<Record<number,string>>({});
  const opening = useMemo(() => script && postOpening(script), [script]);
  const pilotCount = Math.min(chunks.length, pilot);
  const takes = useMemo(() => {
    const selected = chunks.slice(0,pilotCount);
    return v3 && script ? continuousPilot(script, selected, { expressive, notes, pauses, available: model?.voices ?? [] }) : selected;
  }, [chunks, pilotCount, v3, script, notes, pauses, model, expressive]);
  const replyTakes = opening && v3 ? takes.filter(t => t.segIds[0] > opening.friend && t.segIds[0] <= opening.end) : [];
  const voiceFor = useCallback((c: Take) => c.voice ?? voices[c.speaker] ?? "", [voices]);
  const instructionsFor = useCallback((c: Take) =>
    c.direction ?? (directed && concise ? shortDirection(c,preset.id,score,notes,joined && script ? priorMood(c,script.speakers,score,notes) : undefined,joined ? voiceFor(c) : undefined) : directed ? directTake(c,charById[c.speaker],preset.instructions,score,notes)
      : pilotDirection(charById[c.speaker], preset.instructions, notes[c.segIds[0]])),
    [charById, preset, notes,directed,score,concise,joined,script,voiceFor]);

  const clipKey = useCallback(
    (c: Take) => {
      const voice = voiceFor(c);
      return `${c.auditionModel??model?.id}|${voice}|${shortHash(instructionsFor(c))}|${shortHash(read(c.text))}`;
    },
    [instructionsFor, voiceFor, model?.id, read],
  );

  /* ---------------- step 1: find characters ---------------- */
  async function findCharacters(key: string, auto=false) {
    setError("");
    if (!key) return openSettings(true,auto);
    if (!episode) return setError("Paste a story first.");
    const check = inspectEpisode(episode);
    if (check.error) return setError(check.error);
    if (check.warning && !window.confirm(check.warning + " Continue anyway?")) return;
    setScriptBusy(true);
    try {
      const res = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openrouter-key": key },
        body: JSON.stringify({ text: episode, analyzeSolo: auto || analyzeSolo }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Request failed (HTTP ${res.status}).`);
      const s: Script = { segments: j.segments, characters: j.characters, speakers: j.speakers, score: j.score };
      setOverrides({});
      setDirected(true);
      setConcise(true);
      setV3(false);
      setExpressive(false);
      setNotes({});
      setPilot(3);
      setSpeeds({});
      setPauses({});
      if(auto){
        setAutoRead(true);setJoined(true);setCasual(false);setPresetId(DHAKA.id);
        setAutoJob(s);
      }
      changeStep(auto);
      setScript(s);
      setVoices(castVoices(s.characters, model?.voices ?? []));
      setFinal(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the story.");
    } finally {
      setScriptBusy(false);
    }
  }

  async function loadFile(f: File | undefined) {
    if (!f) return;
    if (story.trim() && !window.confirm("Replace your current draft with this file?")) return;
    if (f.size > 2000000) return setError("Choose a text file under 2 MB.");
    setStory(await f.text());
    select(0);
    setScript(null);
  }

  /* ---------------- clips ---------------- */
  const narratorClips=useMemo(()=>chunks.filter(c=>c.speaker==="narrator"),[chunks]);
  const chosen=narratorClips[sampleIndex]??narratorClips[0];
  const auditions=useMemo<Take[]>(()=>{
    if(!chosen||!model)return [];
    const female=charById.narrator?.gender==="female";
    const choices=female?["Sulafat","Vindemiatrix","Achernar"]:["Charon","Iapetus","Sadaltager"];
    const list:Take[]=[];
    for(const name of new Set([voices.narrator,...choices].filter(Boolean).map(v=>v.toLowerCase()))){
      const voice=model.voices.find(v=>v.toLowerCase()===name);
      if(voice)list.push({...chosen,voice});
    }
    const alt=alternative?.voices.find(v=>v.toLowerCase()===(female?"sarah":"george")) ??
      alternative?.voices.find(v=>voiceInfo(alternative.id,v).gender===(female?"female":"male"));
    if(alternative && alt)list.push({...chosen,voice:alt,auditionModel:alternative.id,direction:"bn"});
    return list;
  },[chosen,model,voices.narrator,alternative,charById]);
  const [clipState, setClipState] = useState<Record<string, ClipState>>({});
  const [clipErr, setClipErr] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);

  const pending = useRef(new Map<string,Promise<Blob>>());
  const fallback = useRef(new Map<string,Blob>());
  // Which chunks are already recorded (saved in this browser).
  useEffect(() => {
    let live = true;
    clipStore()
      .keys()
      .then((keys) => {
        if (!live) return;
        const have = new Set(keys);
        setClipState(Object.fromEntries([...chunks,...takes,...auditions].map((c) => [clipKey(c), (have.has(clipKey(c)) || fallback.current.has(clipKey(c))) ? "done" : "todo"])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [chunks, takes, clipKey,auditions]);


  const [previous,setPrevious]=useState<Set<string>>(new Set());
  const [cacheWarning,setCacheWarning]=useState(false);
  async function record(c: Take, force = false, log?: (source: string) => void): Promise<Blob> {
    const k=clipKey(c);
    const busy=pending.current.get(k);
    if(busy)return busy;
    const task=loadOrRecord(c,force,log);
    pending.current.set(k,task);
    try{return await task;}finally{pending.current.delete(k);}
  }
  async function loadOrRecord(c: Take, force = false, log?: (source:string)=>void):Promise<Blob> {
    const k = clipKey(c);
    const store=clipStore();
    const have=fallback.current.get(k) ?? (await store.get(k).catch(()=>undefined))?.blob;
    if(!force && have){log?.("Cached");return have;}
    if(new TextEncoder().encode(read(c.text)).length>4000) {
      const problem="A pronunciation makes this clip too long. Shorten it before recording.";
      setClipErr(old=>({...old,[k]:problem}));
      throw Error(problem);
    }
    if (!model) throw new Error("No voice model.");
    setClipState((m) => ({ ...m, [k]: "making" }));
    try {
      log?.("Requested");
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openrouter-key": apiKey },
        body: JSON.stringify({
          model: c.auditionModel??model.id,
          text: read(c.text),
          voice: voiceFor(c),
          format: "auto",
          instructions: c.auditionModel ? undefined : instructionsFor(c),
          elevenLabsLanguageCode: c.auditionModel ? "bn" : undefined,
          sampleRate: RATE,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      if (!blob.size) throw Error("Empty recording. Retry this clip.");
      if(force && have){
        fallback.current.set(k+"#old",have);
        setPrevious(old=>new Set(old).add(k));
      }
      try {
        await store.put(k,{blob,ext:res.headers.get("x-audio-format")==="wav"?"wav":"mp3",createdAt:Date.now()});
        fallback.current.delete(k);
      } catch {
        fallback.current.set(k,blob);
        setCacheWarning(true);
      }
      setClipState((m) => ({ ...m, [k]: "done" }));
      setClipErr((m) => ({ ...m, [k]: "" }));
      return blob;
    } catch (e) {
      setClipState((m) => ({ ...m, [k]: "error" }));
      setClipErr((m) => ({ ...m, [k]: e instanceof Error ? e.message : "Failed" }));
      throw e;
    }
  }

  async function swapTake(c:Chunk){
    const k=clipKey(c);
    const old=fallback.current.get(k+"#old");
    if(!old||pending.current.has(k))return;
    const active=fallback.current.get(k)??(await clipStore().get(k).catch(()=>undefined))?.blob;
    if(!active)return;
    fallback.current.set(k+"#old",active);
    fallback.current.set(k,old);
    try {
      await clipStore().put(k,{blob:old,ext:old.type==="audio/mpeg"?"mp3":"wav",createdAt:Date.now()});
    } catch {setCacheWarning(true);}
    setFinal(null);
    playSrc(k+"#"+Date.now(),old);
  }

  /* ---------------- playback ---------------- */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  function playSrc(id: string, src: string | Blob) {
    audioRef.current?.pause();
    if (playing === id) return setPlaying(null);
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = typeof src === "string" ? null : URL.createObjectURL(src);
    const a = audioRef.current ?? new Audio();
    audioRef.current = a;
    a.src = urlRef.current ?? (src as string);
    a.onended = () => setPlaying(null);
    setPlaying(id);
    a.play().catch(() => setPlaying(null));
  }
  async function playChunk(c: Take, force = false) {
    if (!apiKey) return openSettings();
    setError("");
    try {
      if (force) setFinal(null);
      playSrc(clipKey(c) + (force ? "!" : ""), await record(c, force));
    } catch {
      setError("Could not record this clip. Check the speaker and connection.");
    }
  }

  /* ---------------- step 3: whole story ---------------- */
  const player = useRef<HTMLDivElement>(null);
  const [final, setFinal] = useState<Comparison & { report?:{deep:boolean;reviews:(Listening|undefined)[];tried:number;selected:number[];missed:number;gap:number|null;alternates:Record<number,Blob>}; checks: {take:Take;stats:CheckInput;flags:string[];audio:Blob}[]; sample?: number; replyOnly: boolean; partial: boolean; continuous: boolean } | null>(null);
  useComparison(final);
  useEffect(() => {
    if (final && !progress) player.current?.scrollIntoView({block:"center"});
  }, [final,progress]);
  // Only an explicit user action can enqueue a job. Restoring a saved script
  // or replaying effects must never trigger paid recording.
  const startAuto=useEffectEvent(()=>{ void makeAudio(undefined,false,undefined,true); });
  useEffect(()=>{
    if(!autoJob || autoJob!==script || !model || started.current===autoJob)return;
    started.current=autoJob;
    startAuto();
  },[autoJob,script,model]);
  async function makeAudio(limit?: number, replyOnly = false, sample?: number, auto=false) {
    setPhase("Recording");
    setError("");
    if (!apiKey) return openSettings();
    audioRef.current?.pause();setPlaying(null);
    const list = sample !== undefined ? takes.slice(sample,sample+1) : replyOnly ? replyTakes : limit ? takes : chunks;
    if (!list.length) return;
    if (list.some(t => new TextEncoder().encode(read(t.text)).length > 4000))
      return setError("A pronunciation makes a clip too long. Shorten it before recording.");
    if (list.some(t => !voiceFor(t) || !model?.voices.includes(voiceFor(t)))) return setError("Choose a voice for each speaker before recording.");
    if (limit && v3 && list.some(c => [...c.text].length > 600)) return setError("Split lines longer than 600 characters before the V3 test.");
    setSources({});
    setFinal(null);
    stopRef.current = false;
    setProgress({ done: 0, total: list.length });
    const blobs: (Blob | null)[] = new Array(list.length).fill(null);
    let next = 0;
    let done = 0;
    let failure = "";
    const worker = async () => {
      while (next < list.length && !stopRef.current && !failure) {
        const i = next++;
        try {
          blobs[i] = await record(list[i], false, source => setSources(old => ({...old, [sample ?? (replyOnly ? takes.indexOf(list[i]) : i)]: source})));
        } catch(e) {
          failure ||= e instanceof Error ? e.message : "Recording failed";
          blobs[i] = null;
        }
        setProgress({ done: ++done, total: list.length });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (stopRef.current) { setProgress(null); setError("Stopped. Completed clips are cached where storage permits."); return; }
    const failed = blobs.filter((b) => !b).length;
    if (failed) setProgress(null);
    if (failure) return setError(failure+" Recording paused. Retry to reuse finished clips.");
    if (failed && v3) return setError("A take failed. Retry the pilot to reuse completed takes.");
    if (failed) return setError(`${failed} line(s) failed. Tap ↻ on the red lines, then make the audio again (finished lines are kept).`);
    try {
      const ctx = new AudioContext({ sampleRate: RATE });
      const parts: Float32Array[] = [];
      const playback:number[]=[];
      const scenes:{text:string;emotional:boolean}[]=[];
      const metrics:CheckInput[]=[];
      const clips:Float32Array[]=[];
      const reviews:(Listening|undefined)[]=new Array(list.length);
      const report={deep,reviews,tried:0,selected:[] as number[],missed:0,gap:null as number|null,alternates:{} as Record<number,Blob>};
      async function decode(b:Blob,i:number){
        const buf=await ctx.decodeAudioData(await b.arrayBuffer());
        const mono=new Float32Array(buf.length);
        for(let ch=0;ch<buf.numberOfChannels;ch++){
          const d=buf.getChannelData(ch);
          for(let j=0;j<buf.length;j++)mono[j]+=d[j]/buf.numberOfChannels;
        }
        const take=list[i];
        const stats={...voiceStats(mono,RATE),group:take.speaker+"|"+voiceFor(take),
          expressive:take.segIds.some(id=>!!notes[id]?.trim() || (score[id]??"natural")!=="natural")};
        return {mono,stats};
      }
      try {
        setPhase("Checking sound");
        for (const [i,b] of blobs.entries()){
          if(stopRef.current)return;
          const clip=await decode(b!,i);
          metrics.push(clip.stats);
          clips.push(clip.mono);
        }
        if(auto){
          const references=metrics.map((_,i)=>referenceFor(i,metrics,clips));
          const referenceTexts=metrics.map((_,i)=>{
            const k=referenceIndex(i,metrics,clips);
            return k<0 ? undefined : read(list[k].text);
          });
          let reviewErrors=0;
          async function check(i:number,pcm:Float32Array){
            if(!deep || reviewErrors>=2 || stopRef.current || pcm.length>maxReviewSamples)return;
            try{return await listen(apiKey,pcm,references[i],cues(list[i],score),read(list[i].text),referenceTexts[i]);}
            catch{reviewErrors++;return;}
          }
          if(deep){
            setPhase("Listening");
            let index=0,finished=0;
            setProgress({done:0,total:list.length});
            const reviewNext=async()=>{
              while(index<list.length&&reviewErrors<2&&!stopRef.current){
                const i=index++;
                reviews[i]=await check(i,clips[i]);
                setProgress({done:++finished,total:list.length});
              }
            };
            await Promise.all([reviewNext(),reviewNext()]);
            if(stopRef.current)return;
          }
          const targets=chooseTargets(list,score,metrics,reviews);
          setPhase("Comparing takes");
          for(const [position,i] of targets.entries()){
            if(stopRef.current)return;
            setProgress({done:position,total:targets.length});
            const t=list[i];
            try {
              const alt=await record({...t,direction:secondDirection(instructionsFor(t))});
              const candidate=await decode(alt,i);
              const review=await check(i,candidate.mono);
              const others=metrics.filter((_,k)=>k!==i);
              const words=read(t.text).trim().split(/\s+/).length;
              const penalty=(row:CheckInput,pcm:Float32Array)=>takePenalty(row,others,pcm.length/RATE,words);
              report.tried++;
              const paired=reviews[i] && review;
              const a=penalty(metrics[i],clips[i])+(paired?risk(reviews[i]):0);
              const b=penalty(candidate.stats,candidate.mono)+(paired?risk(review):0);
              const newDrift=review?.voice==="changed" && reviews[i]?.voice!=="changed";
              if(b<a && (!newDrift || metrics[i].level===null) && (!reviews[i] || review || metrics[i].level===null)){
                reviews[i]=review;
                report.alternates[i]=blobs[i]!;
                clips[i]=candidate.mono;metrics[i]=candidate.stats;blobs[i]=alt;
                report.selected.push(i+1);
              }else report.alternates[i]=alt;
            }catch{report.missed=targets.length-position;break;}
          }
          if(stopRef.current)return;
          setPhase("Finishing audio");
        }
        for(const [i,mono] of clips.entries()){
          let start = 0;
          if (i > 0) {
            const prev = list[i-1];
            const last = parts.length - 1;
            const gap = clipGap(parts[last], mono, RATE, pauses[prev.segIds.at(-1)!] ?? prev.pauseAfterMs);
            parts[last] = parts[last].subarray(0, parts[last].length - gap.trimLeft);
            if (gap.pad) parts.push(new Float32Array(gap.pad));
            start = gap.trimRight;
          }
          scenes[parts.length]={text:list[i].text,emotional:!!metrics[i].expressive};
          playback[parts.length]=speeds[list[i].segIds[0]]??1;
          parts.push(mono.subarray(start));
        }
      } finally { await ctx.close(); }
      const flags=reviewClips(metrics);
      if(auto && deep)list.forEach((_,i)=>{
        const review=reviews[i];
        flags[i].push(...(review?reviewFlags(review):["AI check unavailable"]));
      });
      const checks=list.map((take,i)=>({take,stats:metrics[i],flags:flags[i],audio:blobs[i]!}));
      const result=finishAudio(parts,RATE,playback,auto,scenes);
      report.gap=result.timing?.median??null;
      setFinal({ checks,...result, report:auto?report:undefined, sample, replyOnly, continuous: !!limit && v3, partial: !!limit && limit < chunks.length });
    } catch {
      setError("Could not join the audio in this browser.");
    } finally {
      if(stopRef.current)setError("Stopped. Completed clips can be reused.");
      setProgress(null);
    }
  }

  /* ---------------- edits ---------------- */
  function setSpeaker(c: Chunk, who: string) {
    if (!script) return;
    const speakers = { ...script.speakers };
    for (const id of c.segIds) speakers[id] = who;
    setScript({ ...script, speakers });
    setFinal(null);
  }
  function setVoice(charId: string, v: string) {
    setVoices((m) => ({ ...m, [charId]: v }));
    setFinal(null);
  }
  function editDraft() {
    changeStep(false);
    setScript(null);
    setFinal(null);
    setError("");
  }
  function startOver() {
    if (!window.confirm("Clear the full draft and cast? Save your text first if you need it.")) return;
    editDraft();
    select(0);
    setMinutes(0);
    setPauses({});
    setRules([]);setAutoRead(true);setJoined(true);setCasual(false);
    setStory("");
  }

  const doneCount = chunks.filter((c) => clipState[clipKey(c)] === "done").length;
  const firstLine = (id: string) => chunks.find((c) => c.speaker === id);
  const title = episode.trim().split(/\n/)[0]?.slice(0, 60) ?? "";

  const step = !script || !model ? 1 : generate ? 3 : 2;
  const draft:Session={story,script,voices,presetId,minutes,selected:index,notes,pilot,pauses,directed,overrides,concise,rules,speeds,autoRead,casual,joined};
  const header = <>
    <div className="mb-5 flex items-center justify-between gap-2">
      <ol aria-label="Progress" className="flex items-center gap-2 text-sm">
        {["Story","Voices","Audio"].map((name,i) => (
          <li key={name} aria-current={step === i+1 ? "step" : undefined}
            className={step === i+1 ? "font-semibold" : "text-muted"}>
            {i > 0 && <span aria-hidden className="mr-2 text-muted">/</span>}{name}
          </li>
        ))}
      </ol>
      <button disabled={scriptBusy || !!progress} onClick={() => openSettings()} className="flex min-h-10 items-center gap-1.5 text-sm text-muted">
        <svg aria-hidden width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M2 6h3m5 0h8M2 14h8m5 0h3"/><circle cx="7.5" cy="6" r="2.5"/><circle cx="12.5" cy="14" r="2.5"/>
        </svg>Settings
      </button>
    </div>
    {cacheWarning && <p role="alert" className="text-sm">Storage full. Download your audio before leaving this page.</p>}
    <VoiceLibrary draft={draft} busy={scriptBusy || !!progress}/>
    <dialog ref={dialog} aria-labelledby="settings-heading" className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/60">
      <form onSubmit={e => {
        e.preventDefault();
        const check = validateApiKey(keyInput);
        if (!check.ok) return setKeyError(check.error);
        if (!saveKey(check.value)) return setKeyError("This browser could not save the key. Check storage permissions.");
        setApiKey(check.value);
        dialog.current?.close();
        if (continueAfterKey) void findCharacters(check.value,autoAfterKey);
      }}>
        <h2 id="settings-heading" className="text-xl font-semibold">{continueAfterKey ? "Connect OpenRouter" : "Settings"}</h2>
        <p className="my-3 text-sm text-muted">Character detection and audio use your OpenRouter credits. Your key is saved in this browser for this site and sent to our server with each request.</p>
        <label className="label" htmlFor="voice-key">OpenRouter key</label>
        <input id="voice-key" type="password" autoComplete="off" className="input" placeholder="sk-or-v1-…" value={keyInput} onChange={e => setKeyInput(e.target.value)}/>
        {keyError && <p role="alert" className="mt-2 text-sm text-bad">{keyError}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn-primary">{continueAfterKey ? "Save & continue" : "Save"}</button>
        </div>
      </form>
    </dialog>
  </>;

  if (!script || !model) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-3 sm:pt-6">
        {header}
        <h1 lang="bn" className="story-text text-[1.85rem] font-medium !leading-snug sm:text-4xl">তোমার গল্প</h1>
        <p className="mb-4 mt-1 text-[15px] text-muted">লিখো, পেস্ট করো বা ফাইল থেকে গল্প নাও।</p>
        <div className="rounded-2xl border border-line bg-surface shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-1 text-sm font-medium">
            <label className="flex min-h-10 cursor-pointer items-center gap-2 focus-within:underline">
              <svg aria-hidden width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 13V2M5 7l5-5 5 5M3 12v5h14v-5"/>
              </svg>Open .txt
              <input type="file" disabled={scriptBusy} accept=".txt,text/plain" className="sr-only" onChange={e => { void loadFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {story && <span>
              <button className="min-h-10 text-muted" onClick={() => {
                const link = document.createElement("a");
                link.href = URL.createObjectURL(new Blob([story], { type: "text/plain;charset=utf-8" }));
                link.download = "golpo-draft.txt";
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
              }}>Save .txt</button>
              <Info title="Save draft">Download the full story including manual episode breaks. No keys or audio.</Info>
            </span>}
          </div>
          <StoryDesk story={story} update={setStory} parts={parts} index={index} minutes={minutes}
            setMinutes={n => { setMinutes(n); select(0); }} select={select} busy={scriptBusy} />
        </div>
        {episode && !/[“"]/.test(episode) && <div className="mt-3 flex items-center gap-2 text-sm">
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ink" checked={analyzeSolo} disabled={scriptBusy} onChange={e => setAnalyzeSolo(e.target.checked)}/>Manual mode · AI emotion analysis (paid)</label>
          <Info title="Solo narration">Leave off to use simple local cues with no analysis charge. Turn on for context across the whole episode. Voice generation uses credits either way.</Info>
        </div>}
        <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-center gap-1 font-semibold">Auto voice
            <Info title="Auto voice">AI reads the selected episode, casts speakers and directs the delivery. Compares technical quality on your device. Does not verify every spoken word. No story rewrite.</Info>
          </div>
          <p className="my-2 text-sm text-muted">ভিডিওর জন্য কণ্ঠ বাছবে, রেকর্ড করবে আর দৃশ্যের আবেগ অনুযায়ী বিরতি রাখবে।</p>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-ink" checked={deep} disabled={scriptBusy} onChange={e=>setDeep(e.target.checked)}/>AI listening check · paid</label>
          <p className="mb-3 text-xs text-muted">Checks words, voice and delivery. Sends generated audio to OpenRouter for up to one extra review per take. Transcripts are cached here.</p>
          <button type="button" onClick={()=>findCharacters(apiKey,true)} disabled={scriptBusy || !model || !episode || !!inspectEpisode(episode).error}
            className="btn-primary min-h-12 w-full">{scriptBusy?"Reading…":parts.length>1?"Auto record episode "+(index+1):"Auto record story"}</button>
          <p className="mt-2 text-xs text-muted">Uses credits for one analysis, all uncached clips and up to {MAX_ALTERNATES} extra takes. Keep this page open.</p>
        </div>
        <button type="button" onClick={() => findCharacters(apiKey)} disabled={scriptBusy || !model || !episode || !!inspectEpisode(episode).error}
          className="btn-secondary mt-4 min-h-12 w-full text-base">
          {scriptBusy ? "Reading the story…" : parts.length > 1 ? `Continue with episode ${index+1} →` : "Choose voices first →"}
        </button>
        {(error || modelError) && <p role="alert" className="mt-3 text-sm text-bad">{error || modelError}</p>}
        {story && <p className={unsaved ? "mt-2 text-sm text-bad" : "mt-2 text-center text-xs text-muted"}>
          {unsaved ? "Browser storage unavailable. Download your draft." : /[“"]/.test(episode) ? "Draft saved · Speakers and emotion in one analysis." : "Draft saved on this device."}</p>}
        <p className="mt-5 text-center text-sm text-muted">সংলাপ “এভাবে” লিখলে আলাদা কণ্ঠ দেওয়া যাবে।</p>
        <LocalWav/>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-36 pt-3 sm:pt-6">
      {header}
      <h1 lang="bn" className="story-text text-[1.85rem] font-medium !leading-snug">{generate ? "অডিও তৈরি করো" : "কণ্ঠ বেছে নাও"}</h1>
      <p className="mt-1 truncate text-sm text-muted">{title}</p>
      {!generate ? <>
      <p className="mb-5 mt-3 text-[15px]">নাম দেখে কণ্ঠ বদলাও। সব ঠিক থাকলে পরের ধাপে যাও।</p>
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-semibold">Cast</h2>
        <Info title="Cast">
          Each character got a voice that fits (male or female, age). The round button plays this character&apos;s own first clip from
          your story (made once, then saved). ▷ plays the voice&apos;s ready-made sample. Change a voice and all of that character&apos;s
          lines change.
        </Info>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted">
          Mood
          <select disabled={!!progress} value={presetId} onChange={(e) => { setPresetId(e.target.value); setFinal(null); }} className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink">
            {MOODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <Info title="Mood">Sets how everyone speaks (tone, pace, feeling). Changing it means lines are recorded again.</Info>
        </label>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {chars.map((c) => (
          <CastCard
            key={c.id}
            c={c}
            color={color(c.id)}
            lines={script.segments.filter(s => script.speakers[s.id] === c.id).length}
            voice={voices[c.id] ?? ""}
            voices={model.voices}
            modelId={model.id}
            playingOwn={!!firstLine(c.id) && playing === clipKey(firstLine(c.id)!)}
            makingOwn={!!firstLine(c.id) && clipState[clipKey(firstLine(c.id)!)] === "making"}
            onVoice={(v) => setVoice(c.id, v)}
            onPlayOwn={() => {
              const f = firstLine(c.id);
              if (f) playChunk(f);
            }}
            onPlaySample={(v) => {
              const u = readySampleUrl(model.id, v);
              if (u) playSrc(`sample:${v}`, u);
            }}
          />
        ))}
      </div>

      {chosen && <details className="mb-4 text-sm">
        <summary className="cursor-pointer py-2 font-semibold">Compare narrators</summary>
        <div className="flex items-center gap-1">
          <select className="input min-w-0 flex-1 truncate" aria-label="Comparison clip" value={narratorClips.indexOf(chosen)}
            onChange={e=>setSampleIndex(Number(e.target.value))}>
            {narratorClips.map((c,i)=><option key={i} value={i}>{i+1}. {c.text.slice(0,50)}</option>)}
          </select>
          <Info title="Compare narrators">Each new sample uses credits. Gemini samples are reusable with Use. ElevenLabs is a separate preview in Bengali with its own delivery.</Info>
        </div>
        <p className="my-2 whitespace-pre-wrap break-words story-text">{read(chosen.text)}</p>
        <p className="text-muted">নতুন স্যাম্পলে ক্রেডিট লাগবে। সেভ করা স্যাম্পল আবার শোনা ফ্রি।</p>
        {auditions.map(t=>{
          const k=clipKey(t);
          return <div key={k} className="border-b border-line py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto">{t.voice} · {t.auditionModel?"ElevenLabs":"Gemini"}</span>
              <button className="btn-secondary min-h-11" disabled={clipState[k]==="making"} onClick={()=>playChunk(t)}>
                {clipState[k]==="making"?"…":playing===k?"Stop":clipState[k]==="done"?"Play":"Record"}</button>
              {!t.auditionModel && <button className="min-h-11 underline" disabled={t.voice===voices.narrator}
                onClick={()=>setVoice("narrator",t.voice!)}>{t.voice===voices.narrator?"In use":"Use"}</button>}
            </div>
            {clipErr[k] && <p role="alert" className="text-bad">{clipErr[k]}</p>}
          </div>;
        })}
      </details>}
      <section className="my-4 border-t border-line pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Voice direction</h2>
          <div className="flex items-center gap-1">
            <select className="min-h-11 rounded-lg border border-line bg-surface px-2 text-sm" aria-label="Voice direction" value={directed ? "auto" : "classic"}
              onChange={e => {setDirected(e.target.value === "auto"); setV3(false); setPilot(3); setFinal(null); setSources({});}}>
              <option value="auto">Story emotion</option><option value="classic">Classic</option>
            </select>
            <Info title="Voice direction">Story emotion groups short narration and directs each change in feeling. Classic uses the old line plan. Switching plans can require fresh recordings.</Info>
          </div>
        </div>
        {directed && <>
          <div className="flex items-center gap-1">
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-ink" checked={joined} onChange={e=>{setJoined(e.target.checked);setFinal(null);}}/>Continuous narrator</label>
            <Info title="Continuity">Keep up to eight adjacent narration or self-quoted lines together within 600 characters. A speaker switch or manual pause starts a new clip. Changing this plan can use new credits.</Info>
          </div>
          <div className="flex items-center gap-1">
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-ink" checked={concise} onChange={e=>{setConcise(e.target.checked);setFinal(null);}}/>Short voice directions</label>
            <Info title="Delivery">Use the same short style across recordings and adjust only the emotion. Turn off to use the previous detailed prompts. New directions require new recordings.</Info>
          </div>
          <p className="mt-2 text-sm text-muted">{Object.keys(script.score ?? {}).length ? "গল্পের আবেগ অনুযায়ী কণ্ঠের নির্দেশ তৈরি হয়েছে।" : "স্থানীয় শব্দের সূত্রে আবেগ বাছাই হয়েছে।"} Edit lines খুলে প্রতিটি লাইনের আবেগ বদলাতে পারবে।</p>
          <ol className="mt-3 divide-y divide-line">
            {script.segments.slice(0,3).map(s => <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate story-text">{s.text}</span>
              <span className="shrink-0 font-medium">{notes[s.id]?.trim() ? "Custom" : tones[score[s.id]][0]}</span>
            </li>)}
          </ol>
        </>}
      </section>
      <Speakers script={script} apply={(s,added)=>{
        if(added && model){
          const used = new Set(Object.values(voices));
          const free=model.voices.filter(v=>!used.has(v));
          const fresh=castVoices([added],free.length?free:model.voices);
          setVoices({...voices,...fresh});
        }
        setScript(s);setFinal(null);
      }}/>
      <Pronunciation rules={rules} change={r=>{setRules(r);setFinal(null);}}
        preview={chunks.flatMap(t=>{const spoken=read(t.text);return spoken===t.text ? [] : [spoken];})}>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ink" checked={autoRead} onChange={e=>{setAutoRead(e.target.checked);setFinal(null);}}/>Read numbers and abbreviations</label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ink" checked={casual} onChange={e=>{setCasual(e.target.checked);setFinal(null);}}/>কথ্য রূপ · করছি → করতেছি</label>
        <p className="mb-3 text-xs text-muted">নিজের বানান দিলে সেটাই আগে মানবে। পরিবর্তনগুলো রেকর্ডিংয়ের আগে দেখে নাও।</p>
      </Pronunciation>
      <details>
      <summary className="cursor-pointer border-y border-line py-3 text-sm font-medium">Edit lines · Speakers, emotion &amp; pauses</summary>
      <div className="my-3 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold">Script</h2>
        <span className="text-xs tabular-nums text-muted">
          {doneCount} of {chunks.length} {directed ? "clips" : "lines"} recorded
        </span>
        <Info title="Script">Tap a name to give the line to someone else. Play records a missing clip first. Re-record uses credits. Each clip may contain several lines.</Info>
      </div>
      <ol className="border-t border-line">
        {chunks.map((c, i) => {
          const k = clipKey(c);
          const st = clipState[k] ?? "todo";
          return (
            <li key={`${i}-${c.segIds[0]}`} className={`grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3 ${st === "error" ? "bg-bad/5" : ""}`}>
              <div className="pt-1">
                <select
                  disabled={!!progress} value={c.speaker}
                  onChange={(e) => setSpeaker(c, e.target.value)}
                  aria-label="Who says this"
                  className="bangla w-full truncate border-0 bg-transparent p-0 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  style={{ color: color(c.speaker) }}
                >
                  {chars.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <span className="mt-2 flex gap-1">
                  <button type="button" onClick={() => playChunk(c)} disabled={!!progress || st === "making"} className="h-10 w-10 rounded-full border border-line text-xs" aria-label="Play this line">
                    {st === "making" ? "…" : playing === k ? "■" : "▶︎"}
                  </button>
                  <button type="button" onClick={() => playChunk(c, true)} disabled={!!progress || st === "making"} className="h-10 w-10 rounded-full border border-line text-xs" aria-label="Record this line again">
                    ↻
                  </button>
                </span>
              </div>
              <div>
                {(directed ? c.segIds : [c.segIds[0]]).map(id => <div key={id} className="mb-3">
                  <p className={`story-text break-words text-[16px] ${c.speaker === "narrator" ? "" : "font-medium"}`}>{directed ? script.segments[id].text : c.text}</p>
                  {directed && <div className="mt-2 flex items-center gap-1">
                    <select className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm" aria-label={`Emotion for line ${id+1}`}
                      disabled={!!notes[id]?.trim()} value={overrides[id] ?? ""} onChange={e => {
                        const next = {...overrides};
                        if (isTone(e.target.value)) next[id] = e.target.value;
                        else delete next[id];
                        setOverrides(next); setFinal(null);
                      }}>
                      <option value="">Auto · {tones[automatic[id]][0]}</option>
                      {Object.entries(tones).map(([v,[label]]) => <option key={v} value={v}>{label}</option>)}
                    </select>
                    <Info title="Emotion">Auto follows this speaker. Choose a feeling to change only this line. A written direction takes priority.</Info>
                  </div>}
                  <div className="mt-2 flex items-center gap-1">
                    <input aria-label={`Delivery for line ${id+1}`} maxLength={180} disabled={!!progress}
                      className="min-h-10 min-w-0 flex-1 rounded border border-line bg-surface px-2 text-sm"
                      placeholder="Optional direction" value={notes[id] ?? ""}
                      onChange={e => { setNotes({...notes, [id]: e.target.value}); setFinal(null); }} />
                    <Info title="Delivery">Write a short direction in English. Clear it to restore the emotion menu. Changes require a new recording for this clip.</Info>
                  </div>
                </div>)}
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center text-xs text-muted"><label>Pace <select aria-label={`Pace for clip ${i+1}`} className="min-h-10 rounded border border-line bg-surface px-2"
                  value={speeds[c.segIds[0]]??1} onChange={e=>{setSpeeds({...speeds,[c.segIds[0]]:Number(e.target.value)});setFinal(null);}}>
                  {[0.9,0.95,1,1.05,1.1].map(n=><option key={n} value={n}>{n}×</option>)}
                </select></label><Info title="Pace">Only the Cinematic download changes. The original clip stays saved. No new voice request.</Info></div>
                {i < chunks.length - 1 && <div className="mt-1 flex items-center text-xs text-muted">
                  <label>Pause <select className="rounded border border-line bg-surface px-1 py-1" disabled={!!progress}
                    value={pauses[c.segIds.at(-1)!] ?? c.pauseAfterMs} onChange={e => {
                      setPauses({...pauses, [c.segIds.at(-1)!]: Number(e.target.value)});
                      setFinal(null);
                    }}>
                    {[100,130,150,220,250,300,450,700,850,1200,1500,1800,2000,2500,3000,4000,5000].map(ms => <option key={ms} value={ms}>{ms} ms</option>)}
                  </select></label>
                  <Info title="Pause">Target gap after this line in the joined audio. Cached recordings can be reused.</Info>
                </div>}
                <span><button className="py-2 text-xs underline" disabled={!!progress}
                  aria-pressed={i+1 === pilotCount} onClick={() => { setPilot(i+1); setFinal(null); }}>
                  {i+1 === pilotCount ? "Pilot ends here" : "End pilot here"}
                </button><Info title="Pilot">Test from the start through this line. Changing the end reuses matching clips.</Info></span>
                </div>
                {previous.has(k) && <button className="min-h-11 text-sm underline" disabled={st==="making"} onClick={()=>swapTake(c)}>Swap with previous take</button>}
                {st === "done" && <span className="text-[11px] text-ok">recorded</span>}
                {clipErr[k] && <p className="mt-1 text-xs text-bad">{clipErr[k]}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      </details>
      <div className="mt-6 flex items-center justify-between text-sm text-muted">
        <Link href="/voice/lab" className="underline">Voice Lab</Link>
        <button onClick={startOver} className="min-h-11 underline">New story</button>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-2xl gap-3 px-4 py-3">
          <button className="btn-secondary" onClick={() => {
            if (window.confirm("Return to the draft? You’ll need to cast again and re-enter line settings. Cached audio stays here.")) editDraft();
          }}>Edit story</button>
          <button className="btn-primary min-h-12 flex-1" onClick={() => changeStep(true)}>Continue →</button>
        </div>
      </div>
      </> : <>
      {autoJob===script && !progress && !final && error && <button className="btn-primary w-full" onClick={()=>makeAudio(undefined,false,undefined,true)}>Resume auto recording · uses credits</button>}
      <button className="my-3 min-h-10 text-sm underline" disabled={!!progress} onClick={() => {setSources({}); changeStep(false);}}>← Back to voices</button>
      <div hidden={!!progress || !!final?.report} className="rounded-2xl border border-line bg-surface p-4">
        <h2 className="text-lg font-semibold">Pilot test</h2>
        {directed && <p className="my-2 text-sm text-muted">Story emotion · {chunks.length} clips · {chars.length} {chars.length === 1 ? "voice" : "voices"}</p>}
        {!directed && <label className="my-3 flex min-h-10 items-center gap-2 font-medium">
          <input type="checkbox" className="size-5 accent-ink" checked={v3} disabled={!!progress}
            onChange={e => {
              setV3(e.target.checked);
              setFinal(null);
              setSources({});
              setError("");
              if (e.target.checked && opening) {
                const end = chunks.findIndex(c => c.segIds.includes(opening.end));
                if (end >= 0) setPilot(end+1);
              }
            }}/>
          V3 · Continuous narration
        </label>}
        <p className="my-2 text-sm text-muted">{v3
          ? opening ? "পোস্ট আর নিজের উত্তর রাফির কণ্ঠে। সজীবের জন্য আলাদা কণ্ঠ। এই পরীক্ষায় রাফির নির্দেশ স্বয়ংক্রিয়।"
            : "একই কণ্ঠের বর্ণনা একসঙ্গে রেকর্ড হবে। আলাদা বিরতি দিলে নতুন ক্লিপ শুরু হবে।"
          : "আগে একটা ক্লিপ শুনে দেখো। নতুন রেকর্ডিংয়ে ক্রেডিট লাগবে।"}</p>
        <label className="label" htmlFor="pilot-end">{directed ? "Last clip to include" : "Last line to include"}</label>
        <select id="pilot-end" disabled={!!progress} className="input min-w-0 truncate" value={pilotCount}
          onChange={e => {setPilot(Number(e.target.value)); setFinal(null); setSources({});}}>
          {chunks.map((c,i) => <option key={i} value={i+1}>{i+1}. {c.text.slice(0,70)}</option>)}
        </select>
        <p className="my-3 text-sm text-muted">{pilotCount} of {chunks.length} {directed ? "clips" : "lines"} · {takes.filter(c => clipState[clipKey(c)] !== "done").length} to record</p>
        {replyTakes.length > 0 && <div className="my-4 border-y border-line py-3">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" className="size-5 accent-ink" checked={expressive} disabled={!!progress}
              onChange={e => { setExpressive(e.target.checked); setFinal(null); setSources({}); }} />
            Rafi · Expressive reply
          </label>
          <p className="mb-3 text-sm text-muted">হাসির রেশ মিলিয়ে গেলে রাফি বন্ধুকে বলবে কেন সে আম্মার ভিডিও খুঁজছে। নিজের delivery note দিলে সেটাই আগে মানবে।</p>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary min-h-11 flex-1" disabled={!!progress}
              onClick={() => makeAudio(pilotCount,true)}>Test reply only · {replyTakes.filter(t => clipState[clipKey(t)] !== "done").length} to record</button>
            <Info title="Test reply">Records only the selected lines after Sajib’s joke through the deleted comment. New clips use credits. The pilot reuses saved clips.</Info>
          </div>
        </div>}
        {directed && <div className="mb-4 max-h-80 overflow-y-auto border-y border-line">
          {takes.map((t,i) => <div key={i} className="border-b border-line py-3 last:border-0">
            <div className="flex items-center justify-between gap-2 text-sm font-medium">
              <span className="truncate">{i+1}. {charById[t.speaker].name} · {voiceFor(t)}</span>
              <button type="button" className="min-h-11 shrink-0 rounded-lg border border-line px-3 py-2 text-sm" disabled={!!progress}
                onClick={() => makeAudio(pilotCount,false,i)}>{clipState[clipKey(t)] === "done" ? "Open saved" : "Test clip"} {i+1}</button>
            </div>
            <p className="mt-1 line-clamp-2 break-words story-text">{t.text}</p>
            <p className="mt-2 break-words text-sm text-muted">{t.segIds.map(id => notes[id]?.trim() || tones[score[id]][0]).join(" → ")}</p>
          </div>)}
        </div>}
        {(v3 || directed) && <details className="mb-4 text-sm">
          <summary className="cursor-pointer">Request details</summary>
          {takes.map((take,i) => <details className="mt-2 border-t border-line pt-2" key={i}>
            <summary className="cursor-pointer">{i+1}. {voiceFor(take)} · {[...take.text].length} chars · {sources[i] ?? (clipState[clipKey(take)] === "done" ? "Cached" : "Planned")}</summary>
            <p className="my-2 whitespace-pre-wrap break-words">{read(take.text)}</p>
            <p className="whitespace-pre-wrap break-words text-xs text-muted">{model.id} · {take.pauseAfterMs} ms after{"\n"}{instructionsFor(take)}</p>
          </details>)}
        </details>}
        <button className="btn-primary min-h-12 w-full" disabled={!!progress || !pilotCount} onClick={() => makeAudio(pilotCount)}>
          {v3 ? "Generate V3 pilot" : pilotCount === chunks.length ? "Generate all lines" : pilotCount === 1 ? "Test first clip" : "Generate pilot"}
        </button>
      </div>
      {error && <p className="mt-4 text-sm text-bad">{error}</p>}

      {/* Player bar */}
      <div className="mt-4">
        <div className="mx-auto max-w-2xl px-4 py-3">
          {final && !progress && (
            <div ref={player} className="mb-3">
              <p role="status" className="mb-2 text-sm font-semibold">{final.sample !== undefined ? `Clip ${final.sample+1}` : final.replyOnly ? "Rafi’s reply" : final.continuous ? "V3 pilot" : final.partial ? "Pilot" : "Full audio"}</p>
              {final.report && <div className="mb-3 rounded-xl border border-line p-3 text-sm">
                <strong>Auto voice · {final.checks.length} clips</strong>
                <p>{final.report.tried} alternate takes compared · {final.report.selected.length?"Second take used on clip "+final.report.selected.join(", "):"First takes kept"}</p>
                {final.report.missed>0 && <p role="alert">Extra recording unavailable. Kept the first takes for {final.report.missed} clips.</p>}
                {final.report.gap!==null && <p>Median pause {final.report.gap} ms · reference {referenceGapMs} ms</p>}
                {final.report.deep && <p>AI reviewed {final.report.reviews.filter(Boolean).length}/{final.checks.length} clips · {final.report.reviews.filter(r=>r?.compared && r.voice!=="unclear").length} voice comparison{final.report.reviews.filter(r=>r?.compared && r.voice!=="unclear").length===1?"":"s"}</p>}
                <p className="text-muted">Listen before publishing. AI can mishear Bangla or misjudge emotion.</p>
              </div>}
              <VoiceFinish key={final.original.url} pair={final} name={final.sample !== undefined ? `golpo-clip-${final.sample+1}` : final.replyOnly ? "golpo-reply" : final.continuous ? "golpo-v3-pilot" : final.partial ? "golpo-first-part" : "golpo-story"}/>
              <details className="mt-4 border-t border-line pt-3 text-sm" open={final.checks.some(c=>c.flags.length>0)}>
                <summary className="cursor-pointer font-semibold">Voice check · {final.checks.filter(c=>c.flags.length).length} to review</summary>
                <p className="my-2 text-muted">মূল ক্লিপের আনুমানিক পিচ ও ভলিউম। একই কণ্ঠের অন্তত তিনটি স্বাভাবিক ক্লিপে পার্থক্য খোঁজা হয়। কণ্ঠ বদলেছে কি না শুনে দেখো।</p>
                <div className="max-h-80 divide-y divide-line overflow-y-auto">
                  {final.checks.map(({take,stats,flags,audio},i)=><div key={i} className="py-2">
                    <p className="truncate">{take.segIds[0]+1}. {take.text}</p>
                    <p className="text-muted">{voiceFor(take)} · {stats.pitch??"—"} Hz · {stats.level??"—"} dBFS · {stats.silence} ms</p>
                    {flags.length>0 && <strong>{flags.join(" · ")}</strong>}
                    {final.report?.reviews[i] && <ReviewNote review={final.report.reviews[i]!}/>}
                    <div className="flex flex-wrap gap-3">
                      <button className="min-h-11 underline" onClick={()=>{player.current?.querySelector("audio")?.pause();playSrc("review-"+i,audio);}}>
                        {playing==="review-"+i?"Stop":"Listen to clip "+(i+1)}</button>
                      {final.report?.alternates[i] && <button className="min-h-11 underline" onClick={()=>{player.current?.querySelector("audio")?.pause();playSrc("other-"+i,final.report!.alternates[i]);}}>{playing==="other-"+i?"Stop":"Other take"}</button>}
                      {!v3 && <button className="min-h-11 underline" onClick={()=>{if(confirm("Use credits for one new recording? The previous take stays available in Edit lines."))void playChunk(take,true);}}>Retake · paid</button>}
                    </div>
                  </div>)}
                </div>
              </details>
            </div>
          )}
          {progress ? (
            <div className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rec" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex justify-between text-xs">
                  <span>{phase||"Recording"}</span>
                  <span className="tabular-nums text-muted">
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full bg-ink transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
                </div>
              </div>
              <button type="button" onClick={() => (stopRef.current = true)} className="btn-secondary">
                Stop
              </button>
            </div>
          ) : !v3 && pilotCount < chunks.length && (!final || final.partial || final.sample !== undefined) && (
            <div className="mt-3 border-t border-line pt-5">
              <h2 className="text-lg font-semibold">Full audio</h2>
              <p className="my-2 text-sm text-muted">সব ঠিক থাকলে পুরোটা তৈরি করো। আগের রেকর্ডিং আবার ব্যবহার হবে।</p>
              <button onClick={() => makeAudio()} className="btn-secondary min-h-12 w-full">
                {parts.length > 1 ? `Generate episode ${index+1}` : `Generate all ${chunks.length} ${directed ? "clips" : "lines"}`}
              </button>
            </div>
          )}
        </div>
      </div>
      </>}

    </div>
  );
}

function CastCard(props: {
  c: Character;
  color: string;
  lines: number;
  voice: string;
  voices: string[];
  modelId: string;
  playingOwn: boolean;
  makingOwn: boolean;
  onVoice: (v: string) => void;
  onPlayOwn: () => void;
  onPlaySample: (v: string) => void;
}) {
  const { c, voice, voices, modelId } = props;
  const groups = groupVoices(modelId, voices);
  const order = c.gender === "female" ? (["female", "male", "other"] as const) : (["male", "female", "other"] as const);
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-surface p-3">
      <button
        type="button"
        onClick={props.onPlayOwn}
        disabled={props.makingOwn || props.lines === 0}
        aria-label={`Play ${c.name}'s first line`}
        className="relative mb-2 flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-60"
        style={{ background: `color-mix(in srgb, ${props.color} 16%, transparent)`, color: props.color }}
      >
        <span className="bangla text-lg font-semibold">{props.makingOwn ? "…" : props.playingOwn ? "■" : [...c.name][0]}</span>
        {!props.makingOwn && !props.playingOwn && (
          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[9px] text-bg"><svg aria-hidden width="10" height="10" viewBox="0 0 10 10"><path fill="currentColor" d="M2 1v8l7-4z"/></svg></span>
        )}
      </button>
      <div className="bangla truncate font-semibold">{c.name}</div>
      <div className="truncate text-xs text-muted">{c.id === "narrator" ? "Narrator" : `${c.gender === "female" ? "Female" : "Male"}, ${c.age}`}</div>
      <div className="mb-2 text-xs tabular-nums text-muted">
        {props.lines} line{props.lines === 1 ? "" : "s"}
      </div>
      <div className="mt-auto flex items-center gap-1">
        <select
          value={voice}
          onChange={(e) => props.onVoice(e.target.value)}
          aria-label={`Voice for ${c.name}`}
          className="min-h-10 min-w-0 flex-1 rounded-md border border-line bg-bg px-1.5 py-1 text-sm"
        >
          {order
            .filter((g) => groups[g].length)
            .map((g) => (
              <optgroup key={g} label={g === "female" ? "Female" : g === "male" ? "Male" : "Other"}>
                {groups[g].map((v) => (
                  <option key={v} value={v}>
                    {v}
                    {voiceInfo(modelId, v).style ? ` (${voiceInfo(modelId, v).style})` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
        </select>
        <button type="button" onClick={() => props.onPlaySample(voice)} aria-label={`Ready-made sample of ${voice}`} className="h-10 w-8 shrink-0 rounded-md border border-line text-[10px]">
          ▷
        </button>
      </div>
    </div>
  );
}

function ReviewNote({review:r}:{review:Listening}){
  return <div className="mt-1 break-words text-sm">
    <p>Delivery · {r.delivery} {r.compared?" · Voice · "+r.voice:" · No reference"}</p>
    <p lang="bn">{r.reason}</p>
    {r.diff.length>0 && <p lang="bn">মিলিয়ে শোনো · {r.diff.slice(0,6).join(" / ")}{r.diff.length>6?" …":""}</p>}
    {r.referenceTail && <p>Excluded a likely reference echo from the comparison.</p>}
    <details><summary className="cursor-pointer">Heard transcript</summary><p lang="bn">{r.transcript||"No speech detected"}</p></details>
  </div>;
}
