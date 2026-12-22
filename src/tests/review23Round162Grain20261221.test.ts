import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R162 Grain/Zoom/sync/OTA/storage — NEW beyond R161
 * (probe-first; already-working kin swapped fresh within family —
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا تسعة وعشرين ساعة =
 * 174 fixed by hour-shift, و174 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every heatherleaf..buttercupleaf kin.
 * (2) <sound> homework -ist kin (tamamboist..vatrataist).
 * (3) معاضدة/مناصرة/مؤانسة..سهولة kin (جيد).
 * (4) hwDone وهو بيحط الملاية..وهو بيمسح المكتب fresh tails
 *     + negations.
 * (5) 82-word venues (sweep {0,80}), bare 82-word venue,
 *     الدخول مقهىإيّاك/مقهىإيّاه..ألبانإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x26) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filemerlin..transferhobby on fresh TLDs
 *     .grappa/.ouzo/.raki/.sambuca bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingagent/Boardingclerk/Boardingporter
 *     kin requires space.
 * (10) Zoom أعشارا تسعة/تسعه وعشرين ساعة (=174, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCCXI–CCCXX, Part CCCXI of CCCXI,
 *     Teil CCCXI von CCCXI, الجزء الحادي عشر والثلاثمائة..
 *     العشرون والثلاثمائة, Part three-hundred-eleventh..twentieth,
 *     Teil dreihundertelfter..dreihundertzwanzigster,
 *     جزء حداشر وتلتمية..عشرين وتلتمية polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية كتفية..عميقة +
 *     تخزين/قرص متبقي كتفي..عميق kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone متلخبط/متعصب/مصدوم..مستغرب مطلوب(ة) and
 *     سراميكي/رخامجي/زجاججي..مارشجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round162Grain20261221.test.ts */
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
for (const w of ["heatherleaf", "gorseleaf", "broomleaf", "furzeleaf", "brackenleaf", "foxgloveleaf", "primroseleaf", "cowslipleaf", "bluebellleaf", "snowdropleaf", "daffodilleaf", "tulipleaf", "lilyleaf", "irisleaf", "peonyleaf", "roseleaf", "violetleaf", "pansyleaf", "daisyleaf", "buttercupleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["tamamboist", "tolomakoist", "sakaoist", "bieriaist", "paamaist", "lonwolwolist", "apmaist", "skeist", "roriaist", "motaist", "mwotlapist", "vurasist", "lehalurupist", "sowaist", "dorigist", "koroist", "olratist", "lakonist", "merlavist", "vatrataist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["معاضدة", "مناصرة", "مؤانسة", "ملاطفة", "مداعبة", "مزاح", "ابتسامة", "نعيم", "رخاء", "انتعاش", "نشاط", "عزيمة", "إصرار", "اجتهاد", "كدح", "إنتاج", "رفاهية", "وفرة", "ثراء", "سهولة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيحط الملاية", "وهو بيشيل الملاية", "وهو بيرتب الهدوم", "وهو بيفك الحزام", "وهو بيرتب الشنطة", "وهو بيقرا الكتاب", "وهو بيحفظ الدرس", "وهو بيمسح النضارة", "وهو بيلبس الساعة", "وهو بيقلع الساعة", "وهو بيمسح الباب", "وهو بيصلح الباب", "وهو بيمسح التلاجة", "وهو بينضف الفرن", "وهو بيطفي التكييف", "وهو بيمسح التكييف", "وهو بيفتح المروحة", "وهو بيقفل المروحة", "وهو بيمسح المروحة", "وهو بيمسح المكتب"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["مقهى", "مخبز", "بقالة", "عطارة", "حلواني", "جزارة", "خضري", "فكهاني", "سماك", "دواجن", "ألبان"];
const venues = [venueWords('كلمة سر', 82),
  venueWords('باسورد', 82),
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
ok(pySrc.includes('{0,80}')
  && pySrc.includes('مقهىإيّاك|')
  && pySrc.includes('ألبانإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R162');
const seg162 = 'Countingest' + 'er'.repeat(26);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg162 + 'Count')
  .concat(['segment' + seg162 + 'sCount', 'segment' + seg162 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(26) + 'Count']);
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
for (const stem of ["filemerlin", "sendmerlin", "dropmerlin", "sharemerlin", "uploadmerlin", "storemerlin", "transfermerlin", "filehobby", "sendhobby", "drophobby", "sharehobby", "uploadhobby", "storehobby", "transferhobby"]) {
  for (const tld of ['grappa', 'ouzo', 'raki', 'sambuca']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filemerlin', 'grappa'], ['sendmerlin', 'ouzo'],
  ['dropmerlin', 'raki']]) {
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
for (const s of ["Boardingagent", "Boardingagents", "Boardingclerk", "Boardingclerks", "Boardingporter", "Boardingporters"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['تسعة وعشرين', 'تسعه وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:54', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا تسعة وعشرين ساعة مساء'), '17:06', 'إلا أعشارا تسعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا تسعة وعشرين ساعة مساء'), '22:54', 'و أعشارا تسعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا ثمانية وعشرين ساعة مساء'), '22:48', 'أعشارا ثمانية وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman162 = ["CCCXI", "CCCXII", "CCCXIII", "CCCXIV", "CCCXV", "CCCXVI", "CCCXVII", "CCCXVIII", "CCCXIX", "CCCXX"];
const arab162 = ["الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر", "الثامن عشر", "التاسع عشر", "العشرون"];
const eng162 = ["eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth"];
const ger162 = ["elfter", "zwölfter", "dreizehnter", "vierzehnter", "fünfzehnter", "sechzehnter", "siebzehnter", "achtzehnter", "neunzehnter", "zwanzigster"];
const egy162 = ["حداشر", "اتناشر", "تلتاشر", "أربعتاشر", "خمستاشر", "ستاشر", "سبعتاشر", "تمنتاشر", "تسعتاشر", "عشرين"];
const suf162 = [
  ...roman162.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCCXI of CCCXI', 'Teil CCCXI von CCCXI',
  ...arab162.map((a: string) => 'الجزء ' + a + ' والثلاثمائة'),
  ...eng162.map((e: string) => 'Part three-hundred-' + e),
  ...ger162.map((g: string) => 'Teil dreihundert' + g),
  ...egy162.map((e: string) => 'جزء ' + e + ' وتلتمية'),
  'جزء الحادي عشر والثلاثمائة من الحادي عشر والثلاثمائة',
  'جزء الثاني عشر والثلاثمائة من الثاني عشر والثلاثمائة',
  'Part three-hundred-eleventh of three-hundred-eleventh',
  'Part three-hundred-twelfth of three-hundred-twelfth'];
for (const suf of suf162) {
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
ok(pySrc.includes('Part CCCXI')
  && pySrc.includes('الجزء الحادي عشر والثلاثمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R162');
const storage: any = await import('../services/storageService');
for (const m of [...["كتفية", "رقبية", "صدرية", "بطنية", "ظهرية", "جانبية", "أمامية", "خلفية", "علوية", "سفلية", "داخلية", "خارجية", "سطحية", "عميقة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["كتفية", "رقبية", "صدرية", "بطنية", "ظهرية", "جانبية", "أمامية", "خلفية", "علوية", "سفلية", "داخلية", "خارجية", "سطحية", "عميقة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["كتفي", "رقبي", "صدري", "بطني", "ظهري", "جانبي", "أمامي", "خلفي", "علوي", "سفلي", "داخلي", "خارجي", "سطحي", "عميق"].map((a: string) => 'تخزين متبقي ' + a),
  ...["كتفي", "رقبي", "صدري", "بطني", "ظهري", "جانبي", "أمامي", "خلفي", "علوي", "سفلي", "داخلي", "خارجي", "سطحي", "عميق"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متلخبط", "متلخبطة"], ["متعصب", "متعصبة"], ["مصدوم", "مصدومة"], ["مبهوت", "مبهوتة"], ["مذهول", "مذهولة"], ["مشدوه", "مشدوهة"], ["مأخوذ", "مأخوذة"], ["مربوك", "مربوكة"], ["محتاس", "محتاسة"], ["متلعثم", "متلعثمة"], ["حاير", "حايرة"], ["قلقان", "قلقانة"], ["خايف", "خايفة"], ["مرتعب", "مرتعبة"], ["مصعوق", "مصعوقة"], ["مبهور", "مبهورة"], ["مندهش", "مندهشة"], ["مستغرب", "مستغربة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["سراميكي", "سراميكية"], ["رخامجي", "رخامجية"], ["زجاججي", "زجاججية"], ["ألوميتالجي", "ألوميتالجية"], ["جبسجي", "جبسجية"], ["دهانجي", "دهانجية"], ["محارجي", "محارجية"], ["طوبجي", "طوبجية"], ["رملجي", "رملجية"], ["أسمنتجي", "أسمنتجية"], ["كاوتشجي", "كاوتشجية"], ["بطارياتجي", "بطارياتجية"], ["عفشةجي", "عفشةجية"], ["فراملجي", "فراملجية"], ["شكمانجي", "شكمانجية"], ["ردياتيرجي", "ردياتيرجية"], ["ديناموجي", "ديناموجية"], ["مارشجي", "مارشجية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round162Grain20261221: ${n} checks passed`);
