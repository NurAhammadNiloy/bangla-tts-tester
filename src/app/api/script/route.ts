import { chatComplete, listTextModels, pickHelperModel } from "@/lib/openrouter/client";
import { OpenRouterError } from "@/lib/openrouter/errors";
import { clientId, rateLimit } from "@/lib/rateLimit";
import { SCRIPT_SCHEMA, SCRIPT_SYSTEM, parseScript, scriptUserPrompt, splitStory } from "@/lib/storyScript";
import { KEY_HEADER, validateApiKey } from "@/lib/validation";

export const maxDuration = 120;
export const MAX_STORY_CHARS = 40_000;

let helperCache: { at: number; model: string | null } | null = null;

/**
 * POST /api/script  { text }
 * Splits the story into narration/dialogue pieces in code, then asks a cheap
 * helper model (user's own key) for speakers and changes in emotional delivery.
 * Returns { segments, characters, speakers, helperModel }.
 */
export async function POST(req: Request) {
  if (!rateLimit(`script:${clientId(req)}`, 10, 60_000)) {
    return Response.json({ error: "Too many requests. Wait a minute." }, { status: 429 });
  }
  const key = validateApiKey(req.headers.get(KEY_HEADER));
  if (!key.ok) return Response.json({ error: key.error }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ error: "Paste a story first." }, { status: 400 });
  if ([...text].length > MAX_STORY_CHARS) return Response.json({ error: "The story is too long (max 40,000 characters)." }, { status: 400 });

  const segments = splitStory(text);
  if (!segments.length) return Response.json({ error: "No text found in the story." }, { status: 400 });

  // A story with no quoted dialogue needs no model at all.
  if (body.analyzeSolo !== true && !segments.some((s) => s.kind === "dialogue")) {
    return Response.json({ ...parseScript('{"characters":[],"speakers":[]}', segments), helperModel: null });
  }

  try {
    if (!helperCache || Date.now() - helperCache.at > 30 * 60_000) {
      helperCache = { at: Date.now(), model: pickHelperModel(await listTextModels()) };
    }
    if (!helperCache.model) return Response.json({ error: "No suitable helper model found on OpenRouter right now." }, { status: 503 });
    const { content } = await chatComplete({
      apiKey: key.value,
      model: helperCache.model,
      system: SCRIPT_SYSTEM,
      user: scriptUserPrompt(segments),
      maxTokens: Math.min(16000, 2000 + 34 * segments.filter(s => s.kind === "dialogue").length + Math.min(64, segments.length)*24),
      responseFormat: SCRIPT_SCHEMA as unknown as Record<string, unknown>,
    });
    return Response.json({ ...parseScript(content, segments), helperModel: helperCache.model });
  } catch (err) {
    if (err instanceof OpenRouterError) return Response.json({ error: err.message }, { status: err.status });
    if (err instanceof Error && /JSON/.test(err.message)) return Response.json({ error: err.message }, { status: 502 });
    return Response.json({ error: "Could not reach OpenRouter." }, { status: 502 });
  }
}
