import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R134 Grain/Zoom/sync/OTA/storage — NEW beyond R132+R133
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … each/every seminar/webinar/module/chapter/
 *     block/cycle/round/season/period/cohort/intake/batch/
 *     sitting/assembly/gathering/conference/convention/summit/
 *     symposium/colloquium/forum/panel/retreat/camp/course week/
 *     study week/exam week/break/recess, each summer/winter/
 *     spring/autumn/fall, every vacation; اللي … في نصف/ثلث
 *     السنة/الترم/العام, في عطلة الصيف/الشتا/نصف السنة/آخر
 *     السنة اللي فاتت.
 * (2) <sound> homework aesthetics/logic/rhetoric/culture/
 *     handout/paragraph/story/poem/song/video/audio/recording/
 *     memorisation/recitation/anatomy/physiology/biochemistry/
 *     genetics/microbiology/immunology/pathology/pharmacology/
 *     surgery/paediatrics/pediatrics/dentistry/nursing/
 *     architecture/agriculture/veterinary/journalism/tourism/
 *     hospitality/logistics/entrepreneurship.
 * (3) شاطر/هادي/رايق/مروق/فرفوش/ضحوك/أليف/أنيس/مؤنس/حبوب/
 *     محبوب/عزيز/غالي/نفيس/ثمين/فاخر/أنيق/شيك/مهندم/متناسق/
 *     متناسب/موزون/متزنة/راجح/ألمعي/ماهرا/متقن/محترف (جيد).
 * (4) hwDone الضحى/الظهر/الليل/النهار kin + negations.
 * (5) 26-word venues (sweep {0,24}), bare 26-word venue,
 *     الدخول وسط/جهة/ناحية/جانب/مقابل/يمين/شمال/يسار/أعلى/
 *     أسفل/نهاية/منتصف/أول/آخر/حذاء/تلو/رغم/نظرا/وفق/حسب/
 *     طبقا الحلاق login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countless/*countlessly/*countlessness +
 *     Count kin (segmentCountlessCount/
 *     segmentHeadcountlessCount/turnWordcountlessCount/…)
 *     survived via the *Count exemption; capital Count
 *     metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) vidlox/supervideo/waaw/netu/hqq/vudeo/clipwatching/
 *     aparat/vshare/filerio/dropapk/apkadmin/openload/oload/
 *     verystream/gounlimited/vidup/vidcloud9/mcloud/
 *     vidstreaming/streamango/openloadmovies bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Data/Content/Backup/Restore/Sync/Transfer/Import/
 *     Export/Library/Media/Video/Audio/Document/Documents/
 *     Photos/Images requires space, Bundle requires/needs disk
 *     space, No free/disk space available.
 * (10) Zoom عشرين/عشرون ساعة (12, fraction dual) vs عشرين
 *     دقيقة (20) disambiguation, سبعون (17)/تسعون (13)
 *     nominative duals, ثلاثين/ثلاثون (30)/أربعين/أربعون
 *     (40)/ستين/ستون (60) ساعة, واحدا أتساعا/أعشارا,
 *     أتساعا/أعشارا واحدا, اتنين أعشارا ساعة.
 * (11) mirror Part/Teil XXXVI–XXXIX/XLI–XLV/L, Part XXXVI
 *     of XXXVI, Teil XXXVI von XXXVI, الجزء السادس/السابع/
 *     الثامن/التاسع والثلاثون, الجزء الحادي/الثاني والأربعون,
 *     Part thirty-sixth..thirty-ninth/forty-first, Teil
 *     sechsunddreißigster..neununddreißigster/
 *     einundvierzigster, جزء ستة/سبعة وثلاثين, جزء السادس
 *     والثلاثين من السادس والثلاثين, Part thirty-sixth of
 *     thirty-sixth polluted runner group + Python.
 * (12) quota مساحة/ذاكرة مشغولة/مستنفدة/غير متاحة + تخزين/
 *     قرص مشغول/مستنفد/غير متاح + مساحة خالصة/معدومة.
 * (13) tombstone تائه/عابر/مؤقت/سالف/ماض/قديم/عتيق/بال/
 *     مهترئ/فاسد/خرب/منقطع/متوقف/عاطل/ميت/متوفى/مرحوم/فقيد
 *     مطلوب(ة) and خفي/سري/مكتوم/منفرد/وحيد/ثابت/باق/خالد/
 *     محبوس/مسجون/محتجز/معتقل/أسير/مكبل/مصفد/مشنوق/مصلوب
 *     مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round134Grain20261221.test.ts */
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
for (const w of ['seminar', 'webinar', 'module', 'chapter',
  'block', 'cycle', 'round', 'season', 'period', 'cohort',
  'intake', 'batch', 'sitting', 'assembly', 'gathering',
  'conference', 'convention', 'summit', 'symposium',
  'colloquium', 'forum', 'panel', 'retreat', 'camp',
  'course week', 'study week', 'exam week', 'break', 'recess']) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['What we learned together each summer',
  'What we learned together each winter',
  'What we learned together each spring',
  'What we learned together each autumn',
  'What we learned together each fall',
  'What we learned together every vacation',
  'اللي درسناه مع بعض في نصف السنة',
  'اللي درسناه مع بعض في نصف الترم',
  'اللي درسناه مع بعض في ثلث السنة',
  'اللي درسناه مع بعض في ثلث الترم',
  'اللي درسناه مع بعض في نصف العام',
  'اللي درسناه مع بعض في ثلث العام',
  'اللي درسناه مع بعض في عطلة الصيف اللي فاتت',
  'اللي درسناه مع بعض في عطلة الشتا اللي فاتت',
  'اللي درسناه مع بعض في عطلة نصف السنة اللي فاتت',
  'اللي درسناه مع بعض في عطلة آخر السنة اللي فاتت']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['aesthetics', 'logic', 'rhetoric', 'culture',
  'handout', 'paragraph', 'story', 'poem', 'song', 'video',
  'audio', 'recording', 'memorisation', 'recitation', 'anatomy',
  'physiology', 'biochemistry', 'genetics', 'microbiology',
  'immunology', 'pathology', 'pharmacology', 'surgery',
  'paediatrics', 'pediatrics', 'dentistry', 'nursing',
  'architecture', 'agriculture', 'veterinary', 'journalism',
  'tourism', 'hospitality', 'logistics', 'entrepreneurship']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['شاطر', 'شاطرة', 'هادي', 'هادية',
  'رايق', 'رايقة', 'مروق', 'مروقة', 'فرفوش', 'فرفوشة',
  'ضحوك', 'ضحوكة', 'أليف', 'أليفة', 'أنيس', 'أنيسة',
  'مؤنس', 'مؤنسة', 'حبوب', 'حبوبة', 'محبوب', 'محبوبة',
  'عزيز', 'عزيزة', 'غالي', 'غالية', 'نفيس', 'نفيسة',
  'ثمين', 'ثمينة', 'فاخر', 'فاخرة', 'أنيق', 'أنيقة',
  'شيك', 'شيكة', 'مهندم', 'مهندمة', 'متناسق', 'متناسقة',
  'متناسب', 'متناسبة', 'موزون', 'موزونة', 'متزنة',
  'راجح', 'راجحة', 'ألمعي', 'ألمعية', 'ماهرا',
  'متقن', 'متقنة', 'محترف', 'محترفة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب الضحى', 'عمل الواجب الظهر',
  'عمل الواجب الليل', 'عمل الواجب النهار']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب الضحى', 'ما عملش الواجب الظهر',
  'ما عملش الواجب الليل', 'ما عملش الواجب النهار']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 26),
  venueWords('باسورد', 26),
  'الدخول وسط الحلاق الأونلاين',
  'الدخول جهة الحلاق الأونلاين',
  'الدخول ناحية الحلاق الأونلاين',
  'الدخول جانب الحلاق الأونلاين',
  'الدخول مقابل الحلاق الأونلاين',
  'الدخول يمين الحلاق الأونلاين',
  'الدخول شمال الحلاق الأونلاين',
  'الدخول يسار الحلاق الأونلاين',
  'الدخول أعلى الحلاق الأونلاين',
  'الدخول أسفل الحلاق الأونلاين',
  'الدخول نهاية الحلاق الأونلاين',
  'الدخول منتصف الحلاق الأونلاين',
  'الدخول أول الحلاق الأونلاين',
  'الدخول آخر الحلاق الأونلاين',
  'الدخول حذاء الحلاق الأونلاين',
  'الدخول تلو الحلاق الأونلاين',
  'الدخول رغم الحلاق الأونلاين',
  'الدخول نظرا الحلاق الأونلاين',
  'الدخول وفق الحلاق الأونلاين',
  'الدخول حسب الحلاق الأونلاين',
  'الدخول طبقا الحلاق الأونلاين'];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 28 /* py bound now {0,84}: stronger than R134 pin, parity with JS */
  && pySrc.includes('عند|مع|وسط|جهة|ناحية|جانب|مقابل|يمين|شمال|يسار|أعلى|أسفل|نهاية|منتصف|أول|آخر|حذاء|تلو|رغم|نظرا|وفق|حسب|طبقا|حساب')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R134');
