import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R131 Grain/Zoom/sync/OTA/storage — NEW beyond R129+R130
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … each morning/evening/afternoon/night/weekend/
 *     holiday/vacation/session/course/unit/term/semester,
 *     every session; اللي … في أول/نص/آخر الأسبوع/الترم/السنة,
 *     في الترم الأول/التاني/التالت, في السنة الدراسية/العام
 *     الدراسي, في إجازة نص/آخر السنة الجاية.
 * (2) <sound> homework weekdays/term/semester/vacation/break/
 *     civics/ethics/philosophy/psychology/sociology/literature/
 *     poetry/algebra/geometry/arithmetic/conversation/classwork/
 *     coursework/lesson/unit/chapter/module/yesterday.
 * (3) سخي/متسامح/مرتب/معطاء/جواد/عريق/راسخ/ثابت/متزن/متأني/
 *     رشيق/عميق/واسع/شامل/كامل/تام/مدرك/متقبل/منفتح/فضولي/
 *     مستكشف/باحث/قارئ/كاتب/متحدث/مستمع (جيد).
 * (4) hwDone بسرعة كبيرة/شديدة, بهدوء/بتركيز تام, في خمس/عشر
 *     دقايق, من أول/تاني محاولة, أثناء/خلال/وقت الحصة/الدرس,
 *     في أول/آخر/نص اليوم/الحصة, نص الليل, الفجر, وقت الفجر,
 *     بخط إيده/جميل/مرتب + negations.
 * (5) 18–21-word venues (sweep {0,18}), bare 18/19-word venues,
 *     الدخول/دخول عند/مع/عن طريق الحلاق login-label kin leaked
 *     Grain+Zoom (+Python).
 * (6) segment/turn *counted/*counts + Count kin
 *     (segmentCountedCount/segmentHeadcountedCount/
 *     turnWordcountsCount/…) survived via the *Count exemption;
 *     capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) mexashare/sharemods/simfileshare/uploadrar/filedot/dood.to/
 *     streamvid/vidmoly/voe/filemoon/streamtape.to/drop.download/
 *     userscloud bare links unharvestable (youtube/social +
 *     cloudflarestream/mediadelivery/invideo bare-path excluded).
 * (9) OTA Version/Release/Build/File requires/needs space/
 *     storage, Insufficient/Not enough space/storage,
 *     التحديث يحتاج مساحة.
 * (10) Zoom واحد/واحدة أسباع/أثمان/أتساع/أعشار/أسداس/أخماس/
 *     أرباع/أثلاث/أنصاف ساعة, واحد سبع/ثمن ساعة fell back.
 * (11) mirror Part/Teil XI–XVI, Part XI of XI, Teil XI von XI,
 *     الجزء الحادي/الثاني/الثالث عشر, Part eleventh/twelfth,
 *     Teil elfter/zwölfter, جزء/الجزء تامن, جزء السادس/السابع
 *     من السادس/السابع, Part sixth/seventh of sixth/seventh
 *     polluted runner group + Python.
 * (12) quota لا/بدون مساحة, مساحة منعدمة, تخزين/قرص غير كاف,
 *     ذاكرة غير كافية, امتلاء المساحة/القرص/الذاكرة/التخزين.
 * (13) tombstone منعدم/زائل/مندثر/منقرض/مهلك/فاني/بائد/منقضي/
 *     خالص/منصرم مطلوب(ة) and محجوب/مستور/كامن/غائب/متخفي/
 *     منزوي/منعزل/منطوي/كسول/بطيء/ثقيل مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round131Grain20261221.test.ts */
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
for (const l of ['What we learned together each morning',
  'What we learned together each evening',
  'What we learned together each afternoon',
  'What we learned together each night',
  'What we learned together each weekend',
  'What we learned together each holiday',
  'What we learned together each vacation',
  'What we learned together each session',
  'What we learned together each course',
  'What we learned together each unit',
  'What we learned together each term',
  'What we learned together each semester',
  'What we learned together every session',
  'اللي درسناه مع بعض في أول الأسبوع',
  'اللي درسناه مع بعض في نص الأسبوع',
  'اللي درسناه مع بعض في آخر الأسبوع',
  'اللي درسناه مع بعض في أول الترم',
  'اللي درسناه مع بعض في آخر الترم',
  'اللي درسناه مع بعض في أول السنة',
  'اللي درسناه مع بعض في نص السنة',
  'اللي درسناه مع بعض في آخر السنة',
  'اللي درسناه مع بعض في الترم الأول',
  'اللي درسناه مع بعض في الترم التاني',
  'اللي درسناه مع بعض في الترم التالت',
  'اللي درسناه مع بعض في السنة الدراسية',
  'اللي درسناه مع بعض في العام الدراسي',
  'اللي درسناه مع بعض في إجازة نص السنة الجاية',
  'اللي درسناه مع بعض في إجازة آخر السنة الجاية']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['weekdays', 'term', 'semester', 'vacation',
  'break', 'civics', 'ethics', 'philosophy', 'psychology',
  'sociology', 'literature', 'poetry', 'algebra', 'geometry',
  'arithmetic', 'conversation', 'classwork', 'coursework',
  'lesson', 'unit', 'chapter', 'module', 'yesterday']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['سخي', 'سخية', 'متسامح', 'متسامحة',
  'مرتب', 'مرتبة', 'معطاء', 'جواد', 'عريق', 'راسخ', 'ثابت',
  'متزن', 'متأني', 'متأنية', 'رشيق', 'عميق', 'واسع', 'شامل',
  'كامل', 'تام', 'مدرك', 'مدركة', 'متقبل', 'منفتح', 'منفتحة',
  'فضولي', 'فضولية', 'مستكشف', 'باحث', 'باحثة', 'قارئ',
  'قارئة', 'كاتب', 'كاتبة', 'متحدث', 'متحدثة', 'مستمع',
  'مستمعة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب بسرعة كبيرة',
  'عمل الواجب بسرعة شديدة', 'عمل الواجب بهدوء تام',
  'عمل الواجب بتركيز تام', 'عمل الواجب في خمس دقايق',
  'عمل الواجب في عشر دقايق', 'عمل الواجب من أول محاولة',
  'عمل الواجب من تاني محاولة', 'عمل الواجب أثناء الحصة',
  'عمل الواجب أثناء الدرس', 'عمل الواجب خلال الحصة',
  'عمل الواجب وقت الحصة', 'عمل الواجب في أول اليوم',
  'عمل الواجب في آخر اليوم', 'عمل الواجب في نص اليوم',
  'عمل الواجب في أول الحصة', 'عمل الواجب في آخر الحصة',
  'عمل الواجب نص الليل', 'عمل الواجب الفجر',
  'عمل الواجب وقت الفجر', 'عمل الواجب بخط إيده',
  'عمل الواجب بخط جميل', 'عمل الواجب بخط مرتب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب بسرعة كبيرة',
  'ما عملش الواجب في خمس دقايق',
  'ما عملش الواجب أثناء الحصة',
  'ما عملش الواجب بخط إيده']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 18), venueWords('كلمة سر', 19),
  venueWords('كلمة سر', 20), venueWords('كلمة سر', 21),
  venueWords('باسورد', 18), venueWords('باسورد', 19),
  'الدخول عند الحلاق الأونلاين', 'دخول عند الحلاق الأونلاين',
  'الدخول مع الحلاق الأونلاين', 'دخول مع الحلاق الأونلاين',
  'الدخول عن طريق الحلاق الأونلاين',
  'دخول عن طريق الحلاق الأونلاين'];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 24 /* py bound now {0,84}: stronger than R131 pin, parity with JS */
  && pySrc.includes('عن طريق|من خلال|تحت إشراف|تحت رعاية|تحت مسؤولية|عن يد|صوب|نحو|تجاه|قبالة|قرب|أمام|خلف|وراء|فوق|تحت|داخل|خارج|حول|إزاء|حيال|تلقاء|شطر|قبل|أثناء|خلال|عقب|إثر|منذ|حتى|دون|غير|سوى|عدا|خلا|حاشا|من|عبر|عند|مع')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R131');
