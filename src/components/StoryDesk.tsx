import { useRef } from "react";
import Info from "./Info";
import { inspectEpisode, WPM } from "@/lib/storyDesk";

interface Props {
  story: string;
  update: (story: string) => void;
  parts: string[];
  minutes: number;
  setMinutes: (n: number) => void;
  index: number;
  select: (n: number) => void;
  busy: boolean;
}

export default function StoryDesk({ story, update, parts, minutes, setMinutes, index, select, busy }: Props) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const episode = parts[index] ?? "";
  const { words, seconds, dialogues, warning, error } = inspectEpisode(episode);
  const multi = parts.length > 1;
  function insert(value: string) {
    const el = editor.current!;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const quote = value === "“”";
    const replacement = quote ? "“"+story.slice(start,end)+"”" : value;
    const pos = start + replacement.length - Number(quote && start === end);
    update(story.slice(0,start)+replacement+story.slice(quote ? end : start));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos,pos); });
  }
  return <>
    <textarea ref={editor} value={story} readOnly={busy} onChange={e => update(e.target.value)}
      placeholder="এখানে গল্প লেখো বা পেস্ট করো…" rows={9} aria-label="Story" lang="bn"
      className="story-text block h-[clamp(106px,calc(100svh-475px),280px)] w-full resize-y bg-transparent p-4 text-[17px] outline-none focus-visible:outline-none placeholder:text-muted"/>
    {episode && <div className="border-t border-line px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {multi && <span>
          <select aria-label="Episode" disabled={busy} className="rounded border border-line bg-surface p-2 font-semibold"
            value={index} onChange={e => select(Number(e.target.value))}>
            {parts.map((_,i) => <option key={i} value={i}>Episode {i+1} of {parts.length}</option>)}
          </select>
          <Info title="Episode">Only this episode goes to casting. The full draft stays here.</Info>
        </span>}
        <span className="text-muted">{words} words · ~{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")} · {dialogues} quoted</span>
      </div>
      {multi && <details className="mt-2">
        <summary className="cursor-pointer truncate">Preview · {episode.split("\n")[0].slice(0,55)}</summary>
        <p className="story-text mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words">{episode}</p>
      </details>}
      {(error || warning) && <p role="alert" className="mt-2 text-bad">{error || warning}</p>}
    </div>}
    <details className="border-t border-line text-sm">
      <summary className="cursor-pointer px-4 py-3 text-muted">Dialogue &amp; episode tools{minutes ? ` · ~${minutes} min` : ""}</summary>
    <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <button className="btn-secondary" disabled={busy} onClick={() => insert("“”")}>“ Dialogue ”</button>
      <Info title="Dialogue">Select a reply to wrap it in quotes, or insert empty quotes and type inside.</Info>
      <button className="btn-secondary" disabled={busy} onClick={() => insert("\n\n---\n\n")}>Break here</button>
      <Info title="Break here">Starts a new episode at the cursor. Remove the --- line to join it again.</Info>
      <span className="ml-auto">
        <select className="rounded border border-line bg-surface p-2" disabled={busy} aria-label="Episode length"
          value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
          <option value={0}>Manual cuts</option>
          {[3,5,6,8,10].map(n => <option key={n} value={n}>~{n} min each</option>)}
        </select>
        <Info title="Episode length">Suggest cuts between lines at {WPM} words per minute. Manual breaks always apply. No text is rewritten.</Info>
      </span>
    </div>
    </details>
  </>;
}
