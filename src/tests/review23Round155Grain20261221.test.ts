import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R155 Grain/Zoom/sync/OTA/storage — NEW beyond R153+R154
 * (probe-first; already-working kin swapped fresh within family —
 * palm/bamboo/olive/fig/grape/mulberryleaf, ذكر/تسبيح/تهليل/
 * استغفار/توبة/خشوع levels, بلكونة shadda venue, beer/bar/pub/
 * cafe TLDs already harvested, so fresh kin; social/
 * cloudflarestream/mediadelivery/invideo bare-path not loosened,
 * mirror standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue
 * glued + ثمانين/وتلاتين ساعة ambiguous partials, و>=100 دقيقة
 * downstream partial (أعشارا اتنين وعشرين ساعة = 132 fixed by
 * hour-shift, و132 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every cedarleaf..sycamoreleaf kin.
 * (2) <sound> homework -ist kin (pediist..hayaist).
 * (3) دعاء/استخارة/تراويح..عبودية kin (جيد).
 * (4) hwDone وهو بيرتب السرير..وهو بيقلع الطاقية fresh tails
 *     + negations.
 * (5) 68-word venues (sweep {0,66}), bare 68-word venue,
 *     الدخول حيطةإيّاك/حيطةإيّاه..سلمإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x19) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filebin..storefile on fresh TLDs
 *     .restaurant/.kitchen/.recipes/.cooking bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Dormmaster/Dormmistress/Headmatron kin requires space.
 * (10) Zoom أعشارا اتنين/اثنين وعشرين ساعة (=132, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCXLI–CCL, Part CCXLI of CCXLI,
 *     Teil CCXLI von CCXLI, الجزء الحادي والأربعون والمائتان..
 *     الخمسون والمائتان, Part two-hundred-forty-first..fiftieth,
 *     Teil zweihunderteinundvierzigster..zweihundertfünfzigster,
 *     جزء واحد وأربعين وميتين..خمسين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية جصية..شمعية +
 *     تخزين/قرص متبقي جصي..شمعي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone ملاحق/متعقب/راصد..مشرك مطلوب(ة) and
 *     بواب/سائق/طباخ..مكوجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round155Grain20261221.test.ts */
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
for (const w of ["cedarleaf", "spruceleaf", "firleaf", "redwoodleaf", "sequoialeaf", "cypressleaf", "juniperleaf", "yewleaf", "hollyleaf", "ivyleaf", "fernleaf", "aspenleaf", "poplarleaf", "alderleaf", "elmleaf", "ashleaf", "beechleaf", "hornbeamleaf", "rowanleaf", "sycamoreleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["pediist", "vendaist", "tsongaist", "ndebelelist", "karangaist", "zezuruist", "manyikaist", "ndauist", "kalangaist", "loziist", "tongaist", "bembaist", "nyanjaist", "chewaist", "tumbukaist", "yaoist", "makondeist", "sukumaist", "nyamweziist", "hayaist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["دعاء", "استخارة", "تراويح", "قنوت", "وتر", "شفع", "ركوع", "سجود", "تشهد", "أذان", "إقامة", "خطبة", "موعظة", "تدبر", "اعتذار", "ندم", "خوف", "شوق", "أنس", "عبودية"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيرتب السرير", "وهو بيطوي الهدوم", "وهو بيشغل النور", "وهو بيلم اللعب", "وهو بيلبس الكاب", "وهو بيحط الشاحن", "وهو بيسرح دقنه", "وهو بيلبس الجلابية", "وهو بيقلع الشبشب", "وهو بياكل الفول", "وهو بيقطع العيش", "وهو بينضف النضارة", "وهو بيمسح الأرضية", "وهو بيكوي القميص", "وهو بينضف الشباك", "وهو بيظبط المنبه", "وهو بيحلق شنبه", "وهو بيقص ضوافره", "وهو بيلبس الطاقية", "وهو بيقلع الطاقية"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حيطة", "أوضة", "شقة", "صالة", "مطبخ", "حمام", "سطوح", "مدخل", "طرقة", "مخزن", "سلم"];
const venues = [venueWords('كلمة سر', 68),
  venueWords('باسورد', 68),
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
ok(pySrc.includes('{0,66}')
  && pySrc.includes('حيطةإيّاك|')
  && pySrc.includes('سلمإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R155');
const seg155 = 'Countingest' + 'er'.repeat(19);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg155 + 'Count')
  .concat(['segment' + seg155 + 'sCount', 'segment' + seg155 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(19) + 'Count']);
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
for (const stem of ["filebin", "transfernow", "wetransfer", "sendgb", "filemail", "transferxl", "jumbomail", "bigfile", "filetransfer", "sendfile", "dropfile", "sharefile", "uploadfile", "storefile"]) {
  for (const tld of ['restaurant', 'kitchen', 'recipes', 'cooking']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filebin', 'restaurant'], ['transfernow', 'kitchen'],
  ['wetransfer', 'recipes']]) {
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
for (const s of ["Dormmaster", "Dormmasters", "Dormmistress", "Dormmistresses", "Headmatron", "Headmatrons"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['اتنين وعشرين', 'اثنين وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:12', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا اتنين وعشرين ساعة مساء'), '17:48', 'إلا أعشارا اتنين وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا اتنين وعشرين ساعة مساء'), '22:12', 'و أعشارا اتنين وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا واحد وعشرين ساعة مساء'), '22:06', 'أعشارا واحد وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CCXLI", "Teil CCXLI", "Part CCXLII", "Teil CCXLII", "Part CCXLIII", "Teil CCXLIII", "Part CCXLIV", "Teil CCXLIV", "Part CCXLV", "Teil CCXLV", "Part CCXLVI", "Teil CCXLVI", "Part CCXLVII", "Teil CCXLVII", "Part CCXLVIII", "Teil CCXLVIII", "Part CCXLIX", "Teil CCXLIX", "Part CCL", "Teil CCL", "Part CCXLI of CCXLI", "Teil CCXLI von CCXLI", "الجزء الحادي والأربعون والمائتان", "الجزء الثاني والأربعون والمائتان", "الجزء الثالث والأربعون والمائتان", "الجزء الرابع والأربعون والمائتان", "الجزء الخامس والأربعون والمائتان", "الجزء السادس والأربعون والمائتان", "الجزء السابع والأربعون والمائتان", "الجزء الثامن والأربعون والمائتان", "الجزء التاسع والأربعون والمائتان", "الجزء الخمسون والمائتان", "Part two-hundred-forty-first", "Part two-hundred-forty-second", "Part two-hundred-forty-third", "Part two-hundred-forty-fourth", "Part two-hundred-forty-fifth", "Part two-hundred-forty-sixth", "Part two-hundred-forty-seventh", "Part two-hundred-forty-eighth", "Part two-hundred-forty-ninth", "Part two-hundred-fiftieth", "Teil zweihunderteinundvierzigster", "Teil zweihundertzweiundvierzigster", "Teil zweihundertdreiundvierzigster", "Teil zweihundertvierundvierzigster", "Teil zweihundertfünfundvierzigster", "Teil zweihundertsechsundvierzigster", "Teil zweihundertsiebenundvierzigster", "Teil zweihundertachtundvierzigster", "Teil zweihundertneunundvierzigster", "Teil zweihundertfünfzigster", "جزء واحد وأربعين وميتين", "جزء اتنين وأربعين وميتين", "جزء تلاتة وأربعين وميتين", "جزء أربعة وأربعين وميتين", "جزء خمسة وأربعين وميتين", "جزء ستة وأربعين وميتين", "جزء سبعة وأربعين وميتين", "جزء تمانية وأربعين وميتين", "جزء تسعة وأربعين وميتين", "جزء خمسين وميتين", "جزء الحادي والأربعون والمائتان من الحادي والأربعون والمائتان", "جزء الثاني والأربعون والمائتان من الثاني والأربعون والمائتان", "Part two-hundred-forty-first of two-hundred-forty-first", "Part two-hundred-forty-second of two-hundred-forty-second"]) {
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
ok(pySrc.includes('Part CCXLI')
  && pySrc.includes('الجزء الحادي والأربعون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R155');
const storage: any = await import('../services/storageService');
for (const m of [...["جصية", "قيشانية", "قماشية", "كتانية", "خيزرانية", "قشية", "تبنية", "طوبية", "أسفلتية", "بيتومينية", "سيراميكية", "فيبرية", "كرتونية", "شمعية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["جصية", "قيشانية", "قماشية", "كتانية", "خيزرانية", "قشية", "تبنية", "طوبية", "أسفلتية", "بيتومينية", "سيراميكية", "فيبرية", "كرتونية", "شمعية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["جصي", "قيشاني", "قماشي", "كتاني", "خيزراني", "قشي", "تبني", "طوبي", "أسفلتي", "بيتوميني", "سيراميكي", "فيبري", "كرتوني", "شمعي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["جصي", "قيشاني", "قماشي", "كتاني", "خيزراني", "قشي", "تبني", "طوبي", "أسفلتي", "بيتوميني", "سيراميكي", "فيبري", "كرتوني", "شمعي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["ملاحق", "ملاحقة"], ["متعقب", "متعقبة"], ["راصد", "راصدة"], ["متخفي", "متخفية"], ["متنكر", "متنكرة"], ["متسلل", "متسللة"], ["مقتحم", "مقتحمة"], ["مهاجم", "مهاجمة"], ["قاهر", "قاهرة"], ["جانح", "جانحة"], ["متلون", "متلونة"], ["مشعوذ", "مشعوذة"], ["ساحر", "ساحرة"], ["عراف", "عرافة"], ["منجم", "منجمة"], ["كاهن", "كاهنة"], ["ملحد", "ملحدة"], ["مشرك", "مشركة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["بواب", "بوابة"], ["سائق", "سائقة"], ["طباخ", "طباخة"], ["خياط", "خياطة"], ["حلاق", "حلاقة"], ["جزار", "جزارة"], ["خباز", "خبازة"], ["فران", "فرانة"], ["عطار", "عطارة"], ["بقال", "بقالة"], ["سماك", "سماكة"], ["فكهاني", "فكهانية"], ["خضري", "خضرية"], ["لبان", "لبانة"], ["جزمجي", "جزمجية"], ["ساعاتي", "ساعاتية"], ["نظاراتي", "نظاراتية"], ["مكوجي", "مكوجية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round155Grain20261221: ${n} checks passed`);
