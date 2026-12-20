import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transcribeBoodyAudio, splitSpeechSentences, speakBoodyText, BOODY_AUDIO_MAX_BYTES } from '../services/boodyVoice';
import { groqProxyUrl, GROQ_TRANSCRIBE_PATH } from '../services/groqService';

/**
 * Boody voice (Abdo 2026-12-20, "اعمل جروك دا"): Groq Whisper ears
 * through the same Vercel-secret, teacher-only proxy shape as the
 * Groq brain; device speech synthesis mouth (free, sentence-split).
 * Transcript flows through the same ask() pipeline — confirmation
 * card + Zod unchanged. Android mic needs RECORD_AUDIO (new APK).
 */
const read = (p: string) => readFileSync(p, 'utf8');
const svc = read('src/services/boodyVoice.ts');
assert.ok(!/gsk_[A-Za-z0-9]/.test(svc), 'no Groq key in voice client');
assert.ok(!svc.includes('api.groq.com'), 'voice client never calls Groq directly');
assert.equal(GROQ_TRANSCRIBE_PATH, '/api/boody/transcribe');

const server = read('src/api/expressApp.ts');
assert.ok(server.includes("app.post('/api/boody/transcribe'"), 'transcribe route exists');
assert.ok(server.includes("const BOODY_WHISPER_MODEL = 'whisper-large-v3-turbo'"), 'whisper model pinned server-side');
assert.ok(server.includes("form.append('language', 'ar')"), 'Arabic forced server-side');
assert.ok(server.includes("checkEarlyIpRateLimit('boody-transcribe', ip, 60)"), 'pre-parse IP limit');
assert.ok(server.includes('BOODY_AUDIO_MAX_BASE64_CHARS'), 'audio size cap');
assert.ok(!/gsk_[A-Za-z0-9]/.test(server), 'no Groq key in server code');

const view = read('src/components/AiAssistantView.tsx');
assert.ok(view.includes('transcribeBoodyAudio(blob)'), 'mic recording transcribed via proxy');
assert.ok(view.includes('await ask(text,true)'), 'transcript uses same ask pipeline');
assert.ok(view.includes('speakBoodyText(last.text)'), 'voice reply spoken');
assert.ok(view.includes('اتكلم مع بودي'), 'mic button labelled');
assert.ok(
  read('android/app/src/main/AndroidManifest.xml').includes('android.permission.RECORD_AUDIO'),
  'Android mic permission declared'
);
assert.ok(
  read('android/app/src/main/AndroidManifest.xml').includes('android.hardware.microphone" android:required="false"'),
  'microphone feature optional so mic-less devices still install'
);
assert.ok(server.includes('isTeacherUid(verification.payload.sub)'), 'transcribe strict teacher gate');

// URL resolution mirrors the brain proxy.
assert.equal(
  groqProxyUrl({ protocol: 'https:', hostname: 'gluck-froh-und-n-br5l.vercel.app' }, GROQ_TRANSCRIBE_PATH),
  '/api/boody/transcribe'
);
assert.equal(
  groqProxyUrl({ protocol: 'https:', hostname: 'localhost' }, GROQ_TRANSCRIBE_PATH),
  'https://gluck-froh-und-n-br5l.vercel.app/api/boody/transcribe'
);

// Transcribe: auth header + base64 audio + mime, text returned.
const blob = new Blob([new Uint8Array(2048).fill(7)], { type: 'audio/webm;codecs=opus' });
const okFetch = async (url: any, init: any) => {
  assert.equal(String(url), 'https://gluck-froh-und-n-br5l.vercel.app/api/boody/transcribe');
  assert.equal(init.headers.Authorization, 'Bearer test-id-token');
  const body = JSON.parse(init.body);
  assert.equal(body.mimeType, 'audio/webm');
  assert.ok(body.audioBase64.length > 1000, 'audio sent base64');
  return { ok: true, status: 200, json: async () => ({ text: 'انقل حصة كارما لبكرة', via: 'groq-whisper' }) } as any;
};
assert.equal(
  await transcribeBoodyAudio(blob, { idToken: 'test-id-token', fetchImpl: okFetch as any }),
  'انقل حصة كارما لبكرة'
);
// 503 (secret not set yet) surfaces honestly, never faked.
await assert.rejects(
  transcribeBoodyAudio(blob, {
    idToken: 't',
    fetchImpl: (async () => ({ ok: false, status: 503, json: async () => ({}) })) as any,
  }),
  (e: any) => e.status === 503
);
// No token / too-short audio rejected before any fetch.
await assert.rejects(transcribeBoodyAudio(blob, { idToken: '' }), (e: any) => e.status === 401);
await assert.rejects(
  transcribeBoodyAudio(new Blob(['x']), { idToken: 't' }),
  (e: any) => e.message === 'audio-too-short'
);
// Oversize audio rejected client-side before encoding/uploading.
let fetched = false;
await assert.rejects(
  transcribeBoodyAudio(new Blob([new Uint8Array(BOODY_AUDIO_MAX_BYTES + 1)]), {
    idToken: 't',
    fetchImpl: (async () => { fetched = true; throw new Error('must not fetch'); }) as any,
  }),
  (e: any) => e.status === 413 && e.message === 'audio-too-large'
);
assert.equal(fetched, false, 'oversize audio never uploaded');

// Mouth: sentence split (Arabic stops), markdown stripped, ar-EG voice.
assert.deepEqual(splitSpeechSentences('تمام يا بودي. نقلت الحصة لبكرة؟ أيوه!'), [
  'تمام يا بودي.',
  'نقلت الحصة لبكرة؟',
  'أيوه!',
]);
assert.deepEqual(splitSpeechSentences('**تمام** `خلاص`'), ['تمام خلاص']);
assert.deepEqual(splitSpeechSentences(''), []);
const spoken: any[] = [];
class FakeUtterance { lang = ''; voice: any = null; rate = 1; constructor(public text: string) {} }
const synth = {
  getVoices: () => [{ lang: 'en-US', name: 'EN' }, { lang: 'ar-EG', name: 'EG' }],
  speak: (u: any) => spoken.push(u),
  cancel: () => {},
};
assert.equal(speakBoodyText('تمام. خلاص؟', { synth: synth as any, UtteranceCtor: FakeUtterance }), true);
assert.equal(spoken.length, 2, 'one utterance per sentence');
assert.equal(spoken[0].lang, 'ar-EG');
assert.equal(spoken[0].voice.name, 'EG', 'Egyptian voice preferred');
assert.equal(speakBoodyText('تمام', { synth: null }), false, 'no synth -> text only, honest');

// Long sentences chunked so device TTS does not cut them off.
const longChunks = splitSpeechSentences('كلمة '.repeat(120).trim() + '.');
assert.ok(longChunks.length > 1 && longChunks.every((c) => c.length <= 201), 'long reply chunked for TTS');

console.log('boodyVoice20261220: ok');
