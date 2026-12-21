import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  generateGroqText, generateAssistantText, groqProxyUrl, readBoundedProxyJson,
} from '../services/groqService';
import { transcribeBoodyAudio } from '../services/boodyVoice';

/**
 * Team20 (2026-12-21) Boody voice / Groq proxy security + fallback:
 * token only ever goes to the known proxy origin, proxy replies are
 * read bounded, non-'stop' Groq finishes fall back to Gemini, and
 * mic/wake starts cannot leak or run behind a closed chat.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const ABS = 'https://gluck-froh-und-n-br5l.vercel.app/api/boody/groq';

// 1. Proxy URL: same-origin ONLY on the known host over https.
assert.equal(groqProxyUrl({ protocol: 'https:', hostname: 'gluck-froh-und-n-br5l.vercel.app' }), '/api/boody/groq');
assert.equal(groqProxyUrl({ protocol: 'https:', hostname: 'evil.example' }), ABS, 'foreign https origin never gets the token');
assert.equal(groqProxyUrl({ protocol: 'https:', hostname: 'gluck-preview-abc.vercel.app' }), ABS, 'preview deployment calls prod proxy, not itself');
assert.equal(groqProxyUrl({ protocol: 'http:', hostname: 'gluck-froh-und-n-br5l.vercel.app' }), ABS, 'plain http never carries the token');
assert.equal(groqProxyUrl({ protocol: 'http:', hostname: '192.168.1.5' }), ABS, 'LAN http origin never gets the token');
assert.equal(groqProxyUrl({ protocol: 'https:', hostname: 'GLUCK-FROH-UND-N-BR5L.VERCEL.APP' }), '/api/boody/groq', 'host match case-insensitive');

// 2. Bounded proxy JSON read.
const streamRes = (chunks: string[], declared?: string) => {
  let i = 0; let cancelled = false;
  return {
    headers: { get: (h: string) => (h === 'content-length' ? (declared ?? null) : null) },
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length
          ? { done: false, value: new TextEncoder().encode(chunks[i++]) }
          : { done: true, value: undefined }),
        cancel: async () => { cancelled = true; },
      }),
      cancel: async () => { cancelled = true; },
    },
    wasCancelled: () => cancelled,
  } as any;
};
assert.deepEqual(await readBoundedProxyJson(streamRes(['{"text":"تم', 'ام"}']), 1024), { text: 'تمام' });
{
  const big = streamRes(['x'.repeat(600), 'y'.repeat(600)]);
  assert.equal(await readBoundedProxyJson(big, 1024), null, 'streamed oversize rejected');
  assert.equal(big.wasCancelled(), true, 'oversize stream cancelled');
  const declared = streamRes(['{}'], '999999');
  assert.equal(await readBoundedProxyJson(declared, 1024), null, 'declared oversize rejected unread');
  assert.equal(declared.wasCancelled(), true);
  assert.equal(await readBoundedProxyJson(streamRes(['not json']), 1024), null, 'malformed -> null');
  assert.equal(
    await readBoundedProxyJson({ headers: { get: () => null }, text: async () => 'x'.repeat(2048) }, 1024),
    null, 'text() fallback bounded too');
}

// 3. Chat fetch hardening + fallback on an oversize/empty proxy reply.
{
  let seen: any = null;
  const okFetch = async (_url: any, init: any) => {
    seen = init;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ text: 'تمام' }) } as any;
  };
  assert.equal(await generateGroqText('سلام', { idToken: 't', fetchImpl: okFetch as any }), 'تمام');
  assert.equal(seen.credentials, 'omit', 'no cookies with the bearer token');
  assert.equal(seen.redirect, 'error', 'no redirect carries token+prompt');
  assert.equal(seen.cache, 'no-store');
  let cancelled = false;
  const quotaFetch = async () => ({
    ok: false, status: 429, headers: { get: () => null },
    body: { cancel: async () => { cancelled = true; } },
  }) as any;
  assert.deepEqual(
    await generateAssistantText('سلام', { idToken: 't', fetchImpl: quotaFetch as any, gemini: async () => 'gemini' }),
    { text: 'gemini', via: 'gemini' });
  assert.equal(cancelled, true, 'non-OK body released');
  const huge = async () => ({ ok: true, status: 200, ...streamRes(['{"text":"' + 'x'.repeat(300_000) + '"}']) }) as any;
  assert.deepEqual(
    await generateAssistantText('سلام', { idToken: 't', fetchImpl: huge as any, gemini: async () => 'gemini' }),
    { text: 'gemini', via: 'gemini' }, 'oversize proxy reply falls back to Gemini, never buffered whole');
}

// 4. Voice: mime normalized, fetch hardened, oversize transcript rejected.
{
  let seen: any = null;
  const blob = new Blob([new Uint8Array(2048).fill(7)], { type: ' Audio/WEBM ;codecs=opus' });
  const okFetch = async (_url: any, init: any) => {
    seen = init;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ text: 'سلام' }) } as any;
  };
  assert.equal(await transcribeBoodyAudio(blob, { idToken: 't', fetchImpl: okFetch as any }), 'سلام');
  assert.equal(JSON.parse(seen.body).mimeType, 'audio/webm', 'mime trimmed/lowercased for the proxy allowlist');
  assert.equal(seen.credentials, 'omit');
  assert.equal(seen.redirect, 'error');
  assert.equal(seen.cache, 'no-store');
  const huge = async () => ({ ok: true, status: 200, ...streamRes(['{"text":"' + 'x'.repeat(70_000) + '"}']) }) as any;
  await assert.rejects(
    transcribeBoodyAudio(blob, { idToken: 't', fetchImpl: huge as any }),
    (e: any) => e.message === 'transcribe-empty', 'oversize transcript rejected, not buffered');
}

// 5. Server: incomplete finishes, no-store, redirect + body release.
const server = read('src/api/expressApp.ts');
const boodyRoutes = server.slice(server.indexOf("app.post('/api/boody/groq'"), server.indexOf('function resolveServerAudienceMode'));
assert.ok(boodyRoutes.includes("error: 'groq-incomplete'"), 'content_filter/tool_calls finish -> 502 Gemini fallback');
assert.ok(boodyRoutes.includes("finishReason !== 'stop'"), 'only stop/absent finish accepted');
assert.equal((boodyRoutes.match(/Cache-Control', 'no-store'/g) || []).length, 2, 'both Boody routes no-store');
assert.equal((boodyRoutes.match(/redirect: 'error'/g) || []).length, 2, 'upstream key/audio never redirected');
assert.equal((boodyRoutes.match(/upstream\.body\?\.cancel\(\)/g) || []).length, 2, 'non-OK upstream bodies released');

// 6. View: mic/wake lifecycle guards + wake WAV fits the proxy cap.
const view = read('src/components/AiAssistantView.tsx');
assert.ok(view.includes('recGenRef') && view.includes('if(recGen!==recGenRef.current)'),
  'closing during mic start/transcription cancels the recording');
assert.ok(view.includes('rec.onerror='), 'recorder error cleans up instead of wedging');
assert.ok(view.includes('audioBitsPerSecond:32000'), '60s recording stays far under the proxy cap');
assert.ok(view.includes('wakeGenRef') && view.includes('wakeStartingRef'),
  'wake toggle/hide during mic prompt cancels the pending start');
assert.ok(view.includes('if(wakeRef.current!==w)return; // Team20'),
  'wake transcript discarded if stopped while transcribing');
assert.ok(view.includes('const outRate=16000'), 'wake WAV downsampled to Whisper rate (15s segment fits cap)');

console.log('team20BoodyVoiceGroq20261221: ok');
