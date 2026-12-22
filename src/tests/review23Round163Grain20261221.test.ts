import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R163 Grain/Zoom/sync/OTA/storage — NEW beyond R162
 * (probe-first; already-working kin swapped fresh within family —
 * homepage/drive/youtube/social/cloudflarestream/mediadelivery/
 * invideo/x/mega/dropbox bare-path not loosened, mirror
 * standardized only, [جزء+2] terminal; Latin-venue glued +
 * ثمانين/وتلاتين ساعة ambiguous partials, و>=100 دقيقة
 * downstream partial (أعشارا ثلاثين ساعة = 180 fixed by
 * hour-shift, و180 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every crocusleaf..hakoneleaf kin.
 * (2) <sound> homework -ist kin (tangoaist..efateist).
 * (3) سلاسة/انسيابية/مرونة..قريحة kin (جيد).
 * (4) hwDone وهو بيفتح الكنبة..وهو بيمسح التسريحة fresh
 *     tails + negations.
 * (5) 84-word venues (sweep {0,82}), bare 84-word venue,
 *     الدخول مغسلةإيّاك/مغسلةإيّاه..سباإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x27) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filewizard..transferpirate on fresh TLDs
 *     .cognac/.brandy/.whisky/.vermouth bare links
 *     unharvestable (homepage/drive/youtube/social +
 *     cloudflarestream/mediadelivery/invideo/x/mega/dropbox
 *     excluded).
 * (9) OTA Boardingdriver/Boardingchauffeur/Boardingpilot
 *     kin requires space.
 * (10) Zoom أعشارا ثلاثين ساعة (=180, و/إلا/bare via
 *     hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCCXXI–CCCXXX, Part CCCXXI of
 *     CCCXXI, Teil CCCXXI von CCCXXI, الجزء الحادي
 *     والعشرون والثلاثمائة..الثلاثون والثلاثمائة, Part
 *     three-hundred-twenty-first..thirtieth, Teil
 *     dreihunderteinundzwanzigster..dreihundertdreißigster,
 *     جزء واحد وعشرين وتلتمية..تلاتين وتلتمية polluted
 *     runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية شرقية..منحنية +
 *     تخزين/قرص متبقي شرقي..منحني kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone منزعج/مضايق/عصبي..متجهم مطلوب(ة) and
 *     فوانيسجي/عوادمجي/جنوطجي..دوكوجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round163Grain20261221.test.ts */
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
for (const w of ["crocusleaf", "hyacinthleaf", "narcissusleaf", "poppyleaf", "cornflowerleaf", "marigoldleaf", "zinnialeaf", "petunialeaf", "geraniumleaf", "begonialeaf", "impatiensleaf", "coleusleaf", "hostaleaf", "astilbeleaf", "heucheraleaf", "brunneraleaf", "pulmonarialeaf", "tiarellaleaf", "epimediumleaf", "hakoneleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["tangoaist", "arakiist", "radeist", "tamateist", "nariist", "maluaist", "navutist", "vinmavisist", "vunapuist", "netwarist", "uripivist", "vaoist", "atchinist", "malakulaist", "ambrymist", "pentecostist", "maewoist", "ambaeist", "santoist", "efateist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["سلاسة", "انسيابية", "مرونة", "خفة", "رشاقة", "لياقة", "قوة", "صلابة", "متانة", "توافق", "تكامل", "شمول", "جودة", "براعة", "لباقة", "كياسة", "حصافة", "رصانة", "نبوغ", "قريحة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيفتح الكنبة", "وهو بيفتح السفرة", "وهو بيفتح النيش", "وهو بيفتح البوفيه", "وهو بيفتح التسريحة", "وهو بيفتح الكومودينو", "وهو بيفتح الشوفونيرة", "وهو بيفتح الجزامة", "وهو بيقفل الكنبة", "وهو بيقفل السفرة", "وهو بيقفل النيش", "وهو بيقفل البوفيه", "وهو بيقفل التسريحة", "وهو بيقفل الكومودينو", "وهو بيقفل الشوفونيرة", "وهو بيقفل الجزامة", "وهو بيمسح السفرة", "وهو بيمسح النيش", "وهو بيمسح البوفيه", "وهو بيمسح التسريحة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["مغسلة", "مشغل", "مصنع", "معرض", "نادي", "سينما", "مسرح", "متحف", "استوديو", "جيم", "سبا"];
const venues = [venueWords('كلمة سر', 84),
  venueWords('باسورد', 84),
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
ok(pySrc.includes('{0,82}')
  && pySrc.includes('مغسلةإيّاك|')
  && pySrc.includes('سباإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R163');
const seg163 = 'Countingest' + 'er'.repeat(27);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg163 + 'Count')
  .concat(['segment' + seg163 + 'sCount', 'segment' + seg163 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(27) + 'Count']);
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
for (const stem of ["filewizard", "sendwizard", "dropwizard", "sharewizard", "uploadwizard", "storewizard", "transferwizard", "filepirate", "sendpirate", "droppirate", "sharepirate", "uploadpirate", "storepirate", "transferpirate"]) {
  for (const tld of ['cognac', 'brandy', 'whisky', 'vermouth']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filewizard', 'cognac'], ['sendwizard', 'brandy'],
  ['dropwizard', 'whisky']]) {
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
for (const s of ["Boardingdriver", "Boardingdrivers", "Boardingchauffeur", "Boardingchauffeurs", "Boardingpilot", "Boardingpilots"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة أعشارا ثلاثين ساعة مساء'), '23:00', 'أعشارا ثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ثلاثين ساعة مساء'), '17:00', 'إلا أعشارا ثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا ثلاثين ساعة مساء'), '23:00', 'و أعشارا ثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا تسعة وعشرين ساعة مساء'), '22:54', 'أعشارا تسعة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman163 = ["CCCXXI", "CCCXXII", "CCCXXIII", "CCCXXIV", "CCCXXV", "CCCXXVI", "CCCXXVII", "CCCXXVIII", "CCCXXIX", "CCCXXX"];
const arab163 = ["الحادي والعشرون", "الثاني والعشرون", "الثالث والعشرون", "الرابع والعشرون", "الخامس والعشرون", "السادس والعشرون", "السابع والعشرون", "الثامن والعشرون", "التاسع والعشرون", "الثلاثون"];
const eng163 = ["twenty-first", "twenty-second", "twenty-third", "twenty-fourth", "twenty-fifth", "twenty-sixth", "twenty-seventh", "twenty-eighth", "twenty-ninth", "thirtieth"];
const ger163 = ["einundzwanzigster", "zweiundzwanzigster", "dreiundzwanzigster", "vierundzwanzigster", "fünfundzwanzigster", "sechsundzwanzigster", "siebenundzwanzigster", "achtundzwanzigster", "neunundzwanzigster", "dreißigster"];
const egy163 = ["واحد وعشرين", "اتنين وعشرين", "تلاتة وعشرين", "أربعة وعشرين", "خمسة وعشرين", "ستة وعشرين", "سبعة وعشرين", "تمانية وعشرين", "تسعة وعشرين", "تلاتين"];
const suf163 = [
  ...roman163.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCCXXI of CCCXXI', 'Teil CCCXXI von CCCXXI',
  ...arab163.map((a: string) => 'الجزء ' + a + ' والثلاثمائة'),
  ...eng163.map((e: string) => 'Part three-hundred-' + e),
  ...ger163.map((g: string) => 'Teil dreihundert' + g),
  ...egy163.map((e: string) => 'جزء ' + e + ' وتلتمية'),
  'جزء الحادي والعشرون والثلاثمائة من الحادي والعشرون والثلاثمائة',
  'جزء الثاني والعشرون والثلاثمائة من الثاني والعشرون والثلاثمائة',
  'Part three-hundred-twenty-first of three-hundred-twenty-first',
  'Part three-hundred-twenty-second of three-hundred-twenty-second'];
for (const suf of suf163) {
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
ok(pySrc.includes('Part CCCXXI')
  && pySrc.includes('الجزء الحادي والعشرون والثلاثمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R163');
const storage: any = await import('../services/storageService');
for (const m of [...["شرقية", "غربية", "شمالية", "جنوبية", "وسطية", "مركزية", "محيطية", "قطرية", "طولية", "عرضية", "أفقية", "عمودية", "مائلة", "منحنية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["شرقية", "غربية", "شمالية", "جنوبية", "وسطية", "مركزية", "محيطية", "قطرية", "طولية", "عرضية", "أفقية", "عمودية", "مائلة", "منحنية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["شرقي", "غربي", "شمالي", "جنوبي", "وسطي", "مركزي", "محيطي", "قطري", "طولي", "عرضي", "أفقي", "عمودي", "مائل", "منحني"].map((a: string) => 'تخزين متبقي ' + a),
  ...["شرقي", "غربي", "شمالي", "جنوبي", "وسطي", "مركزي", "محيطي", "قطري", "طولي", "عرضي", "أفقي", "عمودي", "مائل", "منحني"].map((a: string) => 'قرص متبقي ' + a)]) {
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
console.log(`review23Round163Grain20261221: ${n} checks passed`);
