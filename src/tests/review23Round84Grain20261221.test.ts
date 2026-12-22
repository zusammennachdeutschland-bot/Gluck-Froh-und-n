import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R84 Grain/Zoom/sync/OTA/storage — NEW beyond R83
 * (probe: كلمة سر كورس الأونلاين, markerSegment, boomy,
 * Size of the newest app build, إلا تسع/تسعة وخمسون فصحى,
 * امتلأت تماما مساحة التخزين already pass as neighbours;
 * إلا ستين = 60 minutes is invalid as a minute count, so the
 * Zoom case is the genuinely failing و-form وتسع وخمسون فصحى
 * with إلا تسعة وخمسون as neighbour):
 * (1) title What we covered together today/
 *     اللي غطيناه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Coverage exercise for home/
 *     Übung zur Abdeckung zuhause labels kept.
 * (3) رائع خالص/سيئ خالص/totally brilliant levels vanished
 *     (مذهل خالص/completely brilliant neighbours).
 * (4) غطيت واجبه marks unmarked;
 *     لسه ما غطيتش واجبه unmarked (not done).
 * (5) كلمة سر محاضرة الأونلاين (+المحاضرة/محاضرة أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر كورس الأونلاين neighbour passes.
 * (6) scorerSegment/scorerTurn survived sync/backup privacy
 *     sanitize, counts kept (marker neighbour).
 * (7) كلمة سر محاضرة الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر كورس الأونلاين: neighbour passes.
 * (8) bandlab/splice/landr/hooktheory share recording links
 *     unharvestable; boomy neighbour passes,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the latest app build:' null
 *     (newest app build/latest build neighbours).
 * (10) Zoom الثامنة وتسع وخمسون مساء fell back
 *     (إلا تسع/تسعة وخمسون, وتسعة وخمسون neighbours pass).
 * (11) mirror dash-less 'Gruppe A Part➵2'/'Teil➵2' (U+27B5)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➴ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota انتهت تماما مساحة القرص/الذاكرة/التخزين
 *     unrecognised (امتلأت تماما مساحة التخزين neighbour).
 * (13) tombstone atomize-wanted/تفتيت مطلوب and
 *     seal-wanted status sync tombstones resurrected
 *     (vaporize-wanted/lock-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round84Grain20261221.test.ts */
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
const comp: any = await import('../services/grainSummaryComposer');
const pad = ['Die Zahlen üben', 'Die Farben lernen'];
for (const l of ['What we covered together today',
  'اللي غطيناه مع بعض النهاردة',
  'What we taught in class today',
  'اللي علمناه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Coverage exercise for home: اكتب الكلمات',
  'Übung zur Abdeckung zuhause: راجع الدرس',
  'Teaching exercise for home: حل التمرين',
  'Übung zum Unterricht zuhause: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R84');
for (const [level, ar] of [['رائع خالص', 'ممتاز'],
  ['سيئ خالص', 'يحتاج دعم'],
  ['totally brilliant', 'ممتاز'],
  ['مذهل خالص', 'ممتاز'],
  ['محبط خالص', 'يحتاج دعم'],
  ['completely brilliant', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'غطيت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes غطيت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما غطيتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما غطيتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'علمت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour علمت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما علمتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما علمتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر محاضرة الأونلاين',
  'كلمة سر المحاضرة الأونلاين',
  'كلمة سر محاضرة أونلاين',
  'كلمة سر كورس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر محاضرة الأونلاين')
  && pySrc.includes('كلمة سر كورس الأونلاين'),
  'py sanitize pin R84');
const clean = grain.sanitizeEntityForGrainPrivacy({ scorerSegment: 'T',
  scorerTurn: 'T', markerSegment: 'T', markerTurn: 'T',
  scorerSegmentCount: 4, scorerTurnCount: 5, keep: 1 });
for (const k of ['scorerSegment', 'scorerTurn', 'markerSegment', 'markerTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.scorerSegmentCount, 4, 'privacy scorerSegmentCount kept');
eq(clean.scorerTurnCount, 5, 'privacy scorerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر محاضرة الأونلاين: ',
  'كلمة سر المحاضرة الأونلاين: ',
  'كلمة سر محاضرة أونلاين: ',
  'كلمة سر كورس الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://bandlab.com/share/abc',
  'https://splice.com/share/abc',
  'https://landr.com/share/abc',
  'https://hooktheory.com/share/abc',
  'https://boomy.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://bandlab.com/', 'https://splice.com/',
  'https://landr.com/', 'https://hooktheory.com/',
  'https://boomy.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the latest app build: 5 MB',
  'Size of the newest app build: 5 MB',
  'Size of the latest build: 5 MB',
  'Size of the current app build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وتسع وخمسون مساء'), '20:59', 'الثامنة وتسع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وخمسون مساء'), '19:01', 'الثامنة إلا تسعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا تسع وخمسون مساء'), '19:01', 'الثامنة إلا تسع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وتسعة وخمسون مساء'), '20:59', 'الثامنة وتسعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➵2', 'Teil➵2', 'Part➴2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➵2', 'Teil➵2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➵')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R84');
const storage: any = await import('../services/storageService');
for (const m of ['انتهت تماما مساحة القرص',
  'انتهت تماما مساحة الذاكرة',
  'انتهت تماما مساحة التخزين',
  'امتلأت تماما مساحة التخزين',
  'امتلأت تماما مساحة القرص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['atomize-wanted', 'تفتيت مطلوب', 'تفتيت مطلوبة', 'vaporize-wanted', 'تبخير مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['seal-wanted', 'lock-wanted', 'freeze-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round84Grain20261221: ${n} checks passed`);
