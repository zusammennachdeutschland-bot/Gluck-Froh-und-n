import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R130 Grain/Zoom/sync/OTA/storage — NEW beyond R128+R129
 * (generic frames + sweep; social/cloudflarestream/mediadelivery/
 * invideo bare-path not loosened, mirror standardized only,
 * [جزء+2]/{جزء=2} terminal; Latin-venue glued stays partial,
 * not recounted):
 * (1) What we … every year, each Monday/week/lesson, at
 *     daybreak/twilight/bedtime/lunchtime/dinnertime; اللي …
 *     في إجازة نص/آخر السنة, إجازة العيد الكبير/عيد الفطر/
 *     عيد الأضحى/عيد الميلاد, عطلة/اجازة الصيف, رمضان/العيد/
 *     الصيف/الشتا ده.
 * (2) <sound> homework <weekday>/holidays + subject kin
 *     phonics/cursive/tracing/coloring/art/music/science/math/
 *     history/geography/memorising/biology/chemistry/physics/…
 * (3) خبير/ضليع (ممتاز), مكافح/عازم/مصمم/حازم/جسور/مقدام/
 *     باسل/شهم/نبيل/رائد/قائد/ملهم/محفز/مشجع/داعم (جيد).
 * (4) hwDone بعد ما رجع البيت/صحي من النوم, بمساعدة أخوه/
 *     مامته, لوحده/من غير مساعدة خالص, النهاردة/امبارح العصر/
 *     المغرب/العشا, يوم السبت, كله على بعضه, في وقت قصير/
 *     طويل, من أول/تاني مرة, بمحاولات كتير, ب<adv> و<adv>
 *     tails + negations.
 * (5) 16+-word venues, bare 15-word venues (sweep {0,16}),
 *     الدخول/دخول للحلاق/من/بالحلاق/عبر/من خلال/حساب/لحساب
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn lowercase *count kin (Headcount/Bodycount/
 *     Wordcount/Charcount/Acount/…) survived via the *Count
 *     exemption; capital Count / _count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) freefilehosting/dailyuploads/uploadbaz/anonfile/upfiles/
 *     filepost.io/tempfiles.org bare links unharvestable
 *     (youtube/social + cloudflarestream/mediadelivery/invideo
 *     bare-path excluded).
 * (9) OTA Upgrade/Patch/Package/App requires space/storage,
 *     Download/Update/Installation needs space/storage.
 * (10) Zoom خمسة/تسعة/أربعة/ستة/ثمانية أعشار, سبعة/ثمانية
 *     أتساع, ستة/أربعة/اثنان أثمان, اثنان أسباع/أسداس/أخماس,
 *     سبعا/ثمنا/تسعا/عشرا/خمسا/سدسا ساعة fell back.
 * (11) mirror Part VI..X, Part/Teil III of/von III, جزء الثالث
 *     من الثالث, Part third of third, Part No./number, جزء/الجزء
 *     رقم, Part 1st/2nd/3rd, جزء تاني/تالت, الجزء التاني/
 *     التالت/الختامي polluted runner group + Python.
 * (12) quota مليان القرص, مليانة/امتلأت وحدة التخزين, مساحة/
 *     تخزين/قرص/وحدة تخزين/محرك أقراص ممتلئ(ة), مساحة/ذاكرة
 *     مليانة.
 * (13) tombstone منسوف/مقتلع/مطموس/ملاشى مطلوب(ة) and صامت/
 *     ساكت/هاجع/غافل/منطفئ/منطفي/واقف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round130Grain20261221.test.ts */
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
for (const l of ['What we learned together every year',
  'What we learned together each Monday',
  'What we learned together each week',
  'What we learned together each lesson',
  'What we learned together at daybreak',
  'What we learned together at twilight',
  'What we learned together at bedtime',
  'What we learned together at lunchtime',
  'What we learned together at dinnertime',
  'اللي درسناه مع بعض في إجازة نص السنة',
  'اللي درسناه مع بعض في إجازة آخر السنة',
  'اللي درسناه مع بعض في إجازة العيد الكبير',
  'اللي درسناه مع بعض في إجازة عيد الفطر',
  'اللي درسناه مع بعض في إجازة عيد الأضحى',
  'اللي درسناه مع بعض في إجازة عيد الميلاد',
  'اللي درسناه مع بعض في عطلة الصيف',
  'اللي درسناه مع بعض في عطلة الشتا',
  'اللي درسناه مع بعض في اجازة الصيف',
  'اللي درسناه مع بعض في رمضان ده',
  'اللي درسناه مع بعض في العيد ده',
  'اللي درسناه مع بعض في الصيف ده',
  'اللي درسناه مع بعض في الشتا ده']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['Monday', 'Tuesday', 'Wednesday', 'Thursday',
  'Friday', 'Saturday', 'Sunday', 'holidays',
  'phonics', 'cursive', 'tracing', 'coloring', 'colouring',
  'art', 'music', 'science', 'math', 'maths', 'history',
  'geography', 'memorising', 'memorizing', 'biology',
  'chemistry', 'physics', 'religion', 'computing', 'drama',
  'dance', 'sport', 'sports', 'engineering', 'business',
  'economics', 'design', 'technology', 'media']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const [level, ar] of [['خبير', 'ممتاز'], ['خبيرة', 'ممتاز'],
  ['ضليع', 'ممتاز'], ['ضليعة', 'ممتاز'],
  ['مكافح', 'جيد'], ['مكافحة', 'جيد'],
  ['عازم', 'جيد'], ['عازمة', 'جيد'],
  ['مصمم', 'جيد'], ['مصممة', 'جيد'],
  ['حازم', 'جيد'], ['حازمة', 'جيد'],
  ['جسور', 'جيد'], ['جسورة', 'جيد'],
  ['مقدام', 'جيد'], ['مقدامة', 'جيد'],
  ['باسل', 'جيد'], ['باسلة', 'جيد'],
  ['شهم', 'جيد'], ['شهمة', 'جيد'],
  ['نبيل', 'جيد'], ['نبيلة', 'جيد'],
  ['رائد', 'جيد'], ['رائدة', 'جيد'],
  ['قائد', 'جيد'], ['قائدة', 'جيد'],
  ['ملهم', 'جيد'], ['ملهمة', 'جيد'],
  ['محفز', 'جيد'], ['محفزة', 'جيد'],
  ['مشجع', 'جيد'], ['مشجعة', 'جيد'],
  ['داعم', 'جيد'], ['داعمة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب بعد ما رجع البيت',
  'عمل الواجب بعد ما صحي من النوم',
  'عمل الواجب بمساعدة أخوه', 'عمل الواجب بمساعدة مامته',
  'عمل الواجب لوحده خالص', 'عمل الواجب من غير مساعدة خالص',
  'عمل الواجب النهاردة العصر', 'عمل الواجب امبارح العصر',
  'عمل الواجب امبارح المغرب', 'عمل الواجب امبارح العشا',
  'عمل الواجب يوم السبت', 'عمل الواجب كله على بعضه',
  'عمل الواجب في وقت قصير', 'عمل الواجب في وقت طويل',
  'عمل الواجب من أول مرة', 'عمل الواجب من تاني مرة',
  'عمل الواجب بمحاولات كتير', 'عمل الواجب بصبر وجلد',
  'عمل الواجب بهدوء وتركيز', 'عمل الواجب بسرعة ودقة',
  'عمل الواجب بجد واجتهاد']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب بعد ما رجع البيت',
  'ما عملش الواجب بمساعدة أخوه',
  'ما عملش الواجب بصبر وجلد',
  'ما عملش الواجب يوم السبت']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الرائع الرائع الجميل الرائع الأونلاين',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الرائع الرائع الجميل الرائع الجميل الأونلاين',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الجميل الرائع الجميل الرائع الجميل الرائع',
  'الدخول للحلاق الأونلاين', 'دخول للحلاق الأونلاين',
  'الدخول من الحلاق الأونلاين', 'دخول من الحلاق الأونلاين',
  'الدخول بالحلاق الأونلاين', 'دخول بالحلاق الأونلاين',
  'الدخول عبر الحلاق الأونلاين', 'دخول عبر الحلاق الأونلاين',
  'الدخول من خلال الحلاق الأونلاين',
  'دخول من خلال الحلاق الأونلاين',
  'دخول حساب الحلاق الأونلاين',
  'الدخول لحساب الحلاق الأونلاين'];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 20 /* py bound now {0,84}: stronger than R130 pin, parity with JS */
  && pySrc.includes('من خلال|تحت إشراف')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R130');
