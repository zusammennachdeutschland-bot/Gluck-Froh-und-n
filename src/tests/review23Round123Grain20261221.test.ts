import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R123 Grain/Zoom/sync/OTA/storage — NEW beyond R121+R122
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, (Part^2) terminal 20:20;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … last/this/next Friday, at/over weekend, holidays,
 *     last/this term, via/on Teams, through/using Zoom, remotely/
 *     virtually; اللي … على النت/عبر الإنترنت/عن بعد/في المعهد/
 *     الأكاديمية/بعد المدرسة/قبل+بعد الحصة/يوم الجمعة/الجمعة اللي
 *     فاتت/الأسبوع الماضي/الشهر الجاي/السنة دي tails.
 * (2) <sound> homework for-tonight/next-session/in-class/over+
 *     during holidays/this+next weekend/exercise(s)/next-week.
 * (3) عبقري/متقن/بارع/نابغة/استثنائي (ممتاز), يقظ/حريص/دقيق/فطن/نبيه (جيد).
 * (4) كله لوحده/بنفسه, في البيت, امبارح بالليل, كاملا/بالكامل/
 *     على أكمل وجه, واجب الأسبوع اللي فات/الحصة الماضية, كل/
 *     جميع الواجبات, واجباته كلها + negations.
 * (5) seven-word venues, bare four-word venues, رمز/كود/مفتاح
 *     الدخول + كلمة دخول labels leaked Grain+Zoom (+Python).
 * (6) segment Phrase/Sentence/Paragraph/Note/Comment/Remark/
 *     Annotation/Translation/Summary/ContentBody/Word/Verbatim
 *     survived; *Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) upload/workupload/sendgb/uptobox/rapidgator/…
 *     file-host bare links unharvestable (youtube/social bare-path
 *     and cloudflarestream/mediadelivery/invideo excluded).
 * (9) OTA Size is, Total download, حجم التحميل/تحميل التحديث/
 *     كلي/الداونلود/الأبديت, إجمالي الحجم, المساحة المطلوبة,
 *     Required/Space/Storage/Disk space phrasing.
 * (10) Zoom اربع/أربعة/تمان/ثمانية دقائق, خمس/سدس/سبع/عشر ساعة,
 *     تلات/ثلاثة/تلت أرباع ساعة fell back to 17:00 (20:20 kept).
 * (11) mirror bare Part^2/Part$2/Part?2/Part!2/Part'2/Part"2/
 *     Part`2, جزء ٢/جزء ثاني/جزء2 polluted runner group + Python;
 *     (Part^2)/[Part^2]/جزء^2/الجزء الثاني terminal at 20:20,
 *     standardized only.
 * (12) quota الهارد/الموبايل/الجهاز/التابلت/الكمبيوتر/اللابتوب
 *     مليان/اتملى/ممتلئ/خلص, ذاكرة الموبايل مليانة.
 * (13) tombstone annulled/revoked/voided/nullified/rescinded/
 *     repealed/abolished-wanted, ملغى/ملغاة/منهي مطلوب(ة) and
 *     cancelled/canceled/frozen/terminated/discontinued/
 *     superseded/on-hold-wanted, معلق/موقف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round123Grain20261221.test.ts */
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
for (const l of ['What we learned together last Friday',
  'What we learned together this Friday',
  'What we learned together next Friday',
  'What we learned together at the weekend',
  'What we learned together over the weekend',
  'What we learned together during the holidays',
  'What we learned together last term',
  'What we learned together this term',
  'What we learned via Teams today',
  'What we learned together on Teams',
  'What we learned through Zoom today',
  'What we learned using Zoom today',
  'What we learned together remotely',
  'What we learned together virtually',
  'اللي درسناه مع بعض على النت',
  'اللي درسناه مع بعض عبر الإنترنت',
  'اللي درسناه مع بعض عن بعد',
  'اللي درسناه مع بعض في المعهد',
  'اللي درسناه مع بعض في الأكاديمية',
  'اللي درسناه مع بعض بعد المدرسة',
  'اللي درسناه مع بعض قبل الحصة',
  'اللي درسناه مع بعض بعد الحصة',
  'اللي درسناه مع بعض يوم الجمعة',
  'اللي درسناه مع بعض الجمعة اللي فاتت',
  'اللي درسناه مع بعض الأسبوع الماضي',
  'اللي درسناه مع بعض الشهر الجاي',
  'اللي درسناه مع بعض السنة دي']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework for tonight: ذاكر الدرس',
  'Wham homework next session: ذاكر الدرس',
  'Wham homework in class: ذاكر الدرس',
  'Wham homework over the holidays: ذاكر الدرس',
  'Wham homework during the holidays: ذاكر الدرس',
  'Wham homework this weekend: ذاكر الدرس',
  'Wham homework next weekend: ذاكر الدرس',
  'Wham homework exercise tonight: ذاكر الدرس',
  'Wham homework exercises tonight: ذاكر الدرس',
  'Wham homework next week: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['عبقري', 'ممتاز'],
  ['عبقرية', 'ممتاز'],
  ['متقن', 'ممتاز'],
  ['متقنة', 'ممتاز'],
  ['بارع', 'ممتاز'],
  ['بارعة', 'ممتاز'],
  ['نابغة', 'ممتاز'],
  ['استثنائي', 'ممتاز'],
  ['استثنائية', 'ممتاز'],
  ['يقظ', 'جيد'],
  ['يقظة', 'جيد'],
  ['حريص', 'جيد'],
  ['حريصة', 'جيد'],
  ['دقيق', 'جيد'],
  ['دقيقة', 'جيد'],
  ['فطن', 'جيد'],
  ['فطنة', 'جيد'],
  ['نبيه', 'جيد'],
  ['نبيهة', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب كله لوحده', 'عمل الواجب كله بنفسه',
  'عمل الواجب في البيت', 'عمل الواجب امبارح بالليل',
  'عمل الواجب كاملا', 'عمل الواجب بالكامل',
  'عمل الواجب على أكمل وجه', 'عمل واجب الأسبوع اللي فات',
  'عمل واجب الحصة الماضية', 'عمل كل الواجبات',
  'عمل جميع الواجبات', 'عمل واجباته كلها',
  'عمل الواجب بتاع الأسبوع اللي فات']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب كله لوحده', 'ما عملش الواجب بالكامل',
  'ما عملش كل الواجبات', 'لم يعمل جميع الواجبات',
  'نسي يجيب واجب الأسبوع اللي فات']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الجميل الأونلاين',
  'كلمة سر مكتب البريد الرئيسي الكبير',
  'باسورد مكتب البريد الرئيسي الكبير',
  'رمز الدخول الحلاق الأونلاين',
  'كود الدخول الحلاق الأونلاين',
  'مفتاح الدخول الحلاق الأونلاين',
  'كلمة دخول الحلاق الأونلاين'];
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
ok(pySrc.includes('رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول')
  && pySrc.includes('{1,7}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R123');
const keys = ['segmentPhrase', 'turnPhrase',
  'segmentSentence', 'turnSentence', 'segmentParagraph',
  'segmentNote', 'turnNote', 'segmentComment', 'turnComment',
  'segmentRemark', 'segmentAnnotation', 'segmentTranslation',
  'segmentSummary', 'segmentContentBody', 'segmentWord',
  'segmentVerbatim'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentPhraseCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['upload', 'ee'], ['workupload', 'com'],
['sendgb', 'com'], ['uptobox', 'com'],
  ['rapidgator', 'net'], ['nitroflare', 'com'],
  ['turbobit', 'net'], ['filefactory', 'com'],
  ['depositfiles', 'com'], ['uploaded', 'net'],
  ['1fichier', 'com'], ['vikingfile', 'com'],
  ['buzzheavier', 'com'], ['filemail', 'com'],
  ['myairbridge', 'com'], ['sendthisfile', 'com'],
  ['internxt', 'com'], ['spideroak', 'com'], ['storj', 'io'],
  ['filebase', 'com'], ['transfer', 'it'], ['hexupload', 'net'],
  ['ddownload', 'com'], ['keep2share', 'cc'], ['proton', 'me'],
  ['elephantdrive', 'com'], ['carbonite', 'com'],
  ['web3', 'storage'], ['nft', 'storage'], ['fleek', 'co']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['upload', 'ee'], ['workupload', 'com'], ['proton', 'me']]) {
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
for (const s of ['Size is 5 MB',
  'Total download: 5 MB',
  'Required space: 5 MB',
  'Space required: 5 MB',
  'Storage required: 5 MB',
  'Disk space: 5 MB',
  'Space needed: 5 MB',
  'Needed space: 5 MB',
  'حجم التحميل: 5 MB',
  'حجم تحميل التحديث: 5 MB',
  'حجم كلي: 5 MB',
  'إجمالي الحجم: 5 MB',
  'المساحة المطلوبة: 5 MB',
  'حجم الداونلود: 5 MB',
  'حجم الأبديت: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة واربع دقائق مساء'), '20:04', 'واربع دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا اربع دقائق مساء'), '19:56', 'إلا اربع دقائق');
eq(zstd.normalize24HourTime('الثامنة واربعة دقايق مساء'), '20:04', 'واربعة دقايق');
eq(zstd.normalize24HourTime('الثامنة وأربعة دقايق مساء'), '20:04', 'وأربعة دقايق');
eq(zstd.normalize24HourTime('الثامنة وتمان دقائق مساء'), '20:08', 'وتمان دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا تمان دقائق مساء'), '19:52', 'إلا تمان دقائق');
eq(zstd.normalize24HourTime('الثامنة وثمانية دقايق مساء'), '20:08', 'وثمانية دقايق');
eq(zstd.normalize24HourTime('الثامنة وتمانية دقايق مساء'), '20:08', 'وتمانية دقايق');
eq(zstd.normalize24HourTime('الثامنة وخمس ساعة مساء'), '20:12', 'وخمس ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا خمس ساعة مساء'), '19:48', 'إلا خمس ساعة');
eq(zstd.normalize24HourTime('الثامنة وسدس ساعة مساء'), '20:10', 'وسدس ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا سدس ساعة مساء'), '19:50', 'إلا سدس ساعة');
eq(zstd.normalize24HourTime('الثامنة وسبع ساعة مساء'), '20:09', 'وسبع ساعة');
eq(zstd.normalize24HourTime('الثامنة وعشر ساعة مساء'), '20:06', 'وعشر ساعة');
eq(zstd.normalize24HourTime('الثامنة وتلات أرباع ساعة مساء'), '20:45', 'وتلات أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا تلات أرباع ساعة مساء'), '19:15', 'إلا تلات أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلاثة أرباع ساعة مساء'), '20:45', 'وثلاثة أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة وتلت أرباع ساعة مساء'), '20:45', 'وتلت أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part^2', 'Teil^2', 'Part$2', 'Part?2', 'Part!2',
  "Part'2", 'Part"2', 'Part`2', 'جزء ٢', 'جزء ثاني', 'جزء أول',
  'جزء2']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part^2)',
  'Friday - 20:20 - Gruppe A [Part^2]',
  'Friday - 20:20 - Gruppe A {Part^2}',
  'Friday - 20:20 - Gruppe A جزء^2',
  'Friday - 20:20 - Gruppe A (الجزء الثاني)', /* bare الجزء الثاني accepted since R129; bracketed stays terminal */
  'Gruppe A Part^2']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('(?:Part|Teil)\\s*[+~=@%&*|')
  && pySrc.includes('Part^2')
  && pySrc.includes('جزء^2 terminal'), 'py mirror suffix pin R123');
