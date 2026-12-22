import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R92 Grain/Zoom/sync/OTA/storage — NEW beyond R91
 * (probe: What we clarified together today, اللي بيناه مع بعض
 * النهاردة, clarification exercise home, آسر/مروع تماما,
 * absolutely enthralling, clarified homework verb,
 * كلمة سر تجمع الأونلاين, tutorSegment/tutorTurn, deezer,
 * apple music share, Size of the latest app bundle,
 * الثامنة وإحدى وخمسون مساء, Part➽2, امتلأت تماما مساحة
 * الجوال, grate-wanted/مبشور مطلوب/protect-wanted already
 * pass as neighbours; their kin below failed):
 * (1) title made-clear/expounded/explicated/demonstrated
 *     together/in class + اللي بيناها/أبناه/أوضحناها/فسرناها
 *     مع بعض + بيناه/وضحناه النهاردة في الحصة dropped/kept.
 * (2) homework Clarification exercise for home variants
 *     labels kept (Explanation neighbour).
 * (3) آسر/آسرة (+تماما), مروع bare, مروعة تماما,
 *     absolutely bewitching/riveting/hypnotic/engrossing/
 *     ghastly/hideous levels vanished.
 * (4) بين/بينت/أوضح/أوضحت/وضح الواجب/فسر الواجب unmarked
 *     (done); ما بينش/لسه ما بينتش/ما أوضحتش/لسه ما أوضحتش
 *     unmarked (not done); وضح واجبه neighbour passes.
 * (5) كلمة سر حلقة/ورشة/مجموعة/قاعة/فصل الأونلاين
 *     (+ال/أونلاين kin): leaked Grain+Zoom (+Python);
 *     كلمة سر تجمع الأونلاين neighbour passes.
 * (6) trainer/pupilSegment/learnerSegment/guide/counselor/
 *     counsellor/advisor/adviser/supervisor/chairman/keynote/
 *     interviewerTurn Segment/Turn survived sync/backup
 *     privacy sanitize, counts kept (tutor neighbour).
 * (7) كلمة سر حلقة/ورشة/مجموعة/قاعة/فصل الأونلاين:
 *     (Grain+Zoom) label glued; تجمع neighbour passes.
 * (8) deezer album/song/playlist/podcast + music.apple.com
 *     share/album/song/playlist recording links
 *     unharvestable; deezer share/track neighbours pass,
 *     homepages skipped. Drive material-only.
 * (9) OTA latest/current/most-recent/freshest/newest
 *     app/application archive/installer, software/program
 *     package, application/software/program bundle null
 *     (latest app bundle neighbour).
 * (10) Zoom bare واحد وخمسون after ordinal hour, اثنتا/اثنا
 *     وخمسون (+إلا) fell back (إحدى وخمسون neighbour).
 * (11) mirror dash-less 'Gruppe A Part➽2'/'Teil➽2' (U+27BD)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➼ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة التليفون/المحمول, مساحة
 *     الجوال/التليفون/المحمول/الجهاز تماما/تماماً permutations
 *     unrecognised (تماما مساحة الجوال neighbour).
 * (13) tombstone grate/grated-wanted, مبشور/مبشورة/بشر
 *     مطلوب(ة) and protected-wanted/وقاية/صون/حفظ/رعاية
 *     مطلوب(ة) status sync tombstones resurrected
 *     (shred-wanted/protect-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round92Grain20261221.test.ts */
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
for (const l of ['What we made clear together today',
  'What we made clear in class today',
  'What we expounded together today',
  'What we expounded in class today',
  'What we explicated together today',
  'What we explicated in class today',
  'What we demonstrated together today',
  'What we demonstrated in class today',
  'اللي بيناها مع بعض النهاردة',
  'اللي أبناه مع بعض النهاردة',
  'اللي أوضحناها مع بعض النهاردة',
  'اللي فسرناها مع بعض النهاردة',
  'اللي بيناه النهاردة في الحصة',
  'اللي بيناها النهاردة في الحصة',
  'اللي وضحناه النهاردة في الحصة',
  'اللي أوضحناه النهاردة في الحصة',
  'What we clarified together today',
  'اللي بيناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Clarification exercises for home: اكتب الكلمات',
  'Clarifying exercise for home: راجع الدرس',
  'Exercise for clarifying at home: حل التمرين',
  'Home clarification exercise: ذاكر الكلمات',
  'Clarification homework for home: اكتب الجمل',
  'Clarified exercise for home: راجع الكلمات',
  'Klärungsübung zuhause: احفظ الكلمات',
  'Clarification task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R92');
eq(comp.parseLectureHomeworkOptions(['Clarification assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label clarification assignment');
eq(comp.parseLectureHomeworkOptions(['Clarification exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label clarification');
eq(comp.parseLectureHomeworkOptions(['Explanation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label explanation neighbour');
for (const [level, ar] of [['آسر', 'ممتاز'],
  ['آسرة', 'ممتاز'],
  ['آسر تماما', 'ممتاز'],
  ['آسر تماماً', 'ممتاز'],
  ['آسرة تماما', 'ممتاز'],
  ['آسرة تماماً', 'ممتاز'],
  ['مروع', 'يحتاج دعم'],
  ['مروعة', 'يحتاج دعم'],
  ['مروعة تماما', 'يحتاج دعم'],
  ['مروعة تماماً', 'يحتاج دعم'],
  ['مروع تماما', 'يحتاج دعم'],
  ['absolutely bewitching', 'ممتاز'],
  ['absolutely riveting', 'ممتاز'],
  ['absolutely hypnotic', 'ممتاز'],
  ['absolutely engrossing', 'ممتاز'],
  ['absolutely ghastly', 'يحتاج دعم'],
  ['absolutely hideous', 'يحتاج دعم'],
  ['absolutely enthralling', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'بين واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes بين واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'بين واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes بين واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'بينت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes بينت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'أوضح واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes أوضح واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'أوضحت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes أوضحت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'وضح الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes وضح الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'فسر الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes فسر الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما بينش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما بينش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما بينتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما بينتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما أوضحتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما أوضحتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما أوضحتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما أوضحتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'وضح واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour وضح واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر حلقة الأونلاين',
  'كلمة سر الحلقة الأونلاين',
  'كلمة سر حلقة أونلاين',
  'كلمة سر ورشة الأونلاين',
  'كلمة سر الورشة الأونلاين',
  'كلمة سر ورشة أونلاين',
  'كلمة سر مجموعة الأونلاين',
  'كلمة سر المجموعة الأونلاين',
  'كلمة سر مجموعة أونلاين',
  'كلمة سر قاعة الأونلاين',
  'كلمة سر القاعة الأونلاين',
  'كلمة سر قاعة أونلاين',
  'كلمة سر فصل الأونلاين',
  'كلمة سر الفصل الأونلاين',
  'كلمة سر فصل أونلاين',
  'كلمة سر تجمع الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر حلقة الأونلاين')
  && pySrc.includes('كلمة سر تجمع الأونلاين'),
  'py sanitize pin R92');
const clean = grain.sanitizeEntityForGrainPrivacy({ trainerSegment: 'T',
  trainerTurn: 'T', pupilSegment: 'T', learnerSegment: 'T',
  guideSegment: 'T', guideTurn: 'T',
  counselorSegment: 'T', counselorTurn: 'T',
  counsellorSegment: 'T', counsellorTurn: 'T',
  advisorSegment: 'T', advisorTurn: 'T',
  adviserSegment: 'T', adviserTurn: 'T',
  supervisorSegment: 'T', supervisorTurn: 'T',
  chairmanSegment: 'T', chairmanTurn: 'T',
  keynoteSegment: 'T', keynoteTurn: 'T',
  interviewerTurn: 'T',
  tutorSegment: 'T', tutorTurn: 'T',
  trainerSegmentCount: 4, trainerTurnCount: 5,
  tutorSegmentCount: 6, tutorTurnCount: 7, keep: 1 });
for (const k of ['trainerSegment', 'trainerTurn',
  'pupilSegment', 'learnerSegment',
  'guideSegment', 'guideTurn',
  'counselorSegment', 'counselorTurn',
  'counsellorSegment', 'counsellorTurn',
  'advisorSegment', 'advisorTurn',
  'adviserSegment', 'adviserTurn',
  'supervisorSegment', 'supervisorTurn',
  'chairmanSegment', 'chairmanTurn',
  'keynoteSegment', 'keynoteTurn',
  'interviewerTurn',
  'tutorSegment', 'tutorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.trainerSegmentCount, 4, 'privacy trainerSegmentCount kept');
eq(clean.trainerTurnCount, 5, 'privacy trainerTurnCount kept');
eq(clean.tutorSegmentCount, 6, 'privacy tutorSegmentCount kept');
eq(clean.tutorTurnCount, 7, 'privacy tutorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر حلقة الأونلاين: ',
  'كلمة سر الحلقة الأونلاين: ',
  'كلمة سر حلقة أونلاين: ',
  'كلمة سر ورشة الأونلاين: ',
  'كلمة سر مجموعة الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ',
  'كلمة سر فصل الأونلاين: ',
  'كلمة سر تجمع الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://deezer.com/album/123',
  'https://deezer.com/song/123',
  'https://deezer.com/playlist/123',
  'https://deezer.com/podcast/123',
  'https://www.deezer.com/us/album/123',
  'https://music.apple.com/share/abc',
  'https://music.apple.com/us/album/x/123',
  'https://music.apple.com/us/song/x/123',
  'https://music.apple.com/us/playlist/x/pl.123',
  'https://deezer.com/share/abc',
  'https://deezer.com/track/123']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://deezer.com/', 'https://music.apple.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the latest app archive: 5 MB',
  'Size of the latest app installer: 5 MB',
  'Size of the latest application archive: 5 MB',
  'Size of the latest application installer: 5 MB',
  'Size of the latest software package: 5 MB',
  'Size of the latest program package: 5 MB',
  'Size of the latest application package: 5 MB',
  'Size of the current app archive: 5 MB',
  'Size of the most recent application archive: 5 MB',
  'Size of the freshest application package: 5 MB',
  'Size of the newest application archive: 5 MB',
  'Size of the newest software bundle: 5 MB',
  'Size of the latest app bundle: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة واحد وخمسون مساء'), '20:51', 'الثامنة واحد وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واحد وأربعون مساء'), '20:41', 'الثامنة واحد وأربعون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتا وخمسون مساء'), '20:52', 'الثامنة واثنتا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنا وخمسون مساء'), '20:52', 'الثامنة واثنا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتا وخمسون مساء'), '20:52', 'الثامنة اثنتا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اثنتا وخمسون مساء'), '19:08', 'الثامنة إلا اثنتا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وإحدى وخمسون مساء'), '20:51', 'الثامنة وإحدى وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➽2', 'Teil➽2', 'Part➼2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➽2', 'Teil➽2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➽')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R92');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماما مساحة التليفون',
  'امتلأت مساحة الجوال تماما',
  'امتلأت مساحة الجوال تماماً',
  'امتلأت مساحة التليفون تماما',
  'امتلأت مساحة التليفون تماماً',
  'امتلأت تماما مساحة المحمول',
  'امتلأت تماماً مساحة المحمول',
  'امتلأت مساحة المحمول تماما',
  'امتلأت مساحة المحمول تماماً',
  'امتلأت مساحة الجهاز تماما',
  'امتلأت مساحة الجهاز تماماً',
  'امتلأت تماما مساحة الجوال']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['grate-wanted', 'grated-wanted', 'مبشور مطلوب', 'مبشور مطلوبة', 'مبشورة مطلوبة', 'مبشورة مطلوب', 'بشر مطلوب', 'بشر مطلوبة', 'shred-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['protected-wanted', 'وقاية مطلوبة', 'وقاية مطلوب', 'صون مطلوب', 'صون مطلوبة', 'حفظ مطلوب', 'حفظ مطلوبة', 'رعاية مطلوبة', 'رعاية مطلوب', 'protect-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round92Grain20261221: ${n} checks passed`);
