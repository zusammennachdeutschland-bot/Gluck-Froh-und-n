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
  const host = String(loc?.hostname || '');
  const sameOrigin =
    (loc?.protocol === 'https:' || loc?.protocol === 'http:') &&
    host !== '' &&
    host !== 'localhost' &&
    host !== '127.0.0.1';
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
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) throw new GroqError(res.status, `groq-proxy-${res.status}`);
    const data: any = await res.json();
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
