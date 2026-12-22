import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R75 Grain/Zoom/sync/OTA/storage — NEW beyond R74:
 * (1) title Topics covered in today's lesson/Lesson content for
 *     today/Unterrichtsthema von heute/Stoff der heutigen
 *     Schulstunde/Lektionsthema von heute/Klassenstoff von heute
 *     kept as text; اللي شرحته النهاردة في الحصة:/اللي أخدناه
 *     في الحصة:/اللي شرحناه النهاردة في الدرس:/محتوى الحصة
 *     بتاعة النهاردة: dropped whole title.
 * (2) homework Task for home study:/Home practice task:/Task for
 *     studying at home:/Practice assignment for home:/Study task
 *     for home:/Übungsarbeit für zuhause: labels kept.
 * (3) عبقري أوي/فاشل أوي/متدني أوي/extraordinarily brilliant/
 *     phenomenally excellent/catastrophically poor/supremely
 *     outstanding levels vanished.
 * (4) درست واجبه/أتمت واجبه/أكملت واجبه/الواجب اتذاكر تماما/
 *     الواجب اتراجع تماما/الواجب اتدرس تماما marks unmarked;
 *     لسه ما درستش واجبه/ما أتمتش واجبه/لسه واجبه ما اتذاكرش/
 *     ما أكملتش واجبه/لسه واجبه ما اتراجعش unmarked.
 * (5) Kennwort/Passwort für den Onlinekurs:/Kennwort/Passwort
 *     für den Videounterricht:/Kennwort/Passwort für die
 *     Videostunde:/كلمة سر الكورس الأونلاين:/رمز/كود دخول
 *     الكورس الأونلاين:/كلمة مرور الكورس الأونلاين: leaked
 *     Grain+Zoom (+Python).
 * (6) coachSegment/mentorTurn/facilitatorSegment/chairTurn/
 *     secretarySegment/observerTurn/interviewerSegment/
 *     intervieweeTurn survived sync/backup privacy sanitize,
 *     while coachSegmentCount/mentorTurnCount/
 *     facilitatorSegmentCount/chairTurnCount metadata kept.
 * (7) Onlinekurskennwort:/Onlinekurspasswort:/كلمة سر الكورس:/
 *     Passwort/Kennwort für den Onlinekurs:/كود دخول الكورس
 *     الأونلاين:/كلمة مرور الكورس الأونلاين:/رمز دخول الكورس
 *     الأونلاين:/Videounterrichtskennwort:/
 *     Videostundenkennwort: (Grain+Zoom) labels glued.
 * (8) klingai/hailuoai/vidu/haiper/leonardo/ideogram share
 *     recording links unharvestable; homepages skipped.
 *     Drive material-only.
 * (9) OTA 'Size of the current app release:/Current app package
 *     size:/حجم النسخة الحالية من البرنامج:/حجم إصدار البرنامج
 *     الحالي:/Größe der aktuellen App:/Paketgröße der aktuellen
 *     App:/Größe des aktuellen App-Pakets:/Current app release
 *     size:' null.
 * (10) Zoom الثامنة إلا واحد وخمسون/إلا اتنين وخمسون مساء
 *     (and إلا ثلاثة وخمسون, morning أربعة وخمسون,
 *     وستة وخمسون, إلا تسعة وخمسون) fell back to 17:00.
 * (11) mirror 'Part➱2'/'Part➲2'/'Part➳2'/'Part➴2'/'Part➵2'/
 *     'Part➶2'/'Part➷2'/'Part➸2'/'Part➹2'/'Part➺2'/
 *     'Teil➱2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota التخزين ممتلي/التخزين اتعبى/مساحة التخزين
 *     اتملت/مساحة الديسك اتعبت/القرص اتعبى/مساحة القرص اتملت
 *     unrecognised (no eviction).
 * (13) tombstone deletion-wanted/erase-wanted/حذف مطلوب/
 *     مطلوبة للحذف/erase-requested/deletion-requested and
 *     archival-wanted/أرشفة مطلوبة/مطلوبة للأرشفة/
 *     archival-requested/archive-requested status sync
 *     tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round75Grain20261221.test.ts */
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
for (const l of ["Topics covered in today's lesson",
  'Lesson content for today', 'Unterrichtsthema von heute',
  'Stoff der heutigen Schulstunde', 'Lektionsthema von heute',
  'Klassenstoff von heute', 'اللي شرحته النهاردة في الحصة',
  'اللي أخدناه في الحصة', 'اللي شرحناه النهاردة في الدرس',
  'محتوى الحصة بتاعة النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Task for home study: اكتب الكلمات',
  'Home practice task: راجع الدرس',
  'Task for studying at home: حل التمرين',
  'Practice assignment for home: ذاكر الدرس',
  'Study task for home: احفظ الكلمات',
  'Übungsarbeit für zuhause: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R75');
for (const [level, ar] of [['عبقري أوي', 'ممتاز'],
  ['فاشل أوي', 'يحتاج دعم'], ['متدني أوي', 'يحتاج دعم'],
  ['extraordinarily brilliant', 'ممتاز'],
  ['phenomenally excellent', 'ممتاز'],
  ['catastrophically poor', 'يحتاج دعم'],
  ['supremely outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['درست واجبه', 'أتمت واجبه', 'أكملت واجبه',
  'الواجب اتذاكر تماما', 'الواجب اتراجع تماما', 'الواجب اتدرس تماما']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['لسه ما درستش واجبه', 'ما أتمتش واجبه',
  'لسه واجبه ما اتذاكرش', 'ما أكملتش واجبه',
  'لسه واجبه ما اتراجعش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ذاكرت واجبها')?.includes('الواجب السابق: تم'), 'hwDone neighbour ذاكرت واجبها');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für den Onlinekurs',
  'Passwort für den Onlinekurs', 'Kennwort für den Videounterricht',
  'Passwort für den Videounterricht', 'Kennwort für die Videostunde',
  'Passwort für die Videostunde', 'كلمة سر الكورس الأونلاين',
  'رمز دخول الكورس الأونلاين', 'كود دخول الكورس الأونلاين',
  'كلمة مرور الكورس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kennwort für den onlinekurs')
  && pySrc.includes('كلمة سر الكورس الأونلاين'),
  'py sanitize pin R75');
