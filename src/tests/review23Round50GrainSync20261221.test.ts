import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R50 Grain/Zoom/sync/OTA/storage — NEW beyond R49:
 * (1) composer labels Inhalt:/Stoff:/Kapitel:/Einheit: kept, الدرس:/
 *     الموضوع: dropped whole title; homework Aufgabe:/Übung:/تمرين:/
 *     المطلوب: kept, 'لا يوجد تمرين' tappable homework.
 * (2) composer evaluation: ausgezeichnet/hervorragend/mangelhaft/
 *     ungenügend/مقبول/ضعيفة levels vanished; erledigt/gemacht/✅/✔️
 *     and nicht erledigt/nicht gemacht/❌ homework marks unmarked;
 *     decimal-comma score '4,5/5' dropped.
 * (3) redaction: Grain pwd:/passcode:/كلمة المرور:/رمز:/start_url:/
 *     join_url: and Zoom كلمة السر:/رمز:/bearer:/join_url: leaked;
 *     Python كلمة المرور/رمز/join_url/start_url leaked.
 * (4) privacy: utteranceText/dialogueText/spokenText/asrText/
 *     wordsText (transcript equivalents) survived sanitize.
 * (5) token paste: Grain PAT:/Personal token:/الرمز: and Zoom
 *     <x>/الرمز: kept label/brackets.
 * (6) recording links: zoomgov.com/rec/… and youtube-nocookie embed
 *     unharvestable; Zoom /j/123-456-789 grouped id rejected.
 * (7) storage: Zoom cleanup recovery snapshots + sync outgoing
 *     event queue mirror-eligible into full localStorage.
 * (8) OTA size units '5 MB'/'5,2 MB'/'5242880 B'/'5MiB' read null.
 * (9) mirror parity: hamza-less Arabic weekday (الاحد/الاربعاء/
 *     الجمعه), fullwidth time (JS; Python already), German-date
 *     suffix and '- Teil 2'/'(Teil 2)' suffix (group pollution /
 *     terminal ignore) across core+runner+Python.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round50GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Inhalt: Die Schule lernen', 'Stoff: Das Wetter beschreiben',
  'Kapitel: Die Berufe lernen', 'Einheit: Die Zahlen üben', 'الدرس: Die Familie vorstellen',
  'الموضوع: Die Stadt beschreiben']).join('|'),
  'Die Schule lernen|Das Wetter beschreiben|Die Berufe lernen|Die Zahlen üben|Die Familie vorstellen|Die Stadt beschreiben',
  'composer title label variants R50');
eq(comp.parseLectureHomeworkOptions(['Aufgabe: حل صفحة 5', 'Übung: حل التمرين',
  'تمرين: اكتب الكلمات', 'المطلوب: اقرأ النص', 'لا يوجد تمرين']).join('|'),
  'حل صفحة 5|حل التمرين|اكتب الكلمات|اقرأ النص', 'composer homework label/no-homework R50');

// (2) composer evaluation shapes
for (const [level, ar] of [['ausgezeichnet', 'ممتاز'], ['hervorragend', 'ممتاز'],
  ['mangelhaft', 'يحتاج دعم'], ['ungenügend', 'يحتاج دعم'], ['مقبول', 'في تطور'],
  ['ضعيفة', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['erledigt', 'gemacht', '✅', '✔️']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['nicht erledigt', 'nicht gemacht', '❌']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '4,5/5' }, null, null)
  ?.includes('المشاركة 9/10'), 'composer decimal-comma score');

