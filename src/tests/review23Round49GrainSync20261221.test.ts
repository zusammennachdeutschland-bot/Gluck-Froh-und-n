import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R49 Grain/Zoom/sync/OTA/storage — NEW beyond R48:
 * (1) composer labels: Hausaufgabe:/الواجب -/الواجب المنزلي:/واجب:/HW:
 *     kept in homework options; العنوان:/شرح: dropped the whole German
 *     title, Grammatik:/Wiederholung: labels kept.
 * (2) composer evaluation: German/Arabic level spellings (sehr_gut,
 *     gut, schwach, weak, average, جيد جدا) read as no level; score
 *     '4 من 5'/'4 von 5' dropped; homework-done ja/nein/✓/✗/1/0 unmarked.
 * (3) redaction: Grain bearer:/clientSecret:/passwort:/كلمة السر: and
 *     Zoom zak:/host_key: leaked; Python host_key/passwort leaked.
 * (4) privacy: caption/subtitle/speech-to-text keys (transcript
 *     equivalents) survived sanitizeEntityForGrainPrivacy.
 * (5) token paste: 'Grain token: x' / 'مفتاح: x' / '<x>' kept label/
 *     brackets (Grain + Zoom credential).
 * (6) storage: emergency-backup/quarantine full-dataset keys, Grain
 *     card cache, premigration snapshot, pruned-lessons archive were
 *     mirror-eligible into full localStorage.
 * (7) Zoom URL: real /wc/join/<id> web-client shape and zoomgov.com
 *     host rejected as non-meeting links.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round49GrainSync20261221.test.ts */
const mem = new Map<string, string>();
const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' } };
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
let n = 0; const ok = (c: any, m: string) => { assert.ok(c, m); n++; };
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SECRET = 'ZZSECRETZZ9';

// (1) composer labels
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureHomeworkOptions(['Hausaufgabe: حل صفحة 5', 'الواجب - حل صفحة 6',
  'الواجب المنزلي: اقرأ النص', 'واجب: اكتب الكلمات', 'HW: حل التمرين']).join('|'),
  'حل صفحة 5|حل صفحة 6|اقرأ النص|اكتب الكلمات|حل التمرين', 'composer homework label variants');
eq(comp.parseLectureTitleOptions(['العنوان: Die Schule lernen', 'شرح: Das Wetter beschreiben',
  'Grammatik: Die Verben üben', 'Wiederholung: Die Berufe lernen', 'Die Familie vorstellen']).join('|'),
  'Die Schule lernen|Das Wetter beschreiben|Die Verben üben|Die Berufe lernen|Die Familie vorstellen',
  'composer title label variants');

// (2) composer evaluation shapes
for (const [level, ar] of [['sehr_gut', 'جيد جدًا'], ['gut', 'جيد'], ['schwach', 'يحتاج دعم'],
  ['weak', 'يحتاج دعم'], ['average', 'في تطور'], ['جيد جدا', 'جيد جدًا']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const s of ['4 من 5', '4 von 5', '٨ من ١٠']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: s }, null, null)
    ?.includes('المشاركة 8/10'), `composer score ${s}`);
}
for (const h of ['ja', '✓', '1', 1]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['nein', '✗', '0', 0, 'not_done']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}

// (3) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['bearer: ', 'clientSecret: ', 'passwort: ', 'كلمة السر: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
}
for (const tpl of ['zak: ', 'host_key: ', 'passwort: ']) {
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('host[_\\s-]?key') && pySrc.includes('passwort'), 'py host_key/passwort sanitize pin');

// (4) transcript-equivalent privacy keys
const clean = grain.sanitizeEntityForGrainPrivacy({ captionText: 'T', captions: 'T',
  caption_text: 'T', subtitleText: 'T', subtitles: 'T', speechText: 'T',
  speech_to_text: 'T', sttText: 'T', hasCaptions: true, captionStatus: 'ready', keep: 1 });
for (const k of ['captionText', 'captions', 'caption_text', 'subtitleText', 'subtitles',
  'speechText', 'speech_to_text', 'sttText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.hasCaptions, true, 'privacy hasCaptions kept');
eq(clean.captionStatus, 'ready', 'privacy captionStatus kept');
eq(clean.keep, 1, 'privacy keep kept');

// (5) token label paste
eq(grain.normalizeGrainPersonalTokenInput('Grain token: abc123'), 'abc123', 'grain token brand label');
eq(grain.normalizeGrainPersonalTokenInput('مفتاح: abc123'), 'abc123', 'grain token Arabic label');
eq(grain.normalizeGrainPersonalTokenInput('<abc123>'), 'abc123', 'grain token angle brackets');
eq(zoom.normalizeZoomCredentialInput('مفتاح: abc123'), 'abc123', 'zoom credential Arabic label');

// (6) storage heavy keys
const stor: any = await import('../services/storageService');
for (const k of ['dl_emergency_backup_1700000000000_dl_lessons', 'dl_migration_quarantine_dl_students',
  'glueck_grain_card_cache_v1', 'dl_backup_premigration_snapshot', 'gluck_pruned_lessons_archive']) {
  eq(stor.isHeavyStorageKey(k), true, `storage heavy: ${k}`);
}
eq(stor.isHeavyStorageKey('dl_emergency_backup_index'), false, 'storage emergency index stays light');

// (7) Zoom URL shapes
eq(grain.normalizeZoomMeetingUrl('https://zoom.us/wc/join/123456789')?.meetingId, '123456789',
  'zoom wc/join meeting id');
eq(grain.normalizeZoomMeetingUrl('https://zoomgov.com/j/123456789')?.meetingId, '123456789',
  'zoomgov meeting id');
eq(grain.normalizeZoomMeetingUrl('https://evilzoomgov.com/j/123456789'), null, 'lookalike zoomgov rejected');

console.log(`review23Round49GrainSync20261221: ${n} checks passed`);
