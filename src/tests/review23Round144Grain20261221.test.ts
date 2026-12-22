import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R144 Grain/Zoom/sync/OTA/storage — NEW beyond R142+R143
 * (probe-first; already-working kin swapped fresh within family
 * (levels حليم/صبور/وقور.., hwDone وهو بيصلي/بيذاكر/بيشرب الشاي..,
 * bare .io/.co/.tv, OTA Teacher/Parent/Student/Tutor..,
 * quota ضئيلة/قليلة.. feminine, tombstone منبوذ/مطرود..
 * already worked); social/cloudflarestream/mediadelivery/
 * invideo bare-path not loosened, mirror standardized only,
 * [جزء+2]/{جزء=2} terminal; Latin-venue glued + ثمانين/
 * وتلاتين ساعة ambiguous partials, أسداسا/أخماسا/أرباعا/
 * أثلاثا/أنصافا أحد عشر (110/132/165/220/330) و>=100
 * downstream partials, مساحة متبقية alone not quota — not
 * recounted):
 * (1) What we … each/every crab..seafood kin.
 * (2) <sound> homework -ist kin (artist..optimist).
 * (3) كاظم/كبير/عريقة/خير/بر/حيي/خجول/قريب/محب/غفور/
 *     ستار/رشيقة kin (جيد; حليم/صبور/وقور already worked).
 * (4) hwDone وهو بيقرأ الكتاب..وهو بيقفل الشباك fresh
 *     tails + negations.
 * (5) 46-word venues (sweep {0,44}), bare 46-word venue,
 *     الدخول حولإياكن/حولإياهن..قبلإياكن/قبلإياهن الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingesterererererer kin survived
 *     via the *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .link/.stream/.video/.cloud/.me
 *     bare links unharvestable (.io/.co/.tv already worked,
 *     swapped; youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Doctor(s)/Nurse(s)/Lawyer(s)/Engineer(s)/
 *     Officer(s)/Leader(s)/Chief(s)/Head(s) requires space
 *     (Teacher/Parent/Student already worked, swapped).
 * (10) Zoom reversed accusative plural fractions أسباعا/
 *     أثمانا/أتساعا/أعشارا أحد عشر/إحدى عشرة ساعة
 *     (وإلا …); أسداسا/أخماسا/أرباعا/أثلاثا/أنصافا
 *     أحد عشر (110/132/165/220/330) partial: و100+
 *     downstream unhandled, not counted.
 * (11) mirror Part/Teil CXXXI–CXL, Part CXXXI of CXXXI,
 *     Teil CXXXI von CXXXI, الجزء الرابع والعشرون..
 *     الثالث والثلاثون والمائة, Part hundred-thirty-first..
 *     hundred-fortieth, Teil einhunderteinunddreißigster..
 *     einhundertvierzigster, جزء أربعة وعشرين..تلاتة
 *     وتلاتين ومية polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية ضئيل/قليل..ممسوحة +
 *     تخزين/قرص متبقي قليل..ممسوح kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone غريب/أجنبي/دخيل..صغار مطلوب(ة) and
 *     مرتفع/جليل/مهيب..أضوأ مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round144Grain20261221.test.ts */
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
for (const w of ["crab", "oyster", "mussel", "clam", "scallop", "squid", "octopus", "anchovy", "sardine", "mackerel", "herring", "trout", "perch", "pike", "carp", "catfish", "eel", "caviar", "seaweed", "kelp", "mushroom", "truffle", "asparagus", "artichoke", "eggplant", "zucchini", "pumpkin", "squash", "cabbage", "cauliflower", "broccoli", "seafood"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["artist", "scientist", "dentist", "tourist", "journalist", "novelist", "pianist", "violinist", "guitarist", "cyclist", "motorist", "florist", "chemist", "physicist", "biologist", "geologist", "psychologist", "sociologist", "economist", "linguist", "specialist", "generalist", "activist", "feminist", "racist", "sexist", "ageist", "elitist", "populist", "realist", "idealist", "optimist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["كاظم", "كاظمة", "كبير", "كبيرة", "عريقة", "خير", "خيرة", "بر", "حيي", "حيية", "خجول", "خجولة", "قريب", "قريبة", "محب", "محبة", "غفور", "غفورة", "ستار", "ستارة", "رشيقة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيقرأ الكتاب", "وهو بيكتب الدرس", "وهو بيسمع الموسيقى", "وهو بيتفرج على التلفزيون", "وهو بيجري في الحديقة", "وهو بيعوم في البحر", "وهو بيركب الحصان", "وهو بيسوق العربية", "وهو بيطبخ العشا", "وهو بياكل الفطار", "وهو بينام بدري", "وهو بيصحى الفجر", "وهو بيلبس هدومه", "وهو بيغسل وشه", "وهو بيفرش سنانه", "وهو بيمشط شعره", "وهو بيربط الشوز", "وهو بيحمل الشنطة", "وهو بيفتح الباب", "وهو بيقفل الشباك"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 46),
  venueWords('باسورد', 46),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياكن الحلاق الأونلاين`, `الدخول ${b}إياهن الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,44}')
  && pySrc.includes('حولإياكن')
  && pySrc.includes('قبلإياهن')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R144');
const keys = ["segmentCountingesterererererCount", "turnCountingesterererererCount", "segmentRecountingestererererererCount", "segmentDiscountingestererererererCount", "segmentAccountingestererererererCount", "segmentMiscountingestererererererCount", "segmentOvercountingestererererererCount", "segmentUndercountingestererererererCount", "segmentHeadcountingestererererererCount", "segmentWordcountingestererererererCount", "segmentAcountingestererererererCount", "segmentXcountingestererererererCount", "turnWordcountingestererererererCount", "segmentCounteringesterererererCount", "segmentCountingesterererererersCount", "segmentCountingestererererererlyCount"];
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
  for (const tld of ['link', 'stream', 'video', 'cloud', 'me']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'link'], ['vidmoly', 'stream'],
  ['up4ever', 'cloud']]) {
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
for (const s of ["Doctor", "Doctors", "Nurse", "Nurses", "Lawyer", "Lawyers", "Engineer", "Engineers", "Officer", "Officers", "Leader", "Leaders", "Chief", "Chiefs", "Head", "Heads"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac144: Array<[string, string]> = [
  ['أسباعا', '21:34'], ['أثمانا', '21:23'],
  ['أتساعا', '21:13'], ['أعشارا', '21:06']];
for (const [f, t11] of frac144) {
  for (const num of ['أحد عشر', 'إحدى عشرة', 'احد عشر', 'إحدي عشرة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t11, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا أحد عشر ساعة مساء'), '18:26', 'إلا أسباعا أحد عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أثمانا إحدى عشرة ساعة مساء'), '18:37', 'إلا أثمانا إحدى عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا أحد عشر ساعة مساء'), '18:54', 'إلا أعشارا أحد عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا أحد عشر ساعة مساء'), '21:34', 'و أسباعا أحد عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا عشرة ساعة مساء'), '21:26', 'أسباعا عشرة ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CXXXI", "Teil CXXXI", "Part CXXXII", "Teil CXXXII", "Part CXXXIII", "Teil CXXXIII", "Part CXXXIV", "Teil CXXXIV", "Part CXXXV", "Teil CXXXV", "Part CXXXVI", "Teil CXXXVI", "Part CXXXVII", "Teil CXXXVII", "Part CXXXVIII", "Teil CXXXVIII", "Part CXXXIX", "Teil CXXXIX", "Part CXL", "Teil CXL", "Part CXXXI of CXXXI", "Teil CXXXI von CXXXI", "الجزء الرابع والعشرون والمائة", "الجزء الخامس والعشرون والمائة", "الجزء السادس والعشرون والمائة", "الجزء السابع والعشرون والمائة", "الجزء الثامن والعشرون والمائة", "الجزء التاسع والعشرون والمائة", "الجزء الثلاثون والمائة", "الجزء الحادي والثلاثون والمائة", "الجزء الثاني والثلاثون والمائة", "الجزء الثالث والثلاثون والمائة", "Part hundred-thirty-first", "Part hundred-thirty-second", "Part hundred-thirty-third", "Part hundred-thirty-fourth", "Part hundred-thirty-fifth", "Part hundred-thirty-sixth", "Part hundred-thirty-seventh", "Part hundred-thirty-eighth", "Part hundred-thirty-ninth", "Part hundred-fortieth", "Teil einhunderteinunddreißigster", "Teil einhundertzweiunddreißigster", "Teil einhundertdreiunddreißigster", "Teil einhundertvierunddreißigster", "Teil einhundertfünfunddreißigster", "Teil einhundertsechsunddreißigster", "Teil einhundertsiebenunddreißigster", "Teil einhundertachtunddreißigster", "Teil einhundertneununddreißigster", "Teil einhundertvierzigster", "جزء أربعة وعشرين ومية", "جزء خمسة وعشرين ومية", "جزء ستة وعشرين ومية", "جزء سبعة وعشرين ومية", "جزء تمانية وعشرين ومية", "جزء تسعة وعشرين ومية", "جزء تلاتين ومية", "جزء واحد وتلاتين ومية", "جزء اتنين وتلاتين ومية", "جزء تلاتة وتلاتين ومية", "جزء الرابع والعشرون والمائة من الرابع والعشرون والمائة", "جزء الخامس والعشرون والمائة من الخامس والعشرون والمائة", "Part hundred-thirty-first of hundred-thirty-first", "Part hundred-thirty-second of hundred-thirty-second"]) {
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
ok(pySrc.includes('Part CXXXI')
  && pySrc.includes('الجزء الرابع والعشرون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R144');
const storage: any = await import('../services/storageService');
for (const m of [...["ضئيل", "قليل", "شحيح", "نادر", "محدود", "مقيد", "محصور", "مضغوط", "مكبوت", "مخنوق", "متراكمة", "مكدسة", "مكومة", "ضائعة", "تائهة", "منسية", "مهملة", "متروكة", "منبوذة", "مطرودة", "منفية", "مهمشة", "مقصية", "مستبعدة", "محذوفة", "ملغية", "ممسوحة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["ضئيل", "قليل", "شحيح", "نادر", "محدود", "مقيد", "محصور", "مضغوط", "مكبوت", "مخنوق", "متراكمة", "مكدسة", "مكومة", "ضائعة", "تائهة", "منسية", "مهملة", "متروكة", "منبوذة", "مطرودة", "منفية", "مهمشة", "مقصية", "مستبعدة", "محذوفة", "ملغية", "ممسوحة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["قليل", "مضغوط", "متراكم", "مكدس", "مكوم", "ضائع", "تائه", "منسي", "مهمل", "متروك", "منبوذ", "مطرود", "منفي", "مهمش", "مقصي", "مستبعد", "محذوف", "ملغي", "ممسوح"].map((a: string) => 'تخزين متبقي ' + a),
  ...["قليل", "مضغوط", "متراكم", "مكدس", "مكوم", "ضائع", "تائه", "منسي", "مهمل", "متروك", "منبوذ", "مطرود", "منفي", "مهمش", "مقصي", "مستبعد", "محذوف", "ملغي", "ممسوح"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["غريب", "غريبة"], ["أجنبي", "أجنبية"], ["دخيل", "دخيلة"], ["طريد", "طريدة"], ["شريد", "شريدة"], ["هامش", "هامشة"], ["هامشي", "هامشية"], ["منكر", "منكرة"], ["مستنكر", "مستنكرة"], ["مردود", "مردودة"], ["مصدود", "مصدودة"], ["محرم", "محرمة"], ["مكروه", "مكروهة"], ["مبغوض", "مبغوضة"], ["ممقوت", "ممقوتة"], ["مذموم", "مذمومة"], ["ملعون", "ملعونة"], ["مستقبح", "مستقبحة"], ["قبيح", "قبيحة"], ["شنيع", "شنيعة"], ["فظيع", "فظيعة"], ["بشع", "بشعة"], ["دميم", "دميمة"], ["مذل", "مذلة"], ["مخزي", "مخزية"], ["عار", "عارة"], ["خزي", "خزية"], ["هوان", "هوانة"], ["ذل", "ذلة"], ["صغار", "صغارة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["مرتفع", "مرتفعة"], ["جليل", "جليلة"], ["مهيب", "مهيبة"], ["فخم", "فخمة"], ["عظيم", "عظيمة"], ["كبير", "كبيرة"], ["ضخم", "ضخمة"], ["هائل", "هائلة"], ["جبار", "جبارة"], ["قاهر", "قاهرة"], ["غالب", "غالبة"], ["منتصر", "منتصرة"], ["فائز", "فائزة"], ["ظافر", "ظافرة"], ["متفوق", "متفوقة"], ["متميز", "متميزة"], ["وضيء", "وضيئة"], ["نير", "نيرة"], ["مستنير", "مستنيرة"], ["مزهو", "مزهوة"], ["فخور", "فخورة"], ["معتز", "معتزة"], ["سني", "سنية"], ["أغر", "غراء"], ["أبلج", "بلجاء"], ["أزهر", "زهراء"], ["أنور", "نوراء"], ["أضوأ", "ضوأء"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round144Grain20261221: ${n} checks passed`);
