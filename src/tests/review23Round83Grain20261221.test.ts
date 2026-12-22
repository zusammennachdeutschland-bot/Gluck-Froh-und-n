import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R83 Grain/Zoom/sync/OTA/storage — NEW beyond R82
 * (probe: كلمة سر الكورس الأونلاين, graderSegment, aiva,
 * Size of the newest release, تمان وخمسون فصحى مساء,
 * freeze-wanted already pass as neighbours; quota
 * مساحة القرص مليانة/القرص امتلأ تماما also already pass via
 * القرص مليان/القرص امتلأ substrings, so quota uses the
 * genuinely failing reversed امتلأت تماما forms):
 * (1) title What we taught in class today/
 *     اللي علمناه النهاردة في الحصة kept as text.
 * (2) homework Teaching exercise for home/
 *     Übung zum Unterricht zuhause labels kept.
 * (3) مذهل خالص/محبط خالص/completely brilliant levels vanished
 *     (عبقري خالص/totally outstanding neighbours).
 * (4) علمت واجبه marks unmarked;
 *     لسه ما علمتش واجبه unmarked (not done).
 * (5) كلمة سر درس الأونلاين: leaked Grain+Zoom (+Python);
 *     كلمة سر الكورس الأونلاين neighbour passes.
 * (6) markerSegment/markerTurn survived sync/backup privacy
 *     sanitize, counts kept (grader neighbour).
 * (7) كلمة سر درس الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر الكورس الأونلاين: neighbour passes.
 * (8) boomy/amper/jukedeck/ecrett share recording links
 *     unharvestable; aiva/soundraw neighbours pass,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the current app build:' null
 *     (newest release/current version neighbours).
 * (10) Zoom الثامنة إلا تسع وخمسون مساء fell back
 *     (تمان وخمسون فصحى/تسعة وخمسون neighbours pass).
 * (11) mirror dash-less 'Gruppe A Part➴2'/'Teil➴2' (U+27B4)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➳ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota امتلأت تماما مساحة القرص/
 *     امتلأت تماما مساحة الذاكرة unrecognised
 *     (مساحة القرص مليانة/القرص امتلأ تماما neighbours pass
 *     via substrings).
 * (13) tombstone vaporize-wanted/تبخير مطلوب and
 *     lock-wanted status sync tombstones resurrected
 *     (freeze-wanted neighbour passes).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round83Grain20261221.test.ts */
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
for (const l of ['What we taught in class today',
  'اللي علمناه النهاردة في الحصة',
  'What we explained in class today',
  'اللي شرحناه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Teaching exercise for home: اكتب الكلمات',
  'Übung zum Unterricht zuhause: راجع الدرس',
  'Explanation exercise for home: حل التمرين',
  'Übung zur Erklärung zuhause: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R83');
for (const [level, ar] of [['مذهل خالص', 'ممتاز'],
  ['محبط خالص', 'يحتاج دعم'],
  ['completely brilliant', 'ممتاز'],
  ['عبقري خالص', 'ممتاز'],
  ['فاشل خالص', 'يحتاج دعم'],
  ['totally outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'علمت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes علمت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما علمتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما علمتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرحت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour شرحت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما شرحتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما شرحتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر درس الأونلاين',
  'كلمة سر الكورس الأونلاين',
  'كلمة سر الدرس الأونلاين',
  'كلمة سر كورس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر درس الأونلاين')
  && pySrc.includes('كلمة سر الكورس الأونلاين'),
  'py sanitize pin R83');
const clean = grain.sanitizeEntityForGrainPrivacy({ markerSegment: 'T',
  markerTurn: 'T', graderSegment: 'T', graderTurn: 'T',
  markerSegmentCount: 4, markerTurnCount: 5, keep: 1 });
for (const k of ['markerSegment', 'markerTurn', 'graderSegment', 'graderTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.markerSegmentCount, 4, 'privacy markerSegmentCount kept');
eq(clean.markerTurnCount, 5, 'privacy markerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر درس الأونلاين: ',
  'كلمة سر الكورس الأونلاين: ',
  'كلمة سر الدرس الأونلاين: ',
  'كلمة سر كورس الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://boomy.com/share/abc',
  'https://ampermusic.com/share/abc',
  'https://amper.ai/share/abc',
  'https://jukedeck.com/share/abc',
  'https://ecrettmusic.com/share/abc',
  'https://ecrett.com/share/abc',
  'https://aiva.ai/share/abc',
  'https://soundraw.io/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://boomy.com/', 'https://ampermusic.com/',
  'https://jukedeck.com/', 'https://ecrettmusic.com/',
  'https://aiva.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the current app build: 5 MB',
  'Size of the newest release: 5 MB',
  'Size of the current version: 5 MB',
  'Size of the newest app build: 5 MB',
  'Size of the current build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا تسع وخمسون مساء'), '19:01', 'الثامنة إلا تسع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وخمسون مساء'), '19:01', 'الثامنة إلا تسعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا تمان وخمسون مساء'), '19:02', 'الثامنة إلا تمان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ثمان وخمسون مساء'), '19:02', 'الثامنة إلا ثمان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➴2', 'Teil➴2', 'Part➳2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➴2', 'Teil➴2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➴')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R83');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماما مساحة القرص',
  'امتلأت تماما مساحة الذاكرة',
  'مساحة القرص مليانة',
  'القرص امتلأ تماما',
  'امتلأت تماما مساحة التخزين']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['vaporize-wanted', 'تبخير مطلوب', 'annihilate-wanted', 'إبادة مطلوبة']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['lock-wanted', 'freeze-wanted', 'stop-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round83Grain20261221: ${n} checks passed`);
