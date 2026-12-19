import readyList from "./voiceSamples.json";

/**
 * Voice previews for the Voice Lab: one short Bangla sample per voice,
 * made once (one paid voice request) and then kept in this browser so
 * playing it again is free, even after a reload.
 */

/** The sample every voice reads, so voices can be compared fairly. */
export const PREVIEW_TEXT =
  "অনেক দিন পর গ্রামে ফিরলাম। উঠোনের আমগাছটা আজও আছে, শুধু মানুষগুলো নেই।";

export interface PreviewClip {
  blob: Blob;
  ext: "mp3" | "wav";
  createdAt: number;
}

export interface PreviewStore {
  get(key: string): Promise<PreviewClip | undefined>;
  put(key: string, clip: PreviewClip): Promise<void>;
  keys(): Promise<string[]>;
  clear(): Promise<void>;
}

/** Small stable hash (FNV-1a), so a long mood note makes a short key. */
export function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * One key per model + voice + sample + mood note. A different mood note
 * makes a different preview, because the same voice can sound very different.
 */
export function previewKey(model: string, voice: string, instructions = "", text = PREVIEW_TEXT): string {
  return `${model}|${voice.toLowerCase()}|${shortHash(text)}|${shortHash(instructions.trim())}`;
}

/** The part of a key shared by every voice of one model + mood, used to count saved previews. */
export function previewKeyPrefixMatch(key: string, model: string, instructions = "", text = PREVIEW_TEXT): boolean {
  const parts = key.split("|");
  return parts.length === 4 && parts[0] === model && parts[2] === shortHash(text) && parts[3] === shortHash(instructions.trim());
}

export function memoryPreviewStore(): PreviewStore {
  const m = new Map<string, PreviewClip>();
  return {
    async get(k) {
      return m.get(k);
    },
    async put(k, c) {
      m.set(k, c);
    },
    async keys() {
      return [...m.keys()];
    },
    async clear() {
      m.clear();
    },
  };
}

const DB = "golpo-voice-previews";
const STORE = "clips";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** IndexedDB store in its own database, so the projects database is never touched. */
export function indexedDbPreviewStore(factory: IDBFactory, dbName: string = DB): PreviewStore {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () =>
    (dbp ??= new Promise<IDBDatabase>((res, rej) => {
      const r = factory.open(dbName, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => {
        dbp = null;
        rej(r.error);
      };
    }));
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async get(k) {
      return (await req((await tx("readonly")).get(k))) as PreviewClip | undefined;
    },
    async put(k, c) {
      await req((await tx("readwrite")).put(c, k));
    },
    async keys() {
      return ((await req((await tx("readonly")).getAllKeys())) as IDBValidKey[]).map(String);
    },
    async clear() {
      await req((await tx("readwrite")).clear());
    },
  };
}

let shared: PreviewStore | null = null;

/** The browser's store, or a memory one where IndexedDB is missing or blocked. */
export function previewStore(): PreviewStore {
  if (shared) return shared;
  try {
    shared = typeof indexedDB !== "undefined" ? indexedDbPreviewStore(indexedDB) : memoryPreviewStore();
  } catch {
    shared = memoryPreviewStore();
  }
  return shared;
}

export function setPreviewStore(s: PreviewStore | null): void {
  shared = s;
}

/**
 * Ready-made samples shipped with the site (like ElevenLabs' voice library):
 * /voice-samples/<family>/<voice>.mp3, each reading PREVIEW_TEXT in a neutral
 * storytelling mood. Gemini TTS models share the same prebuilt voices, so one
 * set serves every Gemini model. Free for everyone, no key needed.
 * The list lives in voiceSamples.json, written by scripts/make-voice-samples.ts.
 */
export const READY_SAMPLES: Record<"gemini" | "elevenlabs", readonly string[]> = readyList;

function familyOf(modelId: string): "gemini" | "elevenlabs" | null {
  if (/^google\/gemini-.*tts/.test(modelId)) return "gemini";
  if (/^elevenlabs\//.test(modelId)) return "elevenlabs";
  return null;
}

export function readySampleUrl(modelId: string, voice: string): string | null {
  const fam = familyOf(modelId);
  const v = voice.toLowerCase();
  return fam && READY_SAMPLES[fam].includes(v) ? `/voice-samples/${fam}/${v}.mp3` : null;
}

let clips: PreviewStore | null = null;

/** Recorded story lines (Golpo Voice), kept so unchanged lines are never paid for twice. */
export function clipStore(): PreviewStore {
  if (clips) return clips;
  try {
    clips = typeof indexedDB !== "undefined" ? indexedDbPreviewStore(indexedDB, "golpo-story-clips") : memoryPreviewStore();
  } catch {
    clips = memoryPreviewStore();
  }
  return clips;
}
