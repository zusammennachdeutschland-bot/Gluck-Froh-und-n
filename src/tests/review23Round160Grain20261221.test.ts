import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R160 Grain/Zoom/sync/OTA/storage — NEW beyond R158+R159
 * (probe-first; already-working kin swapped fresh within family —
 * بلكونة/سطح/مخزن/بدروم/علية/خيمة/شقة shadda venues, منافق..نصاب/
 * سباك..بقال tombstones, بيكنس السجادة..بيشرب الشاي hwDone,
 * تمكين/تحسين/قيام..فطنة levels already harvested, so fresh kin;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا سبعة وعشرين ساعة =
 * 162 fixed by hour-shift, و162 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every honeyberryleaf..pinberryleaf kin.
 * (2) <sound> homework -ist kin (tokelauanist..motuanist).
 * (3) تنقية/تهذيب/تقويم..إنقاذ kin (جيد).
 * (4) hwDone وهو بيلمع المراية..وهو بيشيل السجادة fresh tails
 *     + negations.
 * (5) 78-word venues (sweep {0,76}), bare 78-word venue,
 *     الدخول كوخإيّاك/كوخإيّاه..محطةإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x24) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filecondor..transferosprey on fresh TLDs
 *     .whiskey/.gin/.tequila/.bourbon bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingwarden/Boardingkeeper/Boardingsteward
 *     kin requires space.
 * (10) Zoom أعشارا سبعة/سبعه وعشرين ساعة (=162, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCXCI–CCC, Part CCXCI of CCXCI,
 *     Teil CCXCI von CCXCI, الجزء الحادي والتسعون والمائتان..
 *     الثلاثمائة, Part two-hundred-ninety-first..three-hundredth,
 *     Teil zweihunderteinundneunzigster..dreihundertster,
 *     جزء واحد وتسعين وميتين..تلتمية polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية قزحية..رسغية +
 *     تخزين/قرص متبقي قزحي..رسغي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone متزلف/رمال/بصار..تايه مطلوب(ة) and
 *     بلاط/رخام/مطبعي..سفرجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round160Grain20261221.test.ts */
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
for (const w of ["honeyberryleaf", "gojiberryleaf", "aronialeaf", "seabuckthornleaf", "autumnberryleaf", "juneberryleaf", "saskatoonleaf", "buffaloberryleaf", "chokecherryleaf", "snowberryleaf", "coralberryleaf", "beautyberryleaf", "spiceberryleaf", "winterberryleaf", "inkberryleaf", "waxmyrtleleaf", "gallberryleaf", "fetterbushleaf", "staggerbushleaf", "pinberryleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["tokelauanist", "wallisianist", "futunanist", "rarotonganist", "pukapukanist", "manihikiist", "rapaist", "mangarevanist", "marquesanist", "paumotuist", "australist", "morioriist", "norfolkist", "pitkernist", "pijinist", "kuanuaist", "tolaiist", "dukdukist", "yabemist", "motuanist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["تنقية", "تهذيب", "تقويم", "إصلاح", "ترميم", "استصلاح", "تأهيل", "ارتقاء", "صعود", "نهوض", "استفاقة", "استنهاض", "استحثاث", "تحفيز", "تشجيع", "مساندة", "مؤازرة", "إعانة", "إغاثة", "إنقاذ"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيلمع المراية", "وهو بيقفل التكييف", "وهو بيفتح التكييف", "وهو بيدهن السور", "وهو بيركب الرف", "وهو بيفك المسمار", "وهو بيربط الحبل", "وهو بيقص الورقة", "وهو بيختم الجواب", "وهو بيكتب العنوان", "وهو بيقرا الجواب", "وهو بيعد الكراسي", "وهو بيحسب المصروف", "وهو بيجهز الأكل", "وهو بيرتب الكراسات", "وهو بيمسح السبورة", "وهو بيغسل الموتوسيكل", "وهو بينفخ الكاوتش", "وهو بيظبط الراديو", "وهو بيشيل السجادة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["كوخ", "قصر", "فيلا", "عمارة", "برج", "منارة", "قلعة", "حصن", "خندق", "سوق", "محطة"];
const venues = [venueWords('كلمة سر', 78),
  venueWords('باسورد', 78),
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
ok(pySrc.includes('{0,76}')
  && pySrc.includes('كوخإيّاك|')
  && pySrc.includes('محطةإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R160');
const seg160 = 'Countingest' + 'er'.repeat(24);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg160 + 'Count')
  .concat(['segment' + seg160 + 'sCount', 'segment' + seg160 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(24) + 'Count']);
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
for (const stem of ["filecondor", "sendcondor", "dropcondor", "sharecondor", "uploadcondor", "storecondor", "transfercondor", "fileosprey", "sendosprey", "droposprey", "shareosprey", "uploadosprey", "storeosprey", "transferosprey"]) {
  for (const tld of ['whiskey', 'gin', 'tequila', 'bourbon']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filecondor', 'whiskey'], ['sendcondor', 'gin'],
  ['dropcondor', 'tequila']]) {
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
for (const s of ["Boardingwarden", "Boardingwardens", "Boardingkeeper", "Boardingkeepers", "Boardingsteward", "Boardingstewards"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['سبعة وعشرين', 'سبعه وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:42', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا سبعة وعشرين ساعة مساء'), '17:18', 'إلا أعشارا سبعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا سبعة وعشرين ساعة مساء'), '22:42', 'و أعشارا سبعة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا ستة وعشرين ساعة مساء'), '22:36', 'أعشارا ستة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman160 = ["CCXCI", "CCXCII", "CCXCIII", "CCXCIV", "CCXCV", "CCXCVI", "CCXCVII", "CCXCVIII", "CCXCIX", "CCC"];
const arab160 = ["الحادي والتسعون", "الثاني والتسعون", "الثالث والتسعون", "الرابع والتسعون", "الخامس والتسعون", "السادس والتسعون", "السابع والتسعون", "الثامن والتسعون", "التاسع والتسعون"];
const eng160 = ["ninety-first", "ninety-second", "ninety-third", "ninety-fourth", "ninety-fifth", "ninety-sixth", "ninety-seventh", "ninety-eighth", "ninety-ninth"];
const ger160 = ["einundneunzigster", "zweiundneunzigster", "dreiundneunzigster", "vierundneunzigster", "fünfundneunzigster", "sechsundneunzigster", "siebenundneunzigster", "achtundneunzigster", "neunundneunzigster"];
const egy160 = ["واحد وتسعين", "اتنين وتسعين", "تلاتة وتسعين", "أربعة وتسعين", "خمسة وتسعين", "ستة وتسعين", "سبعة وتسعين", "تمانية وتسعين", "تسعة وتسعين"];
const suf160 = [
  ...roman160.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCXCI of CCXCI', 'Teil CCXCI von CCXCI', 'الجزء الثلاثمائة', 'Part three-hundredth', 'Teil dreihundertster', 'جزء تلتمية',
  ...arab160.map((a: string) => 'الجزء ' + a + ' والمائتان'),
  ...eng160.map((e: string) => 'Part two-hundred-' + e),
  ...ger160.map((g: string) => 'Teil zweihundert' + g),
  ...egy160.map((e: string) => 'جزء ' + e + ' وميتين'),
  'جزء الحادي والتسعون والمائتان من الحادي والتسعون والمائتان',
  'جزء الثاني والتسعون والمائتان من الثاني والتسعون والمائتان',
  'Part two-hundred-ninety-first of two-hundred-ninety-first',
  'Part two-hundred-ninety-second of two-hundred-ninety-second'];
for (const suf of suf160) {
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
ok(pySrc.includes('Part CCXCI')
  && pySrc.includes('الجزء الحادي والتسعون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R160');
const storage: any = await import('../services/storageService');
for (const m of [...["قزحية", "شبكية", "قرنية", "عدسية", "مشيمية", "جفنية", "دمعية", "أنفية", "فكية", "لسانية", "لوزية", "عضدية", "ساعدية", "رسغية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["قزحية", "شبكية", "قرنية", "عدسية", "مشيمية", "جفنية", "دمعية", "أنفية", "فكية", "لسانية", "لوزية", "عضدية", "ساعدية", "رسغية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["قزحي", "شبكي", "قرني", "عدسي", "مشيمي", "جفني", "دمعي", "أنفي", "فكي", "لساني", "لوزي", "عضدي", "ساعدي", "رسغي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["قزحي", "شبكي", "قرني", "عدسي", "مشيمي", "جفني", "دمعي", "أنفي", "فكي", "لساني", "لوزي", "عضدي", "ساعدي", "رسغي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متزلف", "متزلفة"], ["رمال", "رمالة"], ["بصار", "بصارة"], ["مندل", "مندلة"], ["نكار", "نكارة"], ["مناكف", "مناكفة"], ["مماحك", "مماحكة"], ["مجادل", "مجادلة"], ["بلطجي", "بلطجية"], ["متذلل", "متذللة"], ["متخنع", "متخنعة"], ["شحات", "شحاتة"], ["متسول", "متسولة"], ["متبطل", "متبطلة"], ["متسكع", "متسكعة"], ["صايع", "صايعة"], ["ضايع", "ضايعة"], ["تايه", "تايهة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["بلاط", "بلاطة"], ["رخام", "رخامة"], ["مطبعي", "مطبعية"], ["عجلاتي", "عجلاتية"], ["استرجي", "استرجية"], ["ملمع", "ملمعة"], ["سراج", "سراجة"], ["حذاء", "حذاءة"], ["قصاب", "قصابة"], ["فاكهاني", "فاكهانية"], ["حلواني", "حلوانية"], ["كنفاني", "كنفانية"], ["عصار", "عصارة"], ["طحان", "طحانة"], ["علاف", "علافة"], ["تبان", "تبانة"], ["قهوجي", "قهوجية"], ["سفرجي", "سفرجية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round160Grain20261221: ${n} checks passed`);