// (3) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['pwd: ', 'passcode: ', 'كلمة المرور: ', 'رمز: ', 'start_url: ', 'join_url: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
}
for (const tpl of ['كلمة السر: ', 'رمز: ', 'bearer: ', 'join_url: ']) {
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة المرور') && pySrc.includes('join[_\\s-]?url'), 'py Arabic/join_url sanitize pin');

// (4) transcript-equivalent privacy keys
const clean = grain.sanitizeEntityForGrainPrivacy({ utteranceText: 'T', dialogueText: 'T',
  spokenText: 'T', asrText: 'T', wordsText: 'T', hasUtterances: true, keep: 1 });
for (const k of ['utteranceText', 'dialogueText', 'spokenText', 'asrText', 'wordsText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.keep, 1, 'privacy keep kept');

// (5) token label paste
eq(grain.normalizeGrainPersonalTokenInput('PAT: abc123'), 'abc123', 'grain token PAT label');
eq(grain.normalizeGrainPersonalTokenInput('Personal token: abc123'), 'abc123', 'grain token personal label');
eq(grain.normalizeGrainPersonalTokenInput('الرمز: abc123'), 'abc123', 'grain token Arabic code label');
eq(zoom.normalizeZoomCredentialInput('<abc123>'), 'abc123', 'zoom credential angle brackets');
eq(zoom.normalizeZoomCredentialInput('الرمز: abc123'), 'abc123', 'zoom credential Arabic code label');

// (6) recording links + grouped Zoom id
const link: any = await import('../utils/recordingLinkUtils');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://zoomgov.com/rec/share/abc123 هنا'),
  'https://zoomgov.com/rec/share/abc123', 'zoomgov recording harvested');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://www.youtube-nocookie.com/embed/abc123 هنا'),
  'https://www.youtube-nocookie.com/embed/abc123', 'youtube-nocookie embed harvested');
eq(link.pickRecordingLinkFromMessageText('https://evilzoomgov.com/rec/share/abc123'),
  undefined, 'lookalike zoomgov recording rejected');
eq(grain.normalizeZoomMeetingUrl('https://zoom.us/j/123-456-789')?.meetingId, '123456789',
  'zoom grouped meeting id dashes');
eq(grain.normalizeZoomMeetingUrl('https://zoom.us/j/123%20456%20789')?.meetingId, '123456789',
  'zoom grouped meeting id spaces');

// (7) storage heavy keys
const stor: any = await import('../services/storageService');
for (const k of ['glueck_zoom_cleanup_recovery_snapshots_v1', 'dl_sync_outgoing_events']) {
  eq(stor.isHeavyStorageKey(k), true, `storage heavy: ${k}`);
}
eq(stor.isHeavyStorageKey('dl_sync_history_v2'), false, 'storage capped sync history stays light');

// (8) OTA size units
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('5 MB'), 5000000, 'ota size MB');
eq(ota.otaManifestSizeBytes('5,2 MB'), 5200000, 'ota size decimal-comma MB');
eq(ota.otaManifestSizeBytes('5242880 B'), 5242880, 'ota size B suffix');
eq(ota.otaManifestSizeBytes('5MiB'), 5242880, 'ota size MiB');
eq(ota.otaManifestSizeBytes('5.2MB'), 5200000, 'ota size glued MB');

// (9) mirror standardized-title parity
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['الاحد - 19:00 - Gruppe A', 'الاربعاء - 19:00 - Gruppe A',
  'الجمعه - 19:00 - Gruppe A', 'Freitag - １９：００ - Gruppe A',
  'Friday - 19:00 - Gruppe A — 21.12.2026']) {
  eq(common.isStandardizedMirrorTitle(t), true, `mirror runner standardized: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core standardized: ${t}`);
}
for (const t of ['Friday - 19:00 - Gruppe A - Teil 2', 'Friday - 19:00 - Gruppe A (Teil 2)']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner Teil suffix: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core Teil suffix: ${t}`);
}
eq(common.parseStandardizedMirrorTitle('الاحد - 19:00 - Gruppe A')?.weekday, 'Sunday',
  'mirror hamza-less weekday canonical');
ok(pySrc.includes('الاحد') && pySrc.includes('Teil'), 'py mirror hamza-less/Teil pin');

console.log(`review23Round50GrainSync20261221: ${n} checks passed`);
