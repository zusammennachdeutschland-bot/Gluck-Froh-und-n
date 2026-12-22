import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R142 Grain/Zoom/sync/OTA/storage — NEW beyond R140+R141
 * (probe-first; already-working kin swapped fresh within family
 * (homework purity/clarity.. already worked, levels براق/باهر/
 * زاهر/متوهج/متلألئ already excellent, quota مقيدة/محشورة..
 * already worked, tombstone منقرض/بائد.. + مستقر/ثابت.. already
 * worked); social/cloudflarestream/mediadelivery/invideo
 * bare-path not loosened, mirror standardized only,
 * [جزء+2]/{جزء=2} terminal; Latin-venue glued + ثمانين/وتلاتين
 * ساعة ambiguous partials, أخماسا/أرباعا/أثلاثا/أنصافا تسعة
 * (108/135/180/270) و>=100 downstream partials, مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every pancake/waffle/muffin..tahini kin.
 * (2) <sound> homework -ity kin (dignity..propensity).
 * (3) شعاع/بهيج/مبهج/مفرح..مرحب kin (جيد).
 * (4) hwDone وهو بيكنس/وهو بيمسح..وهو بيدعي fresh tails
 *     + negations.
 * (5) 42-word venues (sweep {0,40}), bare 42-word venue,
 *     الدخول حولكما/حولهما..قبلكما/قبلهما الحلاق login-label
 *     kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingesterererer kin survived via the
 *     *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .info/.mobi/.name/.asia bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Loan(s)/Credit(s)/Debit(s)/Mortgage(s)/Interest(s)/
 *     Premium(s)/Charge(s)/Amount(s)/Total(s)/Sum(s)/Cash/
 *     Money/Income(s)/Revenue(s)/Profit(s)/Loss(es)/
 *     Purchase(s)/Product(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/
 *     أسداسا/أثمانا/أتساعا/أعشارا تسعا/تسعة/تسع/
 *     تسعه ساعة (وإلا …); أخماسا/أرباعا/أثلاثا/أنصافا تسعة
 *     (108/135/180/270) partial: و100+ downstream unhandled,
 *     not counted.
 * (11) mirror Part/Teil CXI–CXX, Part CXI of CXI,
 *     Teil CXI von CXI, الجزء الرابع..الثالث عشر والمائة,
 *     Part hundred-eleventh..hundred-twentieth, Teil
 *     einhundertelfter..einhundertzwanzigster, جزء أربعة..
 *     تلتاشر ومية polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية محجوبة/ممنوعة..مثقلة +
 *     تخزين/قرص متبقي محجوب..مربوط kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone متوار/مستتر/وحيد..أبكم مطلوب(ة) and
 *     وطيد/مكين/رصين..بهيج مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round142Grain20261221.test.ts */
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
for (const w of ["pancake", "waffle", "muffin", "donut", "doughnut", "brownie", "pudding", "custard", "yogurt", "cereal", "oatmeal", "toast", "bagel", "croissant", "pretzel", "noodle", "dumpling", "kebab", "falafel", "hummus", "tahini"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["dignity", "gravity", "sanity", "vanity", "charity", "scarcity", "capacity", "audacity", "tenacity", "veracity", "ferocity", "velocity", "animosity", "monstrosity", "adversity", "prosperity", "humility", "hostility", "fertility", "probability", "authority", "majority", "minority", "priority", "seniority", "superiority", "inferiority", "identity", "necessity", "intensity", "density", "immensity", "propensity"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["شعاع", "شعاعة", "بهيج", "بهيجة", "مبهج", "مبهجة", "مفرح", "مفرحة", "مسعد", "مسعدة", "منشرح", "منشرحة", "فخم", "فخمة", "مبجل", "مبجلة", "مقدر", "مقدرة", "معزز", "معززة", "مكرم", "مكرمة", "مشرف", "مشرفة", "أشم", "شماء", "متبسم", "متبسمة", "ضاحك", "ضاحكة", "حبيب", "حبيبة", "مرغوب", "مرغوبة", "مرحب", "مرحبة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيكنس", "وهو بيمسح", "وهو بيغسل المواعين", "وهو بينشر الغسيل", "وهو بيكوي", "وهو بيصلح العجلة", "وهو بيسقي الزرع", "وهو بيأكل القطة", "وهو بيلعب كورة", "جنب الباب", "تحت السرير", "ورا الكنبة", "فوق السطح", "وهو مستني الأتوبيس", "وهو بيركب المترو", "وهو بيشرب الشاي", "وهو بياكل الساندويتش", "وهو بيتفرج على الكرتون", "وهو بيسمع المزيكا", "وهو بيكتب الجواب", "وهو بيقرا القصة", "وهو بيحفظ القرآن", "وهو بيدعي"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 42),
  venueWords('باسورد', 42),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}كما الحلاق الأونلاين`, `الدخول ${b}هما الحلاق الأونلاين`])];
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
  && pySrc.includes('حولكما')
  && pySrc.includes('قبلهما')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R142');
const keys = ["segmentCountingestererererCount", "turnCountingestererererCount", "segmentRecountingestererererCount", "segmentDiscountingestererererCount", "segmentAccountingestererererCount", "segmentMiscountingestererererCount", "segmentOvercountingestererererCount", "segmentUndercountingestererererCount", "segmentHeadcountingestererererCount", "segmentWordcountingestererererCount", "segmentAcountingestererererCount", "segmentXcountingestererererCount", "turnWordcountingestererererCount", "segmentCounteringestererererCount", "segmentCountingesterererersCount", "segmentCountingestererererlyCount"];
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
  for (const tld of ['info', 'mobi', 'name', 'asia']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'info'], ['vidmoly', 'mobi'],
  ['up4ever', 'asia']]) {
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
for (const s of ["Loan", "Loans", "Credit", "Credits", "Debit", "Debits", "Mortgage", "Mortgages", "Interest", "Interests", "Premium", "Premiums", "Charge", "Charges", "Amount", "Amounts", "Total", "Totals", "Sum", "Sums", "Cash", "Money", "Income", "Incomes", "Revenue", "Revenues", "Profit", "Profits", "Loss", "Losses", "Purchase", "Purchases", "Product", "Products"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac142: Array<[string, string]> = [
  ['أسباعا', '21:17'], ['أسداسا', '21:30'],
  ['أثمانا', '21:08'], ['أتساعا', '21:00'], ['أعشارا', '20:54']];
for (const [f, t9] of frac142) {
  for (const num of ['تسعا', 'تسعة', 'تسع', 'تسعه']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t9, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا تسعة ساعة مساء'), '18:43', 'إلا أسباعا تسعة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أسداسا تسعا ساعة مساء'), '18:30', 'إلا أسداسا تسعا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا تسعة ساعة مساء'), '19:06', 'إلا أعشارا تسعة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا تسعة ساعة مساء'), '21:17', 'و أسباعا تسعة ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا ثمانية ساعة مساء'), '21:09', 'أسباعا ثمانية ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CXI", "Part CXII", "Part CXIII", "Part CXIV", "Part CXV", "Part CXVI", "Part CXVII", "Part CXVIII", "Part CXIX", "Part CXX", "Teil CXI", "Teil CXII", "Teil CXIII", "Teil CXIV", "Teil CXV", "Teil CXVI", "Teil CXVII", "Teil CXVIII", "Teil CXIX", "Teil CXX", "Part CXI of CXI", "Teil CXI von CXI", "الجزء الرابع والمائة", "الجزء الخامس والمائة", "الجزء السادس والمائة", "الجزء السابع والمائة", "الجزء الثامن والمائة", "الجزء التاسع والمائة", "الجزء العاشر والمائة", "الجزء الحادي عشر والمائة", "الجزء الثاني عشر والمائة", "الجزء الثالث عشر والمائة", "Part hundred-eleventh", "Part hundred-twelfth", "Part hundred-thirteenth", "Part hundred-fourteenth", "Part hundred-fifteenth", "Part hundred-sixteenth", "Part hundred-seventeenth", "Part hundred-eighteenth", "Part hundred-nineteenth", "Part hundred-twentieth", "Teil einhundertelfter", "Teil einhundertzwölfter", "Teil einhundertdreizehnter", "Teil einhundertvierzehnter", "Teil einhundertfünfzehnter", "Teil einhundertsechzehnter", "Teil einhundertsiebzehnter", "Teil einhundertachtzehnter", "Teil einhundertneunzehnter", "Teil einhundertzwanzigster", "جزء أربعة ومية", "جزء خمسة ومية", "جزء ستة ومية", "جزء سبعة ومية", "جزء تمانية ومية", "جزء تسعة ومية", "جزء عشرة ومية", "جزء حداشر ومية", "جزء اتناشر ومية", "جزء تلتاشر ومية", "جزء الرابع والمائة من الرابع والمائة", "جزء الخامس والمائة من الخامس والمائة", "Part hundred-eleventh of hundred-eleventh", "Part hundred-twelfth of hundred-twelfth"]) {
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
ok(pySrc.includes('Part CXI')
  && pySrc.includes('الجزء الرابع والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R142');
const storage: any = await import('../services/storageService');
for (const m of [...["محجوبة", "ممنوعة", "معلقة", "موقوفة", "محتجبة", "مستورة", "مغطاة", "مخفية", "مدفونة", "مطمورة", "مغروسة", "مثبتة", "ملصقة", "مربوطة", "معقودة", "مشدودة", "مضغوطة", "منضغطة", "مكبوسة", "مزحومة", "طافحة", "فائضة", "زائدة", "متخمة", "مثقلة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["محجوبة", "ممنوعة", "معلقة", "موقوفة", "محتجبة", "مستورة", "مغطاة", "مخفية", "مدفونة", "مطمورة", "مغروسة", "مثبتة", "ملصقة", "مربوطة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["محجوب", "ممنوع", "معلق", "موقوف", "محتجب", "مستور", "مغطى", "مخفي", "مدفون", "مطمور", "مغروس", "مثبت", "ملصق", "مربوط"].map((a: string) => 'تخزين متبقي ' + a),
  ...["محجوب", "ممنوع", "معلق", "موقوف", "محتجب", "مستور", "مغطى", "مخفي", "مدفون", "مطمور", "مغروس", "مثبت", "ملصق", "مربوط"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متوار", "متوارية"], ["مستتر", "مستترة"], ["وحيد", "وحيدة"], ["يتيم", "يتيمة"], ["أرمل", "أرملة"], ["عقيم", "عقيمة"], ["عاقر", "عاقرة"], ["بور", "بورة"], ["قاحل", "قاحلة"], ["جدب", "جدبة"], ["كاسف", "كاسفة"], ["أسود", "سوداء"], ["رمادي", "رمادية"], ["فاتر", "فاترة"], ["ثقيل", "ثقيلة"], ["بطيء", "بطيئة"], ["كسول", "كسولة"], ["ضعيف", "ضعيفة"], ["هزيل", "هزيلة"], ["نحيل", "نحيلة"], ["ضامر", "ضامرة"], ["متجعد", "متجعدة"], ["مشقق", "مشققة"], ["هاو", "هاوية"], ["طاف", "طافية"], ["عائم", "عائمة"], ["مائل", "مائلة"], ["منحرف", "منحرفة"], ["ملتو", "ملتوية"], ["معوج", "معوجة"], ["منحن", "منحنية"], ["محدودب", "محدودبة"], ["أعرج", "عرجاء"], ["أعمى", "عمياء"], ["أصم", "صماء"], ["أبكم", "بكماء"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["وطيد", "وطيدة"], ["مكين", "مكينة"], ["رصين", "رصينة"], ["حكيم", "حكيمة"], ["عاقل", "عاقلة"], ["رزين", "رزينة"], ["شامخ", "شامخة"], ["باسق", "باسقة"], ["شاهق", "شاهقة"], ["منيف", "منيفة"], ["عريق", "عريقة"], ["أصيل", "أصيلة"], ["نبيل", "نبيلة"], ["شريف", "شريفة"], ["عزيز", "عزيزة"], ["غالي", "غالية"], ["ثمين", "ثمينة"], ["نفيس", "نفيسة"], ["فاخر", "فاخرة"], ["راق", "راقية"], ["سام", "سامية"], ["رفيع", "رفيعة"], ["عال", "عالية"], ["مترفع", "مترفعة"], ["متسام", "متسامية"], ["منزه", "منزهة"], ["طاهر", "طاهرة"], ["باهر", "باهرة"], ["زاهر", "زاهرة"], ["وضاء", "وضاءة"], ["بهي", "بهية"], ["أنيق", "أنيقة"], ["رشيق", "رشيقة"], ["وسيم", "وسيمة"], ["جميل", "جميلة"], ["حسن", "حسنة"], ["بهيج", "بهيجة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round142Grain20261221: ${n} checks passed`);
