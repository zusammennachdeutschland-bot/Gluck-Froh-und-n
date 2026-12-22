import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R128 Grain/Zoom/sync/OTA/storage — NEW beyond R126+R127
 * (generic frames + sweep; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, bracketed جزء<sep>2
 * terminal 20:20; Latin-venue glued stays partial, not recounted):
 * (1) What we … yesterday morning/afternoon, after/before lunch,
 *     at midnight, last/next Ramadan, every day/week, after/before
 *     the lesson, during summer holidays; اللي … كل يوم جمعة/سبت,
 *     عن طريق جوجل ميت/مايكروسوفت تيمز.
 * (2) <sound> homework morning/evening, compulsory/voluntary/
 *     remedial/enrichment/challenge/bonus/catch-up/make-up,
 *     spelling/dictation/translation/conjugation/memorization/
 *     handwriting, this class, last session, final/midterm,
 *     weekly quiz, spelling test, reading/listening comprehension,
 *     vocabulary quiz, grammar exercise, writing task, speaking
 *     practice.
 * (3) ماهر/مبدع (ممتاز), ملتزم/هادئ/مهذب/أمين/متعاون/إيجابي/
 *     منتبه (جيد) vanished.
 * (4) مع ابن خالته/بنت عمه, على الكنبة, في البلكونة/الحديقة,
 *     عند جده/عمته/خاله, بعد/قبل الضهر, بعد العصر, قبل الفجر,
 *     واجبات اليوم, بسرعة/بهدوء + negations.
 * (5) twelve-word venues, bare nine-word venues, any Arabic
 *     prefix + تسجيل الدخول/تسجيل دخول labels (دليل/شرح/كيفية/
 *     آلية/عملية/إجراء/متطلبات/شروط/نموذج/استمارة/زر/أيقونة/
 *     قائمة/نافذة/شاشة/واجهة/منصة/خدمة/نظام/تطبيق/موقع/كلمة)
 *     leaked Grain+Zoom (+Python).
 * (6) segment Room/Group/Student/Teacher/Homework/URL/Link/File/
 *     Image/Language/Topic/Subject/Level/Score/Grade/Date/Time/
 *     Duration/Start/End/Offset/Index/Position survived;
 *     *Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) filer/tezfiles/filejoker/mixdrop/streamtape/doodstream
 *     bare links unharvestable (youtube/social bare-path and
 *     cloudflarestream/mediadelivery/invideo excluded).
 * (9) OTA Installation size required, Space needed for
 *     installation, Free storage required, Download storage,
 *     Update space required, المساحة اللازمة للتثبيت, يلزم توفير
 *     مساحة للتثبيت, نحتاج مساحة للتحديث, مساحة خالية مطلوبة,
 *     المساحة الحرة المطلوبة, يتطلب التثبيت مساحة, يحتاج
 *     التثبيت إلى مساحة phrasing.
 * (10) Zoom ثلثا/ثلثي/سدسي/خمسي/ثمني ساعة (و/إلا/bare) and bare
 *     أربعة أخماس/ثلاثة أخماس/أربعة أسداس ساعة fell back.
 * (11) mirror bare Part third/fourth, Teil dritter/vierter,
 *     جزء 2/2, جزء 1/2, الجزء 2 polluted runner group + Python;
 *     [جزء،2]/{جزء|2}/(جزء-2) terminal at 20:20.
 * (12) quota ممتلئ الجهاز/التابلت/الموبايل/الهاتف/الكمبيوتر/
 *     المحمول/المتصفح.
 * (13) tombstone مستبعد/مقصى/منفي/مطرود/مشطوب/مرفوض/محظور
 *     مطلوب(ة) and معتزل/مغلق مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round128Grain20261221.test.ts */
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
for (const l of ['What we learned together yesterday morning',
  'What we learned together yesterday afternoon',
  'What we learned together after lunch',
  'What we learned together before lunch',
  'What we learned together at midnight',
  'What we learned together last Ramadan',
  'What we learned together next Ramadan',
  'What we learned together every day',
  'What we learned together every week',
  'What we learned together after the lesson',
  'What we learned together before the lesson',
  'What we learned together during summer holidays',
  'اللي درسناه مع بعض كل يوم جمعة',
  'اللي درسناه مع بعض كل يوم سبت',
  'اللي درسناه مع بعض عن طريق جوجل ميت',
  'اللي درسناه مع بعض عن طريق مايكروسوفت تيمز']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['morning', 'evening', 'compulsory', 'voluntary',
  'remedial', 'enrichment', 'challenge', 'bonus', 'catch-up',
  'make-up', 'spelling', 'dictation', 'translation',
  'conjugation', 'memorization', 'handwriting', 'this class',
  'last session', 'final', 'midterm', 'weekly quiz',
  'spelling test', 'reading comprehension',
  'listening comprehension', 'vocabulary quiz', 'grammar exercise',
  'writing task', 'speaking practice']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const [level, ar] of [['ماهر', 'ممتاز'], ['ماهرة', 'ممتاز'],
  ['مبدع', 'ممتاز'], ['مبدعة', 'ممتاز'],
  ['ملتزم', 'جيد'], ['ملتزمة', 'جيد'], ['هادئ', 'جيد'],
  ['هادئة', 'جيد'], ['مهذب', 'جيد'], ['مهذبة', 'جيد'],
  ['أمين', 'جيد'], ['أمينة', 'جيد'], ['متعاون', 'جيد'],
  ['متعاونة', 'جيد'], ['إيجابي', 'جيد'], ['إيجابية', 'جيد'],
  ['منتبه', 'جيد'], ['منتبهة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب مع ابن خالته', 'عمل الواجب مع بنت عمه',
  'عمل الواجب على الكنبة', 'عمل الواجب في البلكونة',
  'عمل الواجب في الحديقة', 'عمل الواجب عند جده',
  'عمل الواجب عند عمته', 'عمل الواجب عند خاله',
  'عمل الواجب بعد الضهر', 'عمل الواجب قبل الضهر',
  'عمل الواجب بعد العصر', 'عمل الواجب قبل الفجر',
  'عمل واجبات اليوم', 'عمل الواجب بسرعة', 'عمل الواجب بهدوء']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب على الكنبة',
  'نسي يجيب واجبات اليوم']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الرائع الأونلاين',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع',
  ...['دليل', 'شرح', 'كيفية', 'آلية', 'عملية', 'إجراء',
    'متطلبات', 'شروط', 'نموذج', 'استمارة', 'زر', 'أيقونة',
    'قائمة', 'نافذة', 'شاشة', 'واجهة', 'منصة', 'خدمة', 'نظام',
    'تطبيق', 'موقع', 'كلمة']
    .flatMap((x) => [x + ' تسجيل الدخول الحلاق الأونلاين',
      x + ' تسجيل دخول الحلاق الأونلاين'])];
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
ok(pySrc.includes('تسجيل (?:ال)?دخول')
  && Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 16 /* py bound now {0,84}: stronger than R128 pin, parity with JS */
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R128');
const keys = ['segmentRoom', 'segmentGroup', 'segmentStudent',
  'segmentTeacher', 'segmentHomework', 'segmentURL', 'segmentLink',
  'segmentFile', 'segmentImage', 'segmentLanguage', 'segmentTopic',
  'segmentSubject', 'segmentLevel', 'segmentScore', 'segmentGrade',
  'segmentDate', 'segmentTime', 'segmentDuration', 'segmentStart',
  'segmentEnd', 'segmentOffset', 'segmentIndex', 'segmentPosition'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentRoomCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentRoomCount, 4, 'privacy segmentRoomCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['filer', 'net'], ['tezfiles', 'com'],
['filejoker', 'net'], ['mixdrop', 'co'],
['streamtape', 'com'], ['doodstream', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['filer', 'net'], ['mixdrop', 'co'],
  ['doodstream', 'com']]) {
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
for (const s of ['Installation size required: 5 MB',
  'Space needed for installation: 5 MB',
  'Free storage required: 5 MB',
  'Download storage: 5 MB',
  'Update space required: 5 MB',
  'المساحة اللازمة للتثبيت: 5 MB',
  'يلزم توفير مساحة للتثبيت: 5 MB',
  'نحتاج مساحة للتحديث: 5 MB',
  'مساحة خالية مطلوبة: 5 MB',
  'المساحة الحرة المطلوبة: 5 MB',
  'يتطلب التثبيت مساحة: 5 MB',
  'يحتاج التثبيت إلى مساحة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة ثلثا ساعة مساء'), '20:40', 'bare ثلثا ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلثا ساعة مساء'), '20:40', 'وثلثا ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلثي ساعة مساء'), '20:40', 'bare ثلثي ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلثي ساعة مساء'), '20:40', 'وثلثي ساعة');
