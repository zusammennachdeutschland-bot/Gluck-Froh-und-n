import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R140 Grain/Zoom/sync/OTA/storage — NEW beyond R138+R139
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * أرباعا/أثلاثا/أنصافا سبعا و105/و140/و210 downstream
 * partials, مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every supper/snack/drink/coffee/tea/run/
 *     call/chat/talk/workout/rest/sleep/nap/shower/bath/jog/
 *     swim/brunch/dessert/cake kin.
 * (2) <sound> homework -ency kin (agency..transparency).
 * (3) شغوف/شكور/حذر/واع/فقيه/فاضل/صالح/خاشع/متدين/محافظ/
 *     حسنة/عظيم/مجيد/حميد kin (جيد).
 * (4) hwDone وهو في العربية/وهو في الطريق..تحت الشجرة
 *     fresh tails + negations.
 * (5) 38-word venues (sweep {0,36}), bare 38-word venue,
 *     الدخول حولهم/تجاههم..تحتكم الحلاق login-label kin
 *     leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingesterer kin survived via the
 *     *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .world/.today/.life/.club bare
 *     links unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Chart(s)/Table(s)/Graph(s)/Diagram(s)/Map(s)/
 *     Chat(s)/Call(s)/Voice(s)/Music/Worksheet(s)/Icon(s)/
 *     Logo(s)/Banner(s)/Poster(s)/Card(s)/Diploma(s)/
 *     Degree(s)/License(s)/Passport(s)/Ticket(s)/Coupon(s)/
 *     Voucher(s)/Bill(s)/Price(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/
 *     أخماسا/أسداسا/أثمانا/أتساعا/أعشارا سبعا/سبعة/سبع/
 *     سبعه ساعة (وإلا …); أرباعا/أثلاثا/أنصافا سبعا
 *     (105/140/210) partial: و105+ downstream unhandled,
 *     not counted.
 * (11) mirror Part/Teil XCI–C, Part XCI of XCI, Teil XCI
 *     von XCI, الجزء الرابع..التاسع والثمانون, الجزء
 *     التسعون/الحادي/الثاني/الثالث والتسعون, Part
 *     ninety-first..hundredth, Teil einundneunzigster..
 *     hundertster, جزء اتنين..تسعة وتمانين/تسعين/واحد
 *     وتسعين polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية متواضعة/نادرة..مش كافيه +
 *     تخزين/قرص متبقي متواضع..هامشي kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone مختف/مبتعد/منعزل..هين مطلوب(ة) and عائش/
 *     حي/معلوم..أرج مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round140Grain20261221.test.ts */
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
for (const w of ["supper", "snack", "drink", "coffee", "tea", "run", "call", "chat", "talk", "workout", "rest", "sleep", "nap", "shower", "bath", "jog", "swim", "brunch", "dessert", "cake"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["agency", "currency", "fluency", "frequency", "urgency", "tendency", "dependency", "consistency", "efficiency", "proficiency", "residency", "presidency", "clemency", "decency", "latency", "potency", "regency", "solvency", "tangency", "truancy", "vacancy", "emergency", "expectancy", "hesitancy", "militancy", "occupancy", "pregnancy", "relevancy", "reluctancy", "vibrancy", "ascendancy", "buoyancy", "complacency", "constancy", "despondency", "exigency", "expediency", "leniency", "resiliency", "sufficiency", "transparency"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["شغوف", "شغوفة", "شكور", "شكورة", "حذر", "حذرة", "واع", "فقيه", "فقيهة", "فاضل", "فاضلة", "صالح", "صالحة", "خاشع", "خاشعة", "متدين", "متدينة", "محافظ", "محافظة", "حسنة", "عظيم", "عظيمة", "مجيد", "مجيدة", "حميد", "حميدة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو في العربية", "وهو في الطريق", "وهو بيضحك", "وهو خارج", "وهو بيغني", "وهو بيرقص", "وهو بيجري", "وهو بيعوم", "وهو بيرسم", "وهو بيلون", "وهو بيطبخ", "وهو بينضف", "وهو بيرتب", "وهو بيصلي", "وهو بيقرا قرآن", "وهو صايم", "وهو فاطر", "وهو مسافر", "وهو سايق", "تحت الشجرة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 38),
  venueWords('باسورد', 38),
  ...["حولهم", "تجاههم", "تجاهنا", "نحوهم", "نحونا", "جانبهم", "جانبنا", "قربهم", "قربنا", "أمامهم", "أمامنا", "وراءهم", "وراءنا", "خلفهم", "خلفنا", "يمينهم", "يميننا", "شمالهم", "شمالنا", "فوقهم", "فوقنا", "تحتهم", "تحتنا", "مكانهم", "مكانكم", "عندكم", "معكم", "فيكم", "منكم", "عنكم", "عليكم", "إليكم", "دونكم", "قبلكم", "حولكم", "تجاهكم", "نحوكم", "جانبكم", "قربكم", "أمامكم", "وراءكم", "خلفكم", "يمينكم", "شمالكم", "فوقكم", "تحتكم"]
    .map((w: string) => `الدخول ${w} الحلاق الأونلاين`)];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 40 /* py bound now {0,84}: stronger than R140 pin, parity with JS */
  && pySrc.includes('مكاننا|حولهم|تجاههم')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R140');
const keys = ["segmentCountingestererCount", "turnCountingestererCount", "segmentRecountingestererCount", "segmentDiscountingestererCount", "segmentAccountingestererCount", "segmentMiscountingestererCount", "segmentOvercountingestererCount", "segmentUndercountingestererCount", "segmentHeadcountingestererCount", "segmentWordcountingestererCount", "segmentAcountingestererCount", "segmentXcountingestererCount", "turnWordcountingestererCount", "segmentCounteringestererCount", "segmentCountingesterersCount", "segmentCountingestererlyCount"];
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
  for (const tld of ['world', 'today', 'life', 'club']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'world'], ['vidmoly', 'today'],
  ['up4ever', 'club']]) {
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
for (const s of ["Chart", "Charts", "Table", "Tables", "Graph", "Graphs", "Diagram", "Diagrams", "Map", "Maps", "Chat", "Chats", "Call", "Calls", "Voice", "Voices", "Music", "Worksheet", "Worksheets", "Icon", "Icons", "Logo", "Logos", "Banner", "Banners", "Poster", "Posters", "Card", "Cards", "Diploma", "Diplomas", "Degree", "Degrees", "License", "Licenses", "Passport", "Passports", "Ticket", "Tickets", "Coupon", "Coupons", "Voucher", "Vouchers", "Bill", "Bills", "Price", "Prices"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac140: Array<[string, string]> = [
  ['أسباعا', '21:00'], ['أخماسا', '21:24'], ['أسداسا', '21:10'],
  ['أثمانا', '20:53'], ['أتساعا', '20:47'], ['أعشارا', '20:42']];
for (const [f, t7] of frac140) {
  for (const num of ['سبعا', 'سبعة', 'سبع', 'سبعه']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t7, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا سبعا ساعة مساء'), '19:00', 'إلا أسباعا سبعا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا سبعة ساعة مساء'), '18:36', 'إلا أخماسا سبعة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أسداسا سبعا ساعة مساء'), '18:50', 'إلا أسداسا سبعا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا سبعة ساعة مساء'), '19:18', 'إلا أعشارا سبعة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا سبعا ساعة مساء'), '21:00', 'و أسباعا سبعا ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا ستا ساعة مساء'), '20:51', 'أسباعا ستا ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part XCI", "Part XCII", "Part XCIII", "Part XCIV", "Part XCV", "Part XCVI", "Part XCVII", "Part XCVIII", "Part XCIX", "Part C", "Teil XCI", "Teil XCII", "Teil XCIII", "Teil XCIV", "Teil XCV", "Teil XCVI", "Teil XCVII", "Teil XCVIII", "Teil XCIX", "Teil C", "Part XCI of XCI", "Teil XCI von XCI", "الجزء الرابع والثمانون", "الجزء الخامس والثمانون", "الجزء السادس والثمانون", "الجزء السابع والثمانون", "الجزء الثامن والثمانون", "الجزء التاسع والثمانون", "الجزء التسعون", "الجزء الحادي والتسعون", "الجزء الثاني والتسعون", "الجزء الثالث والتسعون", "Part ninety-first", "Part ninety-second", "Part ninety-third", "Part ninety-fourth", "Part ninety-fifth", "Part ninety-sixth", "Part ninety-seventh", "Part ninety-eighth", "Part ninety-ninth", "Part hundredth", "Teil einundneunzigster", "Teil zweiundneunzigster", "Teil dreiundneunzigster", "Teil vierundneunzigster", "Teil fünfundneunzigster", "Teil sechsundneunzigster", "Teil siebenundneunzigster", "Teil achtundneunzigster", "Teil neunundneunzigster", "Teil hundertster", "جزء اتنين وتمانين", "جزء تلاتة وتمانين", "جزء أربعة وتمانين", "جزء خمسة وتمانين", "جزء ستة وتمانين", "جزء سبعة وتمانين", "جزء تمانية وتمانين", "جزء تسعة وتمانين", "جزء تسعين", "جزء واحد وتسعين", "جزء الرابع والثمانين من الرابع والثمانين", "جزء الخامس والثمانين من الخامس والثمانين", "Part ninety-first of ninety-first", "Part ninety-second of ninety-second"]) {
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
ok(pySrc.includes('Part XCI')
  && pySrc.includes('الجزء الرابع والثمانون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R140');
const storage: any = await import('../services/storageService');
for (const m of [...["متواضعة", "نادرة", "عزيزة", "صعبة", "عسيرة", "متعسرة", "خانقة", "ضاغطة", "مجهدة", "مستنزفة", "منقوصة", "مفقودة", "غائبة", "هامشية", "في طريقها للنفاد", "قربت تنتهي", "على آخر نفس", "في الرمق الأخير", "تحت الحد الأدنى", "أقل من الحد الأدنى", "غير كافيه", "مش كافية", "مش مكفية", "على وشك الانتهاء", "في طريقها للانتهاء", "تحت المطلوب", "أقل من اللازم", "مش مكفيه", "مش كافيه"].map((a: string) => 'مساحة متبقية ' + a),
  ...["متواضعة", "نادرة", "عزيزة", "صعبة", "عسيرة", "متعسرة", "خانقة", "ضاغطة", "مجهدة", "مستنزفة", "منقوصة", "مفقودة", "غائبة", "هامشية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["متواضع", "نادر", "عزيز", "صعب", "عسير", "متعسر", "خانق", "ضاغط", "مجهد", "مستنزف", "منقوص", "مفقود", "غائب", "هامشي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["متواضع", "نادر", "عزيز", "صعب", "عسير", "متعسر", "خانق", "ضاغط", "مجهد", "مستنزف", "منقوص", "مفقود", "غائب", "هامشي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["مختف", "مختفية"], ["مبتعد", "مبتعدة"], ["منعزل", "منعزلة"], ["منزوي", "منزوية"], ["منطو", "منطوية"], ["متقهقر", "متقهقرة"], ["متخلف", "متخلفة"], ["متأخر", "متأخرة"], ["متباطئ", "متباطئة"], ["متردد", "مترددة"], ["متحير", "متحيرة"], ["مضطرب", "مضطربة"], ["قلق", "قلقة"], ["متوتر", "متوترة"], ["خائف", "خائفة"], ["مرعوب", "مرعوبة"], ["مذعور", "مذعورة"], ["مفزوع", "مفزوعة"], ["مرتجف", "مرتجفة"], ["مهتز", "مهتزة"], ["متذبذب", "متذبذبة"], ["متأرجح", "متأرجحة"], ["متمايل", "متمايلة"], ["مترنح", "مترنحة"], ["متعثر", "متعثرة"], ["منزلق", "منزلقة"], ["منحدر", "منحدرة"], ["نازل", "نازلة"], ["متدن", "متدنية"], ["منحط", "منحطة"], ["سافل", "سافلة"], ["وضيع", "وضيعة"], ["حقير", "حقيرة"], ["تافه", "تافهة"], ["هين", "هينة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["عائش", "عائشة"], ["حي", "حية"], ["معلوم", "معلومة"], ["مشاهد", "مشاهدة"], ["مرئي", "مرئية"], ["محسوس", "محسوسة"], ["ملموس", "ملموسة"], ["ناهض", "ناهضة"], ["صاعد", "صاعدة"], ["متقدم", "متقدمة"], ["متطور", "متطورة"], ["متنام", "متنامية"], ["متزايد", "متزايدة"], ["متكاثر", "متكاثرة"], ["متوسع", "متوسعة"], ["ممتد", "ممتدة"], ["متصاعد", "متصاعدة"], ["متعاظم", "متعاظمة"], ["نام", "نامية"], ["مزدهر", "مزدهرة"], ["مشرق", "مشرقة"], ["لامع", "لامعة"], ["براق", "براقة"], ["متألق", "متألقة"], ["متوهج", "متوهجة"], ["مضيء", "مضيئة"], ["منير", "منيرة"], ["ساطع", "ساطعة"], ["ناصع", "ناصعة"], ["صاف", "صافية"], ["نقي", "نقية"], ["زكي", "زكية"], ["عطر", "عطرة"], ["فواح", "فواحة"], ["شذي", "شذية"], ["عبق", "عبقة"], ["أرج", "أرجة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round140Grain20261221: ${n} checks passed`);
