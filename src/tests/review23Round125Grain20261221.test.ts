import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R125 Grain/Zoom/sync/OTA/storage — NEW beyond R123+R124
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, جزء;2 terminal 20:20;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … in school, this/last/during school year, next
 *     week/month, in the gym/garden, at the academy/office,
 *     Google Classroom, a week ago, previous lesson, during/this
 *     course; اللي … السبت الجاي/السنة الدراسية دي/أثناء الكورس/
 *     على مايكروسوفت تيمز/من خلال جوجل ميت/الحصة الماضية/
 *     الدرس اللي فات tails.
 * (2) <sound> homework due-next-week, for-the-next-session,
 *     online, worksheet, by-next-lesson, for-the-course,
 *     this/next month.
 * (3) مبتكر/مميز/عظيم/جبار (ممتاز), مؤدب/ودود/لطيف/محترم/
 *     راقي/متابع/مواظب/صادق/مستقل/مسؤول/طيب (جيد) vanished.
 * (4) مع صاحبه/صاحبته, من غير ما حد يساعده, النهاردة بالليل,
 *     قبل ما ينام, في المعاد/وقته/المعهد, بعد+قبل المدرسة,
 *     يوم الجمعة, من نفسه, بمجهوده, واجبات امبارح/النهاردة,
 *     واجب النهاردة, واجبات الدرس اللي فات + negations.
 * (5) nine-word venues, bare six-word venues, تفاصيل/عنوان/
 *     رابط/صفحة/بوابة/معرف/هوية/بطاقة/تصريح/إذن الدخول +
 *     تفاصيل/عنوان/رابط/معرف/هوية/بطاقة دخول labels leaked
 *     Grain+Zoom (+Python).
 * (6) segment Video/Media/Clip/Snippet/Fragment/Statement/
 *     Reply/Response/Answer/Question/Prompt/Instruction/
 *     Explanation/Sound/Interview/Presentation/Review/Feedback
 *     + turnReply survived; *Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) ufile/uploadhaven/files.fm/easyupload/send.cm/filechan/
 *     tempfiles/smash bare links unharvestable (youtube/social
 *     bare-path and cloudflarestream/mediadelivery/invideo and
 *     shaped mega.nz/dropbox excluded).
 * (9) OTA Required download, Space is required, المساحة
 *     الفارغة المطلوبة/مساحة فارغة مطلوبة/يلزم توفير مساحة/
 *     يحتاج إلى مساحة/لازم مساحة/مطلوب مساحة phrasing.
 * (10) Zoom ثلاثة/تلاتة/أربعة/اربعة/ستة/سبعة/تمانية/ثمانية/
 *     تسعة + ست/سبع/تسع دقيقة fell back to 17:00 (20:20 kept).
 * (11) mirror bare جزء آخر/أخر/حادي عشر/حادية عشرة/ثاني عشر/
 *     ثانية عشرة/الحادي عشر polluted runner group + Python;
 *     جزء;2/جزء,2/الجزء الآخر/الجزء الحادي عشر terminal at
 *     20:20, standardized only.
 * (12) quota الآيباد/اللوحي/السيرفر/الخادم/الفلاشة مليان(ة)/
 *     اتملى, امتلأ الهارد, نفد/انتهى التخزين verb-first.
 * (13) tombstone scrubbed-wanted and idle/stagnant/quiescent/
 *     hibernating-wanted, مهجور/متروك/مهمل/منسي مطلوب(ة)
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round125Grain20261221.test.ts */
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
for (const l of ['What we learned together in school',
  'What we learned together this school year',
  'What we learned together last school year',
  'What we learned together during the school year',
  'What we learned together next week',
  'What we learned together next month',
  'What we learned together in the gym',
  'What we learned together in the garden',
  'What we learned together at the academy',
  'What we learned together at the office',
  'What we learned via Google Classroom today',
  'What we learned together on Google Classroom',
  'What we learned together a week ago',
  'What we learned together in the previous lesson',
  'What we learned together during the course',
  'What we learned together this course',
  'اللي درسناه مع بعض السبت الجاي',
  'اللي درسناه مع بعض السنة الدراسية دي',
  'اللي درسناه مع بعض أثناء الكورس',
  'اللي درسناه مع بعض على مايكروسوفت تيمز',
  'اللي درسناه مع بعض من خلال جوجل ميت',
  'اللي درسناه مع بعض الحصة الماضية',
  'اللي درسناه مع بعض الدرس اللي فات']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework due next week: ذاكر الدرس',
  'Wham homework for the next session: ذاكر الدرس',
  'Wham homework online: ذاكر الدرس',
  'Wham homework worksheet tonight: ذاكر الدرس',
  'Wham homework by next lesson: ذاكر الدرس',
  'Wham homework for the course: ذاكر الدرس',
  'Wham homework this month: ذاكر الدرس',
  'Wham homework next month: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['مبتكر', 'ممتاز'],
  ['مبتكرة', 'ممتاز'],
  ['مميز', 'ممتاز'],
  ['مميزة', 'ممتاز'],
  ['عظيم', 'ممتاز'],
  ['عظيمة', 'ممتاز'],
  ['جبار', 'ممتاز'],
  ['جبارة', 'ممتاز'],
  ['مؤدب', 'جيد'],
  ['مؤدبة', 'جيد'],
  ['ودود', 'جيد'],
  ['ودودة', 'جيد'],
  ['لطيف', 'جيد'],
  ['لطيفة', 'جيد'],
  ['محترم', 'جيد'],
  ['محترمة', 'جيد'],
  ['راقي', 'جيد'],
  ['راقية', 'جيد'],
  ['متابع', 'جيد'],
  ['متابعة', 'جيد'],
  ['مواظب', 'جيد'],
  ['مواظبة', 'جيد'],
  ['صادق', 'جيد'],
  ['صادقة', 'جيد'],
  ['مستقل', 'جيد'],
  ['مستقلة', 'جيد'],
  ['مسؤول', 'جيد'],
  ['مسؤولة', 'جيد'],
  ['طيب', 'جيد'],
  ['طيبة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب مع صاحبه', 'عمل الواجب مع صاحبته',
  'عمل الواجب من غير ما حد يساعده', 'عمل الواجب النهاردة بالليل',
  'عمل الواجب قبل ما ينام', 'عمل الواجب في المعاد',
  'عمل الواجب في وقته', 'عمل واجبات امبارح',
  'عمل الواجب في المعهد', 'عمل الواجب بعد المدرسة',
  'عمل الواجب قبل المدرسة', 'عمل الواجب يوم الجمعة',
  'عمل الواجب من نفسه', 'عمل الواجب بمجهوده',
  'عمل واجب النهاردة', 'عمل واجبات النهاردة',
  'عمل واجبات الدرس اللي فات']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب مع صاحبه',
  'ما عملش واجبات امبارح', 'لم يعمل واجب النهاردة',
  'نسي يجيب واجبات الدرس اللي فات']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأونلاين',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع',
  'تفاصيل الدخول الحلاق الأونلاين',
  'عنوان الدخول الحلاق الأونلاين',
  'رابط الدخول الحلاق الأونلاين',
  'صفحة الدخول الحلاق الأونلاين',
  'بوابة الدخول الحلاق الأونلاين',
  'معرف الدخول الحلاق الأونلاين',
  'هوية الدخول الحلاق الأونلاين',
  'بطاقة الدخول الحلاق الأونلاين',
  'تصريح الدخول الحلاق الأونلاين',
  'إذن الدخول الحلاق الأونلاين',
  'تفاصيل دخول الحلاق الأونلاين',
  'عنوان دخول الحلاق الأونلاين',
  'رابط دخول الحلاق الأونلاين',
  'معرف دخول الحلاق الأونلاين',
  'هوية دخول الحلاق الأونلاين',
  'بطاقة دخول الحلاق الأونلاين'];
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
ok(pySrc.includes('تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول')
  && pySrc.includes('{1,9}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R125');
const keys = ['segmentVideo', 'segmentMedia',
  'segmentClip', 'segmentSnippet', 'segmentFragment',
  'segmentStatement', 'segmentReply', 'turnReply',
  'segmentResponse', 'segmentAnswer', 'segmentQuestion',
  'segmentPrompt', 'segmentInstruction', 'segmentExplanation',
  'segmentSound', 'segmentInterview', 'segmentPresentation',
  'segmentReview', 'segmentFeedback'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentVideoCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentVideoCount, 4, 'privacy segmentVideoCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['ufile', 'io'], ['uploadhaven', 'com'],
['files', 'fm'], ['easyupload', 'io'], ['send', 'cm'],
  ['filechan', 'org'], ['tempfiles', 'net'], ['smash', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['ufile', 'io'], ['files', 'fm'], ['smash', 'com']]) {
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
for (const s of ['Required download: 5 MB',
  'Space is required: 5 MB',
  'المساحة الفارغة المطلوبة: 5 MB',
  'مساحة فارغة مطلوبة: 5 MB',
  'يلزم توفير مساحة: 5 MB',
  'يحتاج إلى مساحة: 5 MB',
  'لازم مساحة: 5 MB',
  'مطلوب مساحة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وثلاثة دقيقة مساء'), '20:03', 'وثلاثة دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثة دقيقة مساء'), '19:57', 'إلا ثلاثة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتلاتة دقيقة مساء'), '20:03', 'وتلاتة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وأربعة دقيقة مساء'), '20:04', 'وأربعة دقيقة');
