import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R152 Grain/Zoom/sync/OTA/storage — NEW beyond R150+R151
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا 19 ساعة = 114 fixed
 * by hour-shift, و114 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every ashwagandhaleaf..honeybushleaf kin.
 * (2) <sound> homework -ist kin (hausaist..fulanist).
 * (3) أمل/تفاؤل/استبشار/اطمئنان..نعمة kin (جيد).
 * (4) hwDone وهو بيفتح الشباك..وهو بيطحن القمح fresh tails
 *     + negations.
 * (5) 62-word venues (sweep {0,60}), bare 62-word venue,
 *     الدخول حولإيّاك/حولإيّاه..قبلإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x16) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .wine/.vodka/.coffee/.pizza bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Bibliographer/Cataloguer/Cataloger/Docent/Preceptor
 *     kin requires space.
 * (10) Zoom أعشارا تسعة عشر/تسع عشرة ساعة (=114, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCXI–CCXX, Part CCXI of CCXI,
 *     Teil CCXI von CCXI, الجزء الحادي عشر والمائتان..
 *     العشرون والمائتان, Part two-hundred-eleventh..twentieth,
 *     Teil zweihundertelfter..zweihundertzwanzigster,
 *     جزء حداشر وميتين..عشرين وميتين polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية هشة..حريرية +
 *     تخزين/قرص متبقي هش..حريري kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone جلاد/مراوغ/خداع/متلاعب..محقر مطلوب(ة) and
 *     ملك/وزير/قنصل/شيخ..محامي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round152Grain20261221.test.ts */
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
for (const w of ["ashwagandhaleaf", "tulsileaf", "brahmileaf", "gotukolaleaf", "shatavarileaf", "triphalaleaf", "amlaleaf", "haritakileaf", "bibhitakileaf", "guduchileaf", "punarnavaleaf", "bhringarajleaf", "manjishthaleaf", "sarivaleaf", "vidangaleaf", "kutkileaf", "bhumyamlakileaf", "guayusaleaf", "yerbaleaf", "honeybushleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["hausaist", "yorubaist", "igboist", "swahilist", "zuluist", "xhosaist", "somaliist", "oromoist", "tigrinyaist", "wolofist", "bambaraist", "akanist", "eweist", "gaist", "dagbaniist", "mooreist", "lingalaist", "kikongoist", "tshilubaist", "fulanist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["أمل", "تفاؤل", "استبشار", "اطمئنان", "مودة", "رأفة", "لطف", "صفاء", "نقاء", "طهر", "عفاف", "بشرى", "سكون", "نزاهة", "استقامة", "اعتدال", "فراسة", "رشد", "سداد", "نعمة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيفتح الشباك", "وهو بيولع النور", "وهو بيفتح الدرج", "وهو بيقفل الدرج", "وهو بيحط الشنطة", "وهو بياخد الشنطة", "وهو بيفتح الكتاب", "وهو بيقفل الكتاب", "وهو بيرسم الشجرة", "وهو بيطوي الغسيل", "وهو بيسقي الورد", "وهو بيقطف الورد", "وهو بيشم الورد", "وهو بيحرث الأرض", "وهو بيخزن القمح", "وهو بيطحن القمح", "وهو بيزرع القمح", "وهو بيغربل القمح", "وهو بيجمع القمح", "وهو بيدرس القمح"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 62),
  venueWords('باسورد', 62),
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
ok(pySrc.includes('{0,60}')
  && pySrc.includes('حولإيّاك|')
  && pySrc.includes('قبلإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R152');
const seg152 = 'Countingest' + 'er'.repeat(16);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg152 + 'Count')
  .concat(['segment' + seg152 + 'sCount', 'segment' + seg152 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(16) + 'Count']);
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
  for (const tld of ['wine', 'vodka', 'coffee', 'pizza']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'wine'], ['vidmoly', 'vodka'],
  ['up4ever', 'pizza']]) {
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
for (const s of ["Bibliographer", "Bibliographers", "Cataloguer", "Cataloguers", "Cataloger", "Catalogers", "Docent", "Docents", "Preceptor", "Preceptors"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['تسعة عشر', 'تسع عشرة', 'تسع عشر', 'تسعة عشرة']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '21:54', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا تسع عشرة ساعة مساء'), '18:06', 'إلا أعشارا تسع عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا تسعة عشر ساعة مساء'), '21:54', 'و أعشارا تسعة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا ثمانية عشر ساعة مساء'), '21:48', 'أعشارا ثمانية عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CCXI", "Teil CCXI", "Part CCXII", "Teil CCXII", "Part CCXIII", "Teil CCXIII", "Part CCXIV", "Teil CCXIV", "Part CCXV", "Teil CCXV", "Part CCXVI", "Teil CCXVI", "Part CCXVII", "Teil CCXVII", "Part CCXVIII", "Teil CCXVIII", "Part CCXIX", "Teil CCXIX", "Part CCXX", "Teil CCXX", "Part CCXI of CCXI", "Teil CCXI von CCXI", "الجزء الحادي عشر والمائتان", "الجزء الثاني عشر والمائتان", "الجزء الثالث عشر والمائتان", "الجزء الرابع عشر والمائتان", "الجزء الخامس عشر والمائتان", "الجزء السادس عشر والمائتان", "الجزء السابع عشر والمائتان", "الجزء الثامن عشر والمائتان", "الجزء التاسع عشر والمائتان", "الجزء العشرون والمائتان", "Part two-hundred-eleventh", "Part two-hundred-twelfth", "Part two-hundred-thirteenth", "Part two-hundred-fourteenth", "Part two-hundred-fifteenth", "Part two-hundred-sixteenth", "Part two-hundred-seventeenth", "Part two-hundred-eighteenth", "Part two-hundred-nineteenth", "Part two-hundred-twentieth", "Teil zweihundertelfter", "Teil zweihundertzwölfter", "Teil zweihundertdreizehnter", "Teil zweihundertvierzehnter", "Teil zweihundertfünfzehnter", "Teil zweihundertsechzehnter", "Teil zweihundertsiebzehnter", "Teil zweihundertachtzehnter", "Teil zweihundertneunzehnter", "Teil zweihundertzwanzigster", "جزء حداشر وميتين", "جزء اتناشر وميتين", "جزء تلتاشر وميتين", "جزء أربعتاشر وميتين", "جزء خمستاشر وميتين", "جزء ستاشر وميتين", "جزء سبعتاشر وميتين", "جزء تمنتاشر وميتين", "جزء تسعتاشر وميتين", "جزء عشرين وميتين", "جزء الحادي عشر والمائتان من الحادي عشر والمائتان", "جزء الثاني عشر والمائتان من الثاني عشر والمائتان", "Part two-hundred-eleventh of two-hundred-eleventh", "Part two-hundred-twelfth of two-hundred-twelfth"]) {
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
ok(pySrc.includes('Part CCXI')
  && pySrc.includes('الجزء الحادي عشر والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R152');
const storage: any = await import('../services/storageService');
for (const m of [...["هشة", "لينة", "طرية", "ناعمة", "خشنة", "ملساء", "لزجة", "مطاطية", "مرنة", "رخوة", "لزقة", "دبقة", "مخملية", "حريرية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["هشة", "لينة", "طرية", "ناعمة", "خشنة", "ملساء", "لزجة", "مطاطية", "مرنة", "رخوة", "لزقة", "دبقة", "مخملية", "حريرية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["هش", "لين", "طري", "ناعم", "خشن", "أملس", "لزج", "مطاطي", "مرن", "رخو", "لزق", "دبق", "مخملي", "حريري"].map((a: string) => 'تخزين متبقي ' + a),
  ...["هش", "لين", "طري", "ناعم", "خشن", "أملس", "لزج", "مطاطي", "مرن", "رخو", "لزق", "دبق", "مخملي", "حريري"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["جلاد", "جلادة"], ["مراوغ", "مراوغة"], ["خداع", "خداعة"], ["متلاعب", "متلاعبة"], ["وصولي", "وصولية"], ["متسلق", "متسلقة"], ["أفاق", "أفاقة"], ["مدع", "مدعية"], ["متهور", "متهورة"], ["مندفع", "مندفعة"], ["طائش", "طائشة"], ["أرعن", "رعناء"], ["مشاغب", "مشاغبة"], ["مؤذ", "مؤذية"], ["مضر", "مضرة"], ["مسيء", "مسيئة"], ["مهين", "مهينة"], ["محقر", "محقرة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["ملك", "ملكة"], ["وزير", "وزيرة"], ["قنصل", "قنصلة"], ["شيخ", "شيخة"], ["عميد", "عميدة"], ["أستاذ", "أستاذة"], ["معلم", "معلمة"], ["ناظر", "ناظرة"], ["مفتش", "مفتشة"], ["كاتب", "كاتبة"], ["شاعر", "شاعرة"], ["أديب", "أديبة"], ["ناقد", "ناقدة"], ["مؤرخ", "مؤرخة"], ["فيلسوف", "فيلسوفة"], ["طبيب", "طبيبة"], ["مهندس", "مهندسة"], ["محامي", "محامية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round152Grain20261221: ${n} checks passed`);
