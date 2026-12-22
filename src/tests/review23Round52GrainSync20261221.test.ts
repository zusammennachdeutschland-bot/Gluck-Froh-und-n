import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R52 Grain/Zoom/sync/OTA/storage — NEW beyond R51:
 * (1) composer labels Stundenziel:/Ziel:/Unterrichtsziel:/Schwerpunkt:
 *     kept as title text; عنوان الدرس:/الهدف: dropped whole title.
 * (2) homework labels واجب الحصة الجاية:/المطلوب للمرة الجاية:/
 *     Aufgabe für morgen: kept; 'الواجب: مفيش حاجة' tappable no-homework.
 * (3) evaluation رائع/رائعة/passable/fair/okay levels vanished;
 *     عملها/خلصها/abgegeben/eingereicht and vergessen/لم يعمله/معملهاش
 *     homework marks unmarked.
 * (4) redaction الباسورد:/رمز الدخول:/Zugangscode:/host key: leaked
 *     in Grain+Zoom (+Python parity).
 * (5) privacy spokenWords/dialogueLines/speechSegments/voiceText
 *     (transcript equivalents) survived sanitize; vocab words stays.
 * (6) token paste {x} braces (Grain+Zoom); Zoom Passwort:/Kennwort:/
 *     كلمة المرور: labels glued to credential.
 * (7) recording link youtube.com/clip/… unharvestable.
 * (8) OTA size '5 MB.'/'approx. 5 MB'/'5 MB approx'/'٥ ميجا'/
 *     '5 ميجابايت' read null.
 * (9) Zoom hour-only marked times ('7 PM'/'19 Uhr'/'٧ مساء'/
 *     '9 بالليل') fell back to 17:00, moving the lesson.
 * (10) mirror parity '- Part II'/'- Teil II'/'- Part 2 of 2'/
 *     '- 2. Teil' suffix polluted group/playlist core+runner+Python.
 *     '(Part 2)' stays terminal/nonstandard (unchanged).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round52GrainSync20261221.test.ts */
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

// (1) composer title labels
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureTitleOptions(['Stundenziel: Die Berufe lernen',
  'Ziel: Die Zahlen üben', 'Unterrichtsziel: Die Familie vorstellen',
  'Schwerpunkt: Die Schule beschreiben', 'عنوان الدرس: Das Wetter beschreiben',
  'الهدف: Die Berufe üben']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Familie vorstellen|Die Schule beschreiben|Das Wetter beschreiben|Die Berufe üben',
  'composer title labels R52');

// (2) composer homework labels + no-homework
eq(comp.parseLectureHomeworkOptions(['واجب الحصة الجاية: حل التمرين',
  'المطلوب للمرة الجاية: اقرأ النص', 'Aufgabe für morgen: اكتب الكلمات']).join('|'),
  'حل التمرين|اقرأ النص|اكتب الكلمات', 'composer homework labels R52');
eq(comp.parseLectureHomeworkOptions(['الواجب: مفيش حاجة']).length, 0,
  'composer no-homework مفيش حاجة dropped');

// (3) composer evaluation shapes
for (const [level, ar] of [['رائع', 'ممتاز'], ['رائعة', 'ممتاز'],
  ['passable', 'في تطور'], ['fair', 'في تطور'], ['okay', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['عملها', 'خلصها', 'abgegeben', 'eingereicht']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['vergessen', 'لم يعمله', 'معملهاش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}

// (4) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['الباسورد: ', 'رمز الدخول: ', 'Zugangscode: ', 'host key: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('zugangscode') && pySrc.includes('الباسورد'),
  'py zugangscode/Arabic sanitize pin');

// (5) transcript-equivalent privacy keys (vocab words is legit data)
const clean = grain.sanitizeEntityForGrainPrivacy({ spokenWords: 'T', dialogueLines: 'T',
  speechSegments: 'T', voiceText: 'T', words: ['der Hund'], keep: 1 });
for (const k of ['spokenWords', 'dialogueLines', 'speechSegments', 'voiceText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.words?.[0], 'der Hund', 'privacy vocab words kept');
eq(clean.keep, 1, 'privacy keep kept');

// (6) token brace/label paste
eq(grain.normalizeGrainPersonalTokenInput('{abc123}'), 'abc123', 'grain token braces');
eq(zoom.normalizeZoomCredentialInput('{abc123}'), 'abc123', 'zoom credential braces');
eq(zoom.normalizeZoomCredentialInput('Passwort: abc123'), 'abc123', 'zoom credential Passwort label');
eq(zoom.normalizeZoomCredentialInput('Kennwort: abc123'), 'abc123', 'zoom credential Kennwort label');
eq(zoom.normalizeZoomCredentialInput('كلمة المرور: abc123'), 'abc123', 'zoom credential Arabic password label');

// (7) recording link clip shape
const link: any = await import('../utils/recordingLinkUtils');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://www.youtube.com/clip/Ugkxyz123 هنا'),
  'https://www.youtube.com/clip/Ugkxyz123', 'youtube clip recording harvested');
eq(link.pickRecordingLinkFromMessageText('https://www.youtube.com/clip/Ugkxyz123?list=PL123'),
  undefined, 'youtube clip playlist still skipped');

// (8) OTA size shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('5 MB.'), 5000000, 'ota size trailing period');
eq(ota.otaManifestSizeBytes('approx. 5 MB'), 5000000, 'ota size approx prefix word');
eq(ota.otaManifestSizeBytes('5 MB approx'), 5000000, 'ota size approx suffix word');
eq(ota.otaManifestSizeBytes('٥ ميجا'), 5000000, 'ota size Arabic digits ميجا');
eq(ota.otaManifestSizeBytes('5 ميجابايت'), 5000000, 'ota size ميجابايت');

// (9) Zoom hour-only marked times
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('7 PM'), '19:00', 'zoom time 7 PM');
eq(zstd.normalize24HourTime('19 Uhr'), '19:00', 'zoom time 19 Uhr');
eq(zstd.normalize24HourTime('٧ مساء'), '19:00', 'zoom time Arabic 7 evening');
eq(zstd.normalize24HourTime('9 بالليل'), '21:00', 'zoom time 9 بالليل');
eq(zstd.normalize24HourTime('9 الصبح'), '09:00', 'zoom time 9 الصبح');
eq(zstd.normalize24HourTime('7'), '17:00', 'zoom bare small hour stays fallback');

// (10) mirror standardized-title parity
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['Friday - 19:00 - Gruppe A - Part II', 'Friday - 19:00 - Gruppe A - Teil II',
  'Friday - 19:00 - Gruppe A - Part 2 of 2', 'Friday - 19:00 - Gruppe A - 2. Teil']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner part suffix: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core part suffix: ${t}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false,
  'mirror (Part 2) stays terminal');
ok(pySrc.includes('I{1,3}') && pySrc.includes('of'), 'py mirror roman part suffix pin');

console.log(`review23Round52GrainSync20261221: ${n} checks passed`);
