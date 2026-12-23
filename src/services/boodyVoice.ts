/**
 * Boody voice (2026-12-20, Abdo: "اعمل جروك دا" — Groq Whisper).
 *
 * Ears: the mic recording goes to our own /api/boody/transcribe proxy
 * (Firebase-authenticated, teacher-only, rate-limited), which calls
 * Groq whisper-large-v3-turbo with the GROQ_API_KEY that lives only
 * as a Vercel env secret — never in this code, never on the device.
 * Whisper understands Egyptian Arabic far better than the browser's
 * built-in recognition, and the free tier (2,000 req/day) is plenty
 * for one teacher talking to his assistant.
 *
 * Mouth: the reply is spoken by the DEVICE's own speech synthesis
 * (free, no quota), sentence by sentence so long replies are not cut
 * off mid-utterance (the Nova lesson), preferring an ar-EG voice.
 * The transcript then flows through the exact same ask() pipeline as
 * typed text — confirmation card + Zod unchanged.
 */
import { auth } from '../shared/firebaseCloudSync';
import { groqProxyUrl, GROQ_TRANSCRIBE_PATH, GroqError, readBoundedProxyJson, cancelProxyBody } from './groqService';

// Under the Vercel function's 60s maxDuration (proxy upstream cap is
// 45s), so the client gets the proxy's honest error, not a bare abort.
const TRANSCRIBE_TIMEOUT_MS = 55_000;
// Mirrors the proxy cap (~1.1MB decoded): reject before base64-encoding
// and uploading a recording the proxy would 413 anyway (e.g. a high-
// bitrate mp4 from Safari at the 60s UI cap).
export const BOODY_AUDIO_MAX_BYTES = 1_100_000;

type FetchLike = typeof fetch;

/** Whisper on silence/noise hallucinates YouTube outros («شكراً لكم
 *  على المشاهدة», «اشتركوا في القناة») — that text must never enter
 *  ask() as if Abdo said it. Whole-transcript match only: a real
 *  command that merely contains «شكرا» passes untouched. */
export function isBoodySilenceHallucination(text: string): boolean {
  const t = String(text || '').toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '').replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[.!؟?،,؛:«»"']/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  // Team 4 (2026-12-22): more whole-transcript outros Whisper
  // emits on silence («شكرا على حسن استماعكم», «إلى اللقاء في
  // فيديو جديد», the «ترجمة نانسي قنقر» credit, Quran-intro
  // hallucination). Still whole-match only — a real command
  // containing any of these words passes untouched.
  return /^(شكرا (لكم |لك )?علي المشاهده|شكرا للمشاهده|شكرا علي المتابعه|شكرا (لكم )?علي حسن (استماعكم|المتابعه|المشاهده)|اشتركوا في القناه( وفعلوا زر الجرس)?|لا تنسوا الاشتراك( في القناه)?|فعلوا زر الجرس|الي اللقاء( في (فيديو|حلقه) (جديد|جديده|قادم|قادمه))?|نراكم في الحلقه القادمه|مع السلامه|ترجمه \S+ قنقر|اعوذ بالله من الشيطان الرجيم بسم الله الرحمن الرحيم|thank you for watching|thanks for watching|please subscribe|subscribe to (the|my) channel|music|موسيقي)$/.test(t)
    || /^(\[.*\]|\*.*\*)$/.test(t);
}

async function firebaseIdToken(): Promise<string> {
  try {
    const user: any = (auth as any)?.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      return String((await user.getIdToken()) || '');
    }
  } catch {
    // Not signed in: caller shows the honest error.
  }
  return '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** Transcribe one mic recording via the Vercel proxy. Throws
 *  GroqError (status 503 = secret not set yet, 429 = free quota). */
