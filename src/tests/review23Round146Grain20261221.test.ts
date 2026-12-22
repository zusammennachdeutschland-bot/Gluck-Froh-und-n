import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R146 Grain/Zoom/sync/OTA/storage — NEW beyond R144+R145
 * (probe-first; already-working kin swapped fresh within family
 * (levels شجاعة/فطنة/عبقرية.., hwDone وهو بيفتح الباب/بيقفل
 * الشباك.., venues إياكما/إياهما/إياكن/إياهن, bare .mobi/.info,
 * quota متجمدة/مربوطة.. feminine, tombstone فاسد/هادئ/كريم..
 * already worked; .biz vidmoly/vidtube/filed/fastupload already
 * worked, kept as neighbours); social/cloudflarestream/
 * mediadelivery/invideo bare-path not loosened, mirror
 * standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue glued
 * + ثمانين/وتلاتين ساعة ambiguous partials, أسباعا ثلاثة عشر
 * (111) + أسداسا..أنصافا ثلاثة عشر (>=130) و>=100 downstream
 * partials, مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every hibiscus..purslane kin.
 * (2) <sound> homework -ist kin (allergist..toxicologist).
 * (3) بطولة/بسالة/إقدام/جرأة/حكمة/ذكاء/إبداع/تميز/تفوق/
 *     نجاح/فلاح/سعادة/هناء/سرور/فرح/ابتهاج/انشراح/بهجة/
 *     انبساط/ارتياح/طمأنينة kin (جيد; شجاعة/فطنة already
 *     worked, swapped).
 * (4) hwDone وهو بيحضر الشاي..وهو بيدهن الحيطة fresh
 *     tails + negations.
 * (5) 50-word venues (sweep {0,48}), bare 50-word venue,
 *     الدخول حولإياك/حولإياه..قبلإياك/قبلإياه الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingesterererererererer kin survived
 *     via the *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .biz/.tel/.travel/.jobs
 *     bare links unharvestable (.mobi/.info already worked,
 *     swapped; youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Chancellor(s)/Premier(s)/Congressman/men/
 *     Congresswoman/women/Representative(s)/Ambassador(s)/
 *     Secretary/Secretaries/Treasurer(s)/Sheriff(s)/
 *     Detective(s) requires space (President(s) R145).
 * (10) Zoom reversed accusative plural fractions أثمانا/
 *     أتساعا/أعشارا ثلاثة عشر/ثلاث عشرة ساعة (وإلا …);
 *     أسباعا ثلاثة عشر (111) + أسداسا/أخماسا/أرباعا/
 *     أثلاثا/أنصافا ثلاثة عشر (>=130) partial: و100+
 *     downstream unhandled, not counted.
 * (11) mirror Part/Teil CLI–CLX, Part CLI of CLI,
 *     Teil CLI von CLI, الجزء الحادي والخمسون..
 *     الستون والمائة, Part hundred-fifty-first..
 *     hundred-sixtieth, Teil einhunderteinundfünfzigster..
 *     einhundertsechzigster, جزء واحد وخمسين..ستين
 *     ومية polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية متحجرة/متصلبة..مسيجة +
 *     تخزين/قرص متبقي متحجر..مسيج kin (مساحة متبقية
 *     alone NOT quota: semantics, negative pinned).
 * (13) tombstone حقود/حسود/غيور..مستبد مطلوب(ة) and
 *     مسترخي/منبسط/منشرح..حنون مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round146Grain20261221.test.ts */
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
for (const w of ["hibiscus", "rosehip", "lemongrass", "dandelion", "nettle", "valerian", "echinacea", "calendula", "marigold", "jasmine", "vanilla", "cinnamon", "cardamom", "turmeric", "ginger", "clove", "nutmeg", "cumin", "coriander", "paprika", "saffron", "anise", "caraway", "dill", "chive", "tarragon", "marjoram", "sorrel", "purslane"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["allergist", "endocrinologist", "gastroenterologist", "hematologist", "oncologist", "radiologist", "pathologist", "anesthesiologist", "psychiatrist", "environmentalist", "conservationist", "dramatist", "humorist", "satirist", "saxophonist", "trombonist", "clarinetist", "oboist", "bassoonist", "percussionist", "vibraphonist", "urologist", "nephrologist", "pulmonologist", "rheumatologist", "immunologist", "virologist", "bacteriologist", "parasitologist", "toxicologist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["بطولة", "بسالة", "إقدام", "جرأة", "حكمة", "ذكاء", "إبداع", "تميز", "تفوق", "نجاح", "فلاح", "سعادة", "هناء", "سرور", "فرح", "ابتهاج", "انشراح", "بهجة", "انبساط", "ارتياح", "طمأنينة"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيحضر الشاي", "وهو بيغسل الصحون", "وهو بيكنس الأرض", "وهو بيمسح الترابيزة", "وهو بيلبس الجاكيت", "وهو بيخلع الحذاء", "وهو بيحط الكتاب", "وهو بياخد القلم", "وهو بيفتح الشنطة", "وهو بيقفل الباب", "وهو بينزل السلم", "وهو بيطلع السلم", "وهو بيعدي الشارع", "وهو بيوقف التاكسي", "وهو بيطلب الأكل", "وهو بيشيل الكرسي", "وهو بيحرك الكنبة", "وهو بيعلق الصورة", "وهو بيدهن الحيطة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 50),
  venueWords('باسورد', 50),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياك الحلاق الأونلاين`, `الدخول ${b}إياه الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,48}')
  && pySrc.includes('حولإياك')
  && pySrc.includes('قبلإياه')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R146');
const keys = ["segmentRecountingestererererererererCount", "segmentDiscountingestererererererererCount", "segmentAccountingestererererererererCount", "segmentMiscountingestererererererererCount", "segmentOvercountingestererererererererCount", "segmentUndercountingestererererererererCount", "segmentHeadcountingestererererererererCount", "segmentWordcountingestererererererererCount", "segmentAcountingestererererererererCount", "segmentXcountingestererererererererCount", "turnWordcountingestererererererererCount", "segmentCountingesterererererererersCount", "segmentCountingestererererererererlyCount"];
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
  for (const tld of ['biz', 'tel', 'travel', 'jobs']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'biz'], ['vidmoly', 'tel'],
  ['up4ever', 'jobs']]) {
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
for (const s of ["Chancellor", "Chancellors", "Premier", "Premiers", "Congressman", "Congressmen", "Congresswoman", "Congresswomen", "Representative", "Representatives", "Ambassador", "Ambassadors", "Secretary", "Secretaries", "Treasurer", "Treasurers", "Sheriff", "Sheriffs", "Detective", "Detectives"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac146: Array<[string, string]> = [
  ['أثمانا', '21:38'],
  ['أتساعا', '21:27'], ['أعشارا', '21:18']];
for (const [f, t13] of frac146) {
  for (const num of ['ثلاثة عشر', 'ثلاث عشرة', 'ثلاث عشر', 'ثلاثة عشرة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t13, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أثمانا ثلاث عشرة ساعة مساء'), '18:22', 'إلا أثمانا ثلاث عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ثلاثة عشر ساعة مساء'), '18:42', 'إلا أعشارا ثلاثة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة و أثمانا ثلاثة عشر ساعة مساء'), '21:38', 'و أثمانا ثلاثة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أثمانا اثنا عشر ساعة مساء'), '21:30', 'أثمانا اثنا عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CLI", "Teil CLI", "Part CLII", "Teil CLII", "Part CLIII", "Teil CLIII", "Part CLIV", "Teil CLIV", "Part CLV", "Teil CLV", "Part CLVI", "Teil CLVI", "Part CLVII", "Teil CLVII", "Part CLVIII", "Teil CLVIII", "Part CLIX", "Teil CLIX", "Part CLX", "Teil CLX", "Part CLI of CLI", "Teil CLI von CLI", "الجزء الحادي والخمسون والمائة", "الجزء الثاني والخمسون والمائة", "الجزء الثالث والخمسون والمائة", "الجزء الرابع والخمسون والمائة", "الجزء الخامس والخمسون والمائة", "الجزء السادس والخمسون والمائة", "الجزء السابع والخمسون والمائة", "الجزء الثامن والخمسون والمائة", "الجزء التاسع والخمسون والمائة", "الجزء الستون والمائة", "Part hundred-fifty-first", "Part hundred-fifty-second", "Part hundred-fifty-third", "Part hundred-fifty-fourth", "Part hundred-fifty-fifth", "Part hundred-fifty-sixth", "Part hundred-fifty-seventh", "Part hundred-fifty-eighth", "Part hundred-fifty-ninth", "Part hundred-sixtieth", "Teil einhunderteinundfünfzigster", "Teil einhundertzweiundfünfzigster", "Teil einhundertdreiundfünfzigster", "Teil einhundertvierundfünfzigster", "Teil einhundertfünfundfünfzigster", "Teil einhundertsechsundfünfzigster", "Teil einhundertsiebenundfünfzigster", "Teil einhundertachtundfünfzigster", "Teil einhundertneunundfünfzigster", "Teil einhundertsechzigster", "جزء واحد وخمسين ومية", "جزء اتنين وخمسين ومية", "جزء تلاتة وخمسين ومية", "جزء أربعة وخمسين ومية", "جزء خمسة وخمسين ومية", "جزء ستة وخمسين ومية", "جزء سبعة وخمسين ومية", "جزء تمانية وخمسين ومية", "جزء تسعة وخمسين ومية", "جزء ستين ومية", "جزء الحادي والخمسون والمائة من الحادي والخمسون والمائة", "جزء الثاني والخمسون والمائة من الثاني والخمسون والمائة", "Part hundred-fifty-first of hundred-fifty-first", "Part hundred-fifty-second of hundred-fifty-second"]) {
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
ok(pySrc.includes('Part CLI')
  && pySrc.includes('الجزء الحادي والخمسون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R146');
const storage: any = await import('../services/storageService');
for (const m of [...["متحجرة", "متصلبة", "متخشبة", "متكلسة", "متبلورة", "متجسدة", "متماسكة", "متلاصقة", "متلاحمة", "متشابكة", "متداخلة", "متراكبة", "متكدسة", "محشوة", "معصورة", "محزومة", "مقفولة", "مغلقة", "مكبلة", "مصفدة", "مغلولة", "مسيجة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["متحجرة", "متصلبة", "متخشبة", "متكلسة", "متبلورة", "متجسدة", "متماسكة", "متلاصقة", "متلاحمة", "متشابكة", "متداخلة", "متراكبة", "متكدسة", "محشوة", "معصورة", "محزومة", "مقفولة", "مغلقة", "مكبلة", "مصفدة", "مغلولة", "مسيجة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["متحجر", "متصلب", "متخشب", "متكلس", "متبلور", "متجسد", "متماسك", "متلاصق", "متلاحم", "متشابك", "متداخل", "متراكب", "متكدس", "محشو", "معصور", "محزوم", "مقفول", "مغلق", "مكبل", "مصفد", "مغلول", "مسيج"].map((a: string) => 'تخزين متبقي ' + a),
  ...["متحجر", "متصلب", "متخشب", "متكلس", "متبلور", "متجسد", "متماسك", "متلاصق", "متلاحم", "متشابك", "متداخل", "متراكب", "متكدس", "محشو", "معصور", "محزوم", "مقفول", "مغلق", "مكبل", "مصفد", "مغلول", "مسيج"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["حقود", "حقودة"], ["حسود", "حسودة"], ["غيور", "غيورة"], ["طماع", "طماعة"], ["بخيل", "بخيلة"], ["جبان", "جبانة"], ["خائن", "خائنة"], ["كذاب", "كذابة"], ["منافق", "منافقة"], ["مخادع", "مخادعة"], ["محتال", "محتالة"], ["نصاب", "نصابة"], ["سارق", "سارقة"], ["لص", "لصة"], ["مجرم", "مجرمة"], ["قاتل", "قاتلة"], ["ظالم", "ظالمة"], ["مستبد", "مستبدة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["مسترخي", "مسترخية"], ["منبسط", "منبسطة"], ["منشرح", "منشرحة"], ["مبتهج", "مبتهجة"], ["مسرور", "مسرورة"], ["فرحان", "فرحانة"], ["نشيط", "نشيطة"], ["حيوي", "حيوية"], ["متحمس", "متحمسة"], ["متفائل", "متفائلة"], ["واثق", "واثقة"], ["وفي", "وفية"], ["أمين", "أمينة"], ["صادق", "صادقة"], ["مخلص", "مخلصة"], ["محب", "محبة"], ["ودود", "ودودة"], ["لطيف", "لطيفة"], ["رقيق", "رقيقة"], ["حنون", "حنونة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round146Grain20261221: ${n} checks passed`);