const keys = ['segmentCountedCount', 'segmentCountsCount',
  'turnCountedCount', 'turnCountsCount',
  'segmentHeadcountedCount', 'segmentHeadcountsCount',
  'turnWordcountedCount', 'turnWordcountsCount',
  'segmentCharcountedCount', 'segmentAcountedCount',
  'segmentBcountsCount', 'segmentXcountedCount'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentHeadcountCount: 9, segment_head_count: 7, return: 'T' };
for (const k of keys) entity[k] = 'T';
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) eq(clean[k], undefined, `privacy ${k} stripped`);
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentHeadcountCount, 9, 'privacy segmentHeadcountCount kept');
eq(clean.segment_head_count, 7, 'privacy segment_head_count kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['mexashare', 'com'], ['sharemods', 'com'],
['simfileshare', 'com'], ['uploadrar', 'com'],
['filedot', 'to'], ['dood', 'to'], ['streamvid', 'net'],
['vidmoly', 'to'], ['voe', 'sx'], ['filemoon', 'sx'],
['streamtape', 'to'], ['drop', 'download'],
['userscloud', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['mexashare', 'com'], ['voe', 'sx'],
  ['userscloud', 'com']]) {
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
for (const s of ['Version requires space: 5 MB',
  'Release requires space: 5 MB',
  'Build requires space: 5 MB',
  'File requires space: 5 MB',
  'Version needs space: 5 MB',
  'Release needs storage: 5 MB',
  'Build needs space: 5 MB',
  'File needs storage: 5 MB',
  'Insufficient space: 5 MB',
  'Insufficient storage: 5 MB',
  'Not enough space: 5 MB',
  'Not enough storage: 5 MB',
  'التحديث يحتاج مساحة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة واحد أسباع ساعة مساء'), '20:09', 'bare واحد أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أثمان ساعة مساء'), '20:08', 'bare واحد أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أتساع ساعة مساء'), '20:07', 'bare واحد أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أعشار ساعة مساء'), '20:06', 'bare واحد أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أسداس ساعة مساء'), '20:10', 'bare واحد أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أخماس ساعة مساء'), '20:12', 'bare واحد أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أرباع ساعة مساء'), '20:15', 'bare واحد أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أثلاث ساعة مساء'), '20:20', 'bare واحد أثلاث ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد أنصاف ساعة مساء'), '20:30', 'bare واحد أنصاف ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدة أسباع ساعة مساء'), '20:09', 'bare واحدة أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد سبع ساعة مساء'), '20:09', 'bare واحد سبع ساعة');
