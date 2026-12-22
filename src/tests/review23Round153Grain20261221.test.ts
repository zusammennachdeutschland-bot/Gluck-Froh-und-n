import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R153 Grain/Zoom/sync/OTA/storage — NEW beyond R151+R152
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا عشرين ساعة = 120
 * fixed by hour-shift, و120 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every rooibosleaf..kawaleaf kin.
 * (2) <sound> homework -ist kin (nupeist..kissiist).
 * (3) فضيلة/بركة/وئام/انسجام..تهليل kin (جيد).
 * (4) hwDone وهو بيكنس السلم..وهو بيفتح التلاجة fresh tails
 *     + negations.
 * (5) 64-word venues (sweep {0,62}), bare 64-word venue,
 *     الدخول لدىإيّاك/لدىإيّاه..صوبإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x17) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .food/.travel/.music/.video bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Headteacher/Headmaster/Headmistress/Schoolmaster/
 *     Schoolmistress kin requires space (Superintendent/
 *     Principal kin probe).
 * (10) Zoom أعشارا عشرين/عشرون ساعة (=120, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCXXI–CCXXX, Part CCXXI of CCXXI,
 *     Teil CCXXI von CCXXI, الجزء الحادي والعشرون والمائتان..
 *     الثلاثون والمائتان, Part two-hundred-twenty-first..thirtieth,
 *     Teil zweihunderteinundzwanzigster..zweihundertdreißigster,
 *     جزء واحد وعشرين وميتين..تلاتين وميتين polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية قطنية..رخامية +
 *     تخزين/قرص متبقي قطني..رخامي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone مخاصم/مشاكس/معاكس/مناوئ..مقذع مطلوب(ة) and
 *     ملحق/مترجم/محرر/صحفي..رائد مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round153Grain20261221.test.ts */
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
for (const w of ["rooibosleaf", "hibiscusleaf", "jasmineleaf", "gardenialeaf", "magnolialeaf", "camellialeaf", "azalealeaf", "rhododendronleaf", "hydrangealeaf", "bougainvillealeaf", "frangipanileaf", "plumerialeaf", "oleanderleaf", "eucalyptusleaf", "teatreeleaf", "manukaleaf", "kawakawaleaf", "horopitoleaf", "koromikoleaf", "kawaleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["nupeist", "idomaist", "ebiraist", "igalaist", "jukunist", "kanuriist", "shuwaist", "tuaregist", "songhaiist", "mandinkaist", "sererist", "diolaist", "balantaist", "manjakuist", "papelist", "temneist", "mendeist", "limbaist", "bijagosist", "kissiist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["فضيلة", "بركة", "وئام", "انسجام", "تناغم", "اغتباط", "رضوان", "غفران", "عفو", "تضامن", "تكافل", "معروف", "طلاقة", "أريحية", "إنابة", "توبة", "استغفار", "ذكر", "تسبيح", "تهليل"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيكنس السلم", "وهو بيمسح الشباك", "وهو بيرتب الدولاب", "وهو بينضف المطبخ", "وهو بيشيل الشنطة", "وهو بيحرك الكرسي", "وهو بيعلق الستارة", "وهو بيشيل الستارة", "وهو بيولع البوتاجاز", "وهو بيطفي البوتاجاز", "وهو بيملا الإزازة", "وهو بيفرغ الإزازة", "وهو بيصب المية", "وهو بيشرب المية", "وهو بياكل الرز", "وهو بيقطع البطيخ", "وهو بيقشر البرتقال", "وهو بيخبط على الباب", "وهو بيرن الجرس", "وهو بيفتح التلاجة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["لدى", "بين", "خلال", "عبر", "ضد", "لدن", "إزاء", "تلقاء", "حيال", "شطر", "صوب"];
const venues = [venueWords('كلمة سر', 64),
  venueWords('باسورد', 64),
  ...venueBases.flatMap((b: string) => ["إيّاك", "إيّاه"].map((p: string) => `الدخول ${b}${p} الحلاق الأونلاين`))];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('{0,62}')
  && pySrc.includes('لدىإيّاك|')
  && pySrc.includes('صوبإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R153');
const seg153 = 'Countingest' + 'er'.repeat(17);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg153 + 'Count')
  .concat(['segment' + seg153 + 'sCount', 'segment' + seg153 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(17) + 'Count']);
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
for (const stem of ["luluvid", "vidmoly", "vidtube", "filed", "fastupload", "uploadfiles", "modsfire", "up4ever", "up-4ever", "vidhidepro", "filelions", "mixdrop", "streamtape", "doodstream"]) {
  for (const tld of ['food', 'travel', 'music', 'video']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'food'], ['vidmoly', 'travel'],
  ['up4ever', 'video']]) {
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
for (const s of ["Headteacher", "Headteachers", "Headmaster", "Headmasters", "Headmistress", "Headmistresses", "Schoolmaster", "Schoolmasters", "Schoolmistress", "Schoolmistresses"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['عشرين', 'عشرون']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:00', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا عشرين ساعة مساء'), '18:00', 'إلا أعشارا عشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا عشرين ساعة مساء'), '22:00', 'و أعشارا عشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا تسعة عشر ساعة مساء'), '21:54', 'أعشارا تسعة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CCXXI", "Teil CCXXI", "Part CCXXII", "Teil CCXXII", "Part CCXXIII", "Teil CCXXIII", "Part CCXXIV", "Teil CCXXIV", "Part CCXXV", "Teil CCXXV", "Part CCXXVI", "Teil CCXXVI", "Part CCXXVII", "Teil CCXXVII", "Part CCXXVIII", "Teil CCXXVIII", "Part CCXXIX", "Teil CCXXIX", "Part CCXXX", "Teil CCXXX", "Part CCXXI of CCXXI", "Teil CCXXI von CCXXI", "الجزء الحادي والعشرون والمائتان", "الجزء الثاني والعشرون والمائتان", "الجزء الثالث والعشرون والمائتان", "الجزء الرابع والعشرون والمائتان", "الجزء الخامس والعشرون والمائتان", "الجزء السادس والعشرون والمائتان", "الجزء السابع والعشرون والمائتان", "الجزء الثامن والعشرون والمائتان", "الجزء التاسع والعشرون والمائتان", "الجزء الثلاثون والمائتان", "Part two-hundred-twenty-first", "Part two-hundred-twenty-second", "Part two-hundred-twenty-third", "Part two-hundred-twenty-fourth", "Part two-hundred-twenty-fifth", "Part two-hundred-twenty-sixth", "Part two-hundred-twenty-seventh", "Part two-hundred-twenty-eighth", "Part two-hundred-twenty-ninth", "Part two-hundred-thirtieth", "Teil zweihunderteinundzwanzigster", "Teil zweihundertzweiundzwanzigster", "Teil zweihundertdreiundzwanzigster", "Teil zweihundertvierundzwanzigster", "Teil zweihundertfünfundzwanzigster", "Teil zweihundertsechsundzwanzigster", "Teil zweihundertsiebenundzwanzigster", "Teil zweihundertachtundzwanzigster", "Teil zweihundertneunundzwanzigster", "Teil zweihundertdreißigster", "جزء واحد وعشرين وميتين", "جزء اتنين وعشرين وميتين", "جزء تلاتة وعشرين وميتين", "جزء أربعة وعشرين وميتين", "جزء خمسة وعشرين وميتين", "جزء ستة وعشرين وميتين", "جزء سبعة وعشرين وميتين", "جزء تمانية وعشرين وميتين", "جزء تسعة وعشرين وميتين", "جزء تلاتين وميتين", "جزء الحادي والعشرون والمائتان من الحادي والعشرون والمائتان", "جزء الثاني والعشرون والمائتان من الثاني والعشرون والمائتان", "Part two-hundred-twenty-first of two-hundred-twenty-first", "Part two-hundred-twenty-second of two-hundred-twenty-second"]) {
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
ok(pySrc.includes('Part CCXXI')
  && pySrc.includes('الجزء الحادي والعشرون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R153');
const storage: any = await import('../services/storageService');
for (const m of [...["قطنية", "صوفية", "جلدية", "ورقية", "بلاستيكية", "معدنية", "خشبية", "زجاجية", "حديدية", "نحاسية", "ذهبية", "فضية", "برونزية", "رخامية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["قطنية", "صوفية", "جلدية", "ورقية", "بلاستيكية", "معدنية", "خشبية", "زجاجية", "حديدية", "نحاسية", "ذهبية", "فضية", "برونزية", "رخامية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["قطني", "صوفي", "جلدي", "ورقي", "بلاستيكي", "معدني", "خشبي", "زجاجي", "حديدي", "نحاسي", "ذهبي", "فضي", "برونزي", "رخامي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["قطني", "صوفي", "جلدي", "ورقي", "بلاستيكي", "معدني", "خشبي", "زجاجي", "حديدي", "نحاسي", "ذهبي", "فضي", "برونزي", "رخامي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["مخاصم", "مخاصمة"], ["مشاكس", "مشاكسة"], ["معاكس", "معاكسة"], ["مناوئ", "مناوئة"], ["قتال", "قتالة"], ["ذباح", "ذباحة"], ["متاجر", "متاجرة"], ["متملق", "متملقة"], ["مداهن", "مداهنة"], ["غاشم", "غاشمة"], ["زنديق", "زنديقة"], ["شحيح", "شحيحة"], ["منتهك", "منتهكة"], ["مستبيح", "مستبيحة"], ["هاتك", "هاتكة"], ["فاضح", "فاضحة"], ["مشهر", "مشهرة"], ["مقذع", "مقذعة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["ملحق", "ملحقة"], ["مترجم", "مترجمة"], ["محرر", "محررة"], ["صحفي", "صحفية"], ["مذيع", "مذيعة"], ["مخرج", "مخرجة"], ["مغني", "مغنية"], ["رسام", "رسامة"], ["نحات", "نحاتة"], ["موسيقي", "موسيقية"], ["عازف", "عازفة"], ["ملحن", "ملحنة"], ["مصور", "مصورة"], ["مبرمج", "مبرمجة"], ["مصمم", "مصممة"], ["محاسب", "محاسبة"], ["صيدلي", "صيدلية"], ["رائد", "رائدة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round153Grain20261221: ${n} checks passed`);
