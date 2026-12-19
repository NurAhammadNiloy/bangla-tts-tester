"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import StoryDesk from "./StoryDesk";
import { episodes, inspectEpisode } from "@/lib/storyDesk";
import { clipGap } from "@/lib/audio/clipGap";
import Info from "@/components/Info";
import { toWav } from "@/lib/audio/mix/wav";
import type { SpeechModel } from "@/lib/openrouter/types";
import { getKey, setKey as saveKey } from "@/lib/projects/keyStore";
import { DHAKA, pilotDirection } from "@/lib/pilot";
import { castVoices, planChunks, type Character, type Chunk, type Script } from "@/lib/storyScript";
import { clipStore, readySampleUrl, shortHash } from "@/lib/voicePreview";
import { STYLE_PRESETS, pickDefaultSpeechModel } from "@/lib/voiceDirector";
import { groupVoices, voiceInfo } from "@/lib/voices";

const SESSION = "golpo.voice.session.v1";
const RATE = 24000;
const MOODS = [DHAKA, ...STYLE_PRESETS.slice(0, 5)];
const COLORS = ["#6b6b70", "#2f6f8f", "#a04a5e", "#3f7d5a", "#7a5aa6", "#9a6a2f", "#2f7f7a", "#8a7a3a"];
const noSubscribe = () => () => {};