const clean = grain.sanitizeEntityForGrainPrivacy({ coachSegment: 'T',
  mentorTurn: 'T', facilitatorSegment: 'T', chairTurn: 'T',
  secretarySegment: 'T', observerTurn: 'T', interviewerSegment: 'T',
  intervieweeTurn: 'T', coachSegmentCount: 4, mentorTurnCount: 5,
  facilitatorSegmentCount: 6, chairTurnCount: 7, keep: 1 });
for (const k of ['coachSegment', 'mentorTurn', 'facilitatorSegment',
  'chairTurn', 'secretarySegment', 'observerTurn', 'interviewerSegment',
  'intervieweeTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.coachSegmentCount, 4, 'privacy coachSegmentCount kept');
eq(clean.mentorTurnCount, 5, 'privacy mentorTurnCount kept');
eq(clean.facilitatorSegmentCount, 6, 'privacy facilitatorSegmentCount kept');
eq(clean.chairTurnCount, 7, 'privacy chairTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Onlinekurskennwort: ',
  'Onlinekurspasswort: ', 'كلمة سر الكورس: ',
  'Passwort für den Onlinekurs: ', 'Kennwort für den Onlinekurs: ',
  'كود دخول الكورس الأونلاين: ', 'كلمة مرور الكورس الأونلاين: ',
  'رمز دخول الكورس الأونلاين: ', 'Videounterrichtskennwort: ',
  'Videostundenkennwort: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://klingai.com/share/abc',
  'https://hailuoai.video/share/abc',
  'https://vidu.com/share/abc',
  'https://haiper.ai/share/abc', 'https://leonardo.ai/share/abc',
  'https://ideogram.ai/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://klingai.com/', 'https://hailuoai.video/',
  'https://vidu.com/', 'https://haiper.ai/',
  'https://leonardo.ai/', 'https://ideogram.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the current app release: 5 MB',
  'Current app package size: 5 MB', 'حجم النسخة الحالية من البرنامج: 5 MB',
  'حجم إصدار البرنامج الحالي: 5 MB',
  'Größe der aktuellen App: 5 MB',
  'Paketgröße der aktuellen App: 5 MB',
  'Größe des aktuellen App-Pakets: 5 MB',
  'Current app release size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وخمسون مساء'), '19:09', 'الثامنة إلا واحد وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وخمسون مساء'), '19:08', 'الثامنة إلا اتنين وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة الا ثلاثة وخمسون مساء'), '19:07', 'الثامنة الا ثلاثة وخمسون مساء');
eq(zstd.normalize24HourTime('السابعة إلا أربعة وخمسون صباحا'), '06:06', 'السابعة إلا أربعة وخمسون صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة وخمسون مساء'), '20:56', 'الثامنة وستة وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وخمسون مساء'), '19:01', 'الثامنة إلا تسعة وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➱2', 'Part➲2', 'Part➳2', 'Part➴2', 'Part➵2',
  'Part➶2', 'Part➷2', 'Part➸2', 'Part➹2', 'Part➺2',
  'Teil➱2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('➱➲➳➴➵➶➷➸➹➺')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R75');
const storage: any = await import('../services/storageService');
for (const m of ['التخزين ممتلي',
  'التخزين اتعبى', 'مساحة التخزين اتملت',
  'مساحة الديسك اتعبت', 'القرص اتعبى',
  'مساحة القرص اتملت']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deletion-wanted', 'erase-wanted', 'حذف مطلوب',
  'مطلوبة للحذف', 'erase-requested', 'deletion-requested']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archival-wanted', 'أرشفة مطلوبة',
  'مطلوبة للأرشفة', 'archival-requested', 'archive-requested']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round75Grain20261221: ${n} checks passed`);
