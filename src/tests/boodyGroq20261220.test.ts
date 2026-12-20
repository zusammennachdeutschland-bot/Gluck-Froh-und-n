import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateGroqText, generateAssistantText, groqProxyUrl, GROQ_PROXY_PATH, GROQ_MAX_PROMPT_CHARS } from '../services/groqService';

/**
 * Boody Groq brain (Abdo 2026-12-20): key ONLY as Vercel env secret
 * GROQ_API_KEY, reached through our authenticated teacher-only
 * /api/boody/groq proxy; never in code/repo (public), never on the
 * device. Groq first, free Gemini fallback on ANY failure (including
 * secret not set yet = 503), so pre-secret behaviour is unchanged.
 */
const read = (p: string) => readFileSync(p, 'utf8');
const svc = read('src/services/groqService.ts');
assert.ok(!/gsk_[A-Za-z0-9]/.test(svc), 'no Groq key in client code');
assert.ok(!svc.includes('api.groq.com'), 'client never calls Groq directly');
assert.ok(!svc.includes('gluck_groq_api_key'), 'no device-stored Groq key');
assert.equal(GROQ_PROXY_PATH, '/api/boody/groq');
assert.ok(!read('vercel.json').includes('api.groq.com'), 'CSP no longer allows direct Groq');
assert.ok(!read('vite.config.ts').includes('api.groq.com'), 'meta CSP no longer allows direct Groq either');
assert.ok(!read('vite.config.ts').includes('cdn.jsdelivr.net ') && !read('vercel.json').includes('cdn.jsdelivr.net '),
  'jsDelivr CSP opening narrowed to /npm/');

const server = read('src/api/expressApp.ts');
assert.ok(server.includes("app.post('/api/boody/groq'"), 'proxy route exists');
assert.ok(server.includes('process.env.GROQ_API_KEY'), 'key read from Vercel env only');
assert.ok(!/gsk_[A-Za-z0-9]/.test(server), 'no Groq key in server code');
assert.ok(server.includes("const BOODY_GROQ_MODEL = 'openai/gpt-oss-120b'"), 'model pinned server-side');
assert.ok(server.includes('isTeacherUid(verification.payload.sub)'), 'strict teacher-only gate (no local-dev leniency)');
assert.ok(server.includes('BOODY_GROQ_MAX_PROMPT_CHARS = 64_000'), 'prompt cap matches builder bound');
assert.equal(GROQ_MAX_PROMPT_CHARS, 64_000, 'client cap mirrors proxy cap');
assert.ok(server.includes("finish_reason === 'length'"), 'truncated Groq reply falls back to Gemini');
const groqRoute = server.slice(server.indexOf("app.post('/api/boody/groq'"), server.indexOf("app.post('/api/boody/transcribe'"));
assert.ok(groqRoute.indexOf("'groq-not-configured'") < groqRoute.indexOf('checkSlidingWindowLimit'),
  '503/validation do not burn rate-limit budget');
assert.ok(!/console\.(log|error)\([^)]*(prompt|audioBase64)/.test(server.slice(server.indexOf("app.post('/api/boody/groq'"), server.indexOf('function resolveServerAudienceMode'))),
  'prompt/audio never logged');
assert.ok(server.includes("'groq-not-configured'"), 'missing secret -> 503 fallback path');
assert.ok(server.includes("checkEarlyIpRateLimit('boody-groq', ip, 60)"), 'pre-parse IP limit');

const view = read('src/components/AiAssistantView.tsx');
assert.ok(view.includes('generateAssistantText(buildAssistantPrompt'), 'chat routed via Groq/Gemini router');
assert.ok(view.includes('عقل بودي التقيل'), 'Groq note in soul/memory panel');
assert.ok(!view.includes('getGroqKey') && !view.includes('setGroqKey'), 'no device-key UI left');

// URL resolution: same-origin on Vercel web, absolute from Capacitor.
assert.equal(groqProxyUrl({ protocol: 'https:', hostname: 'gluck-froh-und-n-br5l.vercel.app' }), '/api/boody/groq');
assert.equal(
  groqProxyUrl({ protocol: 'https:', hostname: 'localhost' }),
  'https://gluck-froh-und-n-br5l.vercel.app/api/boody/groq'
);
assert.equal(
  groqProxyUrl({ protocol: 'file:', hostname: '' }),
  'https://gluck-froh-und-n-br5l.vercel.app/api/boody/groq'
);

const okFetch = async (url: any, init: any) => {
  assert.equal(String(url), 'https://gluck-froh-und-n-br5l.vercel.app/api/boody/groq');
  assert.equal(init.headers.Authorization, 'Bearer test-id-token');
  assert.deepEqual(JSON.parse(init.body), { prompt: 'سلام' });
  return { ok: true, status: 200, json: async () => ({ text: 'تمام يا بودي', via: 'groq' }) } as any;
};
assert.equal(
  await generateGroqText('سلام', { idToken: 'test-id-token', fetchImpl: okFetch as any }),
  'تمام يا بودي'
);

