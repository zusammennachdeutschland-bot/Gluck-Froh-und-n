import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R51 Grain/Zoom/sync/OTA/storage — NEW beyond R50:
 * (1) composer labels Lernziel:/Unterrichtsinhalt: kept as title text,
 *     ملخص: dropped whole title; homework واجب منزلي: (no ال) and
 *     'Hausaufgabe für morgen:' kept as homework text.
 * (2) composer evaluation: vorbildlich/lobenswert/genügend/poor/
 *     متوسطة/حسن/جيدة/متميزة levels vanished; fertig/abgeschlossen/
 *     complete/حلها and unvollständig/fehlt/nicht fertig/❎/لم يحل/ناقص
 *     homework marks unmarked.
 * (3) redaction: Kennwort:/geheim:/signature:/سر:/مفتاح: leaked in
 *     Grain+Zoom (+Python parity).
 * (4) privacy: conversationText/whisperText/audioText/segmentText
 *     (transcript equivalents) survived sanitize.
 * (5) token paste: Grain [x]/(x), Zoom Token:/[x] kept label/brackets.
 * (6) recording links: dailymotion/dai.ly (mirror provider) unharvestable;
 *     youtube-nocookie embed with list= harvested as recording (playlist
 *     guard missed the nocookie host); Zoom /j/123.456.789 dot-grouped
 *     id rejected.
 * (7) storage: Grain group-learning records (Dexie-primary) + removed
 *     library ids mirror-eligible into full localStorage.
 * (8) OTA size '0.005 GB'/'5 MBs'/'~5 MB'/'5 megabytes' read null.
 * (9) mirror parity: '- Part 2'/'[Teil 2]'/'[Part 2]' suffix polluted
 *     group/playlist across core+runner+Python.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round51GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Lernziel: Die Berufe lernen',
  'Unterrichtsinhalt: Die Zahlen üben', 'ملخص: Die Familie vorstellen']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Familie vorstellen', 'composer title labels R51');
eq(comp.parseLectureHomeworkOptions(['واجب منزلي: حل التمرين',
  'Hausaufgabe für morgen: اكتب الكلمات']).join('|'),
  'حل التمرين|اكتب الكلمات', 'composer homework labels R51');

// (2) composer evaluation shapes
for (const [level, ar] of [['vorbildlich', 'ممتاز'], ['lobenswert', 'جيد'],
  ['genügend', 'في تطور'], ['poor', 'يحتاج دعم'], ['متوسطة', 'في تطور'],
  ['حسن', 'جيد'], ['جيدة', 'جيد'], ['متميزة', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['fertig', 'abgeschlossen', 'complete', 'حلها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['unvollständig', 'fehlt', 'nicht fertig', '❎', 'لم يحل', 'ناقص']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}

// (3) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Kennwort: ', 'geheim: ', 'signature: ', 'سر: ', 'مفتاح: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kennwort') && pySrc.includes('signature') && pySrc.includes('مفتاح'),
  'py kennwort/signature/Arabic sanitize pin');

// (4) transcript-equivalent privacy keys
const clean = grain.sanitizeEntityForGrainPrivacy({ conversationText: 'T', whisperText: 'T',
  audioText: 'T', segmentText: 'T', hasSegments: true, keep: 1 });
for (const k of ['conversationText', 'whisperText', 'audioText', 'segmentText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.keep, 1, 'privacy keep kept');

// (5) token label/bracket paste
eq(grain.normalizeGrainPersonalTokenInput('[abc123]'), 'abc123', 'grain token square brackets');
eq(grain.normalizeGrainPersonalTokenInput('(abc123)'), 'abc123', 'grain token parens');
eq(zoom.normalizeZoomCredentialInput('Token: abc123'), 'abc123', 'zoom credential Token label');
eq(zoom.normalizeZoomCredentialInput('[abc123]'), 'abc123', 'zoom credential square brackets');

// (6) recording links + dot-grouped Zoom id
const link: any = await import('../utils/recordingLinkUtils');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://www.dailymotion.com/video/x8abc12 هنا'),
  'https://www.dailymotion.com/video/x8abc12', 'dailymotion recording harvested');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://dai.ly/x8abc12 هنا'),
  'https://dai.ly/x8abc12', 'dai.ly recording harvested');
eq(link.pickRecordingLinkFromMessageText('https://evildailymotion.com/video/x8abc12'),
  undefined, 'lookalike dailymotion rejected');
eq(link.isPlaylistLinkUrl('https://www.youtube-nocookie.com/embed/abc123?list=PL123'),
  true, 'nocookie playlist guard');
eq(grain.normalizeZoomMeetingUrl('https://zoom.us/j/123.456.789')?.meetingId, '123456789',
  'zoom grouped meeting id dots');

// (7) storage heavy keys
const stor: any = await import('../services/storageService');
for (const k of ['glueck_grain_group_learning_records_v1', 'glueck_grain_removed_library_ids_v1']) {
  eq(stor.isHeavyStorageKey(k), true, `storage heavy: ${k}`);
}
eq(stor.isHeavyStorageKey('glueck_grain_device_id'), false, 'storage small grain id stays light');

// (8) OTA size units
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('0.005 GB'), 5000000, 'ota size decimal GB');
eq(ota.otaManifestSizeBytes('5 MBs'), 5000000, 'ota size MBs');
eq(ota.otaManifestSizeBytes('~5 MB'), 5000000, 'ota size approx prefix');
eq(ota.otaManifestSizeBytes('5 megabytes'), 5000000, 'ota size megabytes word');

// (9) mirror standardized-title parity
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['Friday - 19:00 - Gruppe A - Part 2', 'Friday - 19:00 - Gruppe A [Teil 2]',
  'Friday - 19:00 - Gruppe A [Part 2]', 'Friday - 19:00 - Gruppe A – Part 2']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner part suffix: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core part suffix: ${t}`);
}
ok(pySrc.includes('Part') && pySrc.includes('[Teil') || pySrc.includes('Teil|Part'),
  'py mirror Part/bracket suffix pin');

console.log(`review23Round51GrainSync20261221: ${n} checks passed`);