eq(zstd.normalize24HourTime('الثامنة سدسي ساعة مساء'), '20:20', 'bare سدسي ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسي ساعة مساء'), '20:24', 'bare خمسي ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمني ساعة مساء'), '20:15', 'bare ثمني ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أخماس ساعة مساء'), '20:48', 'bare أربعة أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلاثة أخماس ساعة مساء'), '20:36', 'bare ثلاثة أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أسداس ساعة مساء'), '20:40', 'bare أربعة أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلثا ساعة مساء'), '19:20', 'إلا ثلثا ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part third', 'Part fourth', 'Teil dritter',
  'Teil vierter', 'جزء 2/2', 'جزء 1/2', 'الجزء 2']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A [جزء،2]',
  'Friday - 20:20 - Gruppe A {جزء|2}',
  'Friday - 20:20 - Gruppe A (جزء-2)',
  'Gruppe A Part third']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('Part third')
  && pySrc.includes('جزء 2/2')
  && pySrc.includes('[جزء،2] terminal'), 'py mirror suffix pin R128');
const storage: any = await import('../services/storageService');
for (const m of ['ممتلئ الجهاز', 'ممتلئ التابلت', 'ممتلئ الموبايل',
  'ممتلئ الهاتف', 'ممتلئ الكمبيوتر', 'ممتلئ المحمول',
  'ممتلئ المتصفح']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['مستبعد مطلوب', 'مستبعد مطلوبة', 'مستبعدة مطلوبة', 'مستبعدة مطلوب',
  'مقصى مطلوب', 'مقصى مطلوبة', 'مقصية مطلوبة', 'مقصية مطلوب',
  'منفي مطلوب', 'منفي مطلوبة', 'منفية مطلوبة', 'منفية مطلوب',
  'مطرود مطلوب', 'مطرود مطلوبة', 'مطرودة مطلوبة', 'مطرودة مطلوب',
  'مشطوب مطلوب', 'مشطوب مطلوبة', 'مشطوبة مطلوبة', 'مشطوبة مطلوب',
  'مرفوض مطلوب', 'مرفوض مطلوبة', 'مرفوضة مطلوبة', 'مرفوضة مطلوب',
  'محظور مطلوب', 'محظور مطلوبة', 'محظورة مطلوبة', 'محظورة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['معتزل مطلوب', 'معتزل مطلوبة', 'معتزلة مطلوبة', 'معتزلة مطلوب',
  'مغلق مطلوب', 'مغلق مطلوبة', 'مغلقة مطلوبة', 'مغلقة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round128Grain20261221: ${n} checks passed`);
