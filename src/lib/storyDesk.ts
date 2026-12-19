import { splitStory } from "./storyScript";

export const WPM = 130;
export const MAX_EPISODE = 40_000;

export function wordCount(text: string) {
  return text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
}

// Explicit breaks always win. Balance each section by word count, only
// cutting between lines, so a sentence or a quoted reply stays intact.
export function episodes(text: string, minutes: number): string[] {
  const result: string[] = [];
  for (const section of text.replace(/\r\n?/g, "\n").split(/^[ \t]*---[ \t]*$/m)) {
    const body = section.trim();
    if (!body) continue;
    const lines = body.split("\n");
    const counts = lines.map(wordCount);
    let remaining = counts.reduce((a,b) => a+b, 0);
    let parts = minutes > 0 ? Math.max(1, Math.round(remaining / (WPM * minutes))) : 1;
    let start = 0, words = 0;
    for (let i=0; i<lines.length; i++) {
      const target = remaining / parts;
      if (parts > 1 && words && counts[i] && words + counts[i]/2 >= target) {
        result.push(lines.slice(start,i).join("\n").trim());
        start = i;
        remaining -= words;
        parts--;
        words = 0;
      }
      words += counts[i];
    }
    result.push(lines.slice(start).join("\n").trim());
  }
  return result;
}

export function inspectEpisode(text: string) {
  const segments = splitStory(text);
  const words = wordCount(text);
  const seconds = Math.round(words * 60 / WPM);
  const badQuote = text.split("\n").findIndex(line => /[“”"]/.test(line.replace(/“[^“”]*”|"[^"]*"/g,"")));
  return {
    words, seconds, dialogues: segments.filter(s => s.kind === "dialogue").length,
    warning: badQuote < 0 ? "" : `Check quotes on episode line ${badQuote+1}. Keep each reply on one line.`,
    error: [...text].length > MAX_EPISODE ? "Over 40,000 characters. Add an episode break."
      : text && !segments.length ? "Write some spoken words first." : "",
  };
}