// Router: Groq success wins; 429/503/no-token all fall back to Gemini.
const viaGroq = await generateAssistantText('سلام', { idToken: 'test-id-token', fetchImpl: okFetch as any, gemini: async () => 'gemini' });
assert.deepEqual(viaGroq, { text: 'تمام يا بودي', via: 'groq' });
const quotaFetch = async () => ({ ok: false, status: 429, json: async () => ({}) }) as any;
assert.deepEqual(
  await generateAssistantText('سلام', { idToken: 't', fetchImpl: quotaFetch as any, gemini: async () => 'gemini' }),
  { text: 'gemini', via: 'gemini' }
);
const notConfiguredFetch = async () => ({ ok: false, status: 503, json: async () => ({ error: 'groq-not-configured' }) }) as any;
assert.deepEqual(
  await generateAssistantText('سلام', { idToken: 't', fetchImpl: notConfiguredFetch as any, gemini: async () => 'gemini' }),
  { text: 'gemini', via: 'gemini' }
);
assert.deepEqual(
  await generateAssistantText('سلام', { idToken: '', gemini: async () => 'gemini' }),
  { text: 'gemini', via: 'gemini' }
);

// Over-cap prompt: straight to Gemini, no proxy round-trip.
let fetched = false;
assert.deepEqual(
  await generateAssistantText('x'.repeat(GROQ_MAX_PROMPT_CHARS + 1), {
    idToken: 't',
    fetchImpl: (async () => { fetched = true; throw new Error('must not fetch'); }) as any,
    gemini: async () => 'gemini',
  }),
  { text: 'gemini', via: 'gemini' }
);
assert.equal(fetched, false, 'over-cap prompt never reaches the proxy');

// Behavioural proxy checks: strict teacher gate in every runtime,
// Electron file:// Origin 'null' allowed on Boody routes only,
// foreign origins still rejected, missing secret -> 503.
{
  const crypto = await import('node:crypto');
  const http = await import('node:http');
  const expressApp = (await import('../api/expressApp')).default;
  const { setGooglePublicCertsCacheForTesting } = await import('../api/expressApp');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  setGooglePublicCertsCacheForTesting(
    { boody_kid: publicKey.export({ type: 'spki', format: 'pem' }).toString() },
    Date.now() + 3600_000
  );
  const jwtFor = (uid: string) => {
    const now = Math.floor(Date.now() / 1000);
    const head = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'boody_kid', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({
      aud: 'glueck-c8621', iss: 'https://securetoken.google.com/glueck-c8621',
      sub: uid, exp: now + 3600, iat: now, auth_time: now,
    })).toString('base64url');
    const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey, 'base64url');
    return `${head}.${body}.${sig}`;
  };
  const prevEnv = { ...process.env };
  delete process.env.MCP_TEACHER_UID;
  delete process.env.TEACHER_UID;
  delete process.env.GROQ_API_KEY;
  const srv = expressApp.listen(0);
  const port = (srv.address() as any).port;
  const post = (path: string, uid: string | null, body: any, origin?: string) =>
    new Promise<{ status: number; headers: any }>((resolve, reject) => {
      const data = JSON.stringify(body);
      const req = http.request(
        { host: '127.0.0.1', port, path, method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data),
            ...(uid ? { Authorization: `Bearer ${jwtFor(uid)}` } : {}),
            ...(origin ? { Origin: origin } : {}) } },
        (res) => { res.resume(); res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers })); }
      );
      req.on('error', reject);
      req.end(data);
    });
  try {
    const TEACHER = 'oGDnAuh9HMYRklNcfTmlGpkyT3r1';
    assert.equal((await post('/api/boody/groq', 'attacker_uid', { prompt: 'سلام' })).status, 403,
      'non-teacher rejected even with no teacher env set');
    assert.equal((await post('/api/boody/transcribe', 'attacker_uid', { audioBase64: 'AAAA', mimeType: 'audio/webm' })).status, 403,
      'transcribe non-teacher rejected');
    assert.equal((await post('/api/boody/groq', TEACHER, { prompt: 'سلام' })).status, 503,
      'teacher + missing secret -> 503 fallback');
    assert.equal((await post('/api/boody/groq', TEACHER, { prompt: 'x'.repeat(64_001) })).status, 413,
      'over-cap prompt -> 413');
    assert.equal((await post('/api/boody/groq', null, { prompt: 'سلام' })).status, 401, 'no token -> 401');
    const nullOrigin = await post('/api/boody/groq', TEACHER, { prompt: 'سلام' }, 'null');
    assert.equal(nullOrigin.status, 503, 'Electron file:// Origin null reaches Boody proxy');
    assert.equal(nullOrigin.headers['access-control-allow-origin'], 'null');
    assert.equal(nullOrigin.headers['access-control-allow-credentials'], undefined,
      'no credentials echoed for null origin');
    assert.equal((await post('/api/boody/groq', TEACHER, { prompt: 'سلام' }, 'https://evil.example')).status, 403,
      'foreign origin still rejected');
    assert.equal((await post('/api/teacher/assignments', TEACHER, {}, 'null')).status, 403,
      'null origin NOT allowed outside Boody routes');
    assert.equal((await post('/api/boody/transcribe', TEACHER,
      { audioBase64: 'AB=C'.repeat(400), mimeType: 'audio/webm' })).status, 400,
      'malformed base64 padding rejected');
  } finally {
    srv.close();
    process.env = prevEnv;
  }
}

console.log('boodyGroq20261220: ok');
