import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  composeSpokenBriefing,
  briefingSpeakDecision,
  speakMorningBriefing,
  matchWakePhrase,
  normalizeWakeText,
  EnergyVad,
} from '../services/boodyWakeBriefing';

/**
 * Team 6 (2026-12-21): wake phrase «يا بودي» + spoken morning
 * briefing, licence-clean slice only. No wake-word library/model is
 * bundled (Porcupine = paid, openWakeWord/microWakeWord models =
 * non-commercial, sherpa KWS = no Arabic model) — see
 * ~/workspace/review/wake-word-briefing-20261221.md.
 */
const svc = readFileSync('src/services/boodyWakeBriefing.ts', 'utf8');
for (const banned of ['porcupine', 'openwakeword', 'microwakeword', 'sherpa', 'vosk', 'getUserMedia']) {
  assert.ok(!svc.toLowerCase().includes(banned) || svc.includes('Licence audit'),
    `no ${banned} dependency/mic access in wake-briefing module`);
}
assert.ok(!/from\s+['"](?!(\.|node:))/.test(svc), 'zero new npm dependencies');

// --- briefing composition: figures only from caller, nothing invented
const morning = new Date('2026-12-21T05:00:00Z'); // 07:00 Cairo (UTC+2)
const text = composeSpokenBriefing({
  now: morning,
  lines: ['عندك 3 حصة النهاردة', 'دفعة مستحقة بإجمالي 500 جنيه.'],
  nextPrayer: { labelAr: 'الظهر', minutesUntil: 95 },
  weather: { labelAr: 'صافي', temperature: 18.4, todayMax: 24, todayMin: 11 },
});
assert.ok(text.startsWith('صباح الخير'), 'morning greeting');
assert.ok(text.includes('الجو صافي والحرارة 18'), 'weather rounded');
assert.ok(text.includes('العظمى 24 والصغرى 11'), 'weather range');
assert.ok(text.includes('الصلاة الجاية الظهر بعد ساعة و35 دقيقة'), 'prayer countdown grammar');
assert.ok(text.includes('عندك 3 حصة النهاردة.'), 'line punctuated');
assert.ok(!text.includes('مفيش حاجة مستعجلة'), 'no empty-state when lines exist');

const empty = composeSpokenBriefing({ now: morning, lines: [] });
assert.ok(empty.includes('مفيش حاجة مستعجلة'), 'honest empty briefing');
const capped = composeSpokenBriefing({
  now: morning,
  lines: Array.from({ length: 20 }, (_, i) => `سطر ${i}`),
});
assert.ok(!capped.includes('سطر 6'), 'spoken lines capped at 6');
const badNums = composeSpokenBriefing({
  now: morning,
  lines: [],
  nextPrayer: { labelAr: 'العصر', minutesUntil: Number.NaN },
  weather: { labelAr: 'صافي', temperature: Number.POSITIVE_INFINITY },
});
assert.ok(!badNums.includes('العصر') && !badNums.includes('الجو'), 'NaN/Infinity never spoken');

// --- speak decision: 06:30–21:30 Cairo, once a day, manual overrides
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T03:00:00Z') }).reason, 'quiet-time',
  '05:00 Cairo is quiet');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T20:00:00Z') }).reason, 'quiet-time',
  '22:00 Cairo is quiet');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T04:30:00Z') }).speak, true,
  '06:30 Cairo exactly: allowed');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T04:29:00Z') }).speak, false,
  '06:29 Cairo: quiet');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T19:29:00Z') }).speak, true,
  '21:29 Cairo: allowed');
assert.equal(briefingSpeakDecision({ now: new Date('2026-12-21T19:30:00Z') }).speak, false,
  '21:30 Cairo exactly: quiet');
