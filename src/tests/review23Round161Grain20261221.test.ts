import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R161 Grain/Zoom/sync/OTA/storage — NEW beyond R159+R160
 * (probe-first; already-working kin swapped fresh within family —
 * raspberryleaf/gelaist/أمان/طمأنينة, وهو بيقفل البوابة/بيغسل
 * العربية/بيربط الشوز/بيفتح الشنطة/بيحط الكتاب/بيرتب الكتب
 * hwDone, filefalcon..transferfalcon stems, .vodka/.rum TLDs,
 * كفية/ظفرية/عظمية..كبدية quota, شريد..بائس/طباخ..حلاق
 * tombstones already harvested, so fresh kin;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا ثمانية وعشرين ساعة =
 * 168 fixed by hour-shift, و168 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every blackraspberryleaf..pipsissewaleaf kin.
 * (2) <sound> homework -ist kin (hiriist..chekeholoist).
 * (3) نجدة/إسعاف/إيواء..سلوى kin (جيد).
 * (4) hwDone وهو بيفتح البوابة..وهو بيرتب المقلمة fresh tails
 *     + negations.
 * (5) 80-word venues (sweep {0,78}), bare 80-word venue,
 *     الدخول مزرعةإيّاك/مزرعةإيّاه..مطعمإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x25) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filekestrel..transferharrier on fresh TLDs
 *     .sake/.cider/.mezcal/.absinthe bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingattendant/Boardinghost/Boardingusher
 *     kin requires space.
 * (10) Zoom أعشارا ثمانية/ثمانيه وعشرين ساعة (=168, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCCI–CCCX, Part CCCI of CCCI,
 *     Teil CCCI von CCCI, الجزء الحادي والثلاثمائة..
 *     العاشر والثلاثمائة, Part three-hundred-first..tenth,
 *     Teil dreihunderterster..dreihundertzehnter,
 *     جزء واحد وتلتمية..عشرة وتلتمية polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية أصبعية..لمسية +
 *     تخزين/قرص متبقي أصبعي..لمسي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone حيران/مذبذب/منفعل..مشوش مطلوب(ة) and
 *     بياض/بنشرجي/عفشجي..صابونجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round161Grain20261221.test.ts */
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
for (const w of ["blackraspberryleaf", "barberryleaf", "bearberryleaf", "crowberryleaf", "checkerberryleaf", "sparkleberryleaf", "farkleberryleaf", "deerberryleaf", "partridgeberryleaf", "teaberryleaf", "wintergreenleaf", "kinnikinnickleaf", "uvaursileaf", "manzanitaleaf", "madroneleaf", "salalleaf", "oregongrapeleaf", "mahonialeaf", "barrenstrawberryleaf", "pipsissewaleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["hiriist", "kwaraaeist", "areareist", "langalangaist", "toabaitaist", "baeleleaist", "fatalekaist", "baeguist", "lauist", "arosiist", "saaaist", "orohaist", "marauist", "kwaioist", "bugotuist", "zabanaist", "rovianaist", "marovoist", "ghanonggaist", "chekeholoist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["نجدة", "إسعاف", "إيواء", "حماية", "رعاية", "عناية", "احتضان", "احتواء", "تضميد", "مداواة", "معالجة", "شفاء", "تعافي", "استشفاء", "نقاهة", "عافية", "سلامة", "استقرار", "هدأة", "سلوى"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيفتح البوابة", "وهو بيفتح الجراج", "وهو بيقفل الجراج", "وهو بيركن العربية", "وهو بيمسح العربية", "وهو بيظبط المراية", "وهو بيلبس الشوز", "وهو بيقلع الشوز", "وهو بيفتح الكراسة", "وهو بيقفل الكراسة", "وهو بيلم الكراسات", "وهو بيحط القلم", "وهو بيشيل القلم", "وهو بيفتح المقلمة", "وهو بيقفل المقلمة", "وهو بيفتح العربية", "وهو بيقفل العربية", "وهو بيشغل العربية", "وهو بيطفي العربية", "وهو بيرتب المقلمة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["مزرعة", "بستان", "غابة", "صحراء", "واحة", "جزيرة", "شاطئ", "ميناء", "مطار", "فندق", "مطعم"];
const venues = [venueWords('كلمة سر', 80),
  venueWords('باسورد', 80),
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
ok(pySrc.includes('{0,78}')
  && pySrc.includes('مزرعةإيّاك|')
  && pySrc.includes('مطعمإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R161');
const seg161 = 'Countingest' + 'er'.repeat(25);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg161 + 'Count')
  .concat(['segment' + seg161 + 'sCount', 'segment' + seg161 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(25) + 'Count']);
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
for (const stem of ["filekestrel", "sendkestrel", "dropkestrel", "sharekestrel", "uploadkestrel", "storekestrel", "transferkestrel", "fileharrier", "sendharrier", "dropharrier", "shareharrier", "uploadharrier", "storeharrier", "transferharrier"]) {
  for (const tld of ['sake', 'cider', 'mezcal', 'absinthe']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filekestrel', 'sake'], ['sendkestrel', 'cider'],
  ['dropkestrel', 'mezcal']]) {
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
for (const s of ["Boardingattendant", "Boardingattendants", "Boardinghost", "Boardinghosts", "Boardingusher", "Boardingushers"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['ثمانية وعشرين', 'ثمانيه وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:48', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ثمانية وعشرين ساعة مساء'), '17:12', 'إلا أعشارا ثمانية وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا ثمانية وعشرين ساعة مساء'), '22:48', 'و أعشارا ثمانية وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا سبعة وعشرين ساعة مساء'), '22:42', 'أعشارا سبعة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman161 = ["CCCI", "CCCII", "CCCIII", "CCCIV", "CCCV", "CCCVI", "CCCVII", "CCCVIII", "CCCIX", "CCCX"];
const arab161 = ["الحادي", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const eng161 = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const ger161 = ["erster", "zweiter", "dritter", "vierter", "fünfter", "sechster", "siebter", "achter", "neunter", "zehnter"];
const egy161 = ["واحد", "اتنين", "تلاتة", "أربعة", "خمسة", "ستة", "سبعة", "تمانية", "تسعة", "عشرة"];
const suf161 = [
  ...roman161.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCCI of CCCI', 'Teil CCCI von CCCI',
  ...arab161.map((a: string) => 'الجزء ' + a + ' والثلاثمائة'),
  ...eng161.map((e: string) => 'Part three-hundred-' + e),
  ...ger161.map((g: string) => 'Teil dreihundert' + g),
  ...egy161.map((e: string) => 'جزء ' + e + ' وتلتمية'),
  'جزء الحادي والثلاثمائة من الحادي والثلاثمائة',
  'جزء الثاني والثلاثمائة من الثاني والثلاثمائة',
  'Part three-hundred-first of three-hundred-first',
  'Part three-hundred-second of three-hundred-second'];
for (const suf of suf161) {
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
ok(pySrc.includes('Part CCCI')
  && pySrc.includes('الجزء الحادي والثلاثمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R161');
const storage: any = await import('../services/storageService');
for (const m of [...["أصبعية", "إبهامية", "سبابية", "بنصرية", "خنصرية", "دماغية", "هيكلية", "حسية", "حركية", "بصرية", "سمعية", "شمية", "ذوقية", "لمسية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["أصبعية", "إبهامية", "سبابية", "بنصرية", "خنصرية", "دماغية", "هيكلية", "حسية", "حركية", "بصرية", "سمعية", "شمية", "ذوقية", "لمسية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["أصبعي", "إبهامي", "سبابي", "بنصري", "خنصري", "دماغي", "هيكلي", "حسي", "حركي", "بصري", "سمعي", "شمي", "ذوقي", "لمسي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["أصبعي", "إبهامي", "سبابي", "بنصري", "خنصري", "دماغي", "هيكلي", "حسي", "حركي", "بصري", "سمعي", "شمي", "ذوقي", "لمسي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["حيران", "حيرانة"], ["مذبذب", "مذبذبة"], ["منفعل", "منفعلة"], ["غضبان", "غضبانة"], ["زعلان", "زعلانة"], ["مكتئب", "مكتئبة"], ["مفجوع", "مفجوعة"], ["ملتاع", "ملتاعة"], ["متألم", "متألمة"], ["متوجع", "متوجعة"], ["متأوه", "متأوهة"], ["متنهد", "متنهدة"], ["متحسر", "متحسرة"], ["متأسف", "متأسفة"], ["نادم", "نادمة"], ["مكسوف", "مكسوفة"], ["محرج", "محرجة"], ["مشوش", "مشوشة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["بياض", "بياضة"], ["بنشرجي", "بنشرجية"], ["عفشجي", "عفشجية"], ["قماش", "قماشة"], ["غسال", "غسالة"], ["سايس", "سايسة"], ["عربجي", "عربجية"], ["دلال", "دلالة"], ["سمسار", "سمسارة"], ["فرارجي", "فرارجية"], ["زيات", "زياتة"], ["كبابجي", "كبابجية"], ["طعميجي", "طعميجية"], ["بسبوسجي", "بسبوسجية"], ["قطايفي", "قطايفية"], ["شايجي", "شايجية"], ["دخانجي", "دخانجية"], ["صابونجي", "صابونجية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round161Grain20261221: ${n} checks passed`);
