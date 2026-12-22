import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R150 Grain/Zoom/sync/OTA/storage — NEW beyond R148+R149
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا 17 ساعة = 102 fixed
 * by hour-shift, و102 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every rosemaryleaf..chamomileleaf kin.
 * (2) <sound> homework -ist kin (papyrologist..coptologist).
 * (3) مهابة/علاء/سؤدد/حسب/أبهة..توكل kin (جيد).
 * (4) hwDone وهو بيرتب الأوضة..وهو بيعد الفلوس fresh tails
 *     + negations.
 * (5) 58-word venues (sweep {0,56}), bare 58-word venue,
 *     الدخول حولإيّاهم/حولإيّاكم/حولإيّاكن/حولإيّاهن/
 *     حولإيّاكما/حولإيّاهما..قبلإيّاهما الحلاق login-label
 *     kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingesterererererererererererererer kin
 *     survived via the *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .guru/.ninja/.rocks/.band bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Registrar(s)/Recorder(s)/Surveyor(s)/Solicitor(s)/
 *     Attorney(s)/Dean(s)/Provost(s)/Bursar(s)/Proctor(s)
 *     requires space.
 * (10) Zoom أعشارا سبعة عشر/سبع عشرة ساعة (=102, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CXCI–CC, Part CXCI of CXCI,
 *     Teil CXCI von CXCI, الجزء الحادي والتسعون والمائة..
 *     المائتان, Part hundred-ninety-first..two-hundredth,
 *     Teil einhunderteinundneunzigster..zweihundertster,
 *     جزء واحد وتسعين..ميتين polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية متذبذبة..مبشورة +
 *     تخزين/قرص متبقي متذبذب..مبشور kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone فتاك/بطاش/سفاك/حرامي..لعان مطلوب(ة) and
 *     مغيث/منقذ/منجي/هادي/مرشد..عالم مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round150Grain20261221.test.ts */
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
for (const w of ["rosemaryleaf", "oreganoleaf", "lavenderleaf", "basilleaf", "cilantroleaf", "parsleyleaf", "dillleaf", "fennelleaf", "tarragonleaf", "marjoramleaf", "chervilleaf", "sorrelleaf", "lovageleaf", "hyssopleaf", "rueleaf", "tansyleaf", "yarrowleaf", "mugwortleaf", "wormwoodleaf", "chamomileleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["papyrologist", "assyriologist", "egyptologist", "sinologist", "indologist", "iranologist", "turkologist", "mongolist", "tibetologist", "japanologist", "slavist", "romanist", "germanist", "anglicist", "hispanist", "hellenist", "latinist", "arabist", "hebraist", "coptologist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["مهابة", "علاء", "سؤدد", "حسب", "أبهة", "جلالة", "عظمة", "كبرياء", "أنفة", "حمية", "رجولة", "نخوة", "شمم", "منعة", "حصانة", "صولة", "سطوة", "رهبة", "خشية", "تسليم", "توكل"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيرتب الأوضة", "وهو بيروي الزرع", "وهو بيمشي الكلب", "وهو بيغير اللمبة", "وهو بيطبق الملايات", "وهو بيشغل التليفزيون", "وهو بيسخن الأكل", "وهو بيبرد العصير", "وهو بيقطع السلطة", "وهو بيعصر الليمون", "وهو بيقشر الموز", "وهو بيغسل التفاح", "وهو بيرسم الخريطة", "وهو بيكتب القصيدة", "وهو بيحفظ النشيد", "وهو بيراجع الدرس", "وهو بيذاكر النحو", "وهو بيحل الهندسة", "وهو بيرسم المثلث", "وهو بيعد الفلوس"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 58),
  venueWords('باسورد', 58),
  ...venueBases.flatMap((b: string) => ["إيّاهم", "إيّاكم", "إيّاكن", "إيّاهن", "إيّاكما", "إيّاهما"].map((p: string) => `الدخول ${b}${p} الحلاق الأونلاين`))];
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
ok(pySrc.includes('{0,56}')
  && pySrc.includes('حولإيّاهم')
  && pySrc.includes('قبلإيّاكما')
  && pySrc.includes('حولإيّاهما')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R150');
const keys = ["segmentRecountingestererererererererererererererCount", "segmentDiscountingestererererererererererererererCount", "segmentCountingestererererererererererererererCount", "segmentMiscountingestererererererererererererererCount", "segmentOvercountingestererererererererererererererCount", "segmentUndercountingestererererererererererererererCount", "segmentHeadcountingestererererererererererererererCount", "segmentWordcountingestererererererererererererererCount", "segmentAcountingestererererererererererererererCount", "segmentXcountingestererererererererererererererCount", "turnWordcountingestererererererererererererererCount", "segmentCountingesterererererererererererererersCount", "segmentCountingestererererererererererererererlyCount"];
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
  for (const tld of ['guru', 'ninja', 'rocks', 'band']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'guru'], ['vidmoly', 'ninja'],
  ['up4ever', 'band']]) {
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
for (const s of ["Registrar", "Registrars", "Recorder", "Recorders", "Surveyor", "Surveyors", "Solicitor", "Solicitors", "Attorney", "Attorneys", "Dean", "Deans", "Provost", "Provosts", "Bursar", "Bursars", "Proctor", "Proctors"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['سبعة عشر', 'سبع عشرة', 'سبع عشر', 'سبعة عشرة']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '21:42', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا سبع عشرة ساعة مساء'), '18:18', 'إلا أعشارا سبع عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا سبعة عشر ساعة مساء'), '21:42', 'و أعشارا سبعة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا ستة عشر ساعة مساء'), '21:36', 'أعشارا ستة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CXCI", "Teil CXCI", "Part CXCII", "Teil CXCII", "Part CXCIII", "Teil CXCIII", "Part CXCIV", "Teil CXCIV", "Part CXCV", "Teil CXCV", "Part CXCVI", "Teil CXCVI", "Part CXCVII", "Teil CXCVII", "Part CXCVIII", "Teil CXCVIII", "Part CXCIX", "Teil CXCIX", "Part CC", "Teil CC", "Part CXCI of CXCI", "Teil CXCI von CXCI", "الجزء الحادي والتسعون والمائة", "الجزء الثاني والتسعون والمائة", "الجزء الثالث والتسعون والمائة", "الجزء الرابع والتسعون والمائة", "الجزء الخامس والتسعون والمائة", "الجزء السادس والتسعون والمائة", "الجزء السابع والتسعون والمائة", "الجزء الثامن والتسعون والمائة", "الجزء التاسع والتسعون والمائة", "الجزء المائتان", "Part hundred-ninety-first", "Part hundred-ninety-second", "Part hundred-ninety-third", "Part hundred-ninety-fourth", "Part hundred-ninety-fifth", "Part hundred-ninety-sixth", "Part hundred-ninety-seventh", "Part hundred-ninety-eighth", "Part hundred-ninety-ninth", "Part two-hundredth", "Teil einhunderteinundneunzigster", "Teil einhundertzweiundneunzigster", "Teil einhundertdreiundneunzigster", "Teil einhundertvierundneunzigster", "Teil einhundertfünfundneunzigster", "Teil einhundertsechsundneunzigster", "Teil einhundertsiebenundneunzigster", "Teil einhundertachtundneunzigster", "Teil einhundertneunundneunzigster", "Teil zweihundertster", "جزء واحد وتسعين ومية", "جزء اتنين وتسعين ومية", "جزء تلاتة وتسعين ومية", "جزء أربعة وتسعين ومية", "جزء خمسة وتسعين ومية", "جزء ستة وتسعين ومية", "جزء سبعة وتسعين ومية", "جزء تمانية وتسعين ومية", "جزء تسعة وتسعين ومية", "جزء ميتين", "جزء الحادي والتسعون والمائة من الحادي والتسعون والمائة", "جزء الثاني والتسعون والمائة من الثاني والتسعون والمائة", "Part hundred-ninety-first of hundred-ninety-first", "Part hundred-ninety-second of hundred-ninety-second"]) {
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
ok(pySrc.includes('Part CXCI')
  && pySrc.includes('الجزء الحادي والتسعون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R150');
const storage: any = await import('../services/storageService');
for (const m of [...["متذبذبة", "مهتزة", "مضطربة", "متقلقلة", "متخلخلة", "متفككة", "قذرة", "وسخة", "مثقوبة", "مخروقة", "مشرخة", "مفلوقة", "مكسورة", "مبشورة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["متذبذبة", "مهتزة", "مضطربة", "متقلقلة", "متخلخلة", "متفككة", "قذرة", "وسخة", "مثقوبة", "مخروقة", "مشرخة", "مفلوقة", "مكسورة", "مبشورة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["متذبذب", "مهتز", "مضطرب", "متقلقل", "متخلخل", "متفكك", "قذر", "وسخ", "مثقوب", "مخروق", "مشرخ", "مفلوق", "مكسور", "مبشور"].map((a: string) => 'تخزين متبقي ' + a),
  ...["متذبذب", "مهتز", "مضطرب", "متقلقل", "متخلخل", "متفكك", "قذر", "وسخ", "مثقوب", "مخروق", "مشرخ", "مفلوق", "مكسور", "مبشور"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["فتاك", "فتاكة"], ["بطاش", "بطاشة"], ["سفاك", "سفاكة"], ["حرامي", "حرامية"], ["غدار", "غدارة"], ["نشال", "نشالة"], ["قاطع", "قاطعة"], ["معتدي", "معتدية"], ["متحرش", "متحرشة"], ["مبتز", "مبتزة"], ["مختلس", "مختلسة"], ["مهرب", "مهربة"], ["مزور", "مزورة"], ["مضلل", "مضللة"], ["مفتر", "مفترية"], ["قاذف", "قاذفة"], ["شاتم", "شاتمة"], ["لعان", "لعانة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["مغيث", "مغيثة"], ["منقذ", "منقذة"], ["منجي", "منجية"], ["هادي", "هادية"], ["مرشد", "مرشدة"], ["دليل", "دليلة"], ["قائد", "قائدة"], ["زعيم", "زعيمة"], ["رئيس", "رئيسة"], ["مدير", "مديرة"], ["مشرف", "مشرفة"], ["شفيع", "شفيعة"], ["وسيط", "وسيطة"], ["سفير", "سفيرة"], ["مندوب", "مندوبة"], ["ممثل", "ممثلة"], ["مستشار", "مستشارة"], ["عالم", "عالمة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round150Grain20261221: ${n} checks passed`);
