import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R88 Grain/Zoom/sync/OTA/storage — NEW beyond R87
 * (probe: moderatorSegment/moderatorTurn, shred-wanted,
 * hold-wanted, 'Size of the freshest application version',
 * حفظت واجبها already pass as neighbours; their kin
 * below are the genuinely failing ones):
 * (1) title What we memorized together today/
 *     اللي حفظناه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Memorize exercise for home variants labels
 *     kept (Drill exercise for home neighbour).
 * (3) فائق/مريع تماما/absolutely magnificent levels
 *     vanished (أسطوري/absolutely spectacular neighbours).
 * (4) لسه ما حفظتش واجبه unmarked (not done);
 *     حفظت واجبه/استظهرت واجبه marks unmarked
 *     (حفظت واجبها neighbour).
 * (5) كلمة سر ندوة الأونلاين (+الندوة/ندوة أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر اجتماع الأونلاين neighbour passes.
 * (6) announcer/commentator/chairperson/emcee/anchor
 *     Segment/Turn + facilitatorTurn survived sync/backup
 *     privacy sanitize, counts kept (moderator neighbour).
 * (7) كلمة سر ندوة الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر اجتماع الأونلاين: neighbour passes.
 * (8) boomplay/jiosaavn share (+song/track) recording
 *     links unharvestable; napster share neighbour passes,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the freshest application build/release/
 *     package:' + newest/most-recent/current application
 *     build null (freshest application version neighbour).
 * (10) Zoom الثامنة وخمس وخمسون مساء fell back
 *     (وخمسة وخمسون, وست وخمسون neighbours).
 * (11) mirror dash-less 'Gruppe A Part➹2'/'Teil➹2' (U+27B9)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➸ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota امتلأت مساحة القرص/الذاكرة/التخزين
 *     تماما unrecognised (امتلأت تماما مساحة القرص neighbour).
 * (13) tombstone تقطيع مطلوب/تمزيق مطلوب and
 *     retain-wanted/keep-wanted status sync tombstones
 *     resurrected (shred-wanted/hold-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round88Grain20261221.test.ts */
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
for (const l of ['What we memorized together today',
  'اللي حفظناه مع بعض النهاردة',
  'اللي حفظناها مع بعض النهاردة',
  'What we memorised together today',
  'What we committed to memory together today',
  'اللي استظهرناه مع بعض النهاردة',
  'What we drilled together today']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Memorize exercise for home: اكتب الكلمات',
  'Memorizing exercise for home: راجع الدرس',
  'Memorize exercises for home: حل التمرين',
  'Exercise for memorizing at home: ذاكر الكلمات',
  'Home memorize exercise: اكتب الجمل',
  'Übung zum Auswendiglernen zuhause: راجع الكلمات',
  'Memorisation exercise for home: احفظ الكلمات',
  'Memorization exercise for home: احفظ الجمل']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|احفظ الجمل',
  'composer homework labels R88');
eq(comp.parseLectureHomeworkOptions(['Drill exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label drill neighbour');
for (const [level, ar] of [['فائق', 'ممتاز'],
  ['فائقة', 'ممتاز'],
  ['فائق تماما', 'ممتاز'],
  ['فائق تماماً', 'ممتاز'],
  ['مريع تماما', 'يحتاج دعم'],
  ['مريع تماماً', 'يحتاج دعم'],
  ['مريعة تماما', 'يحتاج دعم'],
  ['مريع', 'يحتاج دعم'],
  ['absolutely magnificent', 'ممتاز'],
  ['أسطوري', 'ممتاز'],
  ['كارثي تماما', 'يحتاج دعم'],
  ['absolutely spectacular', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'استظهرت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes استظهرت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'استظهرت واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes استظهرت واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما حفظتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما حفظتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما حفظتش واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما حفظتش واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما استظهرتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما استظهرتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما استظهرتش واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما استظهرتش واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'حفظت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes حفظت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتمرنت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour اتمرنت على واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر ندوة الأونلاين',
  'كلمة سر الندوة الأونلاين',
  'كلمة سر ندوة أونلاين',
  'كلمة سر اجتماع الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر ندوة الأونلاين')
  && pySrc.includes('كلمة سر اجتماع الأونلاين'),
  'py sanitize pin R88');
const clean = grain.sanitizeEntityForGrainPrivacy({ announcerSegment: 'T',
  announcerTurn: 'T', commentatorSegment: 'T', commentatorTurn: 'T',
  chairpersonSegment: 'T', chairpersonTurn: 'T',
  emceeSegment: 'T', emceeTurn: 'T',
  anchorSegment: 'T', anchorTurn: 'T',
  facilitatorTurn: 'T',
  moderatorSegment: 'T', moderatorTurn: 'T',
  announcerSegmentCount: 4, announcerTurnCount: 5,
  moderatorSegmentCount: 6, moderatorTurnCount: 7, keep: 1 });
for (const k of ['announcerSegment', 'announcerTurn',
  'commentatorSegment', 'commentatorTurn',
  'chairpersonSegment', 'chairpersonTurn',
  'emceeSegment', 'emceeTurn',
  'anchorSegment', 'anchorTurn',
  'facilitatorTurn',
  'moderatorSegment', 'moderatorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.announcerSegmentCount, 4, 'privacy announcerSegmentCount kept');
eq(clean.announcerTurnCount, 5, 'privacy announcerTurnCount kept');
eq(clean.moderatorSegmentCount, 6, 'privacy moderatorSegmentCount kept');
eq(clean.moderatorTurnCount, 7, 'privacy moderatorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر ندوة الأونلاين: ',
  'كلمة سر الندوة الأونلاين: ',
  'كلمة سر ندوة أونلاين: ',
  'كلمة سر اجتماع الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://boomplay.com/share/abc',
  'https://jiosaavn.com/share/abc',
  'https://boomplay.com/song/123',
  'https://jiosaavn.com/song/123',
  'https://boomplay.com/track/123',
  'https://jiosaavn.com/track/123',
  'https://napster.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://boomplay.com/', 'https://jiosaavn.com/',
  'https://napster.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the freshest application build: 5 MB',
  'Size of the freshest application release: 5 MB',
  'Size of the freshest application package: 5 MB',
  'Size of the newest application build: 5 MB',
  'Size of the most recent application build: 5 MB',
  'Size of the current application build: 5 MB',
  'Size of the freshest application version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وخمس وخمسون مساء'), '20:55', 'الثامنة وخمس وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسة وخمسون مساء'), '20:55', 'الثامنة وخمسة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وست وخمسون مساء'), '20:56', 'الثامنة وست وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا خمس وخمسون مساء'), '19:05', 'الثامنة إلا خمس وخمسون مساء');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➹2', 'Teil➹2', 'Part➸2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➹2', 'Teil➹2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➹')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R88');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت مساحة القرص تماما',
  'امتلأت مساحة القرص تماماً',
  'امتلأت مساحة الذاكرة تماما',
  'امتلأت مساحة التخزين تماما',
  'امتلأت تماما مساحة القرص',
  'استنفدت مساحة القرص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['تقطيع مطلوب', 'تقطيع مطلوبة', 'تمزيق مطلوب', 'تمزيق مطلوبة', 'shred-wanted', 'فرم مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['retain-wanted', 'keep-wanted', 'hold-wanted', 'clutch-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round88Grain20261221: ${n} checks passed`);
