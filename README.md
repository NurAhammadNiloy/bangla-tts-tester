# Golpo Voice

[Open the studio](https://bangla-tts-tester.vercel.app/voice) · [Voice Lab](https://bangla-tts-tester.vercel.app/voice/lab)

Write or import a Bangla story, cast its speakers, and download 24 kHz mono WAV audio. The video tools remain disabled. The steps below describe this branch.

1. Write, paste, or open a UTF-8 text file. Use “Dialogue” for spoken replies on a single line. Put three hyphens on their own line for each episode break. Optional time targets balance whole lines at an estimated 130 words per minute. Preview each episode and adjust the cuts yourself.
2. Save the draft as text before replacing it. This browser keeps one current draft plus saved snapshots. A text export includes manual cuts, without casting or delivery settings.
3. Press Continue. Enter your own OpenRouter key when prompted or in Settings. Only the selected episode (up to 40,000 characters) goes to casting. The helper chooses speakers for quoted dialogue. The app preserves the words. Review speaker names and voices.
4. In Voices choose Dhaka story. Open Advanced for delivery notes or pauses. Continue to Audio, select the last line and generate the pilot. If all lines are selected, the one button generates the full recording. Notes control delivery and are separate from spoken words.
5. Download the pilot before editing. Adjust one thing at a time. Pauses apply at clip boundaries in the joined recording. The editor accounts for near-silent edges and keeps a small buffer around speech. A change to a pause alone reuses cached audio. A new voice, text, or direction needs a fresh take. Changing the global mood can require all clips to be regenerated. Edit returns to the full draft and requires recasting.

## Data and development

The app saves a scrambled key in localStorage when you choose Save. This is not encryption. Use a limited key on a trusted device. API requests send it in the x-openrouter-key header to the server for calls to OpenRouter. The current text and directions live in localStorage and audio clips in IndexedDB. Clearing site data removes these local copies.

Use Node 22, run `npm ci`, then `npm run dev`. For integration testing set server-side `OPENROUTER_BASE_URL` to a local mock and use a dummy key. Run `npx next typegen`, `npx tsc --noEmit`, `npx eslint src`, `npm test` and `npm run build` before pushing. Deployments from main are live.

### V3 listening test

On Audio, enable **V3 · Continuous narration**. Check Last line and Request details before generating. This opt-in test only changes the pilot. The post / friend / reply opening uses dedicated directions for the narrator and prefers Charon and Achird when available. It stops at the deleted comment by default. Explicit pause overrides can introduce more cuts. For other passages the test combines compatible narrator segments at up to 600 Unicode code points and keeps different delivery notes separate. Split any single oversized segment before testing.

Request details show the submitted text, voice, model, intended gap and instructions, with the most recent cache/request source in memory. A cache hit needs the same browser origin, model, voice, direction and text. Download each take before changing settings. No cross-request voice lock is guaranteed. The model supplies the initial pauses inside a clip.

### Compare audio

The player starts on Cinematic for video editing. Original is the assembled source for comparison. Both reuse the same recordings. Speaker changes, narration and emotional transitions receive different gap targets. A manual pause takes priority. At normal speed the editor keeps the length of existing pauses inside takes. It estimates the position of reaction beats from Bangla punctuation, paragraph breaks and wording, and extends nearby quiet intervals of at least 420 ms. These are estimates, not word alignment. Check the listed times against the picture and download the timing CSV for added holds. Separate lines with a manual clip boundary when exact timing matters.

On the story page, **Polish an existing WAV** accepts a mono WAV up to 32 MB locally without a key. Imported files keep their duration and receive level adjustments only because no script is available. Use a voice-only recording and listen before exporting. Original keeps the imported file unchanged.

### Story emotion

New casts start with Story emotion. The same analysis that finds dialogue speakers also proposes up to 64 changes in feeling, tracked separately per speaker. With no quoted dialogue, the default is local word matching. The optional AI analysis box adds one paid analysis for a solo story. A model can misread subtext. Check the first three lines in Voices and open Edit lines to override any feeling. A written direction takes priority.

Short consecutive narration lines form takes of up to four lines and 600 Unicode code points. Dialogue is separate. The Audio page shows the proposed takes and lets you test one before recording more. Use Original first to judge emotion. Classic under Voice direction keeps the earlier workflow, including the optional V3 pilot. Existing saved sessions open in Classic until switched.

On Audio, use Test clip beside a specific passage to make just that recording. The same saved clip is used in the full export. Check the recording count before starting. Cinematic can lift sustained soft speech by up to about 7.6 dB, with smaller adjustments for brief sounds. Very quiet speech and intentional pauses can be misclassified, so Original remains available.

### Recording and sharing

- New Story emotion sessions use concise, reusable cues. Existing sessions keep their earlier directions. Change the toggle in Voices to compare, keeping in mind that new directions need new recordings.
- Pronunciation replaces whole words in spoken input only. Review the affected clips before recording. Use Add or fix speakers for missing characters, selected lines or merging duplicates. A re-recording keeps one previous take available to swap back during this session.
- Use Saved stories for snapshots on this device. Export and import a .golpo.json to move the script, cast and edits. The OpenRouter key and audio are excluded. Download the master separately.
- Pace changes apply to the cinematic audio at assembly time, using waveform overlap to keep pitch close to the recording. The same saved clips can be reused. Try small changes first.
- Download WAV or choose Prepare MP3, then Download MP3. MP3 encoding is local, mono at 96 kbps for app-generated masters and polished imports. The external encoder is [LAME](https://lame.sourceforge.io/) through [@breezystack/lamejs](https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7), loaded separately under its LGPL license.

### Narrator continuity and voice checks

New sessions enable continuous narration and automatic whole-number readings. Existing saved sessions retain the earlier plan. In Voices, Continuous narrator can join up to eight adjacent narration or self-quoted segments within 600 characters. Pauses and speaker changes still split recordings. Short cues can reflect a change from teasing to hurt or from fear to relief. Written delivery notes have priority.

Pronunciation expands standalone Bangla or Latin integers up to eight digits and common abbreviations such as DVD and USB. Leading zeroes, number strings embedded in words and many formatted dates and phone numbers are left alone. Review codes and ambiguous numbers before recording. Casual wording is optional and limited to a small list. Manual readings win. The draft stays unchanged.

Compare narrators plays the same selected passage using available Gemini voices. Use selects a Gemini narrator and reuses an identical test clip. A separate ElevenLabs preview appears only for an available supported model and known voice. This preview uses Bengali language selection and no Gemini instructions. New recordings spend credits.

After generation Voice check measures original clips locally. Pitch and volume outliers are relative to at least three neutral clips by the same speaker and voice. Pitch is estimated from voiced windows. Volume is median active-frame RMS in dBFS. Long pauses and repeated near-full-scale peaks are marked separately. These are listening cues, not speaker identification or a verdict on acting. Listen uses the clip already loaded. Only Retake requests a paid replacement after confirmation. The previous recording can be recovered in Edit lines during the same session.

### Auto record story

On the Story screen choose Auto record to process the selected episode in one run.
This sends one script analysis (including solo stories), then records the
uncached parts in Dhaka style. The original script stays unchanged. Pronunciation
rules apply to speech only. Keep the tab open. Reloading never starts paid work.

Auto compares at most two extra takes per run, one per priority clip. Low signal,
clipping and voice outliers take priority over emotional turns. Each alternative
uses a distinct cache key. The lower technical penalty wins, with ties going to
the first recording. Review both in Voice check. If an optional recording fails,
keep the original. Manual recording does not request automatic alternatives.

Original is the assembled selection. Cinematic also handles pauses, rumble, peaks
and strong sibilance. The pause comparison is a timing guide derived from a mixed
reference. It measures the upper median of quiet runs of at least 180 ms using
20 ms windows, 21 dB below the 85th percentile. Music affects this estimate.
No reference recording is bundled. Listening is still needed to judge emotion,
pronunciation, word accuracy and the cast.

### AI listening check

Auto mode can send generated clips for a separate, paid audio review on OpenRouter.
Switch this off for local technical checks only. One review per uncached take,
including up to two retakes. The review route picks an audio-capable helper from
the live model list. It hears the clip and requested tone sequence without seeing
the expected script. The browser aligns the transcript against the pronunciation-
adjusted text and reports possible insertions (+), omissions (−) and replacements.
For recurring roles, the first usable clip supplies up to six seconds of comparison
audio. This is a listening judgement of voice continuity, not speaker authentication.
A single spelling difference does not establish a mispronunciation. Long or
unavailable reviews are marked, never treated as passed. Reviews are cached in
local storage by audio and cue digest. Clear site data to remove them along with
your saved browser key and draft. A reload does not start paid work.
