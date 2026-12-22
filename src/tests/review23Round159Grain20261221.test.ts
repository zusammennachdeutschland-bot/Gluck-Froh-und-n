import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R159 Grain/Zoom/sync/OTA/storage — NEW beyond R157+R158
 * (probe-first; already-working kin swapped fresh within family —
 * tumbukaist/chewaist..sothoist -ist, بيمسح الترابيزة/بينشر الغسيل/
 * بيكوي البنطلون/بيقفل الشباك/بيفتح الباب/بيقفل الباب hwDone,
 * بلكونة/سطح shadda venues, صفراوية quota, متكبر..فاسق/نجار..منجد
 * tombstones already harvested, so fresh kin; segment
 * countingest+er x23 is the actual next (x22 stripped 14/14,
 * x23 0/14 — R158 next-note x24 was off by one);
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا ستة وعشرين ساعة =
 * 156 fixed by hour-shift, و156 دقيقة itself still partial),
 * مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every siskiyouleaf..wyeberryleaf kin.
 * (2) <sound> homework -ist kin (korekoreist..niueanist).
 * (3) نهضة/إعمار/بناء..تصفية kin (جيد).
 * (4) hwDone وهو بيغسل الحلة..وهو بيرتب الغسيل fresh tails
 *     + negations.
 * (5) 76-word venues (sweep {0,74}), bare 76-word venue,
 *     الدخول جراجإيّاك/جراجإيّاه..مدرسةإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x23) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filehawk..transfereagle on fresh TLDs
 *     .pizza/.wine/.beer/.coffee bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Boardingguardian/Boardingcustodian/Boardingcaretaker
 *     kin requires space.
 * (10) Zoom أعشارا ستة/سته وعشرين ساعة (=156, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCLXXXI–CCXC, Part CCLXXXI of CCLXXXI,
 *     Teil CCLXXXI von CCLXXXI, الجزء الحادي والثمانون والمائتان..
 *     التسعون والمائتان, Part two-hundred-eighty-first..ninetieth,
 *     Teil zweihunderteinundachtzigster..zweihundertneunzigster,
 *     جزء واحد وتمانين وميتين..تسعين وميتين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة متبقية دموية..زغابية +
 *     تخزين/قرص متبقي دموي..زغابي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone فخور/متعالي/لجوج..مدعي مطلوب(ة) and
 *     بناء/قزاز/ترزي..زبال مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round159Grain20261221.test.ts */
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
for (const w of ["siskiyouleaf", "chesterleaf", "triplecrownleaf", "navaholeaf", "kiowaleaf", "ouachitaleaf", "natchezleaf", "poncaleaf", "apacheleaf", "arapaholeaf", "osageleaf", "illinileaf", "shawneeleaf", "doyleleaf", "primearkleaf", "freedomleaf", "travelerleaf", "caddoleaf", "vonleaf", "wyeberryleaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["korekoreist", "chichewaist", "ngoniist", "fijianist", "samoanist", "tonganist", "tahitianist", "maoriist", "hawaiianist", "chamorroist", "palauanist", "marshalleseist", "kiribatiist", "tuvaluanist", "nauruanist", "bislamist", "tokpisinist", "motuist", "rotumanist", "niueanist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["نهضة", "إعمار", "بناء", "تشييد", "تأسيس", "ترسيخ", "تأصيل", "تجديد", "إحياء", "بعث", "انبعاث", "انطلاق", "تحليق", "تسامي", "تعالي", "ترفع", "تنزه", "تزكية", "تطهير", "تصفية"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيغسل الحلة", "وهو بينشف الطاسة", "وهو بيظبط الشماعة", "وهو بيفتح الشفاط", "وهو بيقفل الشفاط", "وهو بيولع الفرن", "وهو بيشغل الغسالة", "وهو بيطفي الغسالة", "وهو بيطبق الغسيل", "وهو بيعلق القميص", "وهو بيرتب الجزامة", "وهو بيمسح الجزامة", "وهو بيظبط المروحة", "وهو بيشغل المروحة", "وهو بيغسل الطاسة", "وهو بينشف الحلة", "وهو بيمسح الشفاط", "وهو بيفتح الغسالة", "وهو بيقفل الغسالة", "وهو بيرتب الغسيل"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["جراج", "حديقة", "فناء", "ملعب", "مكتبة", "ورشة", "معمل", "صيدلية", "عيادة", "مستشفى", "مدرسة"];
const venues = [venueWords('كلمة سر', 76),
  venueWords('باسورد', 76),
  ...venueBases.flatMap((b: string) => ["إيّاك", "إيّاه"].map((p: string) => `الدخول ${b}${p} الحلاق الأونلاين`))];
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
ok(pySrc.includes('{0,74}')
  && pySrc.includes('جراجإيّاك|')
  && pySrc.includes('مدرسةإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R159');
const seg159 = 'Countingest' + 'er'.repeat(23);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg159 + 'Count')
  .concat(['segment' + seg159 + 'sCount', 'segment' + seg159 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(23) + 'Count']);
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
for (const stem of ["filehawk", "sendhawk", "drophawk", "sharehawk", "uploadhawk", "storehawk", "transferhawk", "fileeagle", "sendeagle", "dropeagle", "shareeagle", "uploadeagle", "storeeagle", "transfereagle"]) {
  for (const tld of ['pizza', 'wine', 'beer', 'coffee']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filehawk', 'pizza'], ['sendhawk', 'wine'],
  ['drophawk', 'beer']]) {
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
for (const s of ["Boardingguardian", "Boardingguardians", "Boardingcustodian", "Boardingcustodians", "Boardingcaretaker", "Boardingcaretakers"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['ستة وعشرين', 'سته وعشرين']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '22:36', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ستة وعشرين ساعة مساء'), '17:24', 'إلا أعشارا ستة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا ستة وعشرين ساعة مساء'), '22:36', 'و أعشارا ستة وعشرين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا خمسة وعشرين ساعة مساء'), '22:30', 'أعشارا خمسة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا عشرين ساعة مساء'), '22:00', 'أعشارا عشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman159 = ["CCLXXXI", "CCLXXXII", "CCLXXXIII", "CCLXXXIV", "CCLXXXV", "CCLXXXVI", "CCLXXXVII", "CCLXXXVIII", "CCLXXXIX", "CCXC"];
const arab159 = ["الحادي والثمانون", "الثاني والثمانون", "الثالث والثمانون", "الرابع والثمانون", "الخامس والثمانون", "السادس والثمانون", "السابع والثمانون", "الثامن والثمانون", "التاسع والثمانون", "التسعون"];
const eng159 = ["eighty-first", "eighty-second", "eighty-third", "eighty-fourth", "eighty-fifth", "eighty-sixth", "eighty-seventh", "eighty-eighth", "eighty-ninth", "ninetieth"];
const ger159 = ["einundachtzigster", "zweiundachtzigster", "dreiundachtzigster", "vierundachtzigster", "fünfundachtzigster", "sechsundachtzigster", "siebenundachtzigster", "achtundachtzigster", "neunundachtzigster", "neunzigster"];
const egy159 = ["واحد وتمانين", "اتنين وتمانين", "تلاتة وتمانين", "أربعة وتمانين", "خمسة وتمانين", "ستة وتمانين", "سبعة وتمانين", "تمانية وتمانين", "تسعة وتمانين", "تسعين"];
const suf159 = [
  ...roman159.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCLXXXI of CCLXXXI', 'Teil CCLXXXI von CCLXXXI',
  ...arab159.map((a: string) => 'الجزء ' + a + ' والمائتان'),
  ...eng159.map((e: string) => 'Part two-hundred-' + e),
  ...ger159.map((g: string) => 'Teil zweihundert' + g),
  ...egy159.map((e: string) => 'جزء ' + e + ' وميتين'),
  'جزء الحادي والثمانون والمائتان من الحادي والثمانون والمائتان',
  'جزء الثاني والثمانون والمائتان من الثاني والثمانون والمائتان',
  'Part two-hundred-eighty-first of two-hundred-eighty-first',
  'Part two-hundred-eighty-second of two-hundred-eighty-second'];
for (const suf of suf159) {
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
ok(pySrc.includes('Part CCLXXXI')
  && pySrc.includes('الجزء الحادي والثمانون والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R159');
const storage: any = await import('../services/storageService');
for (const m of [...["دموية", "مفصلية", "عصارية", "رباطية", "وترية", "لفافية", "ليفية", "خلوية", "نسيجية", "وعائية", "حويصلية", "شعيرية", "هدبية", "زغابية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["دموية", "مفصلية", "عصارية", "رباطية", "وترية", "لفافية", "ليفية", "خلوية", "نسيجية", "وعائية", "حويصلية", "شعيرية", "هدبية", "زغابية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["دموي", "مفصلي", "عصاري", "رباطي", "وتري", "لفافي", "ليفي", "خلوي", "نسيجي", "وعائي", "حويصلي", "شعيري", "هدبي", "زغابي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["دموي", "مفصلي", "عصاري", "رباطي", "وتري", "لفافي", "ليفي", "خلوي", "نسيجي", "وعائي", "حويصلي", "شعيري", "هدبي", "زغابي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["فخور", "فخورة"], ["متعالي", "متعالية"], ["لجوج", "لجوجة"], ["خصيم", "خصيمة"], ["بطر", "بطرة"], ["أشر", "أشرة"], ["مزهو", "مزهوة"], ["تياه", "تياهة"], ["مفتخر", "مفتخرة"], ["متطاول", "متطاولة"], ["مستعلي", "مستعلية"], ["متفيهق", "متفيهقة"], ["متشدق", "متشدقة"], ["متقعر", "متقعرة"], ["متحذلق", "متحذلقة"], ["متفلسف", "متفلسفة"], ["متعالم", "متعالمة"], ["مدعي", "مدعية"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["بناء", "بنّاءة"], ["قزاز", "قزازة"], ["ترزي", "ترزية"], ["إسكافي", "إسكافية"], ["سروجي", "سروجية"], ["نحاس", "نحاسة"], ["خفير", "خفيرة"], ["ناطور", "ناطورة"], ["راعي", "راعية"], ["حطاب", "حطابة"], ["فحام", "فحامة"], ["جمال", "جمالة"], ["سقاء", "سقاءة"], ["حمال", "حمالة"], ["عتال", "عتالة"], ["شيال", "شيالة"], ["كناس", "كناسة"], ["زبال", "زبالة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round159Grain20261221: ${n} checks passed`);
