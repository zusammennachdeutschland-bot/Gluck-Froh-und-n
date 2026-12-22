import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R91 Grain/Zoom/sync/OTA/storage — NEW beyond R90
 * (probe: What we explained in class today, explanation
 * exercise for home, absolutely captivating, شرحت واجبه,
 * كلمة سر منتدى الأونلاين, lecturerSegment/lecturerTurn,
 * qobuz share, 'Size of the newest app package',
 * الثامنة واثنان وخمسون مساء, Part➻2,
 * امتلأت تماماً مساحة الموبايل already pass as neighbours;
 * their kin below failed):
 * (1) title What we explained together today/
 *     اللي وضحناه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Explanation exercise for home variants labels
 *     kept (singular neighbour).
 * (3) خلاب/مفزع تماما/absolutely enthralling levels
 *     vanished (ساحر/مفجع تماما/absolutely captivating kin).
 * (4) شرح واجبه/شرحت الواجب/وضح واجبه unmarked (done);
 *     ما شرحش واجبه/لسه ما وضحتش الواجب unmarked (not done);
 *     شرحت واجبه neighbour passes.
 * (5) كلمة سر منصة/مجتمع الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر منتدى الأونلاين neighbour passes.
 * (6) professor/educator/scholar/academic/docent/preceptor/
 *     pedagogue Segment/Turn survived sync/backup privacy
 *     sanitize, counts kept (lecturer neighbour).
 * (7) كلمة سر منصة/مجتمع الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر منتدى الأونلاين: neighbour passes.
 * (8) spotify share/track + qobuz song/track/album recording
 *     links unharvestable; qobuz share/spotify episode
 *     neighbours pass, homepage skipped. Drive material-only.
 * (9) OTA 'Size of the newest app bundle:' + latest/current/
 *     most-recent/freshest app/application bundle, newest app
 *     archive/installer/software/program package null
 *     (newest app package neighbour).
 * (10) Zoom إثنان/اثنتين وخمسون, إحدى وخمسون, اثنتا عشرة/
 *     اثنا عشر/إحدى عشرة fell back (اثنان وخمسون neighbour).
 * (11) mirror dash-less 'Gruppe A Part➼2'/'Teil➼2' (U+27BC)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➻ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota امتلأت تماما مساحة الموبايل/الهاتف,
 *     مساحة الموبايل/الهاتف تماماً, وحدة التخزين permutations,
 *     مساحة الجوال/التليفون unrecognised
 *     (امتلأت تماماً مساحة الموبايل neighbour).
 * (13) tombstone mince-wanted/فرمات مطلوبة and
 *     defend-wanted status sync tombstones resurrected
 *     (dice-wanted/safeguard-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round91Grain20261221.test.ts */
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
for (const l of ['What we explained together today',
  'What we clarified together today',
  'What we clarified in class today',
  'What we elucidated together today',
  'What we elucidated in class today',
  'What we illustrated together today',
  'Was wir heute erklärt haben',
  'اللي وضحناه مع بعض النهاردة',
  'اللي وضحناها مع بعض النهاردة',
  'اللي شرحناه مع بعض النهاردة',
  'اللي شرحناها مع بعض النهاردة',
  'اللي فسرناه مع بعض النهاردة',
  'اللي بيناه مع بعض النهاردة',
  'اللي أوضحناه مع بعض النهاردة',
  'What we explained in class today']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Explanation exercises for home: اكتب الكلمات',
  'Explaining exercise for home: راجع الدرس',
  'Exercise for explaining at home: حل التمرين',
  'Home explanation exercise: ذاكر الكلمات',
  'Explanation homework for home: اكتب الجمل',
  'Explained exercise for home: راجع الكلمات',
  'Erklärungsübung zuhause: احفظ الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات',
  'composer homework labels R91');
eq(comp.parseLectureHomeworkOptions(['Explanation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label explanation neighbour');
for (const [level, ar] of [['خلاب', 'ممتاز'],
  ['خلابة', 'ممتاز'],
  ['خلاب تماما', 'ممتاز'],
  ['خلاب تماماً', 'ممتاز'],
  ['خلابة تماما', 'ممتاز'],
  ['مفزع تماما', 'يحتاج دعم'],
  ['مفزع تماماً', 'يحتاج دعم'],
  ['مفزعة تماما', 'يحتاج دعم'],
  ['مفزع', 'يحتاج دعم'],
  ['captivating', 'ممتاز'],
  ['absolutely enthralling', 'ممتاز'],
  ['absolutely ravishing', 'ممتاز'],
  ['absolutely alluring', 'ممتاز'],
  ['absolutely gripping', 'ممتاز'],
  ['absolutely fascinating', 'ممتاز'],
  ['absolutely terrifying', 'يحتاج دعم'],
  ['absolutely frightening', 'يحتاج دعم'],
  ['absolutely alarming', 'يحتاج دعم'],
  ['ساحر', 'ممتاز'],
  ['absolutely captivating', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرح واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes شرح واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرح واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes شرح واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرحت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes شرحت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'وضح واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes وضح واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'وضحت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes وضحت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'فسر واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes فسر واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما شرحش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما شرحش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما شرحتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما شرحتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما وضحتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما وضحتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما وضحتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما وضحتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما فسرتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما فسرتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرحت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour شرحت واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر منصة الأونلاين',
  'كلمة سر المنصة الأونلاين',
  'كلمة سر منصة أونلاين',
  'كلمة سر مجتمع الأونلاين',
  'كلمة سر المجتمع الأونلاين',
  'كلمة سر مجتمع أونلاين',
  'كلمة سر منتدى الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر منصة الأونلاين')
  && pySrc.includes('كلمة سر منتدى الأونلاين'),
  'py sanitize pin R91');
const clean = grain.sanitizeEntityForGrainPrivacy({ professorSegment: 'T',
  professorTurn: 'T', educatorSegment: 'T', educatorTurn: 'T',
  scholarSegment: 'T', scholarTurn: 'T',
  academicSegment: 'T', academicTurn: 'T',
  docentSegment: 'T', docentTurn: 'T',
  preceptorSegment: 'T', preceptorTurn: 'T',
  pedagogueSegment: 'T', pedagogueTurn: 'T',
  lecturerSegment: 'T', lecturerTurn: 'T',
  professorSegmentCount: 4, professorTurnCount: 5,
  lecturerSegmentCount: 6, lecturerTurnCount: 7, keep: 1 });
for (const k of ['professorSegment', 'professorTurn',
  'educatorSegment', 'educatorTurn',
  'scholarSegment', 'scholarTurn',
  'academicSegment', 'academicTurn',
  'docentSegment', 'docentTurn',
  'preceptorSegment', 'preceptorTurn',
  'pedagogueSegment', 'pedagogueTurn',
  'lecturerSegment', 'lecturerTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.professorSegmentCount, 4, 'privacy professorSegmentCount kept');
eq(clean.professorTurnCount, 5, 'privacy professorTurnCount kept');
eq(clean.lecturerSegmentCount, 6, 'privacy lecturerSegmentCount kept');
eq(clean.lecturerTurnCount, 7, 'privacy lecturerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر منصة الأونلاين: ',
  'كلمة سر المنصة الأونلاين: ',
  'كلمة سر منصة أونلاين: ',
  'كلمة سر مجتمع الأونلاين: ',
  'كلمة سر منتدى الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://spotify.com/share/abc',
  'https://open.spotify.com/share/abc',
  'https://open.spotify.com/track/123',
  'https://spotify.com/track/123',
  'https://qobuz.com/song/123',
  'https://qobuz.com/track/123',
  'https://qobuz.com/album/123',
  'https://qobuz.com/share/abc',
  'https://open.spotify.com/episode/123']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://spotify.com/', 'https://qobuz.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest app bundle: 5 MB',
  'Size of the latest app bundle: 5 MB',
  'Size of the current app bundle: 5 MB',
  'Size of the most recent app bundle: 5 MB',
  'Size of the freshest app bundle: 5 MB',
  'Size of the newest application bundle: 5 MB',
  'Size of the latest application bundle: 5 MB',
  'Size of the newest app archive: 5 MB',
  'Size of the newest app installer: 5 MB',
  'Size of the newest software package: 5 MB',
  'Size of the newest program package: 5 MB',
  'Size of the newest app package: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وإثنان وخمسون مساء'), '20:52', 'الثامنة وإثنان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتين وخمسون مساء'), '20:52', 'الثامنة واثنتين وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتين وخمسين مساء'), '20:52', 'الثامنة واثنتين وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة وإحدى وخمسون مساء'), '20:51', 'الثامنة وإحدى وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتا عشرة مساء'), '20:12', 'الثامنة واثنتا عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة واثنا عشر مساء'), '20:12', 'الثامنة واثنا عشر مساء');
