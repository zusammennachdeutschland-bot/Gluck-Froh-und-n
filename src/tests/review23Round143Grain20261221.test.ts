import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R143 Grain/Zoom/sync/OTA/storage — NEW beyond R141+R142
 * (probe-first; already-working kin swapped fresh within family
 * (composer kebab, homework journalism/tourism, levels سخي/كريم/
 * جواد/معطاء/وديع/أليف/أنيس/بشوش, hwDone وهو بيرسم..على الشاطئ,
 * venues spaced حول إياكما.., OTA Account(s)/User/Member/Student,
 * quota مقيدة/محشورة..مخنوقة.., tombstone منقرض/بائد.. +
 * مستقر/ثابت.. already worked); social/cloudflarestream/
 * mediadelivery/invideo bare-path not loosened, mirror
 * standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue
 * glued + ثمانين/وتلاتين ساعة ambiguous partials, أسداسا/أخماسا/
 * أرباعا/أثلاثا/أنصافا عشرة (100/120/150/200/300) و>=100
 * downstream partials, مساحة متبقية alone not quota — not
 * recounted):
 * (1) What we … each/every omelette/omelet/frittata..lobster kin.
 * (2) <sound> homework -ism kin (realism..materialism).
 * (3) دمث/سمح/فياض/غزير/وافر/جزيل..هش kin (جيد).
 * (4) hwDone وهو بيركب العجلة/وهو بيلعب شطرنج..وهو بيكوي
 *     البنطلون fresh tails + negations.
 * (5) 44-word venues (sweep {0,42}), bare 44-word venue,
 *     الدخول حولإياكما/حولإياهما..قبلإياكما/قبلإياهما الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingestererererer kin survived via the
 *     *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .gg/.fm/.am/.gl bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Client(s)/Customer(s)/Subscriber(s)/Buyer(s)/
 *     Seller(s)/Vendor(s)/Merchant(s)/Partner(s)/Owner(s)/
 *     Tenant(s)/Guest(s)/Visitor(s)/Patient(s) requires space
 *     (Account(s) already worked, swapped).
 * (10) Zoom reversed accusative plural fractions أسباعا/
 *     أثمانا/أتساعا/أعشارا عشرا/عشرة/عشر/عشره ساعة (وإلا …);
 *     أسداسا/أخماسا/أرباعا/أثلاثا/أنصافا عشرة (100/120/150/
 *     200/300) partial: و100+ downstream unhandled, not counted.
 * (11) mirror Part/Teil CXXI–CXXX, Part CXXI of CXXI,
 *     Teil CXXI von CXXI, الجزء الرابع عشر..الثالث والعشرون
 *     والمائة, Part hundred-twenty-first..hundred-thirtieth,
 *     Teil einhunderteinundzwanzigster..einhundertdreißigster,
 *     جزء أربعتاشر..تلاتة وعشرين ومية polluted runner group
 *     + Python.
 * (12) quota مساحة/ذاكرة متبقية مضيقة/مستغلة..مقطعة +
 *     تخزين/قرص متبقي محشور..مهجور kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone متوحد/محجور/محروم..هيكل مطلوب(ة) and
 *     صلب/قاس/مأمون..مناضل مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round143Grain20261221.test.ts */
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
for (const w of ["omelette", "omelet", "frittata", "quiche", "souffle", "risotto", "paella", "couscous", "bulgur", "quinoa", "lasagna", "spaghetti", "macaroni", "ravioli", "gnocchi", "burrito", "taco", "quesadilla", "enchilada", "sushi", "sashimi", "ramen", "udon", "curry", "biryani", "shawarma", "kofta", "steak", "salmon", "tuna", "shrimp", "lobster"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["realism", "idealism", "optimism", "pessimism", "heroism", "patriotism", "nationalism", "capitalism", "socialism", "communism", "feminism", "racism", "sexism", "ageism", "classism", "elitism", "populism", "liberalism", "conservatism", "radicalism", "extremism", "terrorism", "vandalism", "plagiarism", "criticism", "athleticism", "magnetism", "mechanism", "organism", "metabolism", "alcoholism", "materialism"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["دمث", "دمثة", "سمح", "سمحة", "فياض", "فياضة", "غزير", "غزيرة", "وافر", "وافرة", "جزيل", "جزيلة", "باذل", "باذلة", "منفق", "منفقة", "متصدق", "متصدقة", "محسن", "محسنة", "رفيق", "رفيقة", "لين", "لينة", "هين", "هينة", "طلق", "طلقة", "هش", "هشة", "جوادة", "معطاءة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيركب العجلة", "وهو بيلعب شطرنج", "وهو بيحصد", "وهو بيخبز", "وهو بينسج", "وهو بيبني", "وهو بيهد", "وهو بيحفر", "وهو بيزرع الورد", "وهو بيصطاد", "وهو بيغوص", "وهو بيتسلق", "وهو بيطير الطيارة الورق", "وهو بيلعب استغماية", "وهو بيجمع الطوابع", "وهو بيصلح الساعة", "وهو بيرتب الكتب", "وهو بيمسح التراب", "وهو بيكنس الشارع", "وهو بيغسل العربية", "وهو بيلمع الجزمة", "وهو بيخيط القميص", "وهو بيكوي البنطلون"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 44),
  venueWords('باسورد', 44),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياكما الحلاق الأونلاين`, `الدخول ${b}إياهما الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,42}')
  && pySrc.includes('حولإياكما')
  && pySrc.includes('قبلإياهما')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R143');
const keys = ["segmentCountingesterererererCount", "turnCountingesterererererCount", "segmentRecountingesterererererCount", "segmentDiscountingesterererererCount", "segmentAccountingesterererererCount", "segmentMiscountingesterererererCount", "segmentOvercountingesterererererCount", "segmentUndercountingesterererererCount", "segmentHeadcountingesterererererCount", "segmentWordcountingesterererererCount", "segmentAcountingesterererererCount", "segmentXcountingesterererererCount", "turnWordcountingesterererererCount", "segmentCounteringesterererererCount", "segmentCountingestererererersCount", "segmentCountingesterererererlyCount"];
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
  for (const tld of ['gg', 'fm', 'am', 'gl']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'gg'], ['vidmoly', 'fm'],
  ['up4ever', 'gl']]) {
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
for (const s of ["Client", "Clients", "Customer", "Customers", "Subscriber", "Subscribers", "Buyer", "Buyers", "Seller", "Sellers", "Vendor", "Vendors", "Merchant", "Merchants", "Partner", "Partners", "Owner", "Owners", "Tenant", "Tenants", "Guest", "Guests", "Visitor", "Visitors", "Patient", "Patients"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac143: Array<[string, string]> = [
  ['أسباعا', '21:26'], ['أثمانا', '21:15'],
  ['أتساعا', '21:07'], ['أعشارا', '21:00']];
for (const [f, t10] of frac143) {
  for (const num of ['عشرا', 'عشرة', 'عشر', 'عشره']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t10, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا عشرة ساعة مساء'), '18:34', 'إلا أسباعا عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أثمانا عشرا ساعة مساء'), '18:45', 'إلا أثمانا عشرا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا عشرة ساعة مساء'), '19:00', 'إلا أعشارا عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا عشرة ساعة مساء'), '21:26', 'و أسباعا عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا تسعة ساعة مساء'), '21:17', 'أسباعا تسعة ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CXXI", "Part CXXII", "Part CXXIII", "Part CXXIV", "Part CXXV", "Part CXXVI", "Part CXXVII", "Part CXXVIII", "Part CXXIX", "Part CXXX", "Teil CXXI", "Teil CXXII", "Teil CXXIII", "Teil CXXIV", "Teil CXXV", "Teil CXXVI", "Teil CXXVII", "Teil CXXVIII", "Teil CXXIX", "Teil CXXX", "Part CXXI of CXXI", "Teil CXXI von CXXI", "الجزء الرابع عشر والمائة", "الجزء الخامس عشر والمائة", "الجزء السادس عشر والمائة", "الجزء السابع عشر والمائة", "الجزء الثامن عشر والمائة", "الجزء التاسع عشر والمائة", "الجزء العشرون والمائة", "الجزء الحادي والعشرون والمائة", "الجزء الثاني والعشرون والمائة", "الجزء الثالث والعشرون والمائة", "Part hundred-twenty-first", "Part hundred-twenty-second", "Part hundred-twenty-third", "Part hundred-twenty-fourth", "Part hundred-twenty-fifth", "Part hundred-twenty-sixth", "Part hundred-twenty-seventh", "Part hundred-twenty-eighth", "Part hundred-twenty-ninth", "Part hundred-thirtieth", "Teil einhunderteinundzwanzigster", "Teil einhundertzweiundzwanzigster", "Teil einhundertdreiundzwanzigster", "Teil einhundertvierundzwanzigster", "Teil einhundertfünfundzwanzigster", "Teil einhundertsechsundzwanzigster", "Teil einhundertsiebenundzwanzigster", "Teil einhundertachtundzwanzigster", "Teil einhundertneunundzwanzigster", "Teil einhundertdreißigster", "جزء أربعتاشر ومية", "جزء خمستاشر ومية", "جزء ستاشر ومية", "جزء سبعتاشر ومية", "جزء تمنتاشر ومية", "جزء تسعتاشر ومية", "جزء عشرين ومية", "جزء واحد وعشرين ومية", "جزء اتنين وعشرين ومية", "جزء تلاتة وعشرين ومية", "جزء الرابع عشر والمائة من الرابع عشر والمائة", "جزء الخامس عشر والمائة من الخامس عشر والمائة", "Part hundred-twenty-first of hundred-twenty-first", "Part hundred-twenty-second of hundred-twenty-second"]) {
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
ok(pySrc.includes('Part CXXI')
  && pySrc.includes('الجزء الرابع عشر والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R143');
const storage: any = await import('../services/storageService');
for (const m of [...["مضيقة", "مستغلة", "منتهية", "خالصة", "نافدة", "جافة", "يابسة", "قاحلة", "مجدبة", "عقيمة", "بور", "جدباء", "قفراء", "موحشة", "مهجورة", "خربة", "مدمرة", "محطمة", "مكسرة", "مهشمة", "مفتتة", "مبعثرة", "مشتتة", "ممزقة", "مقطعة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["مضيقة", "مستغلة", "منتهية", "خالصة", "نافدة", "جافة", "يابسة", "قاحلة", "مجدبة", "عقيمة", "بور", "جدباء", "قفراء", "موحشة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["محشور", "مضيق", "مكتظ", "مزدحم", "ممتلئ", "مشبع", "منهك", "متعب", "مرهق", "مستغل", "مستهلك", "منتهي", "خالص", "نافد", "فارغ", "خاو", "جاف", "يابس", "قاحل", "مجدب", "عقيم", "بور", "قفر", "موحش", "مهجور"].map((a: string) => 'تخزين متبقي ' + a),
  ...["محشور", "مضيق", "مكتظ", "مزدحم", "ممتلئ", "مشبع", "منهك", "متعب", "مرهق", "مستغل", "مستهلك", "منتهي", "خالص", "نافد"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متوحد", "متوحدة"], ["محجور", "محجورة"], ["محروم", "محرومة"], ["مخلوع", "مخلوعة"], ["رهين", "رهينة"], ["مخطوف", "مخطوفة"], ["مأسور", "مأسورة"], ["تعيس", "تعيسة"], ["شقي", "شقية"], ["محزون", "محزونة"], ["باك", "باكية"], ["نائح", "نائحة"], ["مولول", "مولولة"], ["صارخ", "صارخة"], ["مستغيث", "مستغيثة"], ["مستجير", "مستجيرة"], ["مهجر", "مهجرة"], ["متهالك", "متهالكة"], ["نتن", "نتنة"], ["كريه", "كريهة"], ["بغيض", "بغيضة"], ["مقيت", "مقيتة"], ["منفر", "منفرة"], ["مقزز", "مقززة"], ["مثير", "مثيرة"], ["مستفز", "مستفزة"], ["جثمان", "جثة"], ["رماد", "رمادة"], ["حطام", "حطامة"], ["ركام", "ركامة"], ["أنقاض", "أنقاضة"], ["أطلال", "أطلالة"], ["خراب", "خرابة"], ["قبر", "قبرة"], ["لحد", "لحدة"], ["ضريح", "ضريحة"], ["هيكل", "هيكلة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["صلب", "صلبة"], ["قاس", "قاسية"], ["مأمون", "مأمونة"], ["مستكين", "مستكينة"], ["وديع", "وديعة"], ["أشم", "شماء"], ["جسور", "جسورة"], ["شجاع", "شجاعة"], ["باسل", "باسلة"], ["مقدام", "مقدامة"], ["همام", "همامة"], ["ضرغام", "ضرغامة"], ["ليث", "ليثة"], ["أسد", "أسدة"], ["نمر", "نمرة"], ["فهد", "فهدة"], ["صقر", "صقرة"], ["نسر", "نسرة"], ["عقاب", "عقابة"], ["بازي", "بازية"], ["شاهين", "شاهينة"], ["حر", "حرة"], ["طليق", "طليقة"], ["منطلق", "منطلقة"], ["سارح", "سارحة"], ["جوال", "جوالة"], ["رحال", "رحالة"], ["مغترب", "مغتربة"], ["غريب", "غريبة"], ["أجنبي", "أجنبية"], ["دخيل", "دخيلة"], ["وافد", "وافدة"], ["بطل", "بطلة"], ["فارس", "فارسة"], ["محارب", "محاربة"], ["مقاتل", "مقاتلة"], ["مناضل", "مناضلة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round143Grain20261221: ${n} checks passed`);
