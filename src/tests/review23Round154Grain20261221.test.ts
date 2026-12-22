import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R154 Grain/Zoom/sync/OTA/storage — NEW beyond R152+R153
 * (probe-first; already-working kin swapped fresh within family —
 * old stems .club/.site/.online/.store already harvested, so fresh
 * stems on those TLDs; social/cloudflarestream/mediadelivery/
 * invideo bare-path not loosened, mirror standardized only,
 * [جزء+2]/{جزء=2} terminal; Latin-venue glued + ثمانين/وتلاتين
 * ساعة ambiguous partials, و>=100 دقيقة downstream partial
 * (أعشارا واحد وعشرين ساعة = 126 fixed by hour-shift, و126
 * دقيقة itself still partial), مساحة متبقية alone not quota —
 * not recounted):
 * (1) What we … each/every baobableaf..mapleleaf kin.
 * (2) <sound> homework -ist kin (fulaniist..lubaist).
 * (3) تحميد/تكبير/تهجد/قيام..مباركة kin (جيد).
 * (4) hwDone وهو بيحلق دقنه..وهو بيحمر الفراخ fresh tails
 *     + negations.
 * (5) 66-word venues (sweep {0,64}), bare 66-word venue,
 *     الدخول ناحيةإيّاك/ناحيةإيّاه..صفحةإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x18) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems .club/.site/.online/.store bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Housemaster/Housemistress/Matron/Housemother/
 *     Houseparent kin requires space.
 * (10) Zoom أعشارا واحد وعشرين/وعشرون ساعة (=126, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCXXXI–CCXL, Part CCXXXI of CCXXXI,
 *     Teil CCXXXI von CCXXXI, الجزء الحادي والثلاثون والمائتان..
 *     الأربعون والمائتان, Part two-hundred-thirty-first..fortieth,
 *     Teil zweihunderteinunddreißigster..zweihundertvierzigster,
 *     جزء واحد وتلاتين وميتين..أربعين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية عاجية..خرسانية +
 *     تخزين/قرص متبقي عاجي..خرساني kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone متربص/متصيد/سابب/لاعن..مطارد مطلوب(ة) and
 *     روائي/باحث/مخترع/مكتشف..كهربائي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round154Grain20261221.test.ts */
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
for (const w of ["baobableaf", "kalmeghleaf", "giloyleaf", "vasakaleaf", "kanchanarleaf", "arjunaleaf", "ashokaleaf", "lodhraleaf", "shigruleaf", "nimbleaf", "betelleaf", "soursopleaf", "graviolaleaf", "elderleaf", "hawthornleaf", "lindenleaf", "birchleaf", "willowleaf", "oakleaf", "mapleleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["fulaniist", "sothoist", "tswanaist", "shonaist", "swahiliist", "kikuyuist", "luoist", "maasaiist", "amharaist", "afarist", "sidamaist", "gurageist", "harariist", "dinkaist", "nuerist", "shillukist", "bariist", "azandeist", "mangbetuist", "lubaist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["تحميد", "تكبير", "تهجد", "قيام", "صيام", "زكاة", "حج", "عمرة", "اعتكاف", "رباط", "جهاد", "استشهاد", "فداء", "نصرة", "مواساة", "عيادة", "تشييع", "تعزية", "تهنئة", "مباركة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيحلق دقنه", "وهو بيسرح شعره", "وهو بيلبس الشراب", "وهو بيقلع الجاكيت", "وهو بيربط الحزام", "وهو بيزرار القميص", "وهو بيقفل الشنطة", "وهو بيشيل الكتاب", "وهو بيقلب الصفحة", "وهو بيرسم الشمس", "وهو بيلبس النضارة", "وهو بيقلع النضارة", "وهو بياكل العيش", "وهو بيخيط الزرار", "وهو بيكسر البيضة", "وهو بيقلي البيض", "وهو بيسلق البطاطس", "وهو بيهرس البطاطس", "وهو بيعجن العجينة", "وهو بيحمر الفراخ"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["ناحية", "جهة", "وجهة", "قبلة", "ضفة", "حافة", "زاوية", "منطقة", "ساحة", "نقطة", "صفحة"];
const venues = [venueWords('كلمة سر', 66),
  venueWords('باسورد', 66),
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
ok(pySrc.includes('{0,64}')
  && pySrc.includes('ناحيةإيّاك|')
  && pySrc.includes('صفحةإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R154');
const seg154 = 'Countingest' + 'er'.repeat(18);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg154 + 'Count')
  .concat(['segment' + seg154 + 'sCount', 'segment' + seg154 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(18) + 'Count']);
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
for (const stem of ["gofile", "pixeldrain", "anonfiles", "bayfiles", "letsupload", "uploadhub", "filechan", "krakenfiles", "ddownload", "nitroflare", "rapidgator", "turbobit", "katfile", "filerio"]) {
  for (const tld of ['club', 'site', 'online', 'store']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['gofile', 'club'], ['pixeldrain', 'site'],
  ['anonfiles', 'online']]) {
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
for (const s of ["Housemaster", "Housemasters", "Housemistress", "Housemistresses", "Matron", "Matrons", "Housemother", "Housemothers", "Houseparent", "Houseparents"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['واحد وعشرين', 'واحد وعشرون']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:06', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا واحد وعشرين ساعة مساء'), '17:54', 'إلا أعشارا واحد وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا واحد وعشرين ساعة مساء'), '22:06', 'و أعشارا واحد وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا تسعة عشر ساعة مساء'), '21:54', 'أعشارا تسعة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CCXXXI", "Teil CCXXXI", "Part CCXXXII", "Teil CCXXXII", "Part CCXXXIII", "Teil CCXXXIII", "Part CCXXXIV", "Teil CCXXXIV", "Part CCXXXV", "Teil CCXXXV", "Part CCXXXVI", "Teil CCXXXVI", "Part CCXXXVII", "Teil CCXXXVII", "Part CCXXXVIII", "Teil CCXXXVIII", "Part CCXXXIX", "Teil CCXXXIX", "Part CCXL", "Teil CCXL", "Part CCXXXI of CCXXXI", "Teil CCXXXI von CCXXXI", "الجزء الحادي والثلاثون والمائتان", "الجزء الثاني والثلاثون والمائتان", "الجزء الثالث والثلاثون والمائتان", "الجزء الرابع والثلاثون والمائتان", "الجزء الخامس والثلاثون والمائتان", "الجزء السادس والثلاثون والمائتان", "الجزء السابع والثلاثون والمائتان", "الجزء الثامن والثلاثون والمائتان", "الجزء التاسع والثلاثون والمائتان", "الجزء الأربعون والمائتان", "Part two-hundred-thirty-first", "Part two-hundred-thirty-second", "Part two-hundred-thirty-third", "Part two-hundred-thirty-fourth", "Part two-hundred-thirty-fifth", "Part two-hundred-thirty-sixth", "Part two-hundred-thirty-seventh", "Part two-hundred-thirty-eighth", "Part two-hundred-thirty-ninth", "Part two-hundred-fortieth", "Teil zweihunderteinunddreißigster", "Teil zweihundertzweiunddreißigster", "Teil zweihundertdreiunddreißigster", "Teil zweihundertvierunddreißigster", "Teil zweihundertfünfunddreißigster", "Teil zweihundertsechsunddreißigster", "Teil zweihundertsiebenunddreißigster", "Teil zweihundertachtunddreißigster", "Teil zweihundertneununddreißigster", "Teil zweihundertvierzigster", "جزء واحد وتلاتين وميتين", "جزء اتنين وتلاتين وميتين", "جزء تلاتة وتلاتين وميتين", "جزء أربعة وتلاتين وميتين", "جزء خمسة وتلاتين وميتين", "جزء ستة وتلاتين وميتين", "جزء سبعة وتلاتين وميتين", "جزء تمانية وتلاتين وميتين", "جزء تسعة وتلاتين وميتين", "جزء أربعين وميتين", "جزء الحادي والثلاثون والمائتان من الحادي والثلاثون والمائتان", "جزء الثاني والثلاثون والمائتان من الثاني والثلاثون والمائتان", "Part two-hundred-thirty-first of two-hundred-thirty-first", "Part two-hundred-thirty-second of two-hundred-thirty-second"]) {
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
ok(pySrc.includes('Part CCXXXI')
  && pySrc.includes('الجزء الحادي والثلاثون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R154');
const storage: any = await import('../services/storageService');
for (const m of [...["عاجية", "لؤلؤية", "فيروزية", "عقيقية", "ياقوتية", "زمردية", "ماسية", "بلورية", "فخارية", "طينية", "رملية", "حجرية", "إسمنتية", "خرسانية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["عاجية", "لؤلؤية", "فيروزية", "عقيقية", "ياقوتية", "زمردية", "ماسية", "بلورية", "فخارية", "طينية", "رملية", "حجرية", "إسمنتية", "خرسانية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["عاجي", "لؤلؤي", "فيروزي", "عقيقي", "ياقوتي", "زمردي", "ماسي", "بلوري", "فخاري", "طيني", "رملي", "حجري", "إسمنتي", "خرساني"].map((a: string) => 'تخزين متبقي ' + a),
  ...["عاجي", "لؤلؤي", "فيروزي", "عقيقي", "ياقوتي", "زمردي", "ماسي", "بلوري", "فخاري", "طيني", "رملي", "حجري", "إسمنتي", "خرساني"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متربص", "متربصة"], ["متصيد", "متصيدة"], ["سابب", "ساببة"], ["لاعن", "لاعنة"], ["مستهزئ", "مستهزئة"], ["ساخر", "ساخرة"], ["محتقر", "محتقرة"], ["مستحقر", "مستحقرة"], ["مزدري", "مزدرية"], ["مستخف", "مستخفة"], ["متهكم", "متهكمة"], ["خادع", "خادعة"], ["غادر", "غادرة"], ["متلصص", "متلصصة"], ["متجسس", "متجسسة"], ["متنصت", "متنصتة"], ["مترصد", "مترصدة"], ["مطارد", "مطاردة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["روائي", "روائية"], ["باحث", "باحثة"], ["مخترع", "مخترعة"], ["مكتشف", "مكتشفة"], ["جغرافي", "جغرافية"], ["رياضي", "رياضية"], ["كيميائي", "كيميائية"], ["فيزيائي", "فيزيائية"], ["ناسخ", "ناسخة"], ["خطاط", "خطاطة"], ["مزخرف", "مزخرفة"], ["نقاش", "نقاشة"], ["حفار", "حفارة"], ["صائغ", "صائغة"], ["حداد", "حدادة"], ["نجار", "نجارة"], ["سباك", "سباكة"], ["كهربائي", "كهربائية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round154Grain20261221: ${n} checks passed`);