eq(zstd.normalize24HourTime('الثامنة واربعة دقيقة مساء'), '20:04', 'واربعة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وستة دقيقة مساء'), '20:06', 'وستة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وسبعة دقيقة مساء'), '20:07', 'وسبعة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتمانية دقيقة مساء'), '20:08', 'وتمانية دقيقة');
eq(zstd.normalize24HourTime('الثامنة وثمانية دقيقة مساء'), '20:08', 'وثمانية دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتسعة دقيقة مساء'), '20:09', 'وتسعة دقيقة');
eq(zstd.normalize24HourTime('الثامنة وست دقيقة مساء'), '20:06', 'وست دقيقة');
eq(zstd.normalize24HourTime('الثامنة وسبع دقيقة مساء'), '20:07', 'وسبع دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتسع دقيقة مساء'), '20:09', 'وتسع دقيقة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['جزء آخر', 'جزء أخر', 'جزء حادي عشر',
  'جزء حادية عشرة', 'جزء ثاني عشر', 'جزء ثانية عشرة',
  'جزء الحادي عشر']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A جزء;2',
  'Friday - 20:20 - Gruppe A جزء,2',
  'Friday - 20:20 - Gruppe A الجزء الآخر',
  'Friday - 20:20 - Gruppe A {الجزء الحادي عشر}', /* bare الجزء الحادي عشر accepted since R131; bracketed stays terminal */
  'Gruppe A جزء آخر']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('جزء آخر')
  && pySrc.includes('حادي عشر')
  && pySrc.includes('جزء;2 terminal'), 'py mirror suffix pin R125');
const storage: any = await import('../services/storageService');
for (const m of ['الآيباد مليان',
  'اللوحي مليان',
  'السيرفر مليان',
  'الخادم مليان',
  'الفلاشة مليانة',
  'الآيباد اتملى',
  'السيرفر اتملى',
  'امتلأ الهارد',
  'نفد التخزين',
  'انتهى التخزين']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['scrubbed-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['idle-wanted', 'stagnant-wanted',
  'quiescent-wanted', 'hibernating-wanted',
  'مهجور مطلوب', 'مهجور مطلوبة', 'مهجورة مطلوبة', 'مهجورة مطلوب',
  'متروك مطلوب', 'متروك مطلوبة', 'متروكة مطلوبة', 'متروكة مطلوب',
  'مهمل مطلوب', 'مهمل مطلوبة', 'مهملة مطلوبة', 'مهملة مطلوب',
  'منسي مطلوب', 'منسي مطلوبة', 'منسية مطلوبة', 'منسية مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round125Grain20261221: ${n} checks passed`);
