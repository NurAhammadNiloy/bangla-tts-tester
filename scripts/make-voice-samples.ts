/**
 * Makes the ready-made voice samples shown in Voice Lab → Voice previews.
 * Runs in GitHub Actions ("Make voice samples"), using the OPENROUTER_API_KEY
 * repository secret, so the key never leaves GitHub. Each voice reads
 * PREVIEW_TEXT once; files already present are skipped, so re-runs only pay
 * for new voices.
 *
 *   OPENROUTER_API_KEY=... npx tsx scripts/make-voice-samples.ts gemini,elevenlabs
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pcm16ToWav } from "@/lib/audio/wav";
import { listSpeechModels, synthesize } from "@/lib/openrouter/client";
import { STYLE_PRESETS, pickDefaultSpeechModel } from "@/lib/voiceDirector";
import { PREVIEW_TEXT } from "@/lib/voicePreview";

type Family = "gemini" | "elevenlabs";
const MAX_VOICES_PER_FAMILY = 60; // spending guard
const root = process.cwd();
const outDir = (f: Family) => join(root, "public/voice-samples", f);

function pickModel(ids: string[], fam: Family): string | null {
  if (fam === "gemini") {
    const g = ids.filter((id) => /^google\/gemini-.*tts/.test(id));
    return g.length ? pickDefaultSpeechModel(g) : null;
  }
  const e = ids.filter((id) => id.startsWith("elevenlabs/"));
  return e.find((id) => /^elevenlabs\/eleven-v3$/.test(id)) ?? e.sort().reverse()[0] ?? null;
}

function toMp3(bytes: Uint8Array, isPcm: boolean, dest: string) {
  const tmp = `${dest}.src.${isPcm ? "wav" : "mp3"}`;
  writeFileSync(tmp, isPcm ? pcm16ToWav(bytes, 24000) : bytes);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-ac", "1", "-b:a", "64k", dest]);
  execFileSync("rm", ["-f", tmp]);
}

function writeList() {
  const list: Record<Family, string[]> = { gemini: [], elevenlabs: [] };
  for (const f of Object.keys(list) as Family[]) {
    if (!existsSync(outDir(f))) continue;
    list[f] = readdirSync(outDir(f))
      .filter((n) => n.endsWith(".mp3"))
      .map((n) => n.slice(0, -4))
      .sort();
  }
  writeFileSync(join(root, "src/lib/voiceSamples.json"), JSON.stringify(list, null, 2) + "\n");
  return list;
}

async function main() {
  const apiKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set (add it as a repository secret).");
  const families = (process.argv[2] ?? "gemini,elevenlabs").split(",").map((s) => s.trim()) as Family[];
  const models = await listSpeechModels();
  let made = 0;
  let failed = 0;
  for (const fam of families) {
    if (fam !== "gemini" && fam !== "elevenlabs") continue;
    const id = pickModel(models.map((m) => m.id), fam);
    const model = models.find((m) => m.id === id);
    if (!model) {
      console.log(`[${fam}] no model found, skipped`);
      continue;
    }
    const voices = model.voices.map((v) => v.toLowerCase()).filter((v) => /^[a-z0-9_-]+$/.test(v));
    if (voices.length > MAX_VOICES_PER_FAMILY) throw new Error(`[${fam}] ${voices.length} voices is more than the ${MAX_VOICES_PER_FAMILY} guard.`);
    console.log(`[${fam}] ${model.id}: ${voices.length} voices`);
    mkdirSync(outDir(fam), { recursive: true });
    for (const v of voices) {
      const dest = join(outDir(fam), `${v}.mp3`);
      if (existsSync(dest)) continue;
      try {
        const r = await synthesize({
          apiKey,
          model: model.id,
          input: PREVIEW_TEXT,
          voice: v,
          format: "auto",
          instructions: fam === "gemini" ? STYLE_PRESETS[0].instructions : undefined,
          elevenLabsLanguageCode: fam === "elevenlabs" ? "bn" : undefined,
        });
        toMp3(r.audio, r.format === "pcm", dest);
        made++;
        console.log(`  ✓ ${v}`);
      } catch (e) {
        failed++;
        console.log(`  ✗ ${v}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  const list = writeList();
  console.log(`made ${made}, failed ${failed}; ready: gemini ${list.gemini.length}, elevenlabs ${list.elevenlabs.length}`);
  if (made === 0 && failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
