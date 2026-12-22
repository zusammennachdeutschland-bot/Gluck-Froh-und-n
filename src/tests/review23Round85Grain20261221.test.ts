import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R85 Grain/Zoom/sync/OTA/storage — NEW beyond R84
 * (probe: كلمة سر محاضرة الأونلاين, scorerSegment, bandlab,
 * Size of the latest app version, وتسعة وخمسون,
 * انتهت تماما مساحة الذاكرة already pass as neighbours;
 * Size of the current app version is the genuinely failing
 * OTA label, soundcloud share already passes):
 * (1) title What we worked on together today/
 *     اللي اشتغلنا عليه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Work exercise for home/
 *     Übung zur Arbeit zuhause labels kept.
 * (3) عبقري تماما/فاشل تماما/absolutely exceptional levels
 *     vanished (رائع خالص/totally brilliant neighbours).
 * (4) اشتغلت على واجبه marks unmarked;
 *     لسه ما اشتغلتش على واجبه unmarked (not done).
 * (5) كلمة سر جلسة الأونلاين (+الجلسة/جلسة أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر محاضرة الأونلاين neighbour passes.
 * (6) raterSegment/raterTurn survived sync/backup privacy
 *     sanitize, counts kept (scorer neighbour).
 * (7) كلمة سر جلسة الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر محاضرة الأونلاين: neighbour passes.
 * (8) audius/beatstars/airbit share recording links
 *     unharvestable; soundcloud/bandlab neighbours pass,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the current app version:' null
 *     (latest app version/latest app build neighbours).
 * (10) Zoom الثامنة وتمان وخمسون مساء fell back
 *     (وتسعة/وتسع وخمسون, إلا تمان وخمسون neighbours pass).
 * (11) mirror dash-less 'Gruppe A Part➶2'/'Teil➶2' (U+27B6)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➵ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota خلصت تماما مساحة القرص/الذاكرة/التخزين
 *     unrecognised (انتهت تماما مساحة الذاكرة neighbour).
 * (13) tombstone disintegrate-wanted/تفكيك مطلوب and
 *     clamp-wanted status sync tombstones resurrected
 *     (atomize-wanted/seal-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round85Grain20261221.test.ts */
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
for (const l of ['What we worked on together today',
  'اللي اشتغلنا عليه مع بعض النهاردة',
  'What we covered together today',
  'اللي غطيناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Work exercise for home: اكتب الكلمات',
  'Übung zur Arbeit zuhause: راجع الدرس',
  'Coverage exercise for home: حل التمرين',
  'Übung zur Abdeckung zuhause: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R85');
for (const [level, ar] of [['عبقري تماما', 'ممتاز'],
  ['عبقري تماماً', 'ممتاز'],
  ['فاشل تماما', 'يحتاج دعم'],
  ['فاشل تماماً', 'يحتاج دعم'],
  ['absolutely exceptional', 'ممتاز'],
  ['رائع خالص', 'ممتاز'],
  ['سيئ خالص', 'يحتاج دعم'],
  ['totally brilliant', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اشتغلت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes اشتغلت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اشتغلتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما اشتغلتش على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'غطيت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour غطيت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما غطيتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما غطيتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر جلسة الأونلاين',
  'كلمة سر الجلسة الأونلاين',
  'كلمة سر جلسة أونلاين',
  'كلمة سر محاضرة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر جلسة الأونلاين')
  && pySrc.includes('كلمة سر محاضرة الأونلاين'),
  'py sanitize pin R85');
const clean = grain.sanitizeEntityForGrainPrivacy({ raterSegment: 'T',
  raterTurn: 'T', scorerSegment: 'T', scorerTurn: 'T',
  raterSegmentCount: 4, raterTurnCount: 5, keep: 1 });
for (const k of ['raterSegment', 'raterTurn', 'scorerSegment', 'scorerTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.raterSegmentCount, 4, 'privacy raterSegmentCount kept');
eq(clean.raterTurnCount, 5, 'privacy raterTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر جلسة الأونلاين: ',
  'كلمة سر الجلسة الأونلاين: ',
  'كلمة سر جلسة أونلاين: ',
  'كلمة سر محاضرة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://soundcloud.com/share/abc',
  'https://audius.co/share/abc',
  'https://beatstars.com/share/abc',
  'https://airbit.com/share/abc',
  'https://bandlab.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://soundcloud.com/', 'https://audius.co/',
  'https://beatstars.com/', 'https://airbit.com/',
  'https://bandlab.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the current app version: 5 MB',
  'Size of the latest app version: 5 MB',
  'Size of the latest app build: 5 MB',
  'Size of the newest app version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وتمان وخمسون مساء'), '20:58', 'الثامنة وتمان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثمان وخمسون مساء'), '20:58', 'الثامنة وثمان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وتسعة وخمسون مساء'), '20:59', 'الثامنة وتسعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وتسع وخمسون مساء'), '20:59', 'الثامنة وتسع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا تمان وخمسون مساء'), '19:02', 'الثامنة إلا تمان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➶2', 'Teil➶2', 'Part➵2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➶2', 'Teil➶2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➶')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R85');
const storage: any = await import('../services/storageService');
for (const m of ['خلصت تماما مساحة القرص',
  'خلصت تماما مساحة الذاكرة',
  'خلصت تماما مساحة التخزين',
  'انتهت تماما مساحة الذاكرة',
  'امتلأت تماما مساحة التخزين']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['disintegrate-wanted', 'تفكيك مطلوب', 'تفكيك مطلوبة', 'atomize-wanted', 'تفتيت مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['clamp-wanted', 'seal-wanted', 'lock-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round85Grain20261221: ${n} checks passed`);