eq(zstd.normalize24HourTime('الثامنة واثنا عشرة مساء'), '20:12', 'الثامنة واثنا عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة وإحدى عشرة مساء'), '20:11', 'الثامنة وإحدى عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة واثنان وخمسون مساء'), '20:52', 'الثامنة واثنان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا اثنتا عشرة مساء'), '19:48', 'الثامنة إلا اثنتا عشرة مساء');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➼2', 'Teil➼2', 'Part➻2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➼2', 'Teil➼2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➼')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R91');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماما مساحة الموبايل',
  'امتلأت تماما مساحة الهاتف',
  'امتلأت تماما وحدة التخزين',
  'امتلأت تماما مساحة وحدة التخزين',
  'امتلأت مساحة الموبايل تماماً',
  'امتلأت مساحة الموبايل تماما',
  'امتلأت مساحة الهاتف تماماً',
  'امتلأت وحدة التخزين تماماً',
  'امتلأت تماماً مساحة الجوال',
  'امتلأت تماماً مساحة التليفون',
  'امتلأت تماماً مساحة الموبايل']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['mince-wanted', 'minced-wanted', 'فرمات مطلوبة', 'فرمات مطلوب', 'فرمة مطلوبة', 'dice-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['defend-wanted', 'guard-wanted', 'ward-wanted', 'دفاع مطلوب', 'حماية مطلوبة', 'safeguard-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round91Grain20261221: ${n} checks passed`);