const keys = ['segmentCountlessCount', 'segmentCountlesslyCount',
  'turnCountlessCount', 'turnCountlesslyCount',
  'segmentHeadcountlessCount', 'segmentHeadcountlesslyCount',
  'turnWordcountlessCount', 'turnWordcountlesslyCount',
  'segmentCharcountlessCount', 'segmentAcountlessCount',
  'segmentBcountlesslyCount', 'turnXcountlessCount',
  'segmentCountlessnessCount', 'turnCountlessnessCount',
  'segmentUncountlessCount', 'segmentNoncountlessCount',
  'segmentRecountlessCount', 'segmentDiscountlessCount'];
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
for (const h of [['vidlox', 'me'], ['supervideo', 'tv'],
['waaw', 'to'], ['netu', 'tv'], ['hqq', 'tv'], ['vudeo', 'io'],
['clipwatching', 'com'], ['aparat', 'com'], ['vshare', 'io'],
['filerio', 'in'], ['dropapk', 'to'], ['apkadmin', 'com'],
['openload', 'co'], ['oload', 'stream'], ['verystream', 'com'],
['gounlimited', 'to'], ['vidup', 'io'], ['vidcloud9', 'com'],
['mcloud', 'to'], ['vidstreaming', 'io'], ['streamango', 'com'],
['openloadmovies', 'net']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['vidlox', 'me'], ['openload', 'co'],
  ['aparat', 'com']]) {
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
for (const s of ['Data requires space: 5 MB',
  'Content requires space: 5 MB',
  'Backup requires space: 5 MB',
  'Restore requires space: 5 MB',
  'Sync requires space: 5 MB',
  'Transfer requires space: 5 MB',
  'Import requires space: 5 MB',
  'Export requires space: 5 MB',
  'Library requires space: 5 MB',
  'Media requires space: 5 MB',
  'Video requires space: 5 MB',
  'Audio requires space: 5 MB',
  'Document requires space: 5 MB',
  'Documents requires space: 5 MB',
  'Photos requires space: 5 MB',
  'Images requires space: 5 MB',
  'Bundle requires disk space: 5 MB',
  'Bundle needs disk space: 5 MB',
  'No free space available: 5 MB',
  'No disk space available: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وعشرين ساعة مساء'), '20:12', 'dual وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة وعشرون ساعة مساء'), '20:12', 'dual وعشرون ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين ساعة مساء'), '20:12', 'bare عشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا عشرين ساعة مساء'), '19:48', 'إلا عشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة وعشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا عشرين دقيقة مساء'), '19:40', 'إلا عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('الثامنة وسبعون ساعة مساء'), '20:17', 'dual وسبعون ساعة');
