/**
 * Groq — Boody's heavy brain (2026-12-20, Abdo approved; Vercel-secret
 * route chosen same day over a device-pasted key and over GitHub, since
 * the repo is public).
 *
 * The Groq API key lives ONLY as the GROQ_API_KEY environment variable
 * on Vercel. This client never sees it: Boody's chat POSTs the prompt
 * to our own /api/boody/groq proxy (Firebase-ID-token authenticated,
 * teacher-only, rate-limited server-side), which calls Groq's
 * openai/gpt-oss-120b — much stronger reasoning than the free Gemini
 * Flash-Lite, and very fast. ANY failure (proxy not configured yet,
 * quota 429, network, timeout, empty reply, not signed in) falls back
 * silently to the existing free Firebase Gemini path, so Boody never
 * dead-ends and the app works exactly as before until the Vercel
 * secret is set.
 *
 * Free-tier reality (checked 2026-12-20): 30 req/min, 1,000 req/day,
 * but 8K tokens/min and 200K tokens/day — the token ceiling binds
 * first, so this is for Boody's chat turns, not bulk jobs. The
 * confirmation card + Zod validation downstream are unchanged: a
 * stronger model proposes, the teacher still approves.
 */
import { generateAiText } from './aiLogicService';
import { auth } from '../shared/firebaseCloudSync';

export const GROQ_PROXY_PATH = '/api/boody/groq';
export const GROQ_TRANSCRIBE_PATH = '/api/boody/transcribe';
// Same live portal domain as DEFAULT_VERCEL_DOMAIN in firebaseCloudSync.ts:
// on Capacitor/Electron there is no same-origin /api, so call Vercel.
const GROQ_PROXY_ORIGIN = 'https://gluck-froh-und-n-br5l.vercel.app';
const GROQ_PROXY_HOST = 'gluck-froh-und-n-br5l.vercel.app';
const GROQ_TIMEOUT_MS = 50_000;
// Mirrors the proxy's BOODY_GROQ_MAX_PROMPT_CHARS: an over-cap prompt
// goes straight to Gemini instead of burning a proxy round-trip and
// rate-limit budget on a guaranteed 413.
export const GROQ_MAX_PROMPT_CHARS = 64_000;

export class GroqError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GroqError';
    this.status = status;
  }
}

type FetchLike = typeof fetch;

/** Absolute proxy URL off-Vercel (Capacitor https://localhost, Electron
 *  file://), same-origin relative on the Vercel web app itself. */
export function groqProxyUrl(
  loc: { protocol?: string; hostname?: string } | undefined =
    typeof window !== 'undefined' ? window.location : undefined,
  path: string = GROQ_PROXY_PATH
): string {
  const host = String(loc?.hostname || '').toLowerCase();
  // Team20: same-origin ONLY on the known production host over https.
  // The old any-non-localhost rule sent the teacher's Firebase ID
  // token (and the full-data prompt / mic audio) to whatever origin
  // happened to serve the app — a preview/mirror deployment, or even
  // a plain-http LAN origin. Everywhere else call the known proxy
  // origin directly; if its CORS rejects that origin the router
  // falls back to Gemini instead of leaking the token.
  const sameOrigin = loc?.protocol === 'https:' && host === GROQ_PROXY_HOST;
  return sameOrigin ? path : `${GROQ_PROXY_ORIGIN}${path}`;
}

async function firebaseIdToken(): Promise<string> {
  try {
    const user: any = (auth as any)?.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      return String((await user.getIdToken()) || '');
    }
  } catch {
    // Not signed in / token refresh failed: caller falls back to Gemini.
  }
  return '';
}

export const GROQ_PROXY_MAX_RESPONSE_BYTES = 256 * 1024;

/**
 * Team20: bounded proxy-response read. res.json() buffered an
 * unbounded body in the WebView; the proxy caps its upstream at
 * 1MB, but the client must not trust that blindly (a broken/mirror
 * endpoint could stream forever until the timeout, eating memory
 * on the phone). Oversize/malformed -> null, caller throws and the
 * Gemini fallback (chat) / honest error (voice) takes over.
 */
export async function readBoundedProxyJson(res: any, maxBytes: number): Promise<any | null> {
  try {
    const declared = Number(res?.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      try { await res?.body?.cancel?.(); } catch { /* already closed */ }
      return null;
    }
    const reader = res?.body?.getReader?.();
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch { /* already closed */ }
            return null;
          }
          chunks.push(value);
        }
      }
      const buf = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
      return JSON.parse(new TextDecoder().decode(buf));
    }
    if (typeof res?.text === 'function') {
      const text = await res.text();
      if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
      return JSON.parse(text);
    }
    return await res.json(); // test doubles without a body stream
  } catch {
    return null;
  }
}

/** Release a non-OK response body so the connection is not held. */
export function cancelProxyBody(res: any): void {
  try { void res?.body?.cancel?.()?.catch?.(() => {}); } catch { /* no body */ }
}

/** One Groq chat turn via the Vercel proxy. Throws GroqError on any
 *  non-OK/empty reply so the router can fall back to Gemini. */
export async function generateGroqText(
  prompt: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number; idToken?: string; url?: string } = {}
): Promise<string> {
  if (!prompt || !prompt.trim()) throw new GroqError(0, 'empty-prompt');
  if (prompt.length > GROQ_MAX_PROMPT_CHARS) throw new GroqError(413, 'prompt-too-large');
  const idToken = (opts.idToken ?? (await firebaseIdToken())).trim();
  if (!idToken) throw new GroqError(401, 'no-firebase-token');
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), opts.timeoutMs ?? GROQ_TIMEOUT_MS)
    : null;
  try {
    const res = await fetchImpl(opts.url ?? groqProxyUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ prompt }),
      // Bearer-token auth only: never send cookies, never follow a
      // redirect with the token + prompt, never cache the reply.
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) { cancelProxyBody(res); throw new GroqError(res.status, `groq-proxy-${res.status}`); }
    const data: any = await readBoundedProxyJson(res, GROQ_PROXY_MAX_RESPONSE_BYTES);
    const text = String(data?.text || '').trim();
    if (!text) throw new GroqError(res.status, 'groq-empty');
    return text;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Boody's chat brain router: Groq (via Vercel proxy) first, free Gemini
 * on any Groq failure. `via` tells the caller honestly which brain
 * answered (for the small status line), never faked.
 */
export async function generateAssistantText(
  prompt: string,
  opts: {
    fetchImpl?: FetchLike;
    idToken?: string;
    url?: string;
    gemini?: (p: string) => Promise<string>;
  } = {}
): Promise<{ text: string; via: 'groq' | 'gemini' }> {
  try {
    const text = await generateGroqText(prompt, opts);
    return { text, via: 'groq' };
  } catch {
    // Not configured / quota / network / signed out: free Gemini below.
  }
  const text = await (opts.gemini ?? generateAiText)(prompt);
  return { text, via: 'gemini' };
}
