# Golpo Voice

[Open the studio](https://bangla-tts-tester.vercel.app/voice) · [Voice Lab](https://bangla-tts-tester.vercel.app/voice/lab)

Write or import a Bangla story, cast its speakers, and download 24 kHz mono WAV audio. The video tools remain disabled. The steps below describe this branch.

1. Write, paste, or open a UTF-8 text file. Use “Dialogue” for spoken replies on a single line. Put three hyphens on their own line for each episode break. Optional time targets balance whole lines at an estimated 130 words per minute. Preview each episode and adjust the cuts yourself.
2. Save the draft as text before replacing it. This browser keeps one current draft and session. A text export includes manual cuts, without casting or delivery settings.
3. Press Continue. Enter your own OpenRouter key when prompted or in Settings. Only the selected episode (up to 40,000 characters) goes to casting. The helper chooses speakers for quoted dialogue. The app preserves the words. Review speaker names and voices.
4. In Voices choose Dhaka story. Open Advanced for delivery notes or pauses. Continue to Audio, select the last line and generate the pilot. If all lines are selected, the one button generates the full recording. Notes control delivery and are separate from spoken words.
5. Download the pilot before editing. Adjust one thing at a time. Pauses apply at clip boundaries in the joined recording. The editor accounts for near-silent edges and keeps a small buffer around speech. A change to a pause alone reuses cached audio. A new voice, text, or direction needs a fresh take. Changing the global mood can require all clips to be regenerated. Edit returns to the full draft and requires recasting.

## Data and development

The app saves a scrambled key in localStorage when you choose Save. This is not encryption. Use a limited key on a trusted device. API requests send it in the x-openrouter-key header to the server for calls to OpenRouter. The current text and directions live in localStorage and audio clips in IndexedDB. Clearing site data removes these local copies.

Use Node 22, run `npm ci`, then `npm run dev`. For integration testing set server-side `OPENROUTER_BASE_URL` to a local mock and use a dummy key. Run `npx next typegen`, `npx tsc --noEmit`, `npx eslint src`, `npm test` and `npm run build` before pushing. Deployments from main are live.