const keys = ['segmentHeadcount', 'turnHeadcount',
  'segmentBodycount', 'segmentWordcount', 'turnWordcount',
  'segmentCharcount', 'segmentAcount', 'segmentBcount',
  'segmentCcount', 'segmentXcount', 'segmentEncount',
  'turnAcount'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentAccountCount: 9, segment_head_count: 7, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentAccountCount, 9, 'privacy segmentAccountCount kept');
eq(clean.segment_head_count, 7, 'privacy segment_head_count kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['freefilehosting', 'com'],
['dailyuploads', 'net'], ['uploadbaz', 'com'],
['anonfile', 'com'], ['upfiles', 'com'],
['filepost', 'io'], ['tempfiles', 'org']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['freefilehosting', 'com'],
  ['anonfile', 'com'], ['tempfiles', 'org']]) {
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
for (const s of ['Upgrade requires space: 5 MB',
  'Patch requires storage: 5 MB',
  'Package requires space: 5 MB',
  'App requires storage: 5 MB',
  'Download needs space: 5 MB',
  'Update needs storage: 5 MB',
  'Installation needs space: 5 MB',
  'Install needs free space: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة خمسة أعشار ساعة مساء'), '20:30', 'bare خمسة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة تسعة أعشار ساعة مساء'), '20:54', 'bare تسعة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أعشار ساعة مساء'), '20:24', 'bare أربعة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة ستة أعشار ساعة مساء'), '20:36', 'bare ستة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمانية أعشار ساعة مساء'), '20:48', 'bare ثمانية أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعة أتساع ساعة مساء'), '20:47', 'bare سبعة أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمانية أتساع ساعة مساء'), '20:53', 'bare ثمانية أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة ستة أثمان ساعة مساء'), '20:45', 'bare ستة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة أربعة أثمان ساعة مساء'), '20:30', 'bare أربعة أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة اثنان أثمان ساعة مساء'), '20:15', 'bare اثنان أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة اثنين أثمان ساعة مساء'), '20:15', 'bare اثنين أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة اثنان أسباع ساعة مساء'), '20:17', 'bare اثنان أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة اثنان أسداس ساعة مساء'), '20:20', 'bare اثنان أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة اثنان أخماس ساعة مساء'), '20:24', 'bare اثنان أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعا ساعة مساء'), '20:09', 'bare سبعا ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمنا ساعة مساء'), '20:08', 'bare ثمنا ساعة');
