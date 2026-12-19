# Golpo Voice — handoff (19 Dec 2026)

Read this first. It explains what the app is, what is already built, how the code works, the rules to follow, and what to do next.

Owner: **Niloy** (Nur Ahammad Niloy). Not a programmer by trade; often works from his phone. Talk to him in simple English, make the technical decisions yourself, and ask him only non-technical questions.

Live site: https://bangla-tts-tester.vercel.app — **every push to `main` deploys there** (Vercel).

---

## 1. What the app is now

**Golpo Voice**: paste a Bangla (Bengali) story → the app finds the characters → each character gets its own voice → you get one audio file (WAV) of the whole story, read by a narrator plus character voices.

It is made for Bangla storytelling (emotional, horror, drama stories posted as Facebook story videos). Video making is **parked** (see section 5). Right now the site is only the voice part.

Users bring their own **OpenRouter API key** (BYOK). The key is typed in the page, saved in this browser only (scrambled in localStorage), and sent to our own API routes in the `x-openrouter-key` header. The server never stores it.

## 2. How it works (the flow)

1. **Paste the story** (or load a .txt file) on `/voice`.
2. **Find characters** → `POST /api/script`
   - The story is split **by code** (`splitStory` in `src/lib/storyScript.ts`) into narration pieces and dialogue pieces (text inside “…” or "…"). A model **never rewrites** the story text, so the spoken words are always exactly the user's words.
   - A cheap helper text model (picked live from OpenRouter, `pickHelperModel`) only says **who speaks each dialogue piece** and describes each character (name, gender, age, short note). Strict JSON schema (`SCRIPT_SCHEMA`).
   - A story with no quoted dialogue skips the model completely (narrator only).
3. **Workspace**: cast strip at the top (one card per character + narrator, pick a voice, preview it), the script in the middle (each line shows its speaker; the speaker can be changed; each line can be played and re-recorded), and a player bar at the bottom.
   - Voices are auto-cast by gender/age (`castVoices`), and each character's description becomes a voice direction (`directionFor`) on top of a style preset (`STYLE_PRESETS` in `src/lib/voiceDirector.ts`).
   - Lines are grouped into chunks of up to ~600 characters per speaker (`planChunks`), each with a pause after it.
4. **Make the audio**: every chunk → `POST /api/tts` (3 at a time). Finished clips are cached in **IndexedDB** (`clipStore` in `src/lib/voicePreview.ts`), keyed by model + voice + direction + text, so re-making only pays for changed lines. The browser decodes all clips, adds the pauses, and joins them into one 24 kHz mono **WAV** (`toWav`). There is also a "test first 6 lines" option.
5. The session (story, script, voices, preset) is saved in localStorage, so a reload keeps the work.

Default voice model: a Google Gemini TTS model from the live OpenRouter list (`pickDefaultSpeechModel`). Gemini and ElevenLabs are the two families that officially support Bangla. Model IDs always come from the live list `GET /api/v1/models?output_modalities=speech`. **Never hard-code or invent model IDs or endpoints.**

### Voice Lab (`/voice/lab`)
The single-line tester. It plays **ready-made voice samples** for every Gemini and ElevenLabs voice (files in `public/voice-samples/`, list in `src/lib/voiceSamples.json`), and it can make a missing sample once and cache it. The samples are made by the GitHub Action **"Make voice samples"** (`.github/workflows/voice-samples.yml`, uses the repo secret `OPENROUTER_API_KEY`; you can run it by hand or start it by changing `scripts/voice-samples.request` on branch `v2`).

## 3. Code map (the parts that matter now)

```
src/proxy.ts                    → ONLY /voice pages and 5 APIs are open; every other page redirects to /voice, other APIs return 404
src/app/voice/page.tsx          → Golpo Voice page (renders StoryVoice)
src/app/voice/lab/page.tsx      → Voice Lab (one-line tester + voice previews)
src/components/StoryVoice.tsx   → the whole Golpo Voice UI (paste page + workspace + player bar)
src/components/VoicePreviews.tsx→ voice preview list (ready-made + cached samples, "Use" button)
src/components/Info.tsx         → the ⓘ info button used next to every control
src/lib/storyScript.ts          → split story, helper-model prompt/schema/parse, chunking, auto-casting, voice directions
src/lib/voiceDirector.ts        → style presets, Gemini/ElevenLabs emotion tags, default model choice
src/lib/voices.ts               → voice names, grouping, labels (male/female)
src/lib/voicePreview.ts         → preview text, cache keys, IndexedDB clip store, ready-sample URLs
src/lib/projects/keyStore.ts    → save/load the OpenRouter key (scrambled) in localStorage
src/lib/openrouter/client.ts    → OpenRouter adapter: speech models, synthesize, chat, helper-model pick, generation cost
src/lib/openrouter/errors.ts    → friendly error messages + key redaction
src/lib/audio/mix/wav.ts        → Float32 → WAV
src/app/api/tts/route.ts        → POST text → audio (MP3, or PCM wrapped as WAV if the model only gives PCM)
src/app/api/script/route.ts     → POST story → segments, characters, speakers
src/app/api/models/route.ts     → GET live speech models (public, cached)
src/app/api/autotag, generation → open but not used by the main flow
tests/                          → 29 files, 421 tests (vitest); storyScript.test.ts covers the voice flow
```

