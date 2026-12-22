import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R148 Grain/Zoom/sync/OTA/storage — NEW beyond R146+R147
 * (probe-first; already-working kin swapped fresh within family
 * (composer chamomile, homework herpetologist/entomologist..,
 * levels إخلاص/وفاء/كرم.., hwDone وهو بيخيط القميص..,
 * venues إياكم/إياهم, bare .online/.site/.website/.store,
 * OTA Judge/Senator/Governor/Mayor/Officer, quota جافة/يابسة..,
 * tombstone سفيه/أحمق/قائم/كريم.. already worked; social/
 * cloudflarestream/mediadelivery/invideo bare-path not loosened,
 * mirror standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue
 * glued + ثمانين/وتلاتين ساعة ambiguous partials, أتساعا خمسة
 * عشر (100) + أثمانا..أنصافا خمسة عشر (>=112) و>=100
 * downstream partials, مساحة متبقية alone not quota — not
 * recounted):
 * (1) What we … each/every lemonbalm..raspberryleaf kin.
 * (2) <sound> homework -ist kin (mammalogist..chronobiologist).
 * (3) عدل/إنصاف/تواضع..منزلة kin (جيد).
 * (4) hwDone وهو بيرسم اللوحة..وهو بيحل المسألة fresh tails
 *     + negations.
 * (5) 54-word venues (sweep {0,52}), bare 54-word venue,
 *     الدخول حولإياكَ/حولإياكِ/حولإياهُ..قبلإياكَ/قبلإياكِ/
 *     قبلإياهُ الحلاق login-label kin leaked Grain+Zoom
 *     (+Python).
 * (6) segment/turn *countingesterererererererererer kin survived
 *     via the *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .watch/.tube/.film/.movie bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded; .online/.site/.website/
 *     .store already worked, swapped).
 * (9) OTA Investigator(s)/Prosecutor(s)/Justice(s)/
 *     Councilor(s)/Councillor(s)/Selectman/men/Selectwoman/
 *     women/Assemblyman/men/Assemblywoman/women/Delegate(s)
 *     requires space.
 * (10) Zoom reversed accusative plural fractions أعشارا
 *     خمسة عشر/خمس عشرة ساعة (وإلا …); أتساعا خمسة عشر
 *     (100) + أثمانا..أنصافا خمسة عشر (>=112) partial:
 *     و100+ downstream unhandled, not counted.
 * (11) mirror Part/Teil CLXXI–CLXXX, Part CLXXI of CLXXI,
 *     Teil CLXXI von CLXXI, الجزء الحادي والسبعون..
 *     الثمانون والمائة, Part hundred-seventy-first..
 *     hundred-eightieth, Teil einhunderteinundsiebzigster..
 *     einhundertachtzigster, جزء واحد وسبعين..ثمانين ومية
 *     polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية عطشى/ظمأى..متكثفة +
 *     تخزين/قرص متبقي عطشان..متكثف kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone متعاظم/متباهي/متفاخر..متنمر مطلوب(ة) and
 *     قانت/خاشع/متبتل..منصف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round148Grain20261221.test.ts */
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
for (const w of ["lemonbalm", "bergamot", "sweetgrass", "goldenseal", "bloodroot", "mayapple", "trillium", "solomonseal", "bluecohosh", "blackcohosh", "boneset", "pleurisy", "lobelia", "skullcap", "passionflower", "ashwagandha", "rhodiola", "schisandra", "astragalus", "licorice", "marshmallow", "slipperyelm", "burdock", "dandelionroot", "yellowdock", "redclover", "nettleleaf", "oatstraw", "raspberryleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["mammalogist", "conchologist", "lepidopterist", "coleopterist", "dipterist", "hymenopterist", "myrmecologist", "primatologist", "cetologist", "oologist", "mineralogist", "petrologist", "seismologist", "volcanologist", "glaciologist", "limnologist", "climatologist", "hydrologist", "pedologist", "bryologist", "lichenologist", "mycologist", "phycologist", "algologist", "dendrologist", "agrostologist", "pteridologist", "palynologist", "aerobiologist", "chronobiologist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["عدل", "إنصاف", "تواضع", "أمانة", "عفة", "حياء", "تقوى", "زهد", "قناعة", "رضا", "شكر", "سماحة", "بشاشة", "تضحية", "عطاء", "بذل", "فتوة", "أصالة", "عراقة", "رفعة", "منزلة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيرسم اللوحة", "وهو بيلعب الكورة", "وهو بيزرع الشجرة", "وهو بيحصد القمح", "وهو بيخبز العيش", "وهو بيطبخ الرز", "وهو بيغسل الهدوم", "وهو بيذاكر الدرس", "وهو بيحل الواجب", "وهو بيلون الرسمة", "وهو بيقص الورق", "وهو بيلزق الورق", "وهو بيزرع الوردة", "وهو بيحصد الزرع", "وهو بيجمع المحصول", "وهو بيخبز الكيكة", "وهو بيطبخ الشوربة", "وهو بيذاكر الألماني", "وهو بيحل المسألة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 54),
  venueWords('باسورد', 54),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياكَ الحلاق الأونلاين`, `الدخول ${b}إياكِ الحلاق الأونلاين`, `الدخول ${b}إياهُ الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,52}')
  && pySrc.includes('حولإياكَ')
  && pySrc.includes('قبلإياكِ')
  && pySrc.includes('حولإياهُ')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R148');
const keys = ["segmentRecountingestererererererererererCount", "segmentDiscountingestererererererererererCount", "segmentAccountingestererererererererererCount", "segmentMiscountingestererererererererererCount", "segmentOvercountingestererererererererererCount", "segmentUndercountingestererererererererererCount", "segmentHeadcountingestererererererererererCount", "segmentWordcountingestererererererererererCount", "segmentAcountingestererererererererererCount", "segmentXcountingestererererererererererCount", "turnWordcountingestererererererererererCount", "segmentCountingesterererererererererersCount", "segmentCountingestererererererererererlyCount"];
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
  for (const tld of ['watch', 'tube', 'film', 'movie']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'watch'], ['vidmoly', 'tube'],
  ['up4ever', 'movie']]) {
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
for (const s of ["Investigator", "Investigators", "Prosecutor", "Prosecutors", "Justice", "Justices", "Councilor", "Councilors", "Councillor", "Councillors", "Selectman", "Selectmen", "Selectwoman", "Selectwomen", "Assemblyman", "Assemblymen", "Assemblywoman", "Assemblywomen", "Delegate", "Delegates"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['خمسة عشر', 'خمس عشرة', 'خمس عشر', 'خمسة عشرة']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '21:30', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا خمس عشرة ساعة مساء'), '18:30', 'إلا أعشارا خمس عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا خمسة عشر ساعة مساء'), '21:30', 'و أعشارا خمسة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا أربعة عشر ساعة مساء'), '21:24', 'أعشارا أربعة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CLXXI", "Teil CLXXI", "Part CLXXII", "Teil CLXXII", "Part CLXXIII", "Teil CLXXIII", "Part CLXXIV", "Teil CLXXIV", "Part CLXXV", "Teil CLXXV", "Part CLXXVI", "Teil CLXXVI", "Part CLXXVII", "Teil CLXXVII", "Part CLXXVIII", "Teil CLXXVIII", "Part CLXXIX", "Teil CLXXIX", "Part CLXXX", "Teil CLXXX", "Part CLXXI of CLXXI", "Teil CLXXI von CLXXI", "الجزء الحادي والسبعون والمائة", "الجزء الثاني والسبعون والمائة", "الجزء الثالث والسبعون والمائة", "الجزء الرابع والسبعون والمائة", "الجزء الخامس والسبعون والمائة", "الجزء السادس والسبعون والمائة", "الجزء السابع والسبعون والمائة", "الجزء الثامن والسبعون والمائة", "الجزء التاسع والسبعون والمائة", "الجزء الثمانون والمائة", "Part hundred-seventy-first", "Part hundred-seventy-second", "Part hundred-seventy-third", "Part hundred-seventy-fourth", "Part hundred-seventy-fifth", "Part hundred-seventy-sixth", "Part hundred-seventy-seventh", "Part hundred-seventy-eighth", "Part hundred-seventy-ninth", "Part hundred-eightieth", "Teil einhunderteinundsiebzigster", "Teil einhundertzweiundsiebzigster", "Teil einhundertdreiundsiebzigster", "Teil einhundertvierundsiebzigster", "Teil einhundertfünfundsiebzigster", "Teil einhundertsechsundsiebzigster", "Teil einhundertsiebenundsiebzigster", "Teil einhundertachtundsiebzigster", "Teil einhundertneunundsiebzigster", "Teil einhundertachtzigster", "جزء واحد وسبعين ومية", "جزء اتنين وسبعين ومية", "جزء تلاتة وسبعين ومية", "جزء أربعة وسبعين ومية", "جزء خمسة وسبعين ومية", "جزء ستة وسبعين ومية", "جزء سبعة وسبعين ومية", "جزء تمانية وسبعين ومية", "جزء تسعة وسبعين ومية", "جزء ثمانين ومية", "جزء الحادي والسبعون والمائة من الحادي والسبعون والمائة", "جزء الثاني والسبعون والمائة من الثاني والسبعون والمائة", "Part hundred-seventy-first of hundred-seventy-first", "Part hundred-seventy-second of hundred-seventy-second"]) {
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
ok(pySrc.includes('Part CLXXI')
  && pySrc.includes('الجزء الحادي والسبعون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R148');
const storage: any = await import('../services/storageService');
for (const m of [...["عطشى", "ظمأى", "خائرة", "مكدودة", "مضنية", "بالية", "رثة", "مهترئة", "متآكلة", "صدئة", "عفنة", "نتنة", "متخمرة", "متحللة", "متفسخة", "متفتتة", "معجونة", "مخلوطة", "ممزوجة", "متكثفة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["عطشى", "ظمأى", "خائرة", "مكدودة", "مضنية", "بالية", "رثة", "مهترئة", "متآكلة", "صدئة", "عفنة", "نتنة", "متخمرة", "متحللة", "متفسخة", "متفتتة", "معجونة", "مخلوطة", "ممزوجة", "متكثفة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["عطشان", "ظمآن", "خائر", "مكدود", "مضني", "بالي", "رث", "مهترئ", "متآكل", "صدئ", "عفن", "نتن", "متخمر", "متحلل", "متفسخ", "متفتت", "معجون", "مخلوط", "ممزوج", "متكثف"].map((a: string) => 'تخزين متبقي ' + a),
  ...["عطشان", "ظمآن", "خائر", "مكدود", "مضني", "بالي", "رث", "مهترئ", "متآكل", "صدئ", "عفن", "نتن", "متخمر", "متحلل", "متفسخ", "متفتت", "معجون", "مخلوط", "ممزوج", "متكثف"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["متعاظم", "متعاظمة"], ["متباهي", "متباهية"], ["متفاخر", "متفاخرة"], ["متبجح", "متبجحة"], ["وقح", "وقحة"], ["صفيق", "صفيقة"], ["جاهل", "جاهلة"], ["عنيد", "عنيدة"], ["مكابر", "مكابرة"], ["معاند", "معاندة"], ["متمرد", "متمردة"], ["عاتي", "عاتية"], ["جبار", "جبارة"], ["قهار", "قهارة"], ["متكاسل", "متكاسلة"], ["مقصر", "مقصرة"], ["متواني", "متوانية"], ["متنمر", "متنمرة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["قانت", "قانتة"], ["خاشع", "خاشعة"], ["متبتل", "متبتلة"], ["راهب", "راهبة"], ["صائم", "صائمة"], ["ذاكر", "ذاكرة"], ["شاكر", "شاكرة"], ["حامد", "حامدة"], ["مستغفر", "مستغفرة"], ["تائب", "تائبة"], ["منيب", "منيبة"], ["أواب", "أوابة"], ["محسن", "محسنة"], ["بار", "بارة"], ["تقي", "تقية"], ["عفيف", "عفيفة"], ["مسلم", "مسلمة"], ["موحد", "موحدة"], ["عادل", "عادلة"], ["منصف", "منصفة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round148Grain20261221: ${n} checks passed`);