eq(zstd.normalize24HourTime('الثامنة وتسعون ساعة مساء'), '20:13', 'dual وتسعون ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلاثين ساعة مساء'), '20:30', 'وثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلاثون ساعة مساء'), '20:30', 'وثلاثون ساعة');
eq(zstd.normalize24HourTime('الثامنة وأربعين ساعة مساء'), '20:40', 'وأربعين ساعة');
eq(zstd.normalize24HourTime('الثامنة وأربعون ساعة مساء'), '20:40', 'وأربعون ساعة');
eq(zstd.normalize24HourTime('الثامنة وستين ساعة مساء'), '21:00', 'وستين ساعة');
eq(zstd.normalize24HourTime('الثامنة وستون ساعة مساء'), '21:00', 'وستون ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثين ساعة مساء'), '19:30', 'إلا ثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أربعين ساعة مساء'), '19:20', 'إلا أربعين ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أتساعا ساعة مساء'), '20:07', 'acc واحدا أتساعا ساعة');
eq(zstd.normalize24HourTime('الثامنة أتساعا واحدا ساعة مساء'), '20:07', 'acc أتساعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أعشارا ساعة مساء'), '20:06', 'acc واحدا أعشارا ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا واحدا ساعة مساء'), '20:06', 'acc أعشارا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أعشارا ساعة مساء'), '20:12', 'واتنين أعشارا ساعة');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part XXXVI', 'Part XXXVII', 'Part XXXVIII',
  'Part XXXIX', 'Part XLI', 'Part XLII', 'Part XLIII',
  'Part XLIV', 'Part XLV', 'Part L', 'Teil XXXVI',
  'Teil XXXVII', 'Teil XXXVIII', 'Teil XXXIX', 'Teil XLI',
  'Part XXXVI of XXXVI', 'Teil XXXVI von XXXVI',
  'الجزء السادس والثلاثون', 'الجزء السابع والثلاثون',
  'الجزء الثامن والثلاثون', 'الجزء التاسع والثلاثون',
  'الجزء الحادي والأربعون', 'الجزء الثاني والأربعون',
  'Part thirty-sixth', 'Part thirty-seventh',
  'Part thirty-eighth', 'Part thirty-ninth',
  'Part forty-first',
  'Teil sechsunddreißigster', 'Teil siebenunddreißigster',
  'Teil achtunddreißigster', 'Teil neununddreißigster',
  'Teil einundvierzigster',
  'جزء ستة وثلاثين', 'جزء سبعة وثلاثين',
  'جزء السادس والثلاثين من السادس والثلاثين',
  'Part thirty-sixth of thirty-sixth']) {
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
ok(pySrc.includes('Part XXXVI')
  && pySrc.includes('الجزء السادس والثلاثون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R134');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة مشغولة', 'تخزين مشغول', 'قرص مشغول',
  'ذاكرة مشغولة', 'مساحة مستنفدة', 'تخزين مستنفد',
  'قرص مستنفد', 'ذاكرة مستنفدة', 'مساحة خالصة',
  'مساحة معدومة', 'مساحة غير متاحة', 'تخزين غير متاح',
  'قرص غير متاح', 'ذاكرة غير متاحة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['تائه', 'تائهة'], ['عابر', 'عابرة'], ['مؤقت', 'مؤقتة'],
  ['سالف', 'سالفة'], ['ماض', 'ماضية'], ['قديم', 'قديمة'],
  ['عتيق', 'عتيقة'], ['بال', 'بالية'], ['مهترئ', 'مهترئة'],
  ['فاسد', 'فاسدة'], ['خرب', 'خربة'], ['منقطع', 'منقطعة'],
  ['متوقف', 'متوقفة'], ['عاطل', 'عاطلة'], ['ميت', 'ميتة'],
  ['متوفى', 'متوفاة'], ['مرحوم', 'مرحومة'], ['فقيد', 'فقيدة']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['خفي', 'خفية'], ['سري', 'سرية'], ['مكتوم', 'مكتومة'],
  ['منفرد', 'منفردة'], ['وحيد', 'وحيدة'], ['ثابت', 'ثابتة'],
  ['باق', 'باقية'], ['خالد', 'خالدة'], ['محبوس', 'محبوسة'],
  ['مسجون', 'مسجونة'], ['محتجز', 'محتجزة'], ['معتقل', 'معتقلة'],
  ['أسير', 'أسيرة'], ['مكبل', 'مكبلة'], ['مصفد', 'مصفدة'],
  ['مشنوق', 'مشنوقة'], ['مصلوب', 'مصلوبة']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round134Grain20261221: ${n} checks passed`);