eq(zstd.normalize24HourTime('الثامنة واحد ثمن ساعة مساء'), '20:08', 'bare واحد ثمن ساعة');
eq(zstd.normalize24HourTime('الثامنة وواحد أسباع ساعة مساء'), '20:09', 'وواحد أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا واحد أسباع ساعة مساء'), '19:51', 'إلا واحد أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا واحد أثمان ساعة مساء'), '19:52', 'إلا واحد أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part XI', 'Part XII', 'Part XIII', 'Part XIV',
  'Part XV', 'Part XVI', 'Teil XI', 'Teil XII', 'Teil XIII',
  'Teil XIV', 'Part XI of XI', 'Teil XI von XI',
  'الجزء الحادي عشر', 'الجزء الثاني عشر', 'الجزء الثالث عشر',
  'Part eleventh', 'Part twelfth', 'Teil elfter', 'Teil zwölfter',
  'جزء تامن', 'الجزء التامن',
  'جزء السادس من السادس', 'جزء السابع من السابع',
  'Part sixth of sixth', 'Part seventh of seventh']) {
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
ok(pySrc.includes('Part XI')
  && pySrc.includes('الجزء الحادي عشر')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R131');
const storage: any = await import('../services/storageService');
for (const m of ['لا مساحة', 'بدون مساحة', 'مساحة منعدمة',
  'تخزين غير كاف', 'ذاكرة غير كافية', 'قرص غير كاف',
  'امتلاء المساحة', 'امتلاء القرص', 'امتلاء الذاكرة',
  'امتلاء التخزين']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['منعدم مطلوب', 'منعدم مطلوبة', 'منعدمة مطلوبة', 'منعدمة مطلوب',
  'زائل مطلوب', 'زائل مطلوبة', 'زائلة مطلوبة', 'زائلة مطلوب',
  'مندثر مطلوب', 'مندثر مطلوبة', 'مندثرة مطلوبة', 'مندثرة مطلوب',
  'منقرض مطلوب', 'منقرض مطلوبة', 'منقرضة مطلوبة', 'منقرضة مطلوب',
  'مهلك مطلوب', 'مهلك مطلوبة', 'مهلكة مطلوبة', 'مهلكة مطلوب',
  'فاني مطلوب', 'فاني مطلوبة', 'فانية مطلوبة', 'فانية مطلوب',
  'بائد مطلوب', 'بائد مطلوبة', 'بائدة مطلوبة', 'بائدة مطلوب',
  'منقضي مطلوب', 'منقضي مطلوبة', 'منقضية مطلوبة', 'منقضية مطلوب',
  'خالص مطلوب', 'خالص مطلوبة', 'خالصة مطلوبة', 'خالصة مطلوب',
  'منصرم مطلوب', 'منصرم مطلوبة', 'منصرمة مطلوبة', 'منصرمة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['محجوب مطلوب', 'محجوب مطلوبة', 'محجوبة مطلوبة', 'محجوبة مطلوب',
  'مستور مطلوب', 'مستور مطلوبة', 'مستورة مطلوبة', 'مستورة مطلوب',
  'كامن مطلوب', 'كامن مطلوبة', 'كامنة مطلوبة', 'كامنة مطلوب',
  'غائب مطلوب', 'غائب مطلوبة', 'غائبة مطلوبة', 'غائبة مطلوب',
  'متخفي مطلوب', 'متخفي مطلوبة', 'متخفية مطلوبة', 'متخفية مطلوب',
  'منزوي مطلوب', 'منزوي مطلوبة', 'منزوية مطلوبة', 'منزوية مطلوب',
  'منعزل مطلوب', 'منعزل مطلوبة', 'منعزلة مطلوبة', 'منعزلة مطلوب',
  'منطوي مطلوب', 'منطوي مطلوبة', 'منطوية مطلوبة', 'منطوية مطلوب',
  'كسول مطلوب', 'كسول مطلوبة', 'كسولة مطلوبة', 'كسولة مطلوب',
  'بطيء مطلوب', 'بطيء مطلوبة', 'بطيئة مطلوبة', 'بطيئة مطلوب',
  'ثقيل مطلوب', 'ثقيل مطلوبة', 'ثقيلة مطلوبة', 'ثقيلة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round131Grain20261221: ${n} checks passed`);