const storage: any = await import('../services/storageService');
for (const m of ['الهارد مليان',
  'الموبايل مليان',
  'الجهاز مليان',
  'التابلت مليان',
  'الكمبيوتر مليان',
  'اللابتوب مليان',
  'الهارد اتملى',
  'الموبايل اتملى',
  'الجهاز اتملى',
  'الهارد ممتلئ',
  'الموبايل ممتلئ',
  'الجهاز ممتلئ',
  'الهارد خلص',
  'الموبايل خلص',
  'ذاكرة الموبايل مليانة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['annulled-wanted', 'revoked-wanted', 'voided-wanted',
  'nullified-wanted', 'rescinded-wanted', 'repealed-wanted',
  'abolished-wanted', 'ملغى مطلوب', 'ملغى مطلوبة',
  'ملغاة مطلوبة', 'ملغاة مطلوب', 'منهي مطلوب', 'منهية مطلوبة']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['cancelled-wanted', 'canceled-wanted', 'frozen-wanted',
  'terminated-wanted', 'discontinued-wanted', 'superseded-wanted',
  'on-hold-wanted', 'معلق مطلوب', 'معلق مطلوبة',
  'معلقة مطلوبة', 'معلقة مطلوب', 'موقف مطلوب', 'موقف مطلوبة',
  'موقفة مطلوبة', 'موقفة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round123Grain20261221: ${n} checks passed`);
