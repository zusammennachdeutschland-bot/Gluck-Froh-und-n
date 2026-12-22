import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R141 Grain/Zoom/sync/OTA/storage — NEW beyond R139+R140
 * (probe-first; already-working kin swapped fresh within family
 * (quota صفرية already worked -> منقضية); social/cloudflarestream/
 * mediadelivery/invideo bare-path not loosened, mirror
 * standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue glued
 * + ثمانين/وتلاتين ساعة ambiguous partials, أرباعا/أثلاثا/أنصافا
 * ثمانية (120/160/240) و>=100 downstream partials, مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every soup/salad/bread..popcorn kin.
 * (2) <sound> homework -ancy/-cy kin (infancy..obstinacy).
 * (3) رؤوف/متنبه/متيقظ/مؤثر..مزدهر kin (جيد).
 * (4) hwDone وهو بيتمشى/وهو بيتمرن..وهو بيخيط fresh tails
 *     + negations.
 * (5) 40-word venues (sweep {0,38}), bare 40-word venue,
 *     الدخول حولكن/حولهن..قبلكن/قبلهن الحلاق login-label kin
 *     leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingestererer kin survived via the
 *     *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .pro/.vip/.top/.xyz bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Cost(s)/Fee(s)/Tax(es)/Rent(s)/Salary/Salaries/
 *     Wage(s)/Bonus(es)/Discount(s)/Offer(s)/Deal(s)/Sale(s)/
 *     Order(s)/Refund(s)/Balance(s)/Budget(s)/Expense(s)
 *     requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/
 *     أخماسا/أسداسا/أثمانا/أتساعا/أعشارا ثمانيا/ثمانية/ثمان/
 *     ثمانيه ساعة (وإلا …); أرباعا/أثلاثا/أنصافا ثمانية
 *     (120/160/240) partial: و100+ downstream unhandled,
 *     not counted.
 * (11) mirror Part/Teil CI–CX, Part CI of CI, Teil CI von CI,
 *     الجزء الرابع..التاسع والتسعون, الجزء المائة/الحادي/
 *     الثاني/الثالث والمائة, Part hundred-first..hundred-tenth,
 *     Teil einhunderterster..einhundertzehnter, جزء اتنين..
 *     تسعة وتسعين/مية/واحد ومية polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية محظورة/مسدودة..في طريقها
 *     للفضا + تخزين/قرص متبقي محظور..ساكن kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone منكفئ/متقوقع/متناقص..جريح مطلوب(ة) and
 *     متين/قوي/شديد..مثمر مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round141Grain20261221.test.ts */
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
for (const w of ["soup", "salad", "bread", "rice", "pasta", "pizza", "burger", "sandwich", "fruit", "juice", "milk", "honey", "cheese", "butter", "jam", "egg", "meat", "cookie", "candy", "chocolate", "popcorn"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["infancy", "dormancy", "piquancy", "mordancy", "flagrancy", "fragrancy", "verdancy", "redundancy", "flamboyancy", "brilliancy", "democracy", "bureaucracy", "aristocracy", "autocracy", "theocracy", "plutocracy", "meritocracy", "technocracy", "diplomacy", "pharmacy", "privacy", "intimacy", "supremacy", "accuracy", "piracy", "conspiracy", "literacy", "numeracy", "advocacy", "candidacy", "delicacy", "intricacy", "fallacy", "legitimacy", "immediacy", "normalcy", "bankruptcy", "secrecy", "efficacy", "obstinacy"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["رؤوف", "رؤوفة", "متنبه", "متنبهة", "متيقظ", "متيقظة", "مؤثر", "مؤثرة", "مناضل", "مناضلة", "صامد", "صامدة", "محق", "محقة", "مؤيد", "مؤيدة", "منصور", "منصورة", "مظفر", "مظفرة", "غالب", "غالبة", "قاهر", "قاهرة", "منتصر", "منتصرة", "فائز", "فائزة", "ناجح", "ناجحة", "سابق", "سابقة", "متطور", "متطورة", "مزدهر", "مزدهرة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيتمشى", "وهو بيتمرن", "وهو بيكلم مامته", "وهو راكب العجلة", "وهو في الحديقة", "وهو في النادي", "وهو في المكتبة", "وهو عند صاحبه", "وهو عند جده", "وهو عند عمته", "وهو عند عمه", "وهو عند خاله", "وهو بيغسل سنانه", "وهو راجع من الدرس", "تحت المروحة", "جنب الشباك", "قدام التلفزيون", "وهو بيصيد", "وهو بيزرع", "وهو بيخيط"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 40),
  venueWords('باسورد', 40),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}كن الحلاق الأونلاين`, `الدخول ${b}هن الحلاق الأونلاين`])];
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
  && pySrc.includes('حولكن')
  && pySrc.includes('قبلهن')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R141');
const keys = ["segmentCountingesterererCount", "turnCountingesterererCount", "segmentRecountingesterererCount", "segmentDiscountingesterererCount", "segmentAccountingesterererCount", "segmentMiscountingesterererCount", "segmentOvercountingesterererCount", "segmentUndercountingesterererCount", "segmentHeadcountingesterererCount", "segmentWordcountingesterererCount", "segmentAcountingesterererCount", "segmentXcountingesterererCount", "turnWordcountingesterererCount", "segmentCounteringesterererCount", "segmentCountingestererersCount", "segmentCountingesterererlyCount"];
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
  for (const tld of ['pro', 'vip', 'top', 'xyz']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'pro'], ['vidmoly', 'vip'],
  ['up4ever', 'xyz']]) {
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
for (const s of ["Cost", "Costs", "Fee", "Fees", "Tax", "Taxes", "Rent", "Rents", "Salary", "Salaries", "Wage", "Wages", "Bonus", "Bonuses", "Discount", "Discounts", "Offer", "Offers", "Deal", "Deals", "Sale", "Sales", "Order", "Orders", "Refund", "Refunds", "Balance", "Balances", "Budget", "Budgets", "Expense", "Expenses"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac141: Array<[string, string]> = [
  ['أسباعا', '21:09'], ['أخماسا', '21:36'], ['أسداسا', '21:20'],
  ['أثمانا', '21:00'], ['أتساعا', '20:53'], ['أعشارا', '20:48']];
for (const [f, t8] of frac141) {
  for (const num of ['ثمانيا', 'ثمانية', 'ثمان', 'ثمانيه']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t8, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا ثمانية ساعة مساء'), '18:51', 'إلا أسباعا ثمانية ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا ثمانية ساعة مساء'), '18:24', 'إلا أخماسا ثمانية ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أسداسا ثمانيا ساعة مساء'), '18:40', 'إلا أسداسا ثمانيا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ثمانية ساعة مساء'), '19:12', 'إلا أعشارا ثمانية ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا ثمانية ساعة مساء'), '21:09', 'و أسباعا ثمانية ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا سبعا ساعة مساء'), '21:00', 'أسباعا سبعا ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CI", "Part CII", "Part CIII", "Part CIV", "Part CV", "Part CVI", "Part CVII", "Part CVIII", "Part CIX", "Part CX", "Teil CI", "Teil CII", "Teil CIII", "Teil CIV", "Teil CV", "Teil CVI", "Teil CVII", "Teil CVIII", "Teil CIX", "Teil CX", "Part CI of CI", "Teil CI von CI", "الجزء الرابع والتسعون", "الجزء الخامس والتسعون", "الجزء السادس والتسعون", "الجزء السابع والتسعون", "الجزء الثامن والتسعون", "الجزء التاسع والتسعون", "الجزء المائة", "الجزء الحادي والمائة", "الجزء الثاني والمائة", "الجزء الثالث والمائة", "Part hundred-first", "Part hundred-second", "Part hundred-third", "Part hundred-fourth", "Part hundred-fifth", "Part hundred-sixth", "Part hundred-seventh", "Part hundred-eighth", "Part hundred-ninth", "Part hundred-tenth", "Teil einhunderterster", "Teil einhundertzweiter", "Teil einhundertdritter", "Teil einhundertvierter", "Teil einhundertfünfter", "Teil einhundertsechster", "Teil einhundertsiebter", "Teil einhundertachter", "Teil einhundertneunter", "Teil einhundertzehnter", "جزء اتنين وتسعين", "جزء تلاتة وتسعين", "جزء أربعة وتسعين", "جزء خمسة وتسعين", "جزء ستة وتسعين", "جزء سبعة وتسعين", "جزء تمانية وتسعين", "جزء تسعة وتسعين", "جزء مية", "جزء واحد ومية", "جزء اتنين ومية", "جزء تلاتة ومية", "جزء الرابع والتسعين من الرابع والتسعين", "جزء الخامس والتسعين من الخامس والتسعين", "Part hundred-first of hundred-first", "Part hundred-second of hundred-second"]) {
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
ok(pySrc.includes('Part CI')
  && pySrc.includes('الجزء الرابع والتسعون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R141');
const storage: any = await import('../services/storageService');
for (const m of [...["محظورة", "مسدودة", "مخنوقة", "مكبوتة", "محاصرة", "مطوقة", "مشلولة", "متعطلة", "واقفة", "عالقة", "متجمدة", "جامدة", "راكدة", "ساكنة", "خامدة", "هامدة", "خاوية", "فارغة", "خالية", "منقضية", "محبوسة", "مكتومة", "مكممة", "مختومة", "مصادرة", "محتجزة", "مرهونة", "قربت تفضى", "في طريقها للفضا"].map((a: string) => 'مساحة متبقية ' + a),
  ...["محظورة", "مسدودة", "مخنوقة", "مكبوتة", "محاصرة", "مطوقة", "مشلولة", "متعطلة", "واقفة", "عالقة", "متجمدة", "جامدة", "راكدة", "ساكنة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["محظور", "مسدود", "مخنوق", "مكبوت", "محاصر", "مطوق", "مشلول", "متعطل", "واقف", "عالق", "متجمد", "جامد", "راكد", "ساكن"].map((a: string) => 'تخزين متبقي ' + a),
  ...["محظور", "مسدود", "مخنوق", "مكبوت", "محاصر", "مطوق", "مشلول", "متعطل", "واقف", "عالق", "متجمد", "جامد", "راكد", "ساكن"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["منكفئ", "منكفئة"], ["متقوقع", "متقوقعة"], ["متناقص", "متناقصة"], ["متضائل", "متضائلة"], ["مترهل", "مترهلة"], ["مرتخ", "مرتخية"], ["مسترخ", "مسترخية"], ["منهك", "منهكة"], ["مرهق", "مرهقة"], ["متعب", "متعبة"], ["مجهد", "مجهدة"], ["مستنزف", "مستنزفة"], ["خال", "خالية"], ["صفر", "صفرة"], ["سرحان", "سرحانة"], ["متلاش", "متلاشية"], ["منذثر", "منذثرة"], ["خافت", "خافتة"], ["مائع", "مائعة"], ["رخو", "رخوة"], ["لين", "لينة"], ["طري", "طرية"], ["واهن", "واهنة"], ["خائر", "خائرة"], ["منهوك", "منهوكة"], ["مثلج", "مثلجة"], ["متثلج", "متثلجة"], ["قارس", "قارسة"], ["حالك", "حالكة"], ["دامس", "دامسة"], ["حزين", "حزينة"], ["مهموم", "مهمومة"], ["مغموم", "مغمومة"], ["مكروب", "مكروبة"], ["جريح", "جريحة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["متين", "متينة"], ["قوي", "قوية"], ["شديد", "شديدة"], ["عتيد", "عتيدة"], ["عنيد", "عنيدة"], ["صامد", "صامدة"], ["مقاوم", "مقاومة"], ["منيع", "منيعة"], ["حصين", "حصينة"], ["محصن", "محصنة"], ["آمن", "آمنة"], ["مطمئن", "مطمئنة"], ["مستريح", "مستريحة"], ["مرتاح", "مرتاحة"], ["وادع", "وادعة"], ["راض", "راضية"], ["قانع", "قانعة"], ["مكتف", "مكتفية"], ["شبعان", "شبعانة"], ["مروي", "مروية"], ["منتعش", "منتعشة"], ["متجدد", "متجددة"], ["غض", "غضة"], ["مبروك", "مبروكة"], ["خصب", "خصبة"], ["منتج", "منتجة"], ["معطاء", "معطاءة"], ["كريم", "كريمة"], ["سخي", "سخية"], ["جواد", "جوادة"], ["غزير", "غزيرة"], ["وفير", "وفيرة"], ["كثير", "كثيرة"], ["عديد", "عديدة"], ["غفير", "غفيرة"], ["نضر", "نضرة"], ["مثمر", "مثمرة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round141Grain20261221: ${n} checks passed`);
