import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R157 Grain/Zoom/sync/OTA/storage — NEW beyond R155+R156
 * (probe-first; already-working kin swapped fresh within family —
 * raspberryleaf, tswanaist, إشراق/مناجاة levels, بيغسل الصحون
 * hwDone, بير/باب shadda venues already harvested, so fresh kin;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا أربعة وعشرين ساعة =
 * 144 fixed by hour-shift, و144 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every persimmonleaf..huckleberryleaf kin.
 * (2) <sound> homework -ist kin (kwanyamaist..kwangaliist).
 * (3) فيض/كشف/مكاشفة..انتباه kin (جيد).
 * (4) hwDone وهو بيقفل التلاجة..وهو بيرتب الرف fresh tails
 *     + negations.
 * (5) 72-word venues (sweep {0,70}), bare 72-word venue,
 *     الدخول سورإيّاك/سورإيّاه..نفقإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x21) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filekite..transferpigeon on fresh TLDs
 *     .deli/.bistro/.bakery/.dessert bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingmaster/Boardingmistress/Boardingmatron kin
 *     requires space.
 * (10) Zoom أعشارا أربعة/اربعة وعشرين ساعة (=144, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCLXI–CCLXX, Part CCLXI of CCLXI,
 *     Teil CCLXI von CCLXI, الجزء الحادي والستون والمائتان..
 *     السبعون والمائتان, Part two-hundred-sixty-first..seventieth,
 *     Teil zweihunderteinundsechzigster..zweihundertsiebzigster,
 *     جزء واحد وستين وميتين..سبعين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية شعرية..عصبية +
 *     تخزين/قرص متبقي شعري..عصبي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone غافل/متهاون/متساهل..جحود مطلوب(ة) and
 *     خادم/ممرض/مدرس..سباح مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round157Grain20261221.test.ts */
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
for (const w of ["persimmonleaf", "pawpawleaf", "medlarleaf", "serviceberryleaf", "chokeberryleaf", "elderberryleaf", "gooseberryleaf", "currantleaf", "blackcurrantleaf", "redcurrantleaf", "whitecurrantleaf", "cranberryleaf", "lingonberryleaf", "cloudberryleaf", "salmonberryleaf", "thimbleberryleaf", "boysenberryleaf", "loganberryleaf", "marionberryleaf", "huckleberryleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["kwanyamaist", "hereroist", "namaist", "damaraist", "sanist", "khoikhoiist", "himbaist", "ovamboist", "kavangoist", "mbukushuist", "mafweist", "subiyaist", "yeyiist", "ngwatoist", "kwenaist", "ngwaketseist", "tawanaist", "kgatlaist", "rolongist", "kwangaliist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["فيض", "كشف", "مكاشفة", "مشاهدة", "معاينة", "محاضرة", "مسامرة", "محادثة", "قرب", "بعد", "وصل", "فصل", "جمع", "فرق", "صحو", "سكر", "غيبة", "حضور", "شهود", "انتباه"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيقفل التلاجة", "وهو بينشف الصحون", "وهو بيظبط الكرسي", "وهو بيقلع الشراب", "وهو بيفك الشوز", "وهو بيقشر الموزة", "وهو بيحط السكر", "وهو بيقلب الشوربة", "وهو بيفتح الفرن", "وهو بيقفل الفرن", "وهو بينشر الهدوم", "وهو بيكنس البلكونة", "وهو بيمسح البلكونة", "وهو بيظبط الستارة", "وهو بيلم الورق", "وهو بيحط الكوباية", "وهو بيشيل الكوباية", "وهو بيفتح الحنفية", "وهو بيقفل الحنفية", "وهو بيرتب الرف"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["سور", "شباك", "عتبة", "رصيف", "شارع", "حارة", "زقاق", "ميدان", "كوبري", "جسر", "نفق"];
const venues = [venueWords('كلمة سر', 72),
  venueWords('باسورد', 72),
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
ok(pySrc.includes('{0,70}')
  && pySrc.includes('سورإيّاك|')
  && pySrc.includes('نفقإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R157');
const seg157 = 'Countingest' + 'er'.repeat(21);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg157 + 'Count')
  .concat(['segment' + seg157 + 'sCount', 'segment' + seg157 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(21) + 'Count']);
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
for (const stem of ["filekite", "sendkite", "dropkite", "sharekite", "uploadkite", "storekite", "transferkite", "filepigeon", "sendpigeon", "droppigeon", "sharepigeon", "uploadpigeon", "storepigeon", "transferpigeon"]) {
  for (const tld of ['deli', 'bistro', 'bakery', 'dessert']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filekite', 'deli'], ['sendkite', 'bistro'],
  ['dropkite', 'bakery']]) {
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
for (const s of ["Boardingmaster", "Boardingmasters", "Boardingmistress", "Boardingmistresses", "Boardingmatron", "Boardingmatrons"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['أربعة وعشرين', 'اربعة وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:24', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا أربعة وعشرين ساعة مساء'), '17:36', 'إلا أعشارا أربعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا أربعة وعشرين ساعة مساء'), '22:24', 'و أعشارا أربعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا تلاتة وعشرين ساعة مساء'), '22:18', 'أعشارا تلاتة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman157 = ["CCLXI", "CCLXII", "CCLXIII", "CCLXIV", "CCLXV", "CCLXVI", "CCLXVII", "CCLXVIII", "CCLXIX", "CCLXX"];
const arab157 = ["الحادي والستون", "الثاني والستون", "الثالث والستون", "الرابع والستون", "الخامس والستون", "السادس والستون", "السابع والستون", "الثامن والستون", "التاسع والستون", "السبعون"];
const eng157 = ["sixty-first", "sixty-second", "sixty-third", "sixty-fourth", "sixty-fifth", "sixty-sixth", "sixty-seventh", "sixty-eighth", "sixty-ninth", "seventieth"];
const ger157 = ["einundsechzigster", "zweiundsechzigster", "dreiundsechzigster", "vierundsechzigster", "fünfundsechzigster", "sechsundsechzigster", "siebenundsechzigster", "achtundsechzigster", "neunundsechzigster", "siebzigster"];
const egy157 = ["واحد وستين", "اتنين وستين", "تلاتة وستين", "أربعة وستين", "خمسة وستين", "ستة وستين", "سبعة وستين", "تمانية وستين", "تسعة وستين", "سبعين"];
const suf157 = [
  ...roman157.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCLXI of CCLXI', 'Teil CCLXI von CCLXI',
  ...arab157.map((a: string) => 'الجزء ' + a + ' والمائتان'),
  ...eng157.map((e: string) => 'Part two-hundred-' + e),
  ...ger157.map((g: string) => 'Teil zweihundert' + g),
  ...egy157.map((e: string) => 'جزء ' + e + ' وميتين'),
  'جزء الحادي والستون والمائتان من الحادي والستون والمائتان',
  'جزء الثاني والستون والمائتان من الثاني والستون والمائتان',
  'Part two-hundred-sixty-first of two-hundred-sixty-first',
  'Part two-hundred-sixty-second of two-hundred-sixty-second'];
for (const suf of suf157) {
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
ok(pySrc.includes('Part CCLXI')
  && pySrc.includes('الجزء الحادي والستون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R157');
const storage: any = await import('../services/storageService');
for (const m of [...["شعرية", "ظفرية", "سنية", "لثوية", "بلعومية", "حنجرية", "رئوية", "كبدية", "كلوية", "طحالية", "بنكرياسية", "معوية", "قلبية", "عصبية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["شعرية", "ظفرية", "سنية", "لثوية", "بلعومية", "حنجرية", "رئوية", "كبدية", "كلوية", "طحالية", "بنكرياسية", "معوية", "قلبية", "عصبية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["شعري", "ظفري", "سني", "لثوي", "بلعومي", "حنجري", "رئوي", "كبدي", "كلوي", "طحالي", "بنكرياسي", "معوي", "قلبي", "عصبي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["شعري", "ظفري", "سني", "لثوي", "بلعومي", "حنجري", "رئوي", "كبدي", "كلوي", "طحالي", "بنكرياسي", "معوي", "قلبي", "عصبي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["غافل", "غافلة"], ["متهاون", "متهاونة"], ["متساهل", "متساهلة"], ["متخاذل", "متخاذلة"], ["متقاعس", "متقاعسة"], ["متواكل", "متواكلة"], ["متقلب", "متقلبة"], ["متناقض", "متناقضة"], ["متصنع", "متصنعة"], ["متكلف", "متكلفة"], ["متظاهر", "متظاهرة"], ["متسرع", "متسرعة"], ["عجول", "عجولة"], ["جزوع", "جزوعة"], ["هلوع", "هلوعة"], ["منوع", "منوعة"], ["كنود", "كنودة"], ["جحود", "جحودة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["خادم", "خادمة"], ["ممرض", "ممرضة"], ["مدرس", "مدرسة"], ["سكرتير", "سكرتيرة"], ["أرشيفي", "أرشيفية"], ["خازن", "خازنة"], ["صراف", "صرافة"], ["محصل", "محصلة"], ["مراسل", "مراسلة"], ["ساعي", "ساعية"], ["فراش", "فراشة"], ["مخطط", "مخططة"], ["محلل", "محللة"], ["طابع", "طابعة"], ["حكم", "حكمة"], ["مدرب", "مدربة"], ["لاعب", "لاعبة"], ["سباح", "سباحة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round157Grain20261221: ${n} checks passed`);
