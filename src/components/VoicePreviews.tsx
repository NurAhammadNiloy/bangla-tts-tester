"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Info from "@/components/Info";
import { type Gender, groupVoices, voiceInfo } from "@/lib/voices";
import { PREVIEW_TEXT, previewKey, previewKeyPrefixMatch, previewStore, readySampleUrl, type PreviewClip } from "@/lib/voicePreview";

interface Props {
  apiKey: string;
  modelId: string;
  voices: string[];
  /** Mood note sent with the sample; undefined when the model ignores notes. */
  instructions?: string;
  sampleRate: number;
  elevenLabsLanguageCode?: string;
  currentVoice: string;
  onUse: (voice: string) => void;
}

type CardState = "idle" | "making" | "playing" | "error";
type Filter = "all" | Gender;

export default function VoicePreviews({ apiKey, modelId, voices, instructions, sampleRate, elevenLabsLanguageCode, currentVoice, onUse }: Props) {
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [state, setState] = useState<Record<string, CardState>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [batch, setBatch] = useState<{ done: number; total: number } | null>(null);
  const stopRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const note = instructions ?? "";

  // Which voices of this model + mood already have a saved preview.
  useEffect(() => {
    let live = true;
    previewStore()
      .keys()
      .then((keys) => {
        if (!live) return;
        const have = new Set<string>();
        for (const v of voices) {
          const k = previewKey(modelId, v, note);
          if (keys.includes(k) && previewKeyPrefixMatch(k, modelId, note)) have.add(v);
        }
        setSaved(have);
      })
      .catch(() => live && setSaved(new Set()));
    return () => {
      live = false;
    };
  }, [modelId, voices, note]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const shown = useMemo(() => {
    const g = groupVoices(modelId, voices);
    if (filter === "all") return [...g.male, ...g.female, ...g.other];
    return g[filter];
  }, [modelId, voices, filter]);

  const setCard = (v: string, s: CardState) => setState((m) => ({ ...m, [v]: s }));

  const make = useCallback(
    async (v: string): Promise<PreviewClip> => {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-openrouter-key": apiKey.trim() },
        body: JSON.stringify({ model: modelId, text: PREVIEW_TEXT, voice: v, format: "auto", instructions, elevenLabsLanguageCode, sampleRate }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? `Request failed (HTTP ${res.status}).`);
      }
      const clip: PreviewClip = {
        blob: await res.blob(),
        ext: res.headers.get("x-audio-format") === "wav" ? "wav" : "mp3",
        createdAt: Date.now(),
      };
      await previewStore()
        .put(previewKey(modelId, v, note), clip)
        .catch(() => undefined); // still playable this time even if saving failed
      setSaved((s) => new Set(s).add(v));
      return clip;
    },
    [apiKey, modelId, instructions, note, elevenLabsLanguageCode, sampleRate],
  );

  function stopAudio() {
    audioRef.current?.pause();
    setState((m) => Object.fromEntries(Object.entries(m).map(([k, s]) => [k, s === "playing" ? "idle" : s])));
  }

  async function play(v: string) {
    if (state[v] === "playing") return stopAudio();
    stopAudio();
    setErrors((e) => ({ ...e, [v]: "" }));
    try {
      const ready = readySampleUrl(modelId, v);
      if (ready) {
        const a = audioRef.current ?? new Audio();
        audioRef.current = a;
        a.src = ready;
        a.onended = () => setCard(v, "idle");
        setCard(v, "playing");
        await a.play();
        return;
      }
      let clip = await previewStore()
        .get(previewKey(modelId, v, note))
        .catch(() => undefined);
      if (!clip) {
        if (!apiKey.trim()) throw new Error("Enter your OpenRouter API key in step 1 first.");
        setCard(v, "making");
        clip = await make(v);
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(clip.blob);
      const a = audioRef.current ?? new Audio();
      audioRef.current = a;
      a.src = urlRef.current;
      a.onended = () => setCard(v, "idle");
      setCard(v, "playing");
      await a.play();
    } catch (e) {
      setCard(v, "error");
      setErrors((m) => ({ ...m, [v]: e instanceof Error ? e.message : "Preview failed." }));
    }
  }

  async function makeAll() {
    const todo = shown.filter((v) => !saved.has(v) && !readySampleUrl(modelId, v));
    if (todo.length === 0) return;
    if (!apiKey.trim()) {
      setErrors((m) => ({ ...m, __all: "Enter your OpenRouter API key in step 1 first." }));
      return;
    }
    const ok = window.confirm(
      `Make ${todo.length} preview(s)? Each one is a short paid voice request on your OpenRouter balance (a short sentence, so usually a fraction of a cent to a few cents each). They are saved in this browser, so you pay only once.`,
    );
    if (!ok) return;
    stopRef.current = false;
    setErrors((m) => ({ ...m, __all: "" }));
    setBatch({ done: 0, total: todo.length });
    for (const [i, v] of todo.entries()) {
      if (stopRef.current) break;
      setCard(v, "making");
      try {
        await make(v);
        setCard(v, "idle");
      } catch (e) {
        setCard(v, "error");
        setErrors((m) => ({ ...m, [v]: e instanceof Error ? e.message : "Preview failed." }));
      }
      setBatch({ done: i + 1, total: todo.length });
    }
    setBatch(null);
  }

  const hasSample = (v: string) => saved.has(v) || readySampleUrl(modelId, v) !== null;
  const missing = shown.filter((v) => !hasSample(v)).length;
  const readyCount = voices.filter((v) => hasSample(v)).length;

  return (
    <div className="mt-5 rounded-xl border border-line bg-surface-2 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">🎧 Voice previews</h3>
        <Info title="Voice previews">
          Tap ▶ to hear how a voice sounds reading the same short Bangla line: “{PREVIEW_TEXT}”. Voices marked “ready ✓” have a
          ready-made sample that plays instantly and free. For other voices, the first play makes a sample (one short paid request on your
          key) and saves it in this browser, so later plays are free. Tap “Use” to pick that voice.
        </Info>
        <span className="text-xs text-muted">
          {readyCount} of {voices.length} ready to play
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {(
          [
            ["all", "All"],
            ["male", "♂ Male"],
            ["female", "♀ Female"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            aria-pressed={filter === k}
            className={`rounded-lg border px-3 py-1 text-sm font-medium transition ${filter === k ? "chip-on" : "chip-off"}`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1">
          {batch ? (
            <button type="button" onClick={() => (stopRef.current = true)} className="rounded-lg border border-line px-3 py-1 text-sm">
              Stop ({batch.done}/{batch.total})
            </button>
          ) : (
            <button
              type="button"
              onClick={makeAll}
              disabled={missing === 0}
              className="rounded-lg border border-line px-3 py-1 text-sm font-medium disabled:opacity-50"
            >
              {missing === 0 ? "All ready ✓" : `Make all (${missing})`}
            </button>
          )}
          <Info title="Make all">
            Makes the missing previews for the voices shown, one after another, so you can then play them freely. It asks before
            starting because each preview is a small charge on your OpenRouter balance. You can stop at any time.
          </Info>
        </span>
      </div>
      {errors.__all && <p className="mt-2 text-xs text-bad">{errors.__all}</p>}

      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((v) => {
          const info = voiceInfo(modelId, v);
          const s = state[v] ?? "idle";
          const using = v === currentVoice;
          return (
            <li key={v} className={`rounded-lg border bg-surface p-2.5 ${using ? "border-accent" : "border-line"}`}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => play(v)}
                  disabled={s === "making"}
                  aria-label={s === "playing" ? `Stop ${v}` : `Play preview of ${v}`}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-lg text-white disabled:opacity-60"
                >
                  {s === "making" ? "…" : s === "playing" ? "■" : "▶"}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {info.gender === "female" ? "♀ " : info.gender === "male" ? "♂ " : ""}
                    {v}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {info.style ?? "—"} · {s === "making" ? "making sample…" : readySampleUrl(modelId, v) ? "ready ✓" : saved.has(v) ? "saved ✓ (free)" : "not made yet"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onUse(v)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${using ? "chip-on" : "chip-off"}`}
                >
                  {using ? "In use" : "Use"}
                </button>
              </div>
              {errors[v] && <p className="mt-1.5 text-xs text-bad">{errors[v]}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