eq(zstd.normalize24HourTime('الثامنة تسعا ساعة مساء'), '20:07', 'bare تسعا ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرا ساعة مساء'), '20:06', 'bare عشرا ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسا ساعة مساء'), '20:12', 'bare خمسا ساعة');
eq(zstd.normalize24HourTime('الثامنة سدسا ساعة مساء'), '20:10', 'bare سدسا ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسة أعشار ساعة مساء'), '20:30', 'وخمسة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا خمسة أعشار ساعة مساء'), '19:30', 'إلا خمسة أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part VI', 'Part VII', 'Part VIII', 'Part IX',
  'Part X', 'Part III of III', 'Teil III von III',
  'جزء الثالث من الثالث', 'Part third of third',
  'Part No. 3', 'Part No 3', 'Part number 3', 'Teil Nummer 3',
  'جزء رقم 3', 'الجزء رقم 3',
  'Part 1st', 'Part 2nd', 'Part 3rd',
  'جزء تاني', 'جزء تالت', 'الجزء التاني', 'الجزء التالت',
  'الجزء الختامي']) {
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
ok(pySrc.includes('Part VI')
  && pySrc.includes('جزء رقم')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R130');
const storage: any = await import('../services/storageService');
for (const m of ['مليان القرص', 'مليانة وحدة التخزين',
  'امتلأت وحدة التخزين', 'مساحة ممتلئة', 'تخزين ممتلئ',
  'قرص ممتلئ', 'وحدة تخزين ممتلئة', 'محرك أقراص ممتلئ',
  'مساحة مليانة', 'ذاكرة مليانة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['منسوف مطلوب', 'منسوف مطلوبة', 'منسوفة مطلوبة', 'منسوفة مطلوب',
  'مقتلع مطلوب', 'مقتلع مطلوبة', 'مقتلعة مطلوبة', 'مقتلعة مطلوب',
  'مطموس مطلوب', 'مطموس مطلوبة', 'مطموسة مطلوبة', 'مطموسة مطلوب',
  'ملاشى مطلوب', 'ملاشى مطلوبة', 'ملاشاة مطلوبة', 'ملاشاة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['صامت مطلوب', 'صامت مطلوبة', 'صامتة مطلوبة', 'صامتة مطلوب',
  'ساكت مطلوب', 'ساكت مطلوبة', 'ساكتة مطلوبة', 'ساكتة مطلوب',
  'هاجع مطلوب', 'هاجع مطلوبة', 'هاجعة مطلوبة', 'هاجعة مطلوب',
  'غافل مطلوب', 'غافل مطلوبة', 'غافلة مطلوبة', 'غافلة مطلوب',
  'منطفئ مطلوب', 'منطفئ مطلوبة', 'منطفئة مطلوبة', 'منطفئة مطلوب',
  'منطفي مطلوب', 'منطفي مطلوبة', 'منطفية مطلوبة', 'منطفية مطلوب',
  'واقف مطلوب', 'واقف مطلوبة', 'واقفة مطلوبة', 'واقفة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round130Grain20261221: ${n} checks passed`);
