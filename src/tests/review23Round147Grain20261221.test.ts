import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R147 Grain/Zoom/sync/OTA/storage — NEW beyond R145+R146
 * (probe-first; already-working kin swapped fresh within family
 * (quota مطوقة/محصورة.., tombstone شرير/خبيث, hwDone وهو بيزرع
 * الورد.., levels وقار/هيبة.. already worked; social/
 * cloudflarestream/mediadelivery/invideo bare-path not loosened,
 * mirror standardized only, [جزء+2]/{جزء=2} terminal; Latin-venue
 * glued + ثمانين/وتلاتين ساعة ambiguous partials, أثمانا أربعة
 * عشر (105) + أسباعا..أنصافا أربعة عشر (>=120) و>=100
 * downstream partials, مساحة متبقية alone not quota — not
 * recounted):
 * (1) What we … each/every watercress..catnip kin.
 * (2) <sound> homework -ist kin (epidemiologist..carcinologist).
 * (3) سكينة/هدوء/رزانة..صدق kin (جيد).
 * (4) hwDone وهو بيقص الشعر..وهو بيلزق الصورة fresh tails
 *     + negations.
 * (5) 52-word venues (sweep {0,50}), bare 52-word venue,
 *     الدخول حولإياها/حولإياي/حولإيانا..قبلإياها/قبلإياي/
 *     قبلإيانا الحلاق login-label kin leaked Grain+Zoom
 *     (+Python).
 * (6) segment/turn *countingestererererererererer kin survived
 *     via the *Count exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .agency/.company/.network/.systems bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Inspector(s)/Constable(s)/Commissioner(s)/
 *     Magistrate(s)/Alderman/men/Alderwoman/women/
 *     Councilman/men/Councilwoman/women/Supervisor(s)/
 *     Administrator(s) requires space.
 * (10) Zoom reversed accusative plural fractions أتساعا/
 *     أعشارا أربعة عشر/أربع عشرة ساعة (وإلا …); أثمانا
 *     أربعة عشر (105) + أسباعا..أنصافا أربعة عشر partial:
 *     و100+ downstream unhandled, not counted.
 * (11) mirror Part/Teil CLXI–CLXX, Part CLXI of CLXI,
 *     Teil CLXI von CLXI, الجزء الحادي والستون..
 *     السبعون والمائة, Part hundred-sixty-first..
 *     hundred-seventieth, Teil einhunderteinundsechzigster..
 *     einhundertsiebzigster, جزء واحد وستين..سبعين ومية
 *     polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية مسورة/محاطة..ناشفة +
 *     تخزين/قرص متبقي مسور..ناشف kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone طاغي/مرتشي/متكبر..متغطرس مطلوب(ة) and
 *     عطوف/رحيم/شفوق..ورع مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round147Grain20261221.test.ts */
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
for (const w of ["watercress", "endive", "radicchio", "escarole", "mizuna", "tatsoi", "collard", "mustard", "rutabaga", "celeriac", "kohlrabi", "shallot", "scallion", "beetroot", "lovage", "borage", "chervil", "cicely", "costmary", "elecampane", "feverfew", "hyssop", "mugwort", "tansy", "wormwood", "yarrow", "agrimony", "betony", "catnip"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["وهو بيقص الشعر", "وهو بيحلق الدقن", "وهو بيربط الحذاء", "وهو بيفك الزراير", "وهو بيكوي الهدوم", "وهو بيطوي البطانية", "وهو بينضف العربية", "وهو بيصلح الحنفية", "وهو بيركب اللمبة", "وهو بيغير البطارية", "وهو بيشحن الموبايل", "وهو بيطفي النور", "وهو بيولع الشمعة", "وهو بيفتح الستارة", "وهو بيقفل الستارة", "وهو بيلمع الحذاء", "وهو بيمسح المراية", "وهو بيكنس السجادة", "وهو بيلزق الصورة"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 52),
  venueWords('باسورد', 52),
  ...venueBases.flatMap((b: string) => [`الدخول ${b}إياها الحلاق الأونلاين`, `الدخول ${b}إياي الحلاق الأونلاين`, `الدخول ${b}إيانا الحلاق الأونلاين`])];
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
ok(pySrc.includes('{0,50}')
  && pySrc.includes('حولإياها')
  && pySrc.includes('قبلإياي')
  && pySrc.includes('حولإيانا')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R147');
const keys = ["segmentRecountingesterererererererererCount", "segmentDiscountingesterererererererererCount", "segmentAccountingesterererererererererCount", "segmentMiscountingesterererererererererCount", "segmentOvercountingesterererererererererCount", "segmentUndercountingesterererererererererCount", "segmentHeadcountingesterererererererererCount", "segmentWordcountingesterererererererererCount", "segmentAcountingesterererererererererCount", "segmentXcountingesterererererererererCount", "turnWordcountingesterererererererererCount", "segmentCountingesterererererererersCount", "segmentCountingestererererererererlyCount"];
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
  for (const tld of ['agency', 'company', 'network', 'systems']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'agency'], ['vidmoly', 'company'],
  ['up4ever', 'systems']]) {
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
for (const s of ["Inspector", "Inspectors", "Constable", "Constables", "Commissioner", "Commissioners", "Magistrate", "Magistrates", "Alderman", "Aldermen", "Alderwoman", "Alderwomen", "Councilman", "Councilmen", "Councilwoman", "Councilwomen", "Supervisor", "Supervisors", "Administrator", "Administrators"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac147: Array<[string, string]> = [
  ['أتساعا', '21:33'], ['أعشارا', '21:24']];
for (const [f, t14] of frac147) {
  for (const num of ['أربعة عشر', 'أربع عشرة', 'أربع عشر', 'أربعة عشرة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t14, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أتساعا أربع عشرة ساعة مساء'), '18:27', 'إلا أتساعا أربع عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا أربعة عشر ساعة مساء'), '18:36', 'إلا أعشارا أربعة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة و أتساعا أربعة عشر ساعة مساء'), '21:33', 'و أتساعا أربعة عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أتساعا ثلاثة عشر ساعة مساء'), '21:27', 'أتساعا ثلاثة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CLXI", "Teil CLXI", "Part CLXII", "Teil CLXII", "Part CLXIII", "Teil CLXIII", "Part CLXIV", "Teil CLXIV", "Part CLXV", "Teil CLXV", "Part CLXVI", "Teil CLXVI", "Part CLXVII", "Teil CLXVII", "Part CLXVIII", "Teil CLXVIII", "Part CLXIX", "Teil CLXIX", "Part CLXX", "Teil CLXX", "Part CLXI of CLXI", "Teil CLXI von CLXI", "الجزء الحادي والستون والمائة", "الجزء الثاني والستون والمائة", "الجزء الثالث والستون والمائة", "الجزء الرابع والستون والمائة", "الجزء الخامس والستون والمائة", "الجزء السادس والستون والمائة", "الجزء السابع والستون والمائة", "الجزء الثامن والستون والمائة", "الجزء التاسع والستون والمائة", "الجزء السبعون والمائة", "Part hundred-sixty-first", "Part hundred-sixty-second", "Part hundred-sixty-third", "Part hundred-sixty-fourth", "Part hundred-sixty-fifth", "Part hundred-sixty-sixth", "Part hundred-sixty-seventh", "Part hundred-sixty-eighth", "Part hundred-sixty-ninth", "Part hundred-seventieth", "Teil einhunderteinundsechzigster", "Teil einhundertzweiundsechzigster", "Teil einhundertdreiundsechzigster", "Teil einhundertvierundsechzigster", "Teil einhundertfünfundsechzigster", "Teil einhundertsechsundsechzigster", "Teil einhundertsiebenundsechzigster", "Teil einhundertachtundsechzigster", "Teil einhundertneunundsechzigster", "Teil einhundertsiebzigster", "جزء واحد وستين ومية", "جزء اتنين وستين ومية", "جزء تلاتة وستين ومية", "جزء أربعة وستين ومية", "جزء خمسة وستين ومية", "جزء ستة وستين ومية", "جزء سبعة وستين ومية", "جزء تمانية وستين ومية", "جزء تسعة وستين ومية", "جزء سبعين ومية", "جزء الحادي والستون والمائة من الحادي والستون والمائة", "جزء الثاني والستون والمائة من الثاني والستون والمائة", "Part hundred-sixty-first of hundred-sixty-first", "Part hundred-sixty-second of hundred-sixty-second"]) {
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
ok(pySrc.includes('Part CLXI')
  && pySrc.includes('الجزء الحادي والستون والمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R147');
const storage: any = await import('../services/storageService');
for (const m of [...["مسورة", "محاطة", "معزولة", "منفصلة", "مقطوعة", "مبتورة", "منتشرة", "متمددة", "متسعة", "متضخمة", "منتفخة", "متورمة", "متقيحة", "ملتهبة", "متعفنة", "محجبة", "مستترة", "موثقة", "محكمة", "محتجة", "منكسرة", "ناشفة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["مسورة", "محاطة", "معزولة", "منفصلة", "مقطوعة", "مبتورة", "منتشرة", "متمددة", "متسعة", "متضخمة", "منتفخة", "متورمة", "متقيحة", "ملتهبة", "متعفنة", "محجبة", "مستترة", "موثقة", "محكمة", "محتجة", "منكسرة", "ناشفة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["مسور", "محاط", "معزول", "منفصل", "مقطوع", "مبتور", "منتشر", "متمدد", "متسع", "متضخم", "منتفخ", "متورم", "متقيح", "ملتهب", "متعفن", "محجب", "مستتر", "موثق", "محكم", "محتج", "منكسر", "ناشف"].map((a: string) => 'تخزين متبقي ' + a),
  ...["مسور", "محاط", "معزول", "منفصل", "مقطوع", "مبتور", "منتشر", "متمدد", "متسع", "متضخم", "منتفخ", "متورم", "متقيح", "ملتهب", "متعفن", "محجب", "مستتر", "موثق", "محكم", "محتج", "منكسر", "ناشف"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["طاغي", "طاغية"], ["مرتشي", "مرتشية"], ["متكبر", "متكبرة"], ["متعجرف", "متعجرفة"], ["مغرور", "مغرورة"], ["متسلط", "متسلطة"], ["مستغل", "مستغلة"], ["انتهازي", "انتهازية"], ["أناني", "أنانية"], ["جشع", "جشعة"], ["شره", "شرهة"], ["فاسق", "فاسقة"], ["فاجر", "فاجرة"], ["عاصي", "عاصية"], ["مذنب", "مذنبة"], ["آثم", "آثمة"], ["متجبر", "متجبرة"], ["متغطرس", "متغطرسة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["عطوف", "عطوفة"], ["رحيم", "رحيمة"], ["شفوق", "شفوقة"], ["رؤوف", "رؤوفة"], ["حليم", "حليمة"], ["صبور", "صبورة"], ["شكور", "شكورة"], ["هانئ", "هانئة"], ["ضحوك", "ضحوكة"], ["لعوب", "لعوبة"], ["ظريف", "ظريفة"], ["فكه", "فكهة"], ["نبيه", "نبيهة"], ["وقور", "وقورة"], ["منفق", "منفقة"], ["متصدق", "متصدقة"], ["زاهد", "زاهدة"], ["عابد", "عابدة"], ["ناسك", "ناسكة"], ["ورع", "ورعة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round147Grain20261221: ${n} checks passed`);
