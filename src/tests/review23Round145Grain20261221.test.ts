import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R145 Grain/Zoom/sync/OTA/storage — NEW beyond R143+R144
 * (probe-first; already-working kin swapped fresh within family
 * (levels رشيق/أنيق/جميل.., hwDone وهو بيلعب كورة/بيرقص,
 * bare .site/.online/.website.., OTA Manager/Director/
 * Principal, quota معدومة/مفقودة.. feminine, tombstone
 * حقير/وضيع/باهر/ساطع.. already worked); social/
 * cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2}
 * terminal; Latin-venue glued + ثمانين/وتلاتين ساعة
 * ambiguous partials, أسداسا/أخماسا/أرباعا/أثلاثا/أنصافا
 * اثنا عشر (>=120) و>=100 downstream partials, مساحة
 * متبقية alone not quota — not recounted):
 * (1) What we … each/every lettuce..chamomile kin.
 * (2) <sound> homework -ist kin (pessimist..nutritionist).
 * (3) وقار/هيبة/جلال/بهاء/سناء/ضياء/نور/إشراق/تألق/
 *     ازدهار/رقي/سمو/علو/شموخ/إباء/عزة/كرامة/نبل/
 *     شهامة/مروءة/فروسية kin (جيد; رشيق/أنيق already
 *     worked, swapped).
 * (4) hwDone وهو بيرسم صورة..وهو بيقعد على الكرسي fresh
 *     tails + negations.
 * (5) 48-word venues (sweep {0,46}), bare 48-word venue,
 *     الدخول حولإياكم/حولإياهم..قبلإياكم/قبلإياهم الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingestererererererer kin survived
 *     via the *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .digital/.media/.zone/.shop
 *     bare links unharvestable (.site/.online/.website/.space
 *     already worked, swapped; youtube/social +
 *     cloudflarestream/mediadelivery/invideo excluded).
 * (9) OTA Superintendent(s)/Captain(s)/Sergeant(s)/
 *     Colonel(s)/General(s)/Judge(s)/Senator(s)/Governor(s)/
 *     Mayor(s)/Minister(s)/President(s) requires space
 *     (Manager/Director/Principal already worked, swapped).
 * (10) Zoom reversed accusative plural fractions أثمانا/
 *     أتساعا/أعشارا اثنا عشر/اثنتا عشرة ساعة (وإلا …);
 *     أسباعا اثنا عشر (103) + أسداسا/أخماسا/أرباعا/
 *     أثلاثا/أنصافا اثنا عشر (>=120) partial: و100+
 *     downstream unhandled, not counted.
 * (11) mirror Part/Teil CXLI–CL, Part CXLI of CXLI,
 *     Teil CXLI von CXLI, الجزء الحادي والأربعون..
 *     الخمسون والمائة, Part hundred-forty-first..
 *     hundred-fiftieth, Teil einhunderteinundvierzigster..
 *     einhundertfünfzigster, جزء واحد وأربعين..خمسين
 *     ومية polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية متلاشية/متبددة..راشحة +
 *     تخزين/قرص متبقي متلاشي..راشح kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone دنيء/خسيس/لئيم..متعرج مطلوب(ة) and
 *     زاهي/رائق/متلألئ..طلق مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round145Grain20261221.test.ts */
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
for (const w of ["lettuce", "spinach", "carrot", "potato", "tomato", "onion", "garlic", "pepper", "cucumber", "celery", "radish", "beet", "turnip", "parsnip", "leek", "fennel", "kale", "chard", "arugula", "parsley", "cilantro", "basil", "mint", "rosemary", "thyme", "oregano", "sage", "lavender", "chamomile"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["pessimist", "therapist", "pharmacist", "receptionist", "columnist", "cartoonist", "organist", "harpist", "flutist", "cellist", "soloist", "vocalist", "lyricist", "essayist", "publicist", "archivist", "botanist", "zoologist", "ecologist", "meteorologist", "archaeologist", "anthropologist", "neurologist", "cardiologist", "dermatologist", "ophthalmologist", "orthodontist", "optometrist", "hygienist", "nutritionist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["وقار", "هيبة", "جلال", "بهاء", "سناء", "ضياء", "نور", "إشراق", "تألق", "ازدهار", "رقي", "سمو", "علو", "شموخ", "إباء", "عزة", "كرامة", "نبل", "شهامة", "مروءة", "فروسية"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيرسم صورة", "وهو بيغني أغنية", "وهو بيصيد سمك", "وهو بيزرع شجرة", "وهو بيبني بيت", "وهو بيصلح العربية", "وهو بينضف الأوضة", "وهو بيرتب المكتب", "وهو بيجهز الشنطة", "وهو بيشرب القهوة", "وهو بياكل التفاحة", "وهو بيقرأ الجريدة", "وهو بيكتب الواجب", "وهو بيسمع الراديو", "وهو بيتكلم في التليفون", "وهو بيستنى الأتوبيس", "وهو بيمشي في الشارع", "وهو بيقعد على الكرسي"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 48),
  venueWords('باسورد', 48),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياكم الحلاق الأونلاين`, `الدخول ${b}إياهم الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,46}')
  && pySrc.includes('حولإياكم')
  && pySrc.includes('قبلإياهم')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R145');
const keys = ["segmentRecountingesterererererererCount", "segmentDiscountingesterererererererCount", "segmentAccountingesterererererererCount", "segmentMiscountingesterererererererCount", "segmentOvercountingesterererererererCount", "segmentUndercountingesterererererererCount", "segmentHeadcountingesterererererererCount", "segmentWordcountingesterererererererCount", "segmentAcountingesterererererererCount", "segmentXcountingesterererererererCount", "turnWordcountingesterererererererCount", "segmentCountingestererererererersCount", "segmentCountingesterererererererlyCount"];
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
  for (const tld of ['digital', 'media', 'zone', 'shop']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'digital'], ['vidmoly', 'media'],
  ['up4ever', 'shop']]) {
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
for (const s of ["Superintendent", "Superintendents", "Captain", "Captains", "Sergeant", "Sergeants", "Colonel", "Colonels", "General", "Generals", "Judge", "Judges", "Senator", "Senators", "Governor", "Governors", "Mayor", "Mayors", "Minister", "Ministers", "President", "Presidents"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac145: Array<[string, string]> = [
  ['أثمانا', '21:30'],
  ['أتساعا', '21:20'], ['أعشارا', '21:12']];
for (const [f, t12] of frac145) {
  for (const num of ['اثنا عشر', 'اثنتا عشرة', 'اثني عشر', 'اثنتي عشرة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t12, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أثمانا اثنتا عشرة ساعة مساء'), '18:30', 'إلا أثمانا اثنتا عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا اثنا عشر ساعة مساء'), '18:48', 'إلا أعشارا اثنا عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة و أثمانا اثنا عشر ساعة مساء'), '21:30', 'و أثمانا اثنا عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا أحد عشر ساعة مساء'), '21:34', 'أسباعا أحد عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CXLI", "Teil CXLI", "Part CXLII", "Teil CXLII", "Part CXLIII", "Teil CXLIII", "Part CXLIV", "Teil CXLIV", "Part CXLV", "Teil CXLV", "Part CXLVI", "Teil CXLVI", "Part CXLVII", "Teil CXLVII", "Part CXLVIII", "Teil CXLVIII", "Part CXLIX", "Teil CXLIX", "Part CL", "Teil CL", "Part CXLI of CXLI", "Teil CXLI von CXLI", "الجزء الحادي والأربعون والمائة", "الجزء الثاني والأربعون والمائة", "الجزء الثالث والأربعون والمائة", "الجزء الرابع والأربعون والمائة", "الجزء الخامس والأربعون والمائة", "الجزء السادس والأربعون والمائة", "الجزء السابع والأربعون والمائة", "الجزء الثامن والأربعون والمائة", "الجزء التاسع والأربعون والمائة", "الجزء الخمسون والمائة", "Part hundred-forty-first", "Part hundred-forty-second", "Part hundred-forty-third", "Part hundred-forty-fourth", "Part hundred-forty-fifth", "Part hundred-forty-sixth", "Part hundred-forty-seventh", "Part hundred-forty-eighth", "Part hundred-forty-ninth", "Part hundred-fiftieth", "Teil einhunderteinundvierzigster", "Teil einhundertzweiundvierzigster", "Teil einhundertdreiundvierzigster", "Teil einhundertvierundvierzigster", "Teil einhundertfünfundvierzigster", "Teil einhundertsechsundvierzigster", "Teil einhundertsiebenundvierzigster", "Teil einhundertachtundvierzigster", "Teil einhundertneunundvierzigster", "Teil einhundertfünfzigster", "جزء واحد وأربعين ومية", "جزء اتنين وأربعين ومية", "جزء تلاتة وأربعين ومية", "جزء أربعة وأربعين ومية", "جزء خمسة وأربعين ومية", "جزء ستة وأربعين ومية", "جزء سبعة وأربعين ومية", "جزء تمانية وأربعين ومية", "جزء تسعة وأربعين ومية", "جزء خمسين ومية", "جزء الحادي والأربعون والمائة من الحادي والأربعون والمائة", "جزء الثاني والأربعون والمائة من الثاني والأربعون والمائة", "Part hundred-forty-first of hundred-forty-first", "Part hundred-forty-second of hundred-forty-second"]) {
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
ok(pySrc.includes('Part CXLI')
  && pySrc.includes('الجزء الحادي والأربعون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R145');
const storage: any = await import('../services/storageService');
for (const m of [...["متلاشية", "متبددة", "متفرقة", "منثورة", "مسحوقة", "مطحونة", "مهروسة", "متكسرة", "مخربة", "منهارة", "متصدعة", "متشققة", "مفرومة", "مذابة", "منصهرة", "متبخرة", "متطايرة", "منسكبة", "مسربة", "مرشحة", "ناضحة", "راشحة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["متلاشية", "متبددة", "متفرقة", "منثورة", "مسحوقة", "مطحونة", "مهروسة", "متكسرة", "مخربة", "منهارة", "متصدعة", "متشققة", "مفرومة", "مذابة", "منصهرة", "متبخرة", "متطايرة", "منسكبة", "مسربة", "مرشحة", "ناضحة", "راشحة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["متلاشي", "متبدد", "متفرق", "منثور", "مسحوق", "مطحون", "مهروس", "متكسر", "مخرب", "منهار", "متصدع", "متشقق", "مفروم", "مذاب", "منصهر", "متبخر", "متطاير", "منسكب", "مسرب", "مرشح", "ناضح", "راشح"].map((a: string) => 'تخزين متبقي ' + a),
  ...["متلاشي", "متبدد", "متفرق", "منثور", "مسحوق", "مطحون", "مهروس", "متكسر", "مخرب", "منهار", "متصدع", "متشقق", "مفروم", "مذاب", "منصهر", "متبخر", "متطاير", "منسكب", "مسرب", "مرشح", "ناضح", "راشح"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["دنيء", "دنيئة"], ["خسيس", "خسيسة"], ["لئيم", "لئيمة"], ["خبيث", "خبيثة"], ["شرير", "شريرة"], ["ضال", "ضالة"], ["رديء", "رديئة"], ["سيئ", "سيئة"], ["نذل", "نذلة"], ["وغد", "وغدة"], ["سفيه", "سفيهة"], ["أحمق", "حمقاء"], ["غبي", "غبية"], ["بليد", "بليدة"], ["ناعم", "ناعمة"], ["أملس", "ملساء"], ["زلق", "زلقة"], ["متعرج", "متعرجة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["زاهي", "زاهية"], ["رائق", "رائقة"], ["متلألئ", "متلألئة"], ["وهاج", "وهاجة"], ["شعاع", "شعاعة"], ["مشع", "مشعة"], ["متقد", "متقدة"], ["ملتهب", "ملتهبة"], ["حار", "حارة"], ["دافئ", "دافئة"], ["منعش", "منعشة"], ["مبهج", "مبهجة"], ["مسر", "مسرة"], ["مفرح", "مفرحة"], ["سعيد", "سعيدة"], ["مرح", "مرحة"], ["ضاحك", "ضاحكة"], ["باسم", "باسمة"], ["بشوش", "بشوشة"], ["طلق", "طلقة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round145Grain20261221: ${n} checks passed`);
