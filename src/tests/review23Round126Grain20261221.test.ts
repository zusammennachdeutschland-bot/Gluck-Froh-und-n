import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R126 Grain/Zoom/sync/OTA/storage — NEW beyond R124+R125
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, (Part;2) terminal 20:20;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … two-word venue (school/sports hall, science lab,
 *     computer room, youth club, summer camp, main hall), next/
 *     last/this year, a month/three days/two weeks ago, previous
 *     week/month/term, during/over/in summer, at Christmas,
 *     through/using Google Meet/Microsoft Teams, via/on Skype/
 *     Webex/Discord/WhatsApp; اللي … خلال/بواسطة/باستخدام/في
 *     أثناء/طول/كل/من على/يوم weekday الجاي+اللي فاتت tails.
 * (2) <sound> homework due/by/for next month/week/term, this/next
 *     year, at/tomorrow night, next morning, over/during/for/in
 *     summer, for the group, reading/writing/listening/speaking/
 *     grammar/vocabulary/revision/practice/quiz/project/
 *     presentation/printable/written/oral.
 * (3) خرافي/فذة/نابغ (ممتاز), خلوق/شجاع/مبادر/دؤوبة/كريم/
 *     حنون/عطوف/بشوش/مرح/اجتماعي/قيادي/مثقف/واعي/ناضج/
 *     عاقل/راشد (جيد) vanished.
 * (4) مع زميله/زميلته/صديقه/صديقته/أصحابه/أخوه الصغير/
 *     أخته الكبيرة, من غير ما حد يطلب, أول/بعد ما رجع, قبل
 *     النوم, بعد العشا/الغدا/الفطار, في الأوضة, على المكتب,
 *     الصبح بدري, قبل ما يروح/بعد ما رجع من المدرسة, واجبات
 *     الأسبوع اللي فات + negations.
 * (5) ten-word venues, bare seven-word venues, بيانات/معلومات/
 *     كلمة/رقم/سر/شفرة/اسم/حساب/تفاصيل/عنوان/رابط/صفحة/
 *     بوابة/معرف/هوية/بطاقة/تصريح/إذن/كود/رمز/مفتاح تسجيل
 *     الدخول + بيانات/تفاصيل/كود/رمز/مفتاح/حساب/اسم/رقم
 *     تسجيل دخول labels leaked Grain+Zoom (+Python).
 * (6) segment Chapter/Section/Part/Piece/Portion/Block/Chunk/
 *     Unit/Item/Entry/Record/Memo survived; *Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) katfile/filespace/uploadgig/alfafile/clicknupload/
 *     usersdrive/megaup/filedropper/yourfilelink bare links
 *     unharvestable (youtube/social bare-path and
 *     cloudflarestream/mediadelivery/invideo excluded).
 * (9) OTA Disk/Free-disk/Available space required, مساحة
 *     التحديث, المساحة اللازمة للتنزيل, يلزم/يحتاج/مطلوب/لازم
 *     مساحة فارغة, نحتاج/يتطلب (التحديث) مساحة, المساحة
 *     المتاحة المطلوبة phrasing.
 * (10) Zoom خمسه/سته/سبعه/تمانيه/تسعه/عشره/تلاته دقيقة,
 *     bare الثامنة خمسة/خمس دقيقة, ربعين ساعة, خمسة أسداس/
 *     أربعة أخماس/ثلاثة أخماس/أربعة أسداس ساعة fell back.
 * (11) mirror bare Part 2 of 2/Teil 2 von 2/Part two/Teil zwei/
 *     جزء ثان/الأول/الاول/نهائي/ختامي, Part final/last, Teil
 *     letzter polluted runner group + Python; (Part;2)/[Part,2]/
 *     {Part:2}/(Teil;2), الجزء الثاني/الثالث terminal at 20:20.
 * (12) quota الماك/الويندوز مليان, امتلأ الكمبيوتر/اللابتوب/
 *     الماك/الويندوز, ممتلئ التخزين/الهارد verb-first.
 * (13) tombstone flushed/cleansed/sanitized/rinsed/washed-wanted
 *     and sleeping/asleep/resting/slumbering/dozing/napping-
 *     wanted, ساكن مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round126Grain20261221.test.ts */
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
for (const l of ['What we learned together in the school hall',
  'What we learned together in the sports hall',
  'What we learned together in the science lab',
  'What we learned together in the computer room',
  'What we learned together at the youth club',
  'What we learned together at the summer camp',
  'What we learned together in the main hall',
  'What we learned together next year',
  'What we learned together last year',
  'What we learned together this year',
  'What we learned together a month ago',
  'What we learned together three days ago',
  'What we learned together two weeks ago',
  'What we learned together in the previous week',
  'What we learned together in the previous month',
  'What we learned together in the previous term',
  'What we learned together during the summer',
  'What we learned together over the summer',
  'What we learned together in summer',
  'What we learned together at Christmas',
  'What we learned together through Google Meet',
  'What we learned together using Google Meet',
  'What we learned together through Microsoft Teams',
  'What we learned together via Skype today',
  'What we learned together on Skype',
  'What we learned together via Webex today',
  'What we learned together on Discord',
  'What we learned together via WhatsApp',
  'اللي درسناه مع بعض خلال الكورس',
  'اللي درسناه مع بعض خلال الحصة',
  'اللي درسناه مع بعض بواسطة زوم',
  'اللي درسناه مع بعض باستخدام زوم',
  'اللي درسناه مع بعض في أثناء الحصة',
  'اللي درسناه مع بعض طول الأسبوع',
  'اللي درسناه مع بعض كل يوم',
  'اللي درسناه مع بعض كل أسبوع',
  'اللي درسناه مع بعض يوم السبت الجاي',
  'اللي درسناه مع بعض يوم الجمعة اللي فاتت',
  'اللي درسناه مع بعض من على زوم',
  'اللي درسناه مع بعض بواسطة جوجل ميت',
  'اللي درسناه مع بعض خلال الدرس اللي فات']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['due next month', 'by next week', 'for next month',
  'this year', 'next year', 'at night', 'tomorrow night',
  'over the summer', 'during the summer', 'for the summer',
  'in summer', 'reading', 'writing', 'listening', 'speaking',
  'grammar', 'vocabulary', 'revision', 'practice', 'quiz',
  'project', 'presentation', 'printable', 'written', 'oral',
  'due next term', 'by next month', 'for the group', 'next morning']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const [level, ar] of [['خرافي', 'ممتاز'], ['خرافية', 'ممتاز'],
  ['فذة', 'ممتاز'], ['نابغ', 'ممتاز'],
  ['خلوق', 'جيد'], ['خلوقة', 'جيد'], ['شجاع', 'جيد'],
  ['شجاعة', 'جيد'], ['مبادر', 'جيد'], ['مبادرة', 'جيد'],
  ['دؤوبة', 'جيد'], ['كريم', 'جيد'], ['كريمة', 'جيد'],
  ['حنون', 'جيد'], ['حنونة', 'جيد'], ['عطوف', 'جيد'],
  ['عطوفة', 'جيد'], ['بشوش', 'جيد'], ['بشوشة', 'جيد'],
  ['مرح', 'جيد'], ['مرحة', 'جيد'], ['اجتماعي', 'جيد'],
  ['اجتماعية', 'جيد'], ['قيادي', 'جيد'], ['قيادية', 'جيد'],
  ['مثقف', 'جيد'], ['مثقفة', 'جيد'], ['واعي', 'جيد'],
  ['واعية', 'جيد'], ['ناضج', 'جيد'], ['ناضجة', 'جيد'],
  ['عاقل', 'جيد'], ['عاقلة', 'جيد'], ['راشد', 'جيد'],
  ['راشدة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب مع زميله', 'عمل الواجب مع زميلته',
  'عمل الواجب مع صديقه', 'عمل الواجب مع صديقته',
  'عمل الواجب مع أصحابه', 'عمل الواجب من غير ما حد يطلب',
  'عمل الواجب أول ما رجع', 'عمل الواجب بعد ما رجع',
  'عمل الواجب قبل النوم', 'عمل الواجب بعد العشا',
  'عمل الواجب بعد الغدا', 'عمل الواجب بعد الفطار',
  'عمل الواجب في الأوضة', 'عمل الواجب على المكتب',
  'عمل واجبات الأسبوع اللي فات', 'عمل الواجب مع أخوه الصغير',
  'عمل الواجب مع أخته الكبيرة', 'عمل الواجب الصبح بدري',
  'عمل الواجب قبل ما يروح المدرسة',
  'عمل الواجب بعد ما رجع من المدرسة']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش واجبات الأسبوع اللي فات',
  'نسي يجيب الواجب مع زميله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الممتاز الرائع الأنيق الأونلاين',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل',
  'باسورد مكتب البريد الرئيسي الكبير الجديد الرائع الجميل',
  ...['بيانات', 'معلومات', 'كلمة', 'رقم', 'سر', 'شفرة', 'اسم',
    'حساب', 'تفاصيل', 'عنوان', 'رابط', 'صفحة', 'بوابة', 'معرف',
    'هوية', 'بطاقة', 'تصريح', 'إذن', 'كود', 'رمز', 'مفتاح']
    .map((x) => x + ' تسجيل الدخول الحلاق الأونلاين'),
  ...['بيانات', 'تفاصيل', 'كود', 'رمز', 'مفتاح', 'حساب', 'اسم', 'رقم']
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
ok(pySrc.includes('بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول')
  && pySrc.includes('مفتاح تسجيل الدخول')
  && pySrc.includes('بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول')
  && pySrc.includes('{1,10}')
  && pySrc.includes('{0,6}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R126');
const keys = ['segmentChapter', 'segmentSection', 'segmentPart',
  'segmentPiece', 'segmentPortion', 'segmentBlock', 'segmentChunk',
  'segmentUnit', 'segmentItem', 'segmentEntry', 'segmentRecord',
  'segmentMemo'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentChapterCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentChapterCount, 4, 'privacy segmentChapterCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['katfile', 'com'], ['filespace', 'com'],
['uploadgig', 'com'], ['alfafile', 'net'],
['clicknupload', 'org'], ['usersdrive', 'com'],
  ['megaup', 'net'], ['filedropper', 'com'],
  ['yourfilelink', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['katfile', 'com'], ['megaup', 'net'],
  ['yourfilelink', 'com']]) {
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
for (const s of ['Disk space required: 5 MB',
  'Free disk space: 5 MB',
  'Available space required: 5 MB',
  'مساحة التحديث: 5 MB',
  'المساحة اللازمة للتنزيل: 5 MB',
  'يلزم مساحة فارغة: 5 MB',
  'يحتاج مساحة فارغة: 5 MB',
  'مطلوب مساحة فارغة: 5 MB',
  'لازم مساحة فارغة: 5 MB',
  'نحتاج مساحة: 5 MB',
  'يتطلب مساحة: 5 MB',
  'يتطلب التحديث مساحة: 5 MB',
  'المساحة المتاحة المطلوبة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وخمسه دقيقة مساء'), '20:05', 'وخمسه دقيقة');
eq(zstd.normalize24HourTime('الثامنة وسته دقيقة مساء'), '20:06', 'وسته دقيقة');
eq(zstd.normalize24HourTime('الثامنة وسبعه دقيقة مساء'), '20:07', 'وسبعه دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتمانيه دقيقة مساء'), '20:08', 'وتمانيه دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتسعه دقيقة مساء'), '20:09', 'وتسعه دقيقة');
eq(zstd.normalize24HourTime('الثامنة وعشره دقيقة مساء'), '20:10', 'وعشره دقيقة');
eq(zstd.normalize24HourTime('الثامنة وتلاته دقيقة مساء'), '20:03', 'وتلاته دقيقة');
eq(zstd.normalize24HourTime('الثامنة خمسة دقيقة مساء'), '20:05', 'bare خمسة دقيقة');
eq(zstd.normalize24HourTime('الثامنة خمس دقيقة مساء'), '20:05', 'bare خمس دقيقة');
eq(zstd.normalize24HourTime('الثامنة وربعين ساعة مساء'), '20:30', 'وربعين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ربعين ساعة مساء'), '19:30', 'إلا ربعين ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسة أسداس ساعة مساء'), '20:50', 'وخمسة أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة وأربعة أخماس ساعة مساء'), '20:48', 'وأربعة أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلاثة أخماس ساعة مساء'), '20:36', 'وثلاثة أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة وأربعة أسداس ساعة مساء'), '20:40', 'وأربعة أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part 2 of 2', 'Teil 2 von 2', 'Part two',
  'Teil zwei', 'جزء ثان', 'جزء الأول', 'جزء الاول',
  'Part final', 'Part last', 'Teil letzter',
  'جزء نهائي', 'جزء ختامي']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part;2)',
  'Friday - 20:20 - Gruppe A [Part,2]',
  'Friday - 20:20 - Gruppe A {Part:2}',
  'Friday - 20:20 - Gruppe A (Teil;2)',
  'Friday - 20:20 - Gruppe A (الجزء الثاني)', /* bare الجزء الثاني/الثالث accepted since R129; bracketed stays terminal */
  'Friday - 20:20 - Gruppe A [الجزء الثالث]',
  'Gruppe A Part two']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('Part 2 of 2')
  && pySrc.includes('جزء نهائي')
  && pySrc.includes('(Part;2) terminal'), 'py mirror suffix pin R126');
const storage: any = await import('../services/storageService');
for (const m of ['الماك مليان',
  'الويندوز مليان',
  'امتلأ الكمبيوتر',
  'امتلأ اللابتوب',
  'امتلأ الماك',
  'امتلأ الويندوز',
  'ممتلئ التخزين',
  'ممتلئ الهارد']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['flushed-wanted', 'cleansed-wanted',
  'sanitized-wanted', 'rinsed-wanted', 'washed-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['sleeping-wanted', 'asleep-wanted',
  'resting-wanted', 'slumbering-wanted', 'dozing-wanted',
  'napping-wanted',
  'ساكن مطلوب', 'ساكن مطلوبة', 'ساكنة مطلوبة', 'ساكنة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round126Grain20261221: ${n} checks passed`);