type ClipState = "todo" | "making" | "done" | "error";
interface Session {
  story: string;
  script: Script | null;
  voices: Record<string, string>;
  presetId: string;
  minutes?: number;
  selected?: number;
  notes?: Record<number, string>;
  pilot?: number;
  pauses?: Record<number, number>;
}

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
  const savedKey = useSyncExternalStore(noSubscribe, getKey, () => "");
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const [, bump] = useState(0);
  const apiKey = (typedKey ?? savedKey).trim();
  const keySaved = apiKey !== "" && savedKey === apiKey;
  const [editKey, setEditKey] = useState(false);

  /* ---------------- models ---------------- */
  const [model, setModel] = useState<SpeechModel | null>(null);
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
      })
      .catch(() => setModelError("Could not load the voice models."));
  }, []);

  /* ---------------- story + script (kept in this browser) ---------------- */
  const [restored] = useState(loadSession);
  const [story, setStory] = useState(restored?.story ?? "");
  const [minutes, setMinutes] = useState(restored?.minutes ?? 0);
  const [selected, select] = useState(restored?.selected ?? 0);
  const [notes, setNotes] = useState(restored?.notes ?? {});
  const [pilot, setPilot] = useState(restored?.pilot ?? 6);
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
      localStorage.setItem(SESSION, JSON.stringify({ story, script, voices, presetId, minutes, selected: index, notes, pilot, pauses } satisfies Session));
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  }, [story, script, voices, presetId, minutes, index, notes, pilot, pauses]);

  const preset = MOODS.find((p) => p.id === presetId) ?? STYLE_PRESETS[0];
  const chars = useMemo(() => script?.characters ?? [], [script]);
  const charById = useMemo(() => Object.fromEntries(chars.map((c) => [c.id, c])), [chars]);
  const color = (id: string) => COLORS[Math.max(0, chars.findIndex((c) => c.id === id)) % COLORS.length];
  const chunks = useMemo(() => (script ? planChunks(script) : []), [script]);

  const pilotCount = Math.min(chunks.length, pilot);
  const instructionsFor = useCallback((c: Chunk) =>
    pilotDirection(charById[c.speaker], preset.instructions, notes[c.segIds[0]]),
    [charById, preset.instructions, notes]);

  const clipKey = useCallback(
    (c: Chunk) => {
      const voice = voices[c.speaker] ?? "";
      return `${model?.id}|${voice}|${shortHash(instructionsFor(c))}|${shortHash(c.text)}`;
    },
    [instructionsFor, voices, model?.id],
  );

  /* ---------------- step 1: find characters ---------------- */
  async function findCharacters() {
    setError("");
    if (!apiKey) return setError("Add your OpenRouter key at the top first.");
    if (!episode) return setError("Paste a story first.");
    const check = inspectEpisode(episode);
    if (check.error) return setError(check.error);
    if (check.warning && !window.confirm(check.warning + " Continue anyway?")) return;
    setScriptBusy(true);
    try {
      const res = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openrouter-key": apiKey },
        body: JSON.stringify({ text: episode }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `Request failed (HTTP ${res.status}).`);
      const s: Script = { segments: j.segments, characters: j.characters, speakers: j.speakers };
      setNotes({});
      setPilot(6);
      setPauses({});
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
  const [clipState, setClipState] = useState<Record<string, ClipState>>({});
  const [clipErr, setClipErr] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);

  // Which chunks are already recorded (saved in this browser).
  useEffect(() => {
    let live = true;
    clipStore()
      .keys()
      .then((keys) => {
        if (!live) return;
        const have = new Set(keys);
        setClipState(Object.fromEntries(chunks.map((c) => [clipKey(c), have.has(clipKey(c)) ? "done" : "todo"])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [chunks, clipKey]);

  async function record(c: Chunk, force = false): Promise<Blob> {
    const k = clipKey(c);
    if (!force) {
      const have = await clipStore().get(k).catch(() => undefined);
      if (have) return have.blob;
    }
    if (!model) throw new Error("No voice model.");
    setClipState((m) => ({ ...m, [k]: "making" }));
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openrouter-key": apiKey },
        body: JSON.stringify({
          model: model.id,
          text: c.text,
          voice: voices[c.speaker],
          format: "auto",
          instructions: instructionsFor(c),
          sampleRate: RATE,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      await clipStore()
        .put(k, { blob, ext: res.headers.get("x-audio-format") === "wav" ? "wav" : "mp3", createdAt: Date.now() })
        .catch(() => undefined);
      setClipState((m) => ({ ...m, [k]: "done" }));
      setClipErr((m) => ({ ...m, [k]: "" }));
      return blob;
    } catch (e) {
      setClipState((m) => ({ ...m, [k]: "error" }));
      setClipErr((m) => ({ ...m, [k]: e instanceof Error ? e.message : "Failed" }));
      throw e;
    }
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
  async function playChunk(c: Chunk, force = false) {
    setError("");
    try {
      if (force) setFinal(null);
      playSrc(clipKey(c) + (force ? "!" : ""), await record(c, force));
    } catch {
      /* shown on the line */
    }
  }

  /* ---------------- step 3: whole story ---------------- */
  const [final, setFinal] = useState<{ url: string; seconds: number; partial: boolean } | null>(null);
  useEffect(() => () => { if (final) URL.revokeObjectURL(final.url); }, [final]);
  async function makeAudio(limit?: number) {
    setError("");
    if (!apiKey) return setError("Add your OpenRouter key at the top first.");
    const list = limit ? chunks.slice(0, limit) : chunks;
    stopRef.current = false;
    setProgress({ done: 0, total: list.length });
    const blobs: (Blob | null)[] = new Array(list.length).fill(null);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < list.length && !stopRef.current) {
        const i = next++;
        try {
          blobs[i] = await record(list[i]);
        } catch {
          blobs[i] = null;
        }
        setProgress({ done: ++done, total: list.length });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (stopRef.current) { setProgress(null); return; }
    const failed = blobs.filter((b) => !b).length;
    if (failed) setProgress(null);
    if (failed) return setError(`${failed} line(s) failed. Tap ↻ on the red lines, then make the audio again (finished lines are kept).`);
    try {
      const ctx = new AudioContext({ sampleRate: RATE });
      const parts: Float32Array[] = [];
      for (const [i, b] of blobs.entries()) {
        const buf = await ctx.decodeAudioData(await b!.arrayBuffer());
        const mono = new Float32Array(buf.length);
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const d = buf.getChannelData(ch);
          for (let s = 0; s < d.length; s++) mono[s] += d[s] / buf.numberOfChannels;
        }
        let start = 0;
        if (i > 0) {
          const prev = list[i-1];
          const last = parts.length - 1;
          const gap = clipGap(parts[last], mono, RATE, pauses[prev.segIds.at(-1)!] ?? prev.pauseAfterMs);
          parts[last] = parts[last].subarray(0, parts[last].length - gap.trimLeft);
          if (gap.pad) parts.push(new Float32Array(gap.pad));
          start = gap.trimRight;
        }
        parts.push(mono.subarray(start));
      }
      await ctx.close();
      const total = parts.reduce((n, p) => n + p.length, 0);
      const all = new Float32Array(total);
      let o = 0;
      for (const p of parts) {
        all.set(p, o);
        o += p.length;
      }
      const wav = toWav([all], RATE);
      setFinal({ url: URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" })), seconds: total / RATE, partial: !!limit && limit < chunks.length });
    } catch {
      setError("Could not join the audio in this browser.");
    } finally {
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
    setStory("");
  }

  const doneCount = chunks.filter((c) => clipState[clipKey(c)] === "done").length;
  const firstLine = (id: string) => chunks.find((c) => c.speaker === id);
  const title = episode.trim().split(/\n/)[0]?.slice(0, 60) ?? "";

  const keyPanel =
    !keySaved || editKey ? (
      <div className="mb-6 rounded-xl border border-line bg-surface p-4">
        <label className="label">
          Your OpenRouter key
          <Info title="OpenRouter key">
            The key pays for the voices on your OpenRouter account. It is saved only in this browser (scrambled), and sent only to this
            app&apos;s server for each request. Use a key with a small credit limit.
          </Info>
        </label>
        <div className="flex gap-2">
          <input
            type="password"
            value={typedKey ?? savedKey}
            onChange={(e) => setTypedKey(e.target.value)}
            placeholder="sk-or-v1-…"
            autoComplete="off"
            spellCheck={false}
            aria-label="OpenRouter key"
            className="input font-mono"
          />
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              saveKey(apiKey);
              bump((n) => n + 1);
              setEditKey(false);
            }}
          >
            Save
          </button>
        </div>
      </div>
    ) : null;

  /* ---------- empty state: just the page to paste a story ---------- */
  if (!script || !model) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8 sm:pt-14">
        {keyPanel}
        <h1 className="story-text text-[2.4rem] font-medium leading-[1.15] sm:text-5xl">গল্প থেকে কণ্ঠ</h1>
        <p className="mt-2 max-w-md text-[15px] text-muted">
          Write or paste a story. Check the episode before you choose voices.
        </p>
        <div className="mt-7 rounded-xl border border-line bg-surface focus-within:border-ink">
          <StoryDesk story={story} update={setStory} parts={parts} index={index} minutes={minutes}
            setMinutes={n => { setMinutes(n); select(0); }} select={select} busy={scriptBusy} />
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2 px-3 py-2.5">
            <label className="btn-secondary cursor-pointer">
              Open .txt
              <input type="file" disabled={scriptBusy} accept=".txt,text/plain" className="hidden" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {story && <span>
              <button className="btn-secondary" onClick={() => {
                const link = document.createElement("a");
                link.href = URL.createObjectURL(new Blob([story], { type: "text/plain;charset=utf-8" }));
                link.download = "golpo-draft.txt";
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
              }}>Save .txt</button>
              <Info title="Save draft">Download the full story including manual episode breaks. No keys or audio.</Info>
            </span>}
            <button type="button" onClick={findCharacters} disabled={scriptBusy || !model || !episode || !!inspectEpisode(episode).error} className="btn-primary ml-auto">
              {scriptBusy ? "Reading the story…" : parts.length > 1 ? `Cast episode ${index+1}` : "Find the characters"}
            </button>
          </div>
        </div>
        {story && <p className={unsaved ? "mt-2 text-sm text-bad" : "mt-2 text-xs text-muted"}>{unsaved ? "Browser storage unavailable. Download your draft." : "Draft saved in this browser."}</p>}
        {(error || modelError) && <p className="mt-3 text-sm text-bad">{error || modelError}</p>}
        <p className="mt-10 text-xs text-muted">
          Dialogue inside “quotes” goes to the character who says it; everything else is read by the narrator.{" "}
          <Link href="/voice/lab" className="underline">
            Test a single line
          </Link>
        </p>
      </div>
    );
  }

  /* ---------- workspace: cast, script, player bar ---------- */
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-48 pt-5">
      {keyPanel}
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">Story</p>
          <h1 className="story-text truncate text-xl font-medium">{title}</h1>
        </div>
        <span><button disabled={!!progress} className="btn-secondary" onClick={editDraft}>Edit</button>
          <Info title="Edit">Return to the full draft to change text or choose another episode. You will need to cast again. Cached clips stay on this device.</Info></span>
        <button type="button" disabled={!!progress} onClick={startOver} className="btn-secondary">
          New story
        </button>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-sm font-semibold">Cast</h2>
        <Info title="Cast">
          Each character got a voice that fits (male or female, age). The round button plays this character&apos;s own first line from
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
      <div className="-mx-4 mb-8 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {chars.map((c) => (
          <CastCard
            key={c.id}
            c={c}
            color={color(c.id)}
            lines={chunks.filter((x) => x.speaker === c.id).length}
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

      <div className="mb-1 flex items-baseline gap-2">
        <h2 className="text-sm font-semibold">Script</h2>
        <span className="text-xs tabular-nums text-muted">
          {doneCount} of {chunks.length} lines recorded
        </span>
        <Info title="Script">Tap a name to give the line to someone else. ▶ plays the line (records it first if needed). ↻ records it again.</Info>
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
                  <button type="button" onClick={() => playChunk(c)} disabled={!!progress || st === "making"} className="h-8 w-8 rounded-full border border-line text-xs" aria-label="Play this line">
                    {st === "making" ? "…" : playing === k ? "■" : "▶"}
                  </button>
                  <button type="button" onClick={() => playChunk(c, true)} disabled={!!progress || st === "making"} className="h-8 w-8 rounded-full border border-line text-xs" aria-label="Record this line again">
                    ↻
                  </button>
                </span>
              </div>
              <div>
                <p className={`story-text break-words text-[16px] ${c.speaker === "narrator" ? "" : "font-medium"}`}>{c.text}</p>
                <div className="mt-2 flex items-center gap-1">
                  <input aria-label={`Delivery for line ${i+1}`} maxLength={180} disabled={!!progress}
                    className="min-w-0 flex-1 rounded border border-line bg-surface px-2 py-1 text-sm"
                    placeholder="Delivery · e.g. slight smile" value={notes[c.segIds[0]] ?? ""}
                    onChange={e => { setNotes({...notes, [c.segIds[0]]: e.target.value}); setFinal(null); }} />
                  <Info title="Delivery">A short direction in English. Kept out of spoken text. Changing it needs a new recording for this line.</Info>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                {i < chunks.length - 1 && <div className="mt-1 flex items-center text-xs text-muted">
                  <label>Pause <select className="rounded border border-line bg-surface px-1 py-1" disabled={!!progress}
                    value={pauses[c.segIds.at(-1)!] ?? c.pauseAfterMs} onChange={e => {
                      setPauses({...pauses, [c.segIds.at(-1)!]: Number(e.target.value)});
                      setFinal(null);
                    }}>
                    {[100,150,220,300,450,700,850,1200,1800].map(ms => <option key={ms} value={ms}>{ms} ms</option>)}
                  </select></label>
                  <Info title="Pause">Target gap after this line in the joined audio. Cached recordings can be reused.</Info>
                </div>}
                <span><button className="py-2 text-xs underline" disabled={!!progress}
                  aria-pressed={i+1 === pilotCount} onClick={() => setPilot(i+1)}>
                  {i+1 === pilotCount ? "Pilot ends here" : "End pilot here"}
                </button><Info title="Pilot">Test from the start through this line. Changing the end reuses matching clips.</Info></span>
                </div>
                {st === "done" && <span className="text-[11px] text-ok">recorded</span>}
                {clipErr[k] && <p className="mt-1 text-xs text-bad">{clipErr[k]}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {error && <p className="mt-4 text-sm text-bad">{error}</p>}

      {/* Player bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl px-4 py-3">
          {final && !progress && (
            <div className="mb-2.5 flex items-center gap-2">
              <audio controls src={final.url} className="h-10 min-w-0 flex-1" />
              <a href={final.url} download={final.partial ? "golpo-first-part.wav" : "golpo-story.wav"} className="btn-secondary">
                Download
              </a>
            </div>
          )}
          {progress ? (
            <div className="flex items-center gap-3">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rec" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex justify-between text-xs">
                  <span>Recording</span>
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
          ) : (
            <div className="flex items-center gap-2">
              {pilotCount < chunks.length && (
                <button type="button" onClick={() => makeAudio(pilotCount)} className="btn-secondary">
                  Pilot · {pilotCount} lines
                </button>
              )}
              <button type="button" onClick={() => makeAudio()} className="btn-primary flex-1">
                <span className="h-2 w-2 rounded-full bg-rec" aria-hidden />
                {final && !final.partial ? `Make again (${fmt(final.seconds)})` : parts.length > 1 ? `Make episode ${index+1}` : "Make the whole story"}
              </button>
              <Info title="Make the audio">
                Records every line in its character&apos;s voice and joins them with short pauses (longer between paragraphs). Lines already
                recorded are reused, so a second run only makes what changed. Choose End pilot here on a line to try just the beginning.
              </Info>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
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
    <div className="flex w-[9.5rem] shrink-0 snap-start flex-col rounded-xl border border-line bg-surface p-3">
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
          <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-[9px] text-bg">▶</span>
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
          className="min-w-0 flex-1 rounded-md border border-line bg-bg px-1.5 py-1 text-xs"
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
        <button type="button" onClick={() => props.onPlaySample(voice)} aria-label={`Ready-made sample of ${voice}`} className="h-7 w-7 shrink-0 rounded-md border border-line text-[10px]">
          ▷
        </button>
      </div>
    </div>
  );
}
