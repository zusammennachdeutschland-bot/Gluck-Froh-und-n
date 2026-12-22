import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R151 Grain/Zoom/sync/OTA/storage — NEW beyond R149+R150
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * و>=100 دقيقة downstream partial (أعشارا 18 ساعة = 108 fixed
 * by hour-shift, و108 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every chickweedleaf..stevialeaf kin.
 * (2) <sound> homework -ist kin (koreanist..amharist).
 * (3) انقياد/استسلام/خضوع/إذعان..رجاء kin (جيد).
 * (4) hwDone وهو بيسد الشباك..وهو بيطفي الفرن fresh tails
 *     + negations.
 * (5) 60-word venues (sweep {0,58}), bare 60-word venue,
 *     الدخول حولإيّاها/حولإيّاي/حولإيّانا..قبلإيّانا الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x15) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) same stems .cafe/.bar/.pub/.beer bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo excluded).
 * (9) OTA Librarian/Archivist/Curator/Conservator/Ombudsman
 *     kin requires space.
 * (10) Zoom أعشارا ثمانية عشر/ثمان عشرة ساعة (=108, و/إلا/bare
 *     via hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCI–CCX, Part CCI of CCI,
 *     Teil CCI von CCI, الجزء الحادي والمائتان..
 *     العاشر والمائتان, Part two-hundred-first..tenth,
 *     Teil zweihunderterster..zweihundertzehnter,
 *     جزء واحد وميتين..عشرة وميتين polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية مشققة..مائعة +
 *     تخزين/قرص متبقي مشقق..مائع kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone سباب/شتام/طعان/هماز..قاسي مطلوب(ة) and
 *     فقيه/مفسر/محدث/قارئ..سلطان مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round151Grain20261221.test.ts */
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
for (const w of ["chickweedleaf", "dandelionleaf", "burdockleaf", "plantainleaf", "comfreyleaf", "mulleinleaf", "calendulaleaf", "echinacealeaf", "valerianleaf", "skullcapleaf", "motherwortleaf", "feverfewleaf", "goldensealleaf", "astragalusleaf", "licoriceleaf", "marshmallowleaf", "slipperyelmleaf", "catnipleaf", "lemonverbenaleaf", "stevialeaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["koreanist", "vietnamist", "thaiist", "burmeseist", "khmerist", "laoist", "tibetist", "nepaliist", "bengalist", "tamilist", "teluguist", "kannadaist", "malayalamist", "marathist", "gujaratist", "punjabiist", "pashtoist", "kurdist", "berberist", "amharist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["انقياد", "استسلام", "خضوع", "إذعان", "طاعة", "امتثال", "انصياع", "تفويض", "اعتماد", "استعانة", "استغاثة", "ابتهال", "تضرع", "مناجاة", "خشوع", "انكسار", "تذلل", "افتقار", "احتياج", "رجاء"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيسد الشباك", "وهو بيرفع الستارة", "وهو بينضف المراية", "وهو بينفض السجادة", "وهو بيكنس الأرضية", "وهو بيلمع الحوض", "وهو بيصلح الترابيزة", "وهو بيفك الرف", "وهو بيدهن الباب", "وهو بيربط الجزمة", "وهو بيرقع القميص", "وهو بيغسل البنطلون", "وهو بيعلق الجاكيت", "وهو بينضف الدولاب", "وهو بيرتب التلاجة", "وهو بيمسح البوتاجاز", "وهو بيصلح السخان", "وهو بيطفي المروحة", "وهو بيشغل التكييف", "وهو بيطفي الفرن"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["حول", "تجاه", "نحو", "جانب", "قرب", "أمام", "وراء", "خلف", "يمين", "شمال", "فوق", "تحت", "مكان", "عند", "مع", "في", "من", "عن", "علي", "إلي", "دون", "قبل"];
const venues = [venueWords('كلمة سر', 60),
  venueWords('باسورد', 60),
  ...venueBases.flatMap((b: string) => ["إيّاها", "إيّاي", "إيّانا"].map((p: string) => `الدخول ${b}${p} الحلاق الأونلاين`))];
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
ok(pySrc.includes('{0,58}')
  && pySrc.includes('حولإيّاها')
  && pySrc.includes('قبلإيّاي')
  && pySrc.includes('حولإيّانا')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R151');
const seg151 = 'Countingest' + 'er'.repeat(15);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg151 + 'Count')
  .concat(['segment' + seg151 + 'sCount', 'segment' + seg151 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(15) + 'Count']);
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
  for (const tld of ['cafe', 'bar', 'pub', 'beer']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'cafe'], ['vidmoly', 'bar'],
  ['up4ever', 'beer']]) {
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
for (const s of ["Librarian", "Librarians", "Archivist", "Archivists", "Curator", "Curators", "Conservator", "Conservators", "Ombudsman", "Ombudsmen", "Ombudswoman", "Ombudswomen", "Ombudsperson", "Ombudspersons"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
for (const num of ['ثمانية عشر', 'ثمان عشرة', 'ثمان عشر', 'ثمانية عشرة']) {
  eq(zstd.normalize24HourTime(`الثامنة أعشارا ${num} ساعة مساء`), '21:48', `أعشارا ${num} ساعة`);
}
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ثمان عشرة ساعة مساء'), '18:12', 'إلا أعشارا ثمان عشرة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا ثمانية عشر ساعة مساء'), '21:48', 'و أعشارا ثمانية عشر ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا سبعة عشر ساعة مساء'), '21:42', 'أعشارا سبعة عشر ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part CCI", "Teil CCI", "Part CCII", "Teil CCII", "Part CCIII", "Teil CCIII", "Part CCIV", "Teil CCIV", "Part CCV", "Teil CCV", "Part CCVI", "Teil CCVI", "Part CCVII", "Teil CCVII", "Part CCVIII", "Teil CCVIII", "Part CCIX", "Teil CCIX", "Part CCX", "Teil CCX", "Part CCI of CCI", "Teil CCI von CCI", "الجزء الحادي والمائتان", "الجزء الثاني والمائتان", "الجزء الثالث والمائتان", "الجزء الرابع والمائتان", "الجزء الخامس والمائتان", "الجزء السادس والمائتان", "الجزء السابع والمائتان", "الجزء الثامن والمائتان", "الجزء التاسع والمائتان", "الجزء العاشر والمائتان", "Part two-hundred-first", "Part two-hundred-second", "Part two-hundred-third", "Part two-hundred-fourth", "Part two-hundred-fifth", "Part two-hundred-sixth", "Part two-hundred-seventh", "Part two-hundred-eighth", "Part two-hundred-ninth", "Part two-hundred-tenth", "Teil zweihunderterster", "Teil zweihundertzweiter", "Teil zweihundertdritter", "Teil zweihundertvierter", "Teil zweihundertfünfter", "Teil zweihundertsechster", "Teil zweihundertsiebter", "Teil zweihundertachter", "Teil zweihundertneunter", "Teil zweihundertzehnter", "جزء واحد وميتين", "جزء اتنين وميتين", "جزء تلاتة وميتين", "جزء أربعة وميتين", "جزء خمسة وميتين", "جزء ستة وميتين", "جزء سبعة وميتين", "جزء تمانية وميتين", "جزء تسعة وميتين", "جزء عشرة وميتين", "جزء الحادي والمائتان من الحادي والمائتان", "جزء الثاني والمائتان من الثاني والمائتان", "Part two-hundred-first of two-hundred-first", "Part two-hundred-second of two-hundred-second"]) {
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
ok(pySrc.includes('Part CCI')
  && pySrc.includes('الجزء الحادي والمائتان')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R151');
const storage: any = await import('../services/storageService');
for (const m of [...["مشققة", "متقشرة", "متناثرة", "متبعثرة", "مندثرة", "منطفئة", "منطوية", "متقوقعة", "متيبسة", "متجبرة", "متسامية", "ذائبة", "سائلة", "مائعة"].map((a: string) => 'مساحة متبقية ' + a),
  ...["مشققة", "متقشرة", "متناثرة", "متبعثرة", "مندثرة", "منطفئة", "منطوية", "متقوقعة", "متيبسة", "متجبرة", "متسامية", "ذائبة", "سائلة", "مائعة"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["مشقق", "متقشر", "متناثر", "متبعثر", "مندثر", "منطفئ", "منطوي", "متقوقع", "متيبس", "متجبر", "متسامي", "ذائب", "سائل", "مائع"].map((a: string) => 'تخزين متبقي ' + a),
  ...["مشقق", "متقشر", "متناثر", "متبعثر", "مندثر", "منطفئ", "منطوي", "متقوقع", "متيبس", "متجبر", "متسامي", "ذائب", "سائل", "مائع"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["سباب", "سبابة"], ["شتام", "شتامة"], ["طعان", "طعانة"], ["هماز", "همازة"], ["لماز", "لمازة"], ["نمام", "نمامة"], ["واشي", "واشية"], ["مغتاب", "مغتابة"], ["بهات", "بهاتة"], ["أفاك", "أفاكة"], ["دجال", "دجالة"], ["ماكر", "ماكرة"], ["مستكبر", "مستكبرة"], ["متعنت", "متعنتة"], ["صلف", "صلفة"], ["غليظ", "غليظة"], ["جافي", "جافية"], ["قاسي", "قاسية"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["فقيه", "فقيهة"], ["مفسر", "مفسرة"], ["محدث", "محدثة"], ["قارئ", "قارئة"], ["مقرئ", "مقرئة"], ["واعظ", "واعظة"], ["خطيب", "خطيبة"], ["إمام", "إمامة"], ["مؤذن", "مؤذنة"], ["مصلح", "مصلحة"], ["مجدد", "مجددة"], ["مجتهد", "مجتهدة"], ["مفتي", "مفتية"], ["قاضي", "قاضية"], ["حاكم", "حاكمة"], ["والي", "والية"], ["أمير", "أميرة"], ["سلطان", "سلطانة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round151Grain20261221: ${n} checks passed`);
