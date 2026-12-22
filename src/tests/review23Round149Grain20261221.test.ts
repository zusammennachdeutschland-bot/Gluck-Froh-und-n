import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R149 Grain/Zoom/sync/OTA/storage — NEW beyond R147+R148
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partials, مساحة متبقية alone not
 * quota — not recounted):
 * (1) What we … each/every strawberryleaf..thymeleaf kin.
 * (2) <sound> homework -ist kin (astrophysicist..epigraphist).
 * (3) مكانة/جاه/عز/شرف/فخر/اعتزاز/ثقة/يقين..تشريف kin (جيد).
 * (4) hwDone وهو بيشرب العصير..وهو بيسمع الأغنية fresh tails
 *     + negations.
 * (5) 56-word venues (sweep {0,54}), bare 56-word venue,
 *     الدخول حولإياهُم/حولإياكُم/حولإياكُن/حولإياهُن/
 *     حولإياكُما/حولإياهُما..قبلإياهُما الحلاق login-label
 *     kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingestererererererererererererer kin
 *     survived via the *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .show/.cam/.icu/.buzz bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Comptroller(s)/Auditor(s)/Assessor(s)/Coroner(s)/
 *     Chaplain(s)/Clerk(s)/Marshal(s)/Warden(s)/Bailiff(s)
 *     requires space.
 * (10) Zoom أعشارا ستة عشر/ست عشرة ساعة (=96, و/إلا/bare);
 *     و>=100 downstream partials not counted.
 * (11) mirror Part/Teil CLXXXI–CXC, Part CLXXXI of CLXXXI,
 *     Teil CLXXXI von CLXXXI, الجزء الحادي والثمانون..
 *     التسعون والمائة, Part hundred-eighty-first..
 *     hundred-ninetieth, Teil einhunderteinundachtzigster..
 *     einhundertneunzigster, جزء واحد وتمانين..تسعين ومية
 *     polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية مترسبة..متمايلة +
 *     تخزين/قرص متبقي مترسب..متمايل kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone مستقوي/مفتري/باغي/رذيل..ضاري مطلوب(ة) and
 *     رشيد/سديد/مستقيم/معتدل/متزن..نصير مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round149Grain20261221.test.ts */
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
for (const w of ["strawberryleaf", "blackberryleaf", "blueberryleaf", "mulberryleaf", "figleaf", "grapeleaf", "oliveleaf", "bayleaf", "peachleaf", "plumleaf", "cherryleaf", "appleleaf", "pearleaf", "quinceleaf", "loquatleaf", "guavaleaf", "mangoleaf", "papayaleaf", "bananaleaf", "coconutleaf", "palmleaf", "bambooleaf", "moringaleaf", "neemleaf", "curryleaf", "pandanleaf", "mintleaf", "sageleaf", "thymeleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["astrophysicist", "geophysicist", "biophysicist", "neurobiologist", "molecularbiologist", "cellbiologist", "marinebiologist", "evolutionarybiologist", "developmentalbiologist", "computationalbiologist", "syntheticbiologist", "astrobiologist", "exobiologist", "cryobiologist", "radiobiologist", "photobiologist", "gerontologist", "thanatologist", "suicidologist", "victimologist", "criminologist", "penologist", "museologist", "vexillologist", "numismatist", "philatelist", "deltiologist", "bibliophilist", "cartophilist", "epigraphist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["مكانة", "جاه", "عز", "شرف", "فخر", "اعتزاز", "ثقة", "يقين", "إيمان", "إحسان", "إتقان", "إجلال", "إكرام", "إنعام", "إفضال", "إلهام", "تقدير", "تبجيل", "تعظيم", "تكريم", "تشريف"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيشرب العصير", "وهو بيكتب الخطاب", "وهو بيتفرج على الماتش", "وهو بيجري في الشارع", "وهو بيعوم في النيل", "وهو بيسوق الموتوسيكل", "وهو بيزرع البطاطس", "وهو بيخبز الفطير", "وهو بيطبخ المكرونة", "وهو بيذاكر الرياضيات", "وهو بيحل التمرين", "وهو بيلون الصورة", "وهو بيقص القماش", "وهو بيلزق الطابع", "وهو بياكل البرتقال", "وهو بيشرب اللبن", "وهو بيقرأ القصة", "وهو بيكتب الرسالة", "وهو بيسمع الأغنية"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 56),
  venueWords('باسورد', 56),
  ...venueBases.flatMap((b: string) => ["إياهُم", "إياكُم", "إياكُن", "إياهُن", "إياكُما", "إياهُما"].map((p: string) => `الدخول ${b}${p} الحلاق الأونلاين`))];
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
ok(pySrc.includes('{0,54}')
  && pySrc.includes('حولإياهُم')
  && pySrc.includes('قبلإياكُما')
  && pySrc.includes('حولإياهُما')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R149');
const keys = ["segmentRecountingesterererererererererererererCount", "segmentDiscountingesterererererererererererererCount", "segmentAccountingesterererererererererererererCount", "segmentMiscountingesterererererererererererererCount", "segmentOvercountingesterererererererererererererCount", "segmentUndercountingesterererererererererererererCount", "segmentHeadcountingesterererererererererererererCount", "segmentWordcountingesterererererererererererererCount", "segmentAcountingesterererererererererererererCount", "segmentXcountingesterererererererererererererCount", "turnWordcountingesterererererererererererererCount", "segmentCountingestererererererererererererersCount", "segmentCountingesterererererererererererererlyCount"];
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
  for (const tld of ['show', 'cam', 'icu', 'buzz']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'show'], ['vidmoly', 'cam'],
  ['up4ever', 'buzz']]) {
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
for (const s of ["Comptroller", "Comptrollers", "Auditor", "Auditors", "Assessor", "Assessors", "Coroner", "Coroners", "Chaplain", "Chaplains", "Clerk", "Clerks", "Marshal", "Marshals", "Warden", "Wardens", "Bailiff", "Bailiffs"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['ستة عشر', 'ست عشرة', 'ست عشر', 'ستة عشرة']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '21:36', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ست عشرة ساعة مساء'), '18:24', 'إلا أعشارا ست عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا ستة عشر ساعة مساء'), '21:36', 'و أعشارا ستة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا خمسة عشر ساعة مساء'), '21:30', 'أعشارا خمسة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CLXXXI", "Teil CLXXXI", "Part CLXXXII", "Teil CLXXXII", "Part CLXXXIII", "Teil CLXXXIII", "Part CLXXXIV", "Teil CLXXXIV", "Part CLXXXV", "Teil CLXXXV", "Part CLXXXVI", "Teil CLXXXVI", "Part CLXXXVII", "Teil CLXXXVII", "Part CLXXXVIII", "Teil CLXXXVIII", "Part CLXXXIX", "Teil CLXXXIX", "Part CXC", "Teil CXC", "Part CLXXXI of CLXXXI", "Teil CLXXXI von CLXXXI", "الجزء الحادي والثمانون والمائة", "الجزء الثاني والثمانون والمائة", "الجزء الثالث والثمانون والمائة", "الجزء الرابع والثمانون والمائة", "الجزء الخامس والثمانون والمائة", "الجزء السادس والثمانون والمائة", "الجزء السابع والثمانون والمائة", "الجزء الثامن والثمانون والمائة", "الجزء التاسع والثمانون والمائة", "الجزء التسعون والمائة", "Part hundred-eighty-first", "Part hundred-eighty-second", "Part hundred-eighty-third", "Part hundred-eighty-fourth", "Part hundred-eighty-fifth", "Part hundred-eighty-sixth", "Part hundred-eighty-seventh", "Part hundred-eighty-eighth", "Part hundred-eighty-ninth", "Part hundred-ninetieth", "Teil einhunderteinundachtzigster", "Teil einhundertzweiundachtzigster", "Teil einhundertdreiundachtzigster", "Teil einhundertvierundachtzigster", "Teil einhundertfünfundachtzigster", "Teil einhundertsechsundachtzigster", "Teil einhundertsiebenundachtzigster", "Teil einhundertachtundachtzigster", "Teil einhundertneunundachtzigster", "Teil einhundertneunzigster", "جزء واحد وتمانين ومية", "جزء اتنين وتمانين ومية", "جزء تلاتة وتمانين ومية", "جزء أربعة وتمانين ومية", "جزء خمسة وتمانين ومية", "جزء ستة وتمانين ومية", "جزء سبعة وتمانين ومية", "جزء تمانية وتمانين ومية", "جزء تسعة وتمانين ومية", "جزء تسعين ومية", "جزء الحادي والثمانون والمائة من الحادي والثمانون والمائة", "جزء الثاني والثمانون والمائة من الثاني والثمانون والمائة", "Part hundred-eighty-first of hundred-eighty-first", "Part hundred-eighty-second of hundred-eighty-second"]) {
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
ok(pySrc.includes('Part CLXXXI')
  && pySrc.includes('الجزء الحادي والثمانون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R149');
const storage: any = await import('../services/storageService');
for (const m of [...["مترسبة", "متفحمة", "متخثرة", "متجلطة", "متصمغة", "متلبدة", "متصلة", "متكدرة", "متعكرة", "متغبرة", "متربة", "متسخة", "متلوثة", "ملوثة", "متزعزعة", "متهالكة", "متداعية", "متساقطة", "متأرجحة", "متمايلة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["مترسبة", "متفحمة", "متخثرة", "متجلطة", "متصمغة", "متلبدة", "متصلة", "متكدرة", "متعكرة", "متغبرة", "متربة", "متسخة", "متلوثة", "ملوثة", "متزعزعة", "متهالكة", "متداعية", "متساقطة", "متأرجحة", "متمايلة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["مترسب", "متفحم", "متخثر", "متجلط", "متصمغ", "متلبد", "متصل", "متكدر", "متعكر", "متغبر", "مترب", "متسخ", "متلوث", "ملوث", "متزعزع", "متهالك", "متداعي", "متساقط", "متأرجح", "متمايل"].map((a: string) => 'تخزين متبقي ' + a),
  ...["مترسب", "متفحم", "متخثر", "متجلط", "متصمغ", "متلبد", "متصل", "متكدر", "متعكر", "متغبر", "مترب", "متسخ", "متلوث", "ملوث", "متزعزع", "متهالك", "متداعي", "متساقط", "متأرجح", "متمايل"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["مستقوي", "مستقوية"], ["مفتري", "مفترية"], ["باغي", "باغية"], ["رذيل", "رذيلة"], ["جائر", "جائرة"], ["مفسد", "مفسدة"], ["سفاح", "سفاحة"], ["غشاش", "غشاشة"], ["مرائي", "مرائية"], ["كاذب", "كاذبة"], ["عنيف", "عنيفة"], ["شرس", "شرسة"], ["وحشي", "وحشية"], ["همجي", "همجية"], ["بربري", "بربرية"], ["متوحش", "متوحشة"], ["مفترس", "مفترسة"], ["ضاري", "ضارية"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["رشيد", "رشيدة"], ["سديد", "سديدة"], ["مستقيم", "مستقيمة"], ["معتدل", "معتدلة"], ["متزن", "متزنة"], ["عليم", "عليمة"], ["خبير", "خبيرة"], ["بصير", "بصيرة"], ["سميع", "سميعة"], ["مجيب", "مجيبة"], ["منان", "منانة"], ["وهاب", "وهابة"], ["رزاق", "رزاقة"], ["فتاح", "فتاحة"], ["رحمن", "رحمنة"], ["غفور", "غفورة"], ["حافظ", "حافظة"], ["ولي", "ولية"], ["مولى", "مولىة"], ["نصير", "نصيرة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round149Grain20261221: ${n} checks passed`);
