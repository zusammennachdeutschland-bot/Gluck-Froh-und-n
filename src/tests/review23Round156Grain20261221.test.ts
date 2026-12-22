import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R156 Grain/Zoom/sync/OTA/storage — NEW beyond R154+R155
 * (probe-first; already-working kin swapped fresh within family —
 * إخلاص/يقين/توكل levels, بيفتح الشباك hwDone, filepost/sendspace
 * stems already harvested, so fresh kin; social/
 * cloudflarestream/mediadelivery/invideo bare-path not loosened,
 * mirror standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue
 * glued + ثمانين/وتلاتين ساعة ambiguous partials, و>=100 دقيقة
 * downstream partial (أعشارا تلاتة وعشرين ساعة = 138 fixed by
 * hour-shift, و138 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every planeleaf..sassafrasleaf kin.
 * (2) <sound> homework -ist kin (gogoist..ndongaist).
 * (3) حمد/مدح/تمجيد..إفاضة kin (جيد).
 * (4) hwDone وهو بيفتح الدولاب..وهو بيقفل البلكونة fresh tails
 *     + negations.
 * (5) 70-word venues (sweep {0,68}), bare 70-word venue,
 *     الدخول تراسإيّاك/تراسإيّاه..محلإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x20) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems usercloud..transfervault on fresh TLDs
 *     .sushi/.burger/.taco/.ramen bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Dormparent/Dormmother/Dormfather kin requires space.
 * (10) Zoom أعشارا تلاتة/ثلاثة وعشرين ساعة (=138, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCLI–CCLX, Part CCLI of CCLI,
 *     Teil CCLI von CCLI, الجزء الحادي والخمسون والمائتان..
 *     الستون والمائتان, Part two-hundred-fifty-first..sixtieth,
 *     Teil zweihunderteinundfünfzigster..zweihundertsechzigster,
 *     جزء واحد وخمسين وميتين..ستين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية صابونية..عظمية +
 *     تخزين/قرص متبقي صابوني..عظمي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone وثني/مجوسي/دهري..متهتك مطلوب(ة) and
 *     منجد/مبيض/دهان..مخدوم مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round156Grain20261221.test.ts */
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
for (const w of ["planeleaf", "chestnutleaf", "walnutleaf", "hickoryleaf", "pecanleaf", "hazelleaf", "dogwoodleaf", "redbudleaf", "catalpaleaf", "locustleaf", "honeylocustleaf", "ginkgoleaf", "dawnredwoodleaf", "baldcypressleaf", "larchleaf", "hemlockleaf", "pineleaf", "sweetgumleaf", "tupeloleaf", "sassafrasleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["gogoist", "heheist", "benaist", "nyakyusaist", "kingaist", "pogoroist", "ndengerekoist", "zaramoist", "luguruist", "kaguruist", "doeist", "kwereist", "matumbiist", "ngindoist", "mweraist", "makuaist", "lomweist", "chuaboist", "senaist", "ndongaist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["حمد", "مدح", "تمجيد", "تقديس", "تنزيه", "بقاء", "تلوين", "تمكين", "هيمان", "ذوق", "غلبة", "استهلاك", "اضمحلال", "تجلي", "استغراق", "اندماج", "ذوبان", "جمال", "كمال", "إفاضة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيفتح الدولاب", "وهو بيقفل الدولاب", "وهو بيولع الولاعة", "وهو بيطفي الشمعة", "وهو بيغلي الشاي", "وهو بيصب الشاي", "وهو بياكل الجبنة", "وهو بيقطع الجبنة", "وهو بيلبس الجوانتي", "وهو بيقلع الجوانتي", "وهو بيربط الكرافتة", "وهو بيفك الكرافتة", "وهو بيعلق الهدوم", "وهو بينزل الصورة", "وهو بيزق الكنبة", "وهو بيمسح الكنبة", "وهو بيكنس الصالة", "وهو بيكنس الأوضة", "وهو بيفتح البلكونة", "وهو بيقفل البلكونة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["تراس", "روف", "جنينة", "حوش", "بدروم", "علية", "سطح", "برجولة", "خيمة", "كشك", "محل"];
const venues = [venueWords('كلمة سر', 70),
  venueWords('باسورد', 70),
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
ok(pySrc.includes('{0,68}')
  && pySrc.includes('تراسإيّاك|')
  && pySrc.includes('محلإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R156');
const seg156 = 'Countingest' + 'er'.repeat(20);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg156 + 'Count')
  .concat(['segment' + seg156 + 'sCount', 'segment' + seg156 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(20) + 'Count']);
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
for (const stem of ["usercloud", "shareonline", "fileboom", "sendanywhere", "filepizza", "filecloud", "storjfile", "sendvault", "filevault", "dropvault", "sharevault", "uploadvault", "storevault", "transfervault"]) {
  for (const tld of ['sushi', 'burger', 'taco', 'ramen']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['usercloud', 'sushi'], ['shareonline', 'burger'],
  ['fileboom', 'taco']]) {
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
for (const s of ["Dormparent", "Dormparents", "Dormmother", "Dormmothers", "Dormfather", "Dormfathers"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['تلاتة وعشرين', 'ثلاثة وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:18', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا تلاتة وعشرين ساعة مساء'), '17:42', 'إلا أعشارا تلاتة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا تلاتة وعشرين ساعة مساء'), '22:18', 'و أعشارا تلاتة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا اتنين وعشرين ساعة مساء'), '22:12', 'أعشارا اتنين وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman156 = ["CCLI", "CCLII", "CCLIII", "CCLIV", "CCLV", "CCLVI", "CCLVII", "CCLVIII", "CCLIX", "CCLX"];
const arab156 = ["الحادي والخمسون", "الثاني والخمسون", "الثالث والخمسون", "الرابع والخمسون", "الخامس والخمسون", "السادس والخمسون", "السابع والخمسون", "الثامن والخمسون", "التاسع والخمسون", "الستون"];
const eng156 = ["fifty-first", "fifty-second", "fifty-third", "fifty-fourth", "fifty-fifth", "fifty-sixth", "fifty-seventh", "fifty-eighth", "fifty-ninth", "sixtieth"];
const ger156 = ["einundfünfzigster", "zweiundfünfzigster", "dreiundfünfzigster", "vierundfünfzigster", "fünfundfünfzigster", "sechsundfünfzigster", "siebenundfünfzigster", "achtundfünfzigster", "neunundfünfzigster", "sechzigster"];
const egy156 = ["واحد وخمسين", "اتنين وخمسين", "تلاتة وخمسين", "أربعة وخمسين", "خمسة وخمسين", "ستة وخمسين", "سبعة وخمسين", "تمانية وخمسين", "تسعة وخمسين", "ستين"];
const suf156 = [
  ...roman156.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCLI of CCLI', 'Teil CCLI von CCLI',
  ...arab156.map((a: string) => 'الجزء ' + a + ' والمائتان'),
  ...eng156.map((e: string) => 'Part two-hundred-' + e),
  ...ger156.map((g: string) => 'Teil zweihundert' + g),
  ...egy156.map((e: string) => 'جزء ' + e + ' وميتين'),
  'جزء الحادي والخمسون والمائتان من الحادي والخمسون والمائتان',
  'جزء الثاني والخمسون والمائتان من الثاني والخمسون والمائتان',
  'Part two-hundred-fifty-first of two-hundred-fifty-first',
  'Part two-hundred-fifty-second of two-hundred-fifty-second'];
for (const suf of suf156) {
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
ok(pySrc.includes('Part CCLI')
  && pySrc.includes('الجزء الحادي والخمسون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R156');
const storage: any = await import('../services/storageService');
for (const m of [...["صابونية", "شحمية", "دهنية", "عضلية", "غضروفية", "كولاجينية", "ميلانينية", "وريدية", "شريانية", "لمفاوية", "هرمونية", "إنزيمية", "بروتينية", "عظمية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["صابونية", "شحمية", "دهنية", "عضلية", "غضروفية", "كولاجينية", "ميلانينية", "وريدية", "شريانية", "لمفاوية", "هرمونية", "إنزيمية", "بروتينية", "عظمية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["صابوني", "شحمي", "دهني", "عضلي", "غضروفي", "كولاجيني", "ميلانيني", "وريدي", "شرياني", "لمفاوي", "هرموني", "إنزيمي", "بروتيني", "عظمي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["صابوني", "شحمي", "دهني", "عضلي", "غضروفي", "كولاجيني", "ميلانيني", "وريدي", "شرياني", "لمفاوي", "هرموني", "إنزيمي", "بروتيني", "عظمي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["وثني", "وثنية"], ["مجوسي", "مجوسية"], ["دهري", "دهرية"], ["مرتد", "مرتدة"], ["كافر", "كافرة"], ["خاطئ", "خاطئة"], ["مبتدع", "مبتدعة"], ["مضل", "مضلة"], ["غاوي", "غاوية"], ["مفتون", "مفتونة"], ["خاسر", "خاسرة"], ["لاهي", "لاهية"], ["ساهي", "ساهية"], ["ناسي", "ناسية"], ["ماجن", "ماجنة"], ["خليع", "خليعة"], ["داعر", "داعرة"], ["متهتك", "متهتكة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["منجد", "منجدة"], ["مبيض", "مبيضة"], ["دهان", "دهانة"], ["مبلط", "مبلطة"], ["محار", "محارة"], ["زجاج", "زجاجة"], ["ألوميتال", "ألوميتالة"], ["سمكري", "سمكرية"], ["ميكانيكي", "ميكانيكية"], ["خراط", "خراطة"], ["لحام", "لحامة"], ["براد", "برادة"], ["فني", "فنية"], ["صانع", "صانعة"], ["حرفي", "حرفية"], ["مهني", "مهنية"], ["تقني", "تقنية"], ["مخدوم", "مخدومة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round156Grain20261221: ${n} checks passed`);
