import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R129 Grain/Zoom/sync/OTA/storage — NEW beyond R127+R128
 * (generic frames + sweep; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, [جزء+2]/{جزء=2}
 * terminal 20:20; Latin-venue glued stays partial, not recounted):
 * (1) What we … every Monday..Sunday, at dawn/dusk/sunrise/
 *     sunset/nightfall; اللي … في إجازة الصيف/الشتا/العيد,
 *     في رمضان/الصيف اللي فات/الجاي.
 * (2) <sound> homework afternoon/night/today/tomorrow,
 *     creative/research/practical/theoretical/review/drill/
 *     exam/pronunciation/composition/essay.
 * (3) خلاق/حاذق/حصيف/ناضر (ممتاز), متواضع/وفي/طموح/رشيد/
 *     سديد/مجد/حثيث/فعال/منتج/مثمر (جيد) vanished.
 * (4) بتركيز/بجد/باهتمام/بحماس/بنشاط/بإتقان/بمهارة/بعناية/
 *     باجتهاد/بمثابرة/بجدية adverb tails, بعد ما صحي
 *     + negations.
 * (5) thirteen-word venues, bare ten-word venues (sweep),
 *     تسجيل الدخول إلى/على/في, تسجيل دخول إلى, الدخول/دخول
 *     إلى, two-word prefix دليل استخدام/شرح طريقة/كيفية
 *     استخدام تسجيل الدخول labels leaked Grain+Zoom (+Python).
 * (6) segment/turn Account/Discount/Recount survived via the
 *     *Count exemption (…a-ccount); *Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) 4shared/hotfile/easybytez/rosefile/takefile/fboom/
 *     filefox/upload.ac bare links unharvestable (youtube/
 *     social bare-path and cloudflarestream/mediadelivery/
 *     invideo excluded).
 * (9) OTA Download/Update/Installation requires space/storage,
 *     يتطلب/يحتاج التنزيل (إلى) مساحة, مساحة القرص المطلوبة.
 * (10) Zoom bare عشر ساعة, سبعي/تسعي/عشري ساعة, أربعة/
 *     ثلاثة/خمسة/ستة أسباع, ثلاثة/خمسة/سبعة أثمان,
 *     أربعة/خمسة أتساع, ثلاثة/سبعة أعشار ساعة fell back.
 * (11) mirror الجزء الثاني/الثالث/الأخير, جزء 2 من 2,
 *     Part II/II, جزء II, الجزء II polluted runner group +
 *     Python; [جزء+2]/{جزء=2} terminal at 20:20.
 * (12) quota مليانة المساحة/الذاكرة, القرص الصلب ممتلئ,
 *     ممتلئة وحدة التخزين, ممتلئ محرك الأقراص.
 * (13) tombstone منتهي/مفسوخ/معزول/مفصول/موقوف/معطل/
 *     ممنوع/منبوذ مطلوب(ة) and مخفي/مستتر/هادئ/جامد/
 *     متجمد مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round129Grain20261221.test.ts */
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
for (const l of ['What we learned together every Monday',
  'What we learned together every Tuesday',
  'What we learned together every Wednesday',
  'What we learned together every Thursday',
  'What we learned together every Friday',
  'What we learned together every Saturday',
  'What we learned together every Sunday',
  'What we learned together at dawn',
  'What we learned together at dusk',
  'What we learned together at sunrise',
  'What we learned together at sunset',
  'What we learned together at nightfall',
  'اللي درسناه مع بعض في إجازة الصيف',
  'اللي درسناه مع بعض في إجازة الشتا',
  'اللي درسناه مع بعض في إجازة العيد',
  'اللي درسناه مع بعض في رمضان اللي فات',
  'اللي درسناه مع بعض في رمضان الجاي',
  'اللي درسناه مع بعض في الصيف اللي فات']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['afternoon', 'night', 'today', 'tomorrow',
  'creative', 'research', 'practical', 'theoretical', 'review',
  'drill', 'exam', 'pronunciation', 'composition', 'essay']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const [level, ar] of [['خلاق', 'ممتاز'], ['خلاقة', 'ممتاز'],
  ['حاذق', 'ممتاز'], ['حاذقة', 'ممتاز'],
  ['حصيف', 'ممتاز'], ['حصيفة', 'ممتاز'],
  ['ناضر', 'ممتاز'], ['ناضرة', 'ممتاز'],
  ['متواضع', 'جيد'], ['متواضعة', 'جيد'],
  ['وفي', 'جيد'], ['وفية', 'جيد'],
  ['طموح', 'جيد'], ['طموحة', 'جيد'],
  ['رشيد', 'جيد'], ['رشيدة', 'جيد'],
  ['سديد', 'جيد'], ['سديدة', 'جيد'],
  ['مجد', 'جيد'], ['مجدة', 'جيد'],
  ['حثيث', 'جيد'], ['حثيثة', 'جيد'],
  ['فعال', 'جيد'], ['فعالة', 'جيد'],
  ['منتج', 'جيد'], ['منتجة', 'جيد'],
  ['مثمر', 'جيد'], ['مثمرة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب بتركيز', 'عمل الواجب بجد',
  'عمل الواجب باهتمام', 'عمل الواجب بحماس',
  'عمل الواجب بنشاط', 'عمل الواجب بإتقان',
  'عمل الواجب بمهارة', 'عمل الواجب بعناية',
  'عمل الواجب باجتهاد', 'عمل الواجب بمثابرة',
  'عمل الواجب بجدية', 'عمل الواجب بعد ما صحي']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب بتركيز',
  'ما عملش الواجب بعد ما صحي']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الرائع الرائع الأونلاين',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق',
  'تسجيل الدخول إلى الحلاق الأونلاين',
  'تسجيل الدخول على الحلاق الأونلاين',
  'تسجيل الدخول في الحلاق الأونلاين',
  'تسجيل دخول إلى الحلاق الأونلاين',
  'الدخول إلى الحلاق الأونلاين',
  'دخول إلى الحلاق الأونلاين',
  'دليل استخدام تسجيل الدخول الحلاق الأونلاين',
  'شرح طريقة تسجيل دخول الحلاق الأونلاين',
  'كيفية استخدام تسجيل الدخول الحلاق الأونلاين'];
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
ok(pySrc.includes('تسجيل (?:ال)?دخول(?: (?:إلى|على|في))?')
  && Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 18 /* py bound now {0,84}: stronger than R129 pin, parity with JS */
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R129');
const keys = ['segmentAccount', 'turnAccount', 'segmentDiscount',
  'turnDiscount', 'segmentRecount', 'turnRecount'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentAccountCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentAccountCount, 4, 'privacy segmentAccountCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['4shared', 'com'], ['hotfile', 'com'],
['easybytez', 'com'], ['rosefile', 'net'],
['takefile', 'link'], ['fboom', 'me'],
['filefox', 'cc'], ['upload', 'ac']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['4shared', 'com'], ['hotfile', 'com'],
  ['upload', 'ac']]) {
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
for (const s of ['Download requires space: 5 MB',
  'Update requires storage: 5 MB',
  'Installation requires storage: 5 MB',
  'Install requires free space: 5 MB',
  'يتطلب التنزيل مساحة: 5 MB',
  'يحتاج التنزيل إلى مساحة: 5 MB',
  'يتطلب التحديث مساحة: 5 MB',
  'مساحة القرص المطلوبة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشر ساعة مساء'), '20:06', 'bare عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعي ساعة مساء'), '20:17', 'bare سبعي ساعة');
