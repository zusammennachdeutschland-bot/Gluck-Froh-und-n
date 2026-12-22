import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R127 Grain/Zoom/sync/OTA/storage — NEW beyond R125+R126
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, {جزء:2}/(جزء;2)
 * terminal 20:20; Latin-venue glued stays partial, not recounted):
 * (1) What we … yesterday evening, during/in Ramadan,
 *     last/this/next weekend, at noon, before school;
 *     اللي … عن طريق زوم, من تلات أيام, يوم الاتنين اللي فات.
 * (2) <sound> homework due tonight, daily/weekly/monthly/
 *     yearly/annual, weekend/holiday/summer/winter/spring/
 *     autumn, group/class/individual/pair/solo/team,
 *     this session, extra/additional/optional/mandatory/
 *     required/graded/ungraded, online quiz, take-home/in-class.
 * (3) جهبذ/فريد (ممتاز), رزين/وقور/حكيم/لبق/متفهم/مرن/
 *     حليم/رقيق/وديع/مسالم (جيد) vanished.
 * (4) مع ابن عمه/بنت خالته/جاره/جارته, في أوضته, على
 *     السرير, في الصالة, بعد/قبل المغرب, قبل العشا, بعد
 *     الفجر, في العربية, عند جدته/خالته, واجبات الأسبوع ده/
 *     الشهر اللي فات + negations.
 * (5) eleven-word venues, bare eight-word venues, وسيلة/
 *     طريقة/خطوات/تعليمات/إرشادات تسجيل الدخول + معلومات/
 *     سر/شفرة/عنوان/رابط/صفحة/بوابة/معرف/هوية/بطاقة/
 *     تصريح/إذن/وسيلة/طريقة/خطوات/تعليمات/إرشادات تسجيل
 *     دخول labels leaked Grain+Zoom (+Python).
 * (6) segment Page/Course/Session/Meeting/Call/Observation/
 *     Detail/Title/Name/Label/Tag/Key/Id/Code survived;
 *     *Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) tusfiles.net/hitfile/upstore/filepost/fileshark/
 *     uploadboy/datanodes/filepup/swiftuploads bare links
 *     unharvestable (youtube/social bare-path and
 *     cloudflarestream/mediadelivery/invideo excluded).
 * (9) OTA Download size required, Download/Installation
 *     space, Space for download, مساحة التنزيل المطلوبة,
 *     يلزم/مطلوب/لازم/يتطلب توفير مساحة, يحتاج التحديث
 *     إلى مساحة, نحتاج إلى مساحة فارغة, مساحة التثبيت,
 *     المساحة المطلوبة للتثبيت phrasing.
 * (10) Zoom bare الثامنة سدس/خمس/ثلث/ربع/نصف/نص/ثمن
 *     ساعة, خمسة أسداس/ثلاثة أرباع ساعة fell back.
 * (11) mirror bare Part first/Teil erster, Part 2/2, Part 1/2,
 *     Teil 2/2, Part II/Teil II polluted runner group +
 *     Python; {جزء:2}/(جزء;2) terminal at 20:20.
 * (12) quota المحمول/الحاسب/المتصفح مليان, الكاش مليان,
 *     امتلأ المحمول/الحاسب/المتصفح, المحمول/الحاسب اتملى.
 * (13) tombstone ممحي/مقضي/منزوع/مطمس مطلوب(ة) and
 *     خامد/نائم مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round127Grain20261221.test.ts */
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
for (const l of ['What we learned together yesterday evening',
  'What we learned together during Ramadan',
  'What we learned together in Ramadan',
  'What we learned together last weekend',
  'What we learned together this weekend',
  'What we learned together next weekend',
  'What we learned together at noon',
  'What we learned together before school',
  'اللي درسناه مع بعض عن طريق زوم',
  'اللي درسناه مع بعض من تلات أيام',
  'اللي درسناه مع بعض يوم الاتنين اللي فات']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['due tonight', 'daily', 'weekly', 'weekend',
  'holiday', 'summer', 'winter', 'spring', 'autumn', 'group',
  'class', 'individual', 'pair', 'solo', 'team', 'this session',
  'monthly', 'yearly', 'annual', 'extra', 'additional',
  'optional', 'mandatory', 'required', 'graded', 'ungraded',
  'online quiz', 'take-home', 'in-class']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const [level, ar] of [['جهبذ', 'ممتاز'], ['فريد', 'ممتاز'],
  ['فريدة', 'ممتاز'],
  ['رزين', 'جيد'], ['رزينة', 'جيد'], ['وقور', 'جيد'],
  ['وقورة', 'جيد'], ['حكيم', 'جيد'], ['حكيمة', 'جيد'],
  ['لبق', 'جيد'], ['لبقة', 'جيد'], ['متفهم', 'جيد'],
  ['متفهمة', 'جيد'], ['مرن', 'جيد'], ['مرنة', 'جيد'],
  ['حليم', 'جيد'], ['حليمة', 'جيد'], ['رقيق', 'جيد'],
  ['رقيقة', 'جيد'], ['وديع', 'جيد'], ['وديعة', 'جيد'],
  ['مسالم', 'جيد'], ['مسالمة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب مع ابن عمه', 'عمل الواجب مع بنت خالته',
  'عمل الواجب مع جاره', 'عمل الواجب مع جارته',
  'عمل الواجب في أوضته', 'عمل الواجب على السرير',
  'عمل الواجب في الصالة', 'عمل الواجب بعد المغرب',
  'عمل الواجب قبل العشا', 'عمل الواجب بعد الفجر',
  'عمل الواجب قبل المغرب', 'عمل واجبات الأسبوع ده',
  'عمل واجبات الشهر اللي فات', 'عمل الواجب في العربية',
  'عمل الواجب عند جدته', 'عمل الواجب عند خالته']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب مع ابن عمه',
  'نسي يجيب واجبات الأسبوع ده']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الأونلاين',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز',
  ...['وسيلة', 'طريقة', 'خطوات', 'تعليمات', 'إرشادات']
    .map((x) => x + ' تسجيل الدخول الحلاق الأونلاين'),
  ...['وسيلة', 'طريقة', 'خطوات', 'تعليمات', 'إرشادات',
    'معلومات', 'سر', 'شفرة', 'عنوان', 'رابط', 'صفحة', 'بوابة',
    'معرف', 'هوية', 'بطاقة', 'تصريح', 'إذن']
    .map((x) => x + ' تسجيل دخول الحلاق الأونلاين')];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  // (7) glued: no colon/space between label and token. Bare
  // Arabic-script venue is safe: venue letters end where the
  // Latin/digit token begins.
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('وسيلة تسجيل الدخول|طريقة تسجيل الدخول|خطوات تسجيل الدخول')
  && pySrc.includes('إرشادات تسجيل الدخول')
  && pySrc.includes('معلومات تسجيل دخول|سر تسجيل دخول|شفرة تسجيل دخول')
  && pySrc.includes('إذن تسجيل دخول')
  && pySrc.includes('{1,11}')
  && pySrc.includes('{0,7}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R127');
