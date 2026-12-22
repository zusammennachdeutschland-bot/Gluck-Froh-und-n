import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R124 Grain/Zoom/sync/OTA/storage — NEW beyond R122+R123
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, (Part:2) terminal 20:20;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … break/holidays/semester/classroom/library/centre/
 *     institute, Google Meet/Microsoft Teams, earlier today/other
 *     day/days ago/last lesson/term time/weekend; اللي … على جوجل
 *     ميت/من خلال/من البيت+المدرسة/الأسبوع اللي جاي/الشهر الماضي/
 *     السنة اللي فاتت+الجاية/الترم ده+اللي فات/وقت الإجازة/
 *     السبت اللي فات tails.
 * (2) <sound> homework due-next-lesson, break, this/next/during
 *     term, tasks/activity/activities, in-holidays, at-weekend,
 *     for this/next weekend, for (the) class/lesson.
 * (3) نجم/فذ/بطل/محترف (ممتاز), منظم/منجز/جاد/دؤوب/مخلص (جيد).
 * (4) مع مامته/أخوه, من غير مساعدة, امبارح+النهاردة الصبح, قبل+
 *     بعد الحصة, كله امبارح, على طول/بدري/متأخر, واجبات الأسبوع/
 *     الحصة اللي فاتت, كل+جميع واجباته + negations.
 * (5) eight-word venues, bare five-word venues, بيانات/معلومات/
 *     كلمة/رقم/سر/شفرة/اسم/حساب الدخول + بيانات/كود/رمز/مفتاح
 *     دخول labels leaked Grain+Zoom (+Python).
 * (6) segment/turn Spoken/Dictation/Narration/Monologue/Passage/
 *     Excerpt/Quote/Quotation/Wording/Phrasing/Script/Talk/Chat/
 *     Discussion/Lecture/Class/Lesson/Recording/VoiceText/AudioText
 *     survived; *Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) 0x0/mega.io/icloud/filehosting/uploadnow/file-upload/
 *     tmp.ninja/temp.sh/oshi/ttm bare links unharvestable
 *     (youtube/social bare-path and cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Disk/Free-space required, Space, Storage space,
 *     المساحة اللازمة/مساحة مطلوبة/مساحة التخزين المطلوبة/
 *     يلزم+يحتاج مساحة phrasing.
 * (10) Zoom واحد/واحدة/اتنين/اثنين دقائق+دقيقة, ثمن/تمن/تسع
 *     ساعة, ثلثين/تلتين ساعة fell back to 17:00 (20:20 kept).
 * (11) mirror bare Part…2, جزء أخير/أخيرة/سادس…عاشر polluted
 *     runner group + Python; (Part:2)/[Part:2]/(Part_2)/(Part#2)/
 *     (Part/2)/(Part.2)/(Part…2)/(Part–2), جزء_2/جزء#2/جزء/2/
 *     جزء.2/جزء…2/جزء–2/جزء—2, جزء (2)/[2]/{2}, الجزء الأخير
 *     terminal at 20:20, standardized only.
 * (12) quota الهاتف/الجوال/الحاسوب/التليفون/الآيفون/الأندرويد
 *     مليان/اتملى, اتملأ/اتملأت verb forms, خلصت المساحة/
 *     خلص التخزين/انتهت+نفدت الذاكرة verb-first.
 * (13) tombstone eliminated/liquidated/uprooted-wanted and
 *     خامل/راكد مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round124Grain20261221.test.ts */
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
for (const l of ['What we learned together during the break',
  'What we learned together over the break',
  'What we learned together over the holidays',
  'What we learned together this semester',
  'What we learned together last semester',
  'What we learned together next semester',
  'What we learned together in the classroom',
  'What we learned together in the library',
  'What we learned together at the centre',
  'What we learned together at the center',
  'What we learned together at the institute',
  'What we learned via Google Meet today',
  'What we learned together on Google Meet',
  'What we learned via Microsoft Teams today',
  'What we learned together on Microsoft Teams',
  'What we learned together earlier today',
  'What we learned together the other day',
  'What we learned together two days ago',
  'What we learned together a few days ago',
  'What we learned together in the last lesson',
  'What we learned together during term time',
  'What we learned together during the weekend',
  'اللي درسناه مع بعض على جوجل ميت',
  'اللي درسناه مع بعض من خلال زوم',
  'اللي درسناه مع بعض من البيت',
  'اللي درسناه مع بعض من المدرسة',
  'اللي درسناه مع بعض الأسبوع اللي جاي',
  'اللي درسناه مع بعض الشهر الماضي',
  'اللي درسناه مع بعض السنة اللي فاتت',
  'اللي درسناه مع بعض السنة الجاية',
  'اللي درسناه مع بعض الترم ده',
  'اللي درسناه مع بعض الترم اللي فات',
  'اللي درسناه مع بعض وقت الإجازة',
  'اللي درسناه مع بعض السبت اللي فات']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework due next lesson: ذاكر الدرس',
  'Wham homework for the break: ذاكر الدرس',
  'Wham homework over the break: ذاكر الدرس',
  'Wham homework during the break: ذاكر الدرس',
  'Wham homework this term: ذاكر الدرس',
  'Wham homework next term: ذاكر الدرس',
  'Wham homework during term: ذاكر الدرس',
  'Wham homework tasks tonight: ذاكر الدرس',
  'Wham homework activity tonight: ذاكر الدرس',
  'Wham homework activities tonight: ذاكر الدرس',
  'Wham homework in the holidays: ذاكر الدرس',
  'Wham homework at the weekend: ذاكر الدرس',
  'Wham homework for this weekend: ذاكر الدرس',
  'Wham homework for next weekend: ذاكر الدرس',
  'Wham homework for class: ذاكر الدرس',
  'Wham homework for the class: ذاكر الدرس',
  'Wham homework for the lesson: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['نجم', 'ممتاز'],
  ['نجمة', 'ممتاز'],
  ['فذ', 'ممتاز'],
  ['بطل', 'ممتاز'],
  ['بطلة', 'ممتاز'],
  ['محترف', 'ممتاز'],
  ['محترفة', 'ممتاز'],
  ['منظم', 'جيد'],
  ['منظمة', 'جيد'],
  ['منجز', 'جيد'],
  ['منجزة', 'جيد'],
  ['جاد', 'جيد'],
  ['جادة', 'جيد'],
  ['دؤوب', 'جيد'],
  ['مخلص', 'جيد'],
  ['مخلصة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب مع مامته', 'عمل الواجب مع أخوه',
  'عمل الواجب من غير مساعدة', 'عمل الواجب امبارح الصبح',
  'عمل الواجب النهاردة الصبح', 'عمل الواجب قبل الحصة',
  'عمل الواجب بعد الحصة', 'عمل الواجب كله امبارح',
  'عمل الواجب على طول', 'عمل الواجب بدري',
  'عمل الواجب متأخر', 'عمل واجبات الأسبوع',
  'عمل واجب الأسبوع', 'عمل واجبات الحصة اللي فاتت',
  'عمل كل واجباته', 'عمل جميع واجباته']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب مع مامته', 'ما عملش كل واجباته',
  'ما عملش واجبات الأسبوع', 'لم يعمل جميع واجباته',
  'نسي يجيب واجبات الحصة اللي فاتت']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الأونلاين',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد',
  'باسورد مكتب البريد الرئيسي الكبير الجديد',
  'بيانات الدخول الحلاق الأونلاين',
  'معلومات الدخول الحلاق الأونلاين',
  'كلمة الدخول الحلاق الأونلاين',
  'رقم الدخول الحلاق الأونلاين',
  'سر الدخول الحلاق الأونلاين',
  'شفرة الدخول الحلاق الأونلاين',
  'اسم الدخول الحلاق الأونلاين',
  'حساب الدخول الحلاق الأونلاين',
  'بيانات دخول الحلاق الأونلاين',
  'كود دخول الحلاق الأونلاين',
  'رمز دخول الحلاق الأونلاين',
  'مفتاح دخول الحلاق الأونلاين'];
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
ok(pySrc.includes('بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول')
  && pySrc.includes('{1,8}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R124');
const keys = ['segmentSpoken', 'turnSpoken',
  'segmentDictation', 'segmentNarration', 'segmentMonologue',
  'segmentPassage', 'segmentExcerpt', 'segmentQuote',
  'segmentQuotation', 'segmentWording', 'segmentPhrasing',
  'segmentScript', 'segmentTalk', 'segmentChat',
  'segmentDiscussion', 'segmentLecture', 'segmentClass',
  'segmentLesson', 'segmentRecording', 'segmentVoiceText',
  'segmentAudioText'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentSpokenCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentSpokenCount, 4, 'privacy segmentSpokenCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['0x0', 'st'], ['mega', 'io'],
['icloud', 'com'],
  ['filehosting', 'org'], ['uploadnow', 'io'],
  ['file-upload', 'net'], ['file-upload', 'com'],
  ['tmp', 'ninja'], ['temp', 'sh'], ['oshi', 'at'],
  ['ttm', 'sh']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['mega', 'io'], ['icloud', 'com'], ['0x0', 'st']]) {
  const u = SCH + h.join('.') + '/';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText(SCH + 'drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
for (const h of [['youtube', 'com'], ['facebook', 'com'],
  ['instagram', 'com'], ['tiktok', 'com'],
  ['cloudflarestream', 'com'], ['mediadelivery', 'net'],
  ['invideo', 'io'], ['x', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link bare-path stays excluded ${u}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Disk required: 5 MB',
  'Free space required: 5 MB',
  'Space: 5 MB',
  'Storage space: 5 MB',
  'المساحة اللازمة: 5 MB',
  'المساحة اللازمة للتحديث: 5 MB',
  'مساحة مطلوبة: 5 MB',
  'مساحة التخزين المطلوبة: 5 MB',
  'يلزم مساحة: 5 MB',
  'يحتاج مساحة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وواحد دقائق مساء'), '20:01', 'وواحد دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا واحد دقائق مساء'), '19:59', 'إلا واحد دقائق');
eq(zstd.normalize24HourTime('الثامنة وواحدة دقيقة مساء'), '20:01', 'وواحدة دقيقة');
eq(zstd.normalize24HourTime('الثامنة واتنين دقائق مساء'), '20:02', 'واتنين دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين دقائق مساء'), '19:58', 'إلا اتنين دقائق');
eq(zstd.normalize24HourTime('الثامنة واثنين دقايق مساء'), '20:02', 'واثنين دقايق');
eq(zstd.normalize24HourTime('الثامنة واتنين دقيقة مساء'), '20:02', 'واتنين دقيقة');
eq(zstd.normalize24HourTime('الثامنة وثمن ساعة مساء'), '20:08', 'وثمن ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثمن ساعة مساء'), '19:52', 'إلا ثمن ساعة');
eq(zstd.normalize24HourTime('الثامنة وتمن ساعة مساء'), '20:08', 'وتمن ساعة');
eq(zstd.normalize24HourTime('الثامنة وتسع ساعة مساء'), '20:07', 'وتسع ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا تسع ساعة مساء'), '19:53', 'إلا تسع ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلثين ساعة مساء'), '20:40', 'وثلثين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلثين ساعة مساء'), '19:20', 'إلا ثلثين ساعة');
eq(zstd.normalize24HourTime('الثامنة وتلتين ساعة مساء'), '20:40', 'وتلتين ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part…2', 'Teil…2', 'جزء أخير', 'جزء أخيرة',
  'جزء سادس', 'جزء سابع', 'جزء ثامن', 'جزء تاسع', 'جزء عاشر']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part:2)',
  'Friday - 20:20 - Gruppe A [Part:2]',
  'Friday - 20:20 - Gruppe A (Part_2)',
  'Friday - 20:20 - Gruppe A (Part#2)',
  'Friday - 20:20 - Gruppe A (Part/2)',
  'Friday - 20:20 - Gruppe A (Part.2)',
  'Friday - 20:20 - Gruppe A (Part…2)',
  'Friday - 20:20 - Gruppe A (Part–2)',
  'Friday - 20:20 - Gruppe A جزء_2',
  'Friday - 20:20 - Gruppe A جزء#2',
  'Friday - 20:20 - Gruppe A جزء/2',
  'Friday - 20:20 - Gruppe A جزء.2',
  'Friday - 20:20 - Gruppe A جزء…2',
  'Friday - 20:20 - Gruppe A جزء–2',
  'Friday - 20:20 - Gruppe A جزء—2',
  'Friday - 20:20 - Gruppe A جزء (2)',
  'Friday - 20:20 - Gruppe A جزء [2]',
  'Friday - 20:20 - Gruppe A جزء {2}',
  'Friday - 20:20 - Gruppe A [الجزء الأخير]', /* bare الجزء الأخير accepted since R129; bracketed stays terminal */
  'Gruppe A Part…2']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('(?:Part|Teil)\\s*[+~=@%&*|')
  && pySrc.includes('Part…2')
  && pySrc.includes('جزء_2 terminal'), 'py mirror suffix pin R124');
const storage: any = await import('../services/storageService');
for (const m of ['الهاتف مليان',
  'الجوال مليان',
  'الحاسوب مليان',
  'التليفون مليان',
  'الآيفون مليان',
  'الأندرويد مليان',
  'الهاتف اتملى',
  'الجوال اتملى',
  'الحاسوب اتملى',
  'الموبايل اتملأ',
  'الجهاز اتملأ',
  'الهارد اتملأ',
  'اتملأ التخزين',
  'اتملأت المساحة',
  'اتملأ الهارد',
  'خلصت المساحة',
  'خلص التخزين',
  'انتهت الذاكرة',
  'نفدت الذاكرة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['eliminated-wanted', 'liquidated-wanted',
  'uprooted-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['خامل مطلوب', 'خامل مطلوبة',
  'خاملة مطلوبة', 'خاملة مطلوب', 'راكد مطلوب', 'راكد مطلوبة',
  'راكدة مطلوبة', 'راكدة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round124Grain20261221: ${n} checks passed`);
