import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R158 Grain/Zoom/sync/OTA/storage — NEW beyond R156+R158
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا خمسة وعشرين ساعة =
 * 150 fixed by hour-shift, و150 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every bilberryleaf..silvanberryleaf kin.
 * (2) <sound> homework -ist kin (nkoyaist..namwangaist).
 * (3) تثبت/تحقق/رسوخ..تطور kin (جيد).
 * (4) hwDone وهو بيغسل الكوبايات..وهو بيكنس الحمام fresh tails
 *     + negations.
 * (5) 74-word venues (sweep {0,72}), bare 74-word venue,
 *     الدخول بوابةإيّاك/بوابةإيّاه..مطبخإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x22) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems fileowl..transferowl on fresh TLDs
 *     .cafe/.bar/.pub/.grill bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingparent/Boardingmother/Boardingfather kin
 *     requires space.
 * (10) Zoom أعشارا خمسة/خمسة وعشرين ساعة (=150, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCLXXI–CCLXXX, Part CCLXXI of CCLXXI,
 *     Teil CCLXXI von CCLXXI, الجزء الحادي والسبعون والمائتان..
 *     الثمانون والمائتان, Part two-hundred-seventy-first..eightieth,
 *     Teil zweihunderteinundsiebzigster..zweihundertachtzigster,
 *     جزء واحد وسبعين وميتين..تمانين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية هضمية..زلالية +
 *     تخزين/قرص متبقي هضمي..زلالي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone غضوب/عبوس/قنوط..مختال مطلوب(ة) and
 *     غواص/عداء/مصارع..بستاني مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round158Grain20261221.test.ts */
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
for (const w of ["bilberryleaf", "whortleberryleaf", "dewberryleaf", "tayberryleaf", "youngberryleaf", "olallieberryleaf", "silvanberryleaf", "kotataleaf", "marionleaf", "santiamleaf", "evergreenleaf", "thornlessleaf", "arapalileaf", "balileaf", "bengalleaf", "ceylonleaf", "dummaleaf", "fijileaf", "guinealeaf", "hawaiileaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["nkoyaist", "totelaist", "ilaist", "lenjeist", "soliist", "lalaist", "bisaist", "lambaist", "kaondeist", "luvaleist", "chokweist", "lundaist", "mbundaist", "lucaziist", "nkangalaist", "ngangelaist", "humbeist", "kwambiist", "mambweist", "namwangaist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["تثبت", "تحقق", "رسوخ", "وحشة", "نشوة", "ألفة", "توفيق", "هداية", "توسط", "اقتصاد", "تدبير", "حنكة", "دهاء", "نباهة", "ابتكار", "تفرد", "ريادة", "سبق", "تقدم", "تطور"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيغسل الكوبايات", "وهو بينشف المعلقة", "وهو بيظبط المخدة", "وهو بيغسل الشراب", "وهو بيفك الرباط", "وهو بيقشر البرتقالة", "وهو بيحط الملح", "وهو بيقلب الرز", "وهو بيفتح الفريزر", "وهو بيمسح السلم", "وهو بيظبط الساعة", "وهو بيكنس المطبخ", "وهو بيمسح المطبخ", "وهو بيظبط اللمبة", "وهو بيلم الكتب", "وهو بيحط الطبق", "وهو بيشيل الطبق", "وهو بيقفل البوابة", "وهو بيسد الباب", "وهو بيكنس الحمام"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["بوابة", "مدخل", "مخرج", "سلم", "مصعد", "ممر", "دهليز", "صالة", "قاعة", "غرفة", "مطبخ"];
const venues = [venueWords('كلمة سر', 74),
  venueWords('باسورد', 74),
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
ok(pySrc.includes('{0,72}')
  && pySrc.includes('بوابةإيّاك|')
  && pySrc.includes('مطبخإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R158');
const seg158 = 'Countingest' + 'er'.repeat(22);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg158 + 'Count')
  .concat(['segment' + seg158 + 'sCount', 'segment' + seg158 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(22) + 'Count']);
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
for (const stem of ["fileowl", "sendowl", "dropowl", "shareowl", "uploadowl", "storeowl", "transferowl", "filefalcon", "sendfalcon", "dropfalcon", "sharefalcon", "uploadfalcon", "storefalcon", "transferfalcon"]) {
  for (const tld of ['cafe', 'bar', 'pub', 'grill']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['fileowl', 'cafe'], ['sendowl', 'bar'],
  ['dropowl', 'pub']]) {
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
for (const s of ["Boardingparent", "Boardingparents", "Boardingmother", "Boardingmothers", "Boardingfather", "Boardingfathers"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['خمسة وعشرين', 'خمسه وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:30', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا خمسة وعشرين ساعة مساء'), '17:30', 'إلا أعشارا خمسة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا خمسة وعشرين ساعة مساء'), '22:30', 'و أعشارا خمسة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا أربعة وعشرين ساعة مساء'), '22:24', 'أعشارا أربعة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman158 = ["CCLXXI", "CCLXXII", "CCLXXIII", "CCLXXIV", "CCLXXV", "CCLXXVI", "CCLXXVII", "CCLXXVIII", "CCLXXIX", "CCLXXX"];
const arab158 = ["الحادي والسبعون", "الثاني والسبعون", "الثالث والسبعون", "الرابع والسبعون", "الخامس والسبعون", "السادس والسبعون", "السابع والسبعون", "الثامن والسبعون", "التاسع والسبعون", "الثمانون"];
const eng158 = ["seventy-first", "seventy-second", "seventy-third", "seventy-fourth", "seventy-fifth", "seventy-sixth", "seventy-seventh", "seventy-eighth", "seventy-ninth", "eightieth"];
const ger158 = ["einundsiebzigster", "zweiundsiebzigster", "dreiundsiebzigster", "vierundsiebzigster", "fünfundsiebzigster", "sechsundsiebzigster", "siebenundsiebzigster", "achtundsiebzigster", "neunundsiebzigster", "achtzigster"];
const egy158 = ["واحد وسبعين", "اتنين وسبعين", "تلاتة وسبعين", "أربعة وسبعين", "خمسة وسبعين", "ستة وسبعين", "سبعة وسبعين", "تمانية وسبعين", "تسعة وسبعين", "تمانين"];
const suf158 = [
  ...roman158.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCLXXI of CCLXXI', 'Teil CCLXXI von CCLXXI',
  ...arab158.map((a: string) => 'الجزء ' + a + ' والمائتان'),
  ...eng158.map((e: string) => 'Part two-hundred-' + e),
  ...ger158.map((g: string) => 'Teil zweihundert' + g),
  ...egy158.map((e: string) => 'جزء ' + e + ' وميتين'),
  'جزء الحادي والسبعون والمائتان من الحادي والسبعون والمائتان',
  'جزء الثاني والسبعون والمائتان من الثاني والسبعون والمائتان',
  'Part two-hundred-seventy-first of two-hundred-seventy-first',
  'Part two-hundred-seventy-second of two-hundred-seventy-second'];
for (const suf of suf158) {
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
ok(pySrc.includes('Part CCLXXI')
  && pySrc.includes('الجزء الحادي والسبعون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R158');
const storage: any = await import('../services/storageService');
for (const m of [...["هضمية", "تنفسية", "بولية", "تناسلية", "مناعية", "غدية", "نخاعية", "سحائية", "جنبية", "تامورية", "صفاقية", "مخاطية", "مصلية", "زلالية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["هضمية", "تنفسية", "بولية", "تناسلية", "مناعية", "غدية", "نخاعية", "سحائية", "جنبية", "تامورية", "صفاقية", "مخاطية", "مصلية", "زلالية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["هضمي", "تنفسي", "بولي", "تناسلي", "مناعي", "غدي", "نخاعي", "سحائي", "جنبي", "تاموري", "صفاقي", "مخاطي", "مصلي", "زلالي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["هضمي", "تنفسي", "بولي", "تناسلي", "مناعي", "غدي", "نخاعي", "سحائي", "جنبي", "تاموري", "صفاقي", "مخاطي", "مصلي", "زلالي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["غضوب", "غضوبة"], ["عبوس", "عبوسة"], ["قنوط", "قنوطة"], ["يئوس", "يئوسة"], ["كذوب", "كذوبة"], ["خؤون", "خؤونة"], ["مكار", "مكارة"], ["أثيم", "أثيمة"], ["عميل", "عميلة"], ["جاسوس", "جاسوسة"], ["مرتزق", "مرتزقة"], ["سكير", "سكيرة"], ["مدمن", "مدمنة"], ["مقامر", "مقامرة"], ["مرابي", "مرابية"], ["حلاف", "حلافة"], ["زنيم", "زنيمة"], ["مختال", "مختالة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["غواص", "غواصة"], ["عداء", "عداءة"], ["مصارع", "مصارعة"], ["ملاكم", "ملاكمة"], ["مبارز", "مبارزة"], ["قافز", "قافزة"], ["متزلج", "متزلجة"], ["مجدف", "مجدفة"], ["بحار", "بحارة"], ["قبطان", "قبطانة"], ["طيار", "طيارة"], ["راكب", "راكبة"], ["جوكي", "جوكية"], ["صياد", "صيادة"], ["قناص", "قناصة"], ["مزارع", "مزارعة"], ["فلاح", "فلاحة"], ["بستاني", "بستانية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round158Grain20261221: ${n} checks passed`);
