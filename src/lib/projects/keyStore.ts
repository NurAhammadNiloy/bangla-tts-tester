/**
 * The user's OpenRouter key, kept in this browser's localStorage so it survives
 * a reload. It is only ever sent to this app's own API routes (header
 * x-openrouter-key), which pass it to OpenRouter for that one request.
 * Every function is SSR-safe: on the server they do nothing.
 */
export const KEY_STORAGE = "golpo.openrouterKey.v1";

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null; // blocked (privacy mode, sandboxed iframe)
  }
}

/**
 * Basic scrambling so the key is never stored as plain readable text: it is
 * XOR-ed with a random per-browser salt and base64-encoded ("obf1:" prefix).
 * This only stops casual viewing (someone glancing at storage); it is NOT
 * encryption, because code running on this page can always unscramble it.
 */
export const SALT_STORAGE = "golpo.keySalt.v1";
const OBF = "obf1:";

function salt(s: Storage, create: boolean): Uint8Array | null {
  const have = s.getItem(SALT_STORAGE);
  if (have) return Uint8Array.from(atob(have), (c) => c.charCodeAt(0));
  if (!create) return null;
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  s.setItem(SALT_STORAGE, btoa(String.fromCharCode(...b)));
  return b;
}

function xor(bytes: Uint8Array, k: Uint8Array): Uint8Array {
  return bytes.map((b, i) => b ^ k[i % k.length]);
}

export function scramble(key: string, k: Uint8Array): string {
  return OBF + btoa(String.fromCharCode(...xor(new TextEncoder().encode(key), k)));
}

export function unscramble(stored: string, k: Uint8Array | null): string {
  if (!stored.startsWith(OBF)) return stored; // older plain value
  if (!k) return "";
  const bytes = Uint8Array.from(atob(stored.slice(OBF.length)), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(xor(bytes, k));
}

export function getKey(): string {
  try {
    const s = storage();
    const raw = (s?.getItem(KEY_STORAGE) ?? "").trim();
    if (!s || !raw) return "";
    const key = unscramble(raw, salt(s, false)).trim();
    if (key && !raw.startsWith(OBF)) s.setItem(KEY_STORAGE, scramble(key, salt(s, true)!)); // upgrade old plain value
    return key;
  } catch {
    return "";
  }
}

/** Save the key (trimmed). An empty key clears it. Returns false if the browser refused. */
export function setKey(k: string): boolean {
  const key = k.trim();
  if (!key) {
    clearKey();
    return true;
  }
  try {
    const s = storage();
    if (!s) return false;
    s.setItem(KEY_STORAGE, scramble(key, salt(s, true)!));
    return true;
  } catch {
    return false;
  }
}

export function clearKey(): void {
  try {
    storage()?.removeItem(KEY_STORAGE);
  } catch {
    /* nothing to clear */
  }
}

export function hasKey(): boolean {
  return getKey().length > 0;
}