Everything else in `src/` (create, studio, merge, projects, settings, puppet engine, renderer, director, audio mix, story bible…) belongs to the **parked video maker**. Keep it. It is switched off by `src/proxy.ts`, not deleted, so it can come back later.

Branches: `main` is the live one. `v2*` branches are old work branches from the video maker.

## 4. Rules to follow

- **Next.js 16.4** with React 19, Tailwind 4, TypeScript. This is newer than most training data: read `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`). Route params are Promises; `src/proxy.ts` replaces `middleware.ts`; `LayoutProps`/`PageProps` types come from `npx next typegen`.
- **Before every push**, run all of these and make them pass:
  ```bash
  npm ci
  npx next typegen
  npx tsc --noEmit
  npx eslint src
  npm test
  npm run build
  ```
  CI (`.github/workflows/ci.yml`) runs the same on every push.
- Pushing to `main` = deploying to the live site. Small, tested commits.
- For tests that would call OpenRouter, use a mock server through `OPENROUTER_BASE_URL` (server-side env var). Never spend Niloy's credits in tests.
- Never invent OpenRouter endpoints or model IDs; check the OpenRouter docs and the live model list.
- Never switch to another paid service without asking Niloy first.
- Never ask for, type, log or commit his API key or passwords.
- Design: simple and professional, **not** a generic AI-app look (no blue/yellow theme, no emoji chips). Current look: ink on paper, one red "on-air" accent, serif Bangla headline. Works well on a phone.
- UI text in simple English (Bangla where it helps). Put an **ⓘ Info** button (`Info` component) next to every control explaining it in plain words.
- No cost display needed in the UI.
- Audio first: when video comes back, the audio is made first and the video is synced to it. Always 9:16.

## 5. What is parked (built earlier, switched off now)

A full story-to-video maker (Nov 2026): story editor that splits long stories into cliffhanger parts, Story Bible + accuracy checks (never add characters/props the story doesn't have), episode planner, puppet-style cartoon engine drawn in the browser, 3 art styles (Minimal reel, Flat cartoon, Soft anime), reel subtitles with the active word highlighted, synthesized music/sfx/ambience mixer, multi-page app (home, projects, settings, studio), project storage in IndexedDB with backup/restore. Niloy decided on 19 Dec 2026 to focus only on the voice part first.

## 6. Not yet checked

- The newest layout (paste page, cast strip, bottom player bar, new logo) has passed the automated tests, but nobody has tried it on a real phone with a real key yet.
- How long very long stories take (40,000-character limit, 3 requests at a time), and how well the helper model guesses speakers in long, messy stories.
- `README.md` is out of date: it still describes the Phase 0 tester and says the key is never saved. Section 1 of this file is correct.

## 7. What to do next (in order)

1. **Live check on a phone**: open the live site, paste a short story with 2–3 characters, find characters, make the audio, and fix whatever is awkward or broken.
2. **Update README.md** to describe Golpo Voice as it is now (you can reuse this file).
3. **Download as MP3** next to WAV. WAV files of long stories are big; MP3 is easier to send and upload to Facebook. Encode in the browser (a small, maintained encoder library), with no server cost.
4. **Better speaker fixing**: make it quick to change the speaker of many lines at once, merge two characters that are really the same person, and add a character the model missed.
5. **Per-line control**: a pause slider after each line, and a small per-line mood/emotion tag (the Gemini/ElevenLabs tags already exist in `voiceDirector.ts`).
6. **Save several stories**: a simple list of saved stories (story + script + voices) in IndexedDB, so starting a new story doesn't lose the old one. Plus export/import as a file.
7. **Pronunciation fixes**: let the user write how a hard name or word should be said (a small word list applied before sending text to TTS; `src/lib/lexicon.ts` from the video maker is a starting point).
8. Later: bring back the video maker on top of the finished audio (audio first, 9:16).