const auto = briefingSpeakDecision({ now: morning });
assert.equal(auto.speak, true);
assert.equal(briefingSpeakDecision({ now: morning, lastSpokenDay: auto.day }).reason, 'already-today');
assert.equal(
  briefingSpeakDecision({ now: new Date('2026-12-21T03:00:00Z'), manual: true }).speak,
  true,
  'manual tap speaks even in quiet time',
);
let spokenText = '';
const res = speakMorningBriefing({ now: morning, lines: ['عندك حصة'] }, (t) => { spokenText = t; return true; });
assert.equal(res.spoken, true);
assert.equal(spokenText, res.text);
const noVoice = speakMorningBriefing({ now: morning, lines: [] }, () => false);
assert.equal(noVoice.spoken, false, 'no device voice = not spoken, caller must not mark the day');

// --- wake phrase matching
assert.deepEqual(matchWakePhrase('يا بودي'), { matched: true, command: '' });
assert.deepEqual(matchWakePhrase('يابودي افتح الجدول'), { matched: true, command: 'افتح الجدول' });
assert.equal(matchWakePhrase('يا بودى، مين دفع؟').command, 'مين دفع؟', 'command from original text');
assert.equal(matchWakePhrase('يا بودي افتح مجموعة فاطمة الزهراء').command, 'افتح مجموعة فاطمة الزهراء',
  'ة/همزات preserved for name matching');
assert.equal(matchWakePhrase('يَا بُودِي').matched, true, 'diacritics stripped');
assert.equal(matchWakePhrase('بودي').matched, true, 'bare name alone wakes');
assert.equal(matchWakePhrase('بودي قال كده امبارح').matched, false, 'talking about Boody does not wake');
assert.equal(matchWakePhrase('قول لبودي ييجي').matched, false, 'mid-sentence does not wake');
assert.equal(matchWakePhrase('يا أحمد افتح').matched, false);
assert.equal(matchWakePhrase('').matched, false);
assert.equal(normalizeWakeText('إزيك يا بودي!'), 'ازيك يا بودي');

// --- energy VAD gate
const loud = new Float32Array(160).fill(0.2);
const quiet = new Float32Array(160).fill(0.0005);
const vad = new EnergyVad();
assert.deepEqual(vad.push(quiet, 0), [], 'silence: no event');
assert.deepEqual(vad.push(loud, 100), [], 'one loud frame = click, not speech');
vad.push(loud, 130);
assert.equal(vad.push(loud, 160)[0]?.type, 'speech-start', '3 voiced frames open a segment');
assert.deepEqual(vad.push(loud, 400), [], 'still speaking');
assert.deepEqual(vad.push(quiet, 800), [], 'hangover not reached');
const end = vad.push(quiet, 1200);
assert.equal(end[0]?.type, 'speech-end');
assert.equal((end[0] as any).durationMs, 300, 'segment = voiced span only (100..400)');

const blip = new EnergyVad();
blip.push(loud, 0); blip.push(loud, 30); blip.push(loud, 60);
assert.deepEqual(blip.push(quiet, 800), [], 'sub-250ms blip dropped, nothing to upload');

const cappedVad = new EnergyVad({ maxSpeechMs: 1000 });
cappedVad.push(loud, 0); cappedVad.push(loud, 30); cappedVad.push(loud, 60);
const capEnd = cappedVad.push(loud, 1500);
assert.equal(capEnd[0]?.type, 'speech-end', 'hard cap closes a forgotten open mic');
assert.equal(cappedVad.isSpeaking, false);

// Constant loud ambient (fan/TV): first segment runs to the cap, then
// the floor rises above it and it must NOT re-trigger.
const noisy = new EnergyVad({ maxSpeechMs: 1000 });
const fan = new Float32Array(160).fill(0.05);
for (let t = 0; t <= 1100; t += 50) noisy.push(fan, t);
assert.equal(noisy.isSpeaking, false, 'cap closed the fan segment');
for (let t = 1200; t <= 3000; t += 50) noisy.push(fan, t);
assert.equal(noisy.isSpeaking, false, 'constant noise does not re-trigger after floor adaptation');

console.log('boodyWakeBriefing20261221: all assertions passed');