const keys = ['segmentPage', 'segmentCourse', 'segmentSession',
  'segmentMeeting', 'segmentCall', 'segmentObservation',
  'segmentDetail', 'segmentTitle', 'segmentName', 'segmentLabel',
  'segmentTag', 'segmentKey', 'segmentId', 'segmentCode'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentPageCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentPageCount, 4, 'privacy segmentPageCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['tusfiles', 'net'], ['hitfile', 'net'],
['upstore', 'net'], ['filepost', 'com'],
['fileshark', 'pl'], ['uploadboy', 'com'],
  ['datanodes', 'to'], ['filepup', 'net'],
  ['swiftuploads', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['tusfiles', 'net'], ['hitfile', 'net'],
  ['swiftuploads', 'com']]) {
  const u = SCH + h.join('.') + '/';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText(SCH + 'drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
for (const h of [['youtube', 'com'], ['facebook', 'com'],
  ['instagram', 'com'], ['tiktok', 'com'],
  ['cloudflarestream', 'com'], ['mediadelivery', 'net'],
  ['invideo', 'io'], ['x', 'com'], ['mega', 'nz'],
  ['dropbox', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link bare-path stays excluded ${u}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Download size required: 5 MB',
  'Download space: 5 MB',
  'Installation space: 5 MB',
  'Space for download: 5 MB',
  'مساحة التنزيل المطلوبة: 5 MB',
  'يلزم توفير مساحة فارغة: 5 MB',
  'يحتاج التحديث إلى مساحة: 5 MB',
  'مطلوب توفير مساحة: 5 MB',
  'لازم توفير مساحة: 5 MB',
  'نحتاج إلى مساحة فارغة: 5 MB',
  'يتطلب توفير مساحة: 5 MB',
  'مساحة التثبيت: 5 MB',
  'المساحة المطلوبة للتثبيت: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة سدس ساعة مساء'), '20:10', 'bare سدس ساعة');
eq(zstd.normalize24HourTime('الثامنة خمس ساعة مساء'), '20:12', 'bare خمس ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلث ساعة مساء'), '20:20', 'bare ثلث ساعة');
eq(zstd.normalize24HourTime('الثامنة ربع ساعة مساء'), '20:15', 'bare ربع ساعة');
eq(zstd.normalize24HourTime('الثامنة نصف ساعة مساء'), '20:30', 'bare نصف ساعة');
eq(zstd.normalize24HourTime('الثامنة نص ساعة مساء'), '20:30', 'bare نص ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمن ساعة مساء'), '20:08', 'bare ثمن ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسة أسداس ساعة مساء'), '20:50', 'bare خمسة أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلاثة أرباع ساعة مساء'), '20:45', 'bare ثلاثة أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part first', 'Teil erster', 'Part 2/2',
  'Part 1/2', 'Teil 2/2', 'Part II', 'Teil II']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A {جزء:2}',
  'Friday - 20:20 - Gruppe A (جزء;2)',
  'Gruppe A Part first']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('Part first')
  && pySrc.includes('Part 2/2')
  && pySrc.includes('{جزء:2} terminal'), 'py mirror suffix pin R127');
const storage: any = await import('../services/storageService');
for (const m of ['المحمول مليان',
  'الحاسب مليان',
  'المتصفح مليان',
  'الكاش مليان',
  'امتلأ المحمول',
  'امتلأ الحاسب',
  'امتلأ المتصفح',
  'المحمول اتملى',
  'الحاسب اتملى']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['ممحي مطلوب', 'ممحي مطلوبة', 'ممحية مطلوبة', 'ممحية مطلوب',
  'مقضي مطلوب', 'مقضي مطلوبة', 'مقضية مطلوبة', 'مقضية مطلوب',
  'منزوع مطلوب', 'منزوع مطلوبة', 'منزوعة مطلوبة', 'منزوعة مطلوب',
  'مطمس مطلوب', 'مطمس مطلوبة', 'مطمسة مطلوبة', 'مطمسة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['خامد مطلوب', 'خامد مطلوبة', 'خامدة مطلوبة', 'خامدة مطلوب',
  'نائم مطلوب', 'نائم مطلوبة', 'نائمة مطلوبة', 'نائمة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round127Grain20261221: ${n} checks passed`);