eq(zstd.normalize24HourTime('الثامنة تسعي ساعة مساء'), '20:13', 'bare تسعي ساعة');
eq(zstd.normalize24HourTime('الثامنة عشري ساعة مساء'), '20:12', 'bare عشري ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أسباع ساعة مساء'), '20:34', 'bare أربعة أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلاثة أسباع ساعة مساء'), '20:26', 'bare ثلاثة أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسة أسباع ساعة مساء'), '20:43', 'bare خمسة أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة ستة أسباع ساعة مساء'), '20:51', 'bare ستة أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلاثة أثمان ساعة مساء'), '20:23', 'bare ثلاثة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسة أثمان ساعة مساء'), '20:38', 'bare خمسة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعة أثمان ساعة مساء'), '20:53', 'bare سبعة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أتساع ساعة مساء'), '20:27', 'bare أربعة أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسة أتساع ساعة مساء'), '20:33', 'bare خمسة أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلاثة أعشار ساعة مساء'), '20:18', 'bare ثلاثة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعة أعشار ساعة مساء'), '20:42', 'bare سبعة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة وسبعة أثمان ساعة مساء'), '20:53', 'وسبعة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا سبعة أثمان ساعة مساء'), '19:07', 'إلا سبعة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['الجزء الثاني', 'الجزء الثالث', 'الجزء الأخير',
  'جزء 2 من 2', 'Part II/II', 'جزء II', 'الجزء II']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A [جزء+2]',
  'Friday - 20:20 - Gruppe A {جزء=2}',
  'Gruppe A الجزء الثاني']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('الجزء الثاني')
  && pySrc.includes('جزء 2 من 2')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R129');
const storage: any = await import('../services/storageService');
for (const m of ['مليانة المساحة', 'مليانة الذاكرة',
  'القرص الصلب ممتلئ', 'ممتلئة وحدة التخزين',
  'ممتلئ محرك الأقراص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['منتهي مطلوب', 'منتهي مطلوبة', 'منتهية مطلوبة', 'منتهية مطلوب',
  'مفسوخ مطلوب', 'مفسوخ مطلوبة', 'مفسوخة مطلوبة', 'مفسوخة مطلوب',
  'معزول مطلوب', 'معزول مطلوبة', 'معزولة مطلوبة', 'معزولة مطلوب',
  'مفصول مطلوب', 'مفصول مطلوبة', 'مفصولة مطلوبة', 'مفصولة مطلوب',
  'موقوف مطلوب', 'موقوف مطلوبة', 'موقوفة مطلوبة', 'موقوفة مطلوب',
  'معطل مطلوب', 'معطل مطلوبة', 'معطلة مطلوبة', 'معطلة مطلوب',
  'ممنوع مطلوب', 'ممنوع مطلوبة', 'ممنوعة مطلوبة', 'ممنوعة مطلوب',
  'منبوذ مطلوب', 'منبوذ مطلوبة', 'منبوذة مطلوبة', 'منبوذة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['مخفي مطلوب', 'مخفي مطلوبة', 'مخفية مطلوبة', 'مخفية مطلوب',
  'مستتر مطلوب', 'مستتر مطلوبة', 'مستترة مطلوبة', 'مستترة مطلوب',
  'هادئ مطلوب', 'هادئ مطلوبة', 'هادئة مطلوبة', 'هادئة مطلوب',
  'جامد مطلوب', 'جامد مطلوبة', 'جامدة مطلوبة', 'جامدة مطلوب',
  'متجمد مطلوب', 'متجمد مطلوبة', 'متجمدة مطلوبة', 'متجمدة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round129Grain20261221: ${n} checks passed`);