export async function transcribeBoodyAudio(
  blob: Blob,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number; idToken?: string; url?: string } = {}
): Promise<string> {
  if (!blob || blob.size < 1000) throw new GroqError(0, 'audio-too-short');
  if (blob.size > BOODY_AUDIO_MAX_BYTES) throw new GroqError(413, 'audio-too-large');
  const idToken = (opts.idToken ?? (await firebaseIdToken())).trim();
  if (!idToken) throw new GroqError(401, 'no-firebase-token');
  const fetchImpl = opts.fetchImpl ?? fetch;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), opts.timeoutMs ?? TRANSCRIBE_TIMEOUT_MS)
    : null;
  try {
    const res = await fetchImpl(opts.url ?? groqProxyUrl(undefined, GROQ_TRANSCRIBE_PATH), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        audioBase64: await blobToBase64(blob),
        mimeType: (blob.type || 'audio/webm').split(';')[0].trim().toLowerCase(),
      }),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) { cancelProxyBody(res); throw new GroqError(res.status, `transcribe-proxy-${res.status}`); }
    // A transcript of <=60s speech is a few KB; 64KB is generous.
    const data: any = await readBoundedProxyJson(res, 64 * 1024);
    const text = String(data?.text || '').trim();
    if (!text) throw new GroqError(res.status, 'transcribe-empty');
    if (isBoodySilenceHallucination(text)) throw new GroqError(0, 'transcribe-silence');
    return text;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Split a reply into speakable sentences (Arabic + Latin stops),
 *  dropping markdown/emoji noise the voice would read aloud. */
export function splitSpeechSentences(text: string): string[] {
  const clean = String(text || '')
    // Never read a URL/token aloud letter by letter (round-2).
    .replace(/https?:\/\/\S+/gi, ' الرابط ')
    .replace(/[*_`#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  // Decimal point (200.5) is not a sentence stop.
  const parts = clean.replace(/(\d)\.(\d)/g, '$1٫$2').match(/[^.!؟?…\n]+[.!؟?…]*/g) || [clean];
  // Device TTS cuts long utterances off mid-sentence (Chrome ~15s,
  // Android similar), so chunk any long sentence at word boundaries.
  const chunks: string[] = [];
  for (const part of parts) {
    let rest = part.trim();
    while (rest.length > 200) {
      const cut = rest.lastIndexOf(' ', 200);
      const at = cut > 40 ? cut : 200;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest.length > 1) chunks.push(rest);
  }
  return chunks.filter((p) => p.length > 1).slice(0, 24);
}

type SynthLike = {
  getVoices: () => Array<{ lang: string; name: string }>;
  speak: (u: any) => void;
  cancel: () => void;
};

/** Speak Boody's reply with the device voice. Returns false when the
 *  device has no speech synthesis (reply stays text-only). */
export function speakBoodyText(
  text: string,
  opts: { synth?: SynthLike | null; UtteranceCtor?: any } = {}
): boolean {
  const synth: SynthLike | null =
    opts.synth !== undefined
      ? opts.synth
      : typeof window !== 'undefined' && 'speechSynthesis' in window
        ? (window.speechSynthesis as any)
        : null;
  const UtteranceCtor =
    opts.UtteranceCtor ??
    (typeof window !== 'undefined' ? (window as any).SpeechSynthesisUtterance : undefined);
  if (!synth || !UtteranceCtor) return false;
  const sentences = splitSpeechSentences(text);
  if (!sentences.length) return false;
  try {
    synth.cancel();
    const voices = synth.getVoices() || [];
    const voice =
      voices.find((v) => /^ar[-_]EG/i.test(v.lang)) ||
      voices.find((v) => /^ar/i.test(v.lang)) ||
      null;
    for (const sentence of sentences) {
      const u = new UtteranceCtor(sentence);
      u.lang = 'ar-EG';
      if (voice) u.voice = voice;
      u.rate = 1.02;
      synth.speak(u);
    }
    return true;
  } catch {
    return false;
  }
}

export function stopBoodySpeech(): void {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // Nothing speaking.
  }
}
