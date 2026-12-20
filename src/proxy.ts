import { NextResponse, type NextRequest } from "next/server";

/**
 * Golpo Studio is now just the Voice studio. Every other page sends you to
 * /voice, and the old video-making APIs are switched off (their code is kept
 * in git history and in the repo, so they can come back later).
 */
export const OPEN_PAGES = ["/voice"];
export const OPEN_APIS = ["/api/tts", "/api/models", "/api/generation", "/api/autotag", "/api/script", "/api/voice-review"];

export function isOpen(path: string): "page" | "api" | null {
  if (OPEN_APIS.some((p) => path === p || path.startsWith(`${p}/`))) return "api";
  if (OPEN_PAGES.some((p) => path === p || path.startsWith(`${p}/`))) return "page";
  return null;
}

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (isOpen(path)) return NextResponse.next();
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "This part of Golpo Studio is switched off." }, { status: 404 });
  }
  return NextResponse.redirect(new URL("/voice", req.url));
}

export const config = {
  // Pages and APIs only; never static files, icons, voice samples or Next internals.
  matcher: ["/((?!_next/|voice-samples/|previews/|favicon|icon|apple-icon|manifest|.*\\.[a-z0-9]+$).*)"],
};
