import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R164 Grain/Zoom/sync/OTA/storage — NEW beyond R163
 * (probe-first; already-working kin swapped fresh within family —
 * homepage/drive/youtube/social/cloudflarestream/mediadelivery/
 * invideo/x/mega/dropbox bare-path not loosened, mirror
 * standardized only, [جزء+2] terminal; Latin-venue glued +
 * ثمانين/وتلاتين ساعة ambiguous partials, و>=100 دقيقة
 * downstream partial (أعشارا واحد وثلاثين ساعة = 186 fixed by
 * hour-shift, و186 دقيقة itself still partial), مساحة متبقية
 * alone not quota — not recounted):
 * (1) What we … each/every helleboreleaf..gaillardialeaf kin.
 * (2) <sound> homework -ist kin (tannaist..kermadecist).
 * (3) موهبة/حدس/حرفية..إحساس kin (جيد).
 * (4) hwDone وهو بيمسح الكومودينو..وهو بينضف النيش fresh
 *     tails + negations.
 * (5) 86-word venues (sweep {0,84}), bare 86-word venue,
 *     الدخول ساوناإيّاك/ساوناإيّاه..منتزهإيّاه الحلاق
 *     shadda particle login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingest+(er x28) kin survived via the
 *     *Count exemption; capital Count kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) fresh stems filecaptain..transfersailor on fresh TLDs
 *     .port/.sherry/.madeira/.marsala bare links
 *     unharvestable (homepage/drive/youtube/social +
 *     cloudflarestream/mediadelivery/invideo/x/mega/dropbox
 *     excluded).
 * (9) OTA Boardingcaptain/Boardingconductor/Boardinginspector
 *     kin requires space.
 * (10) Zoom أعشارا واحد وثلاثين ساعة (=186, و/إلا/bare via
 *     hour-shift); و>=100 دقيقة downstream partial stays.
 * (11) mirror Part/Teil CCCXXXI–CCCXL, Part CCCXXXI of
 *     CCCXXXI, Teil CCCXXXI von CCCXXXI, الجزء الحادي
 *     والثلاثون والثلاثمائة..الأربعون والثلاثمائة, Part
 *     three-hundred-thirty-first..fortieth, Teil
 *     dreihunderteinunddreißigster..dreihundertvierzigster,
 *     جزء واحد وتلاتين وتلتمية..أربعين وتلتمية polluted
 *     runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية دائرية..مخروطية +
 *     تخزين/قرص متبقي دائري..مخروطي kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone مكفهر/عابس/مقطب..متبدل مطلوب(ة) and
 *     ألومنيومجي/فيبرجي/بلاستيكجي..مفاتيحجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round164Grain20261221.test.ts */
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
for (const w of ["helleboreleaf", "ligularialeaf", "rodgersialeaf", "darmeraleaf", "mukdenialeaf", "kirengeshomaleaf", "anemoneleaf", "cimicifugaleaf", "thalictrumleaf", "astrantialeaf", "eryngiumleaf", "echinopsleaf", "perovskialeaf", "nepetaleaf", "salvialeaf", "monardaleaf", "rudbeckialeaf", "heliopsisleaf", "coreopsisleaf", "gaillardialeaf"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["tannaist", "erromangoist", "futunaist", "wallisist", "samoaist", "fijiist", "tuvaluist", "nauruist", "palauist", "marshallist", "micronesiaist", "solomonist", "vanuatuist", "tahitiist", "marquesasist", "cookist", "niueist", "tokelauist", "chathamist", "kermadecist"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["موهبة", "حدس", "حرفية", "خبرة", "دراية", "معرفة", "ثقافة", "اطلاع", "إلمام", "استيعاب", "إدراك", "اقتدار", "جدارة", "كفاءة", "أهلية", "استحقاق", "فخامة", "أناقة", "شعور", "إحساس"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو بيمسح الكومودينو", "وهو بيمسح الشوفونيرة", "وهو بيكنس الكنبة", "وهو بيكنس السفرة", "وهو بيكنس النيش", "وهو بيكنس البوفيه", "وهو بيكنس التسريحة", "وهو بيكنس الكومودينو", "وهو بيكنس الشوفونيرة", "وهو بيكنس الجزامة", "وهو بيرتب الكنبة", "وهو بيرتب السفرة", "وهو بيرتب النيش", "وهو بيرتب البوفيه", "وهو بيرتب التسريحة", "وهو بيرتب الكومودينو", "وهو بيرتب الشوفونيرة", "وهو بينضف الكنبة", "وهو بينضف السفرة", "وهو بينضف النيش"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venueBases = ["ساونا", "كوافير", "تزيين", "تجميل", "مساج", "حضانة", "جامعة", "معهد", "أكاديمية", "مركز", "منتزه"];
const venues = [venueWords('كلمة سر', 86),
  venueWords('باسورد', 86),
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
ok(pySrc.includes('{0,84}')
  && pySrc.includes('ساوناإيّاك|')
  && pySrc.includes('منتزهإيّاه|')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R164');
const seg164 = 'Countingest' + 'er'.repeat(28);
const keys = ['segmentRe', 'segmentDis', 'segment', 'segmentMis', 'segmentOver', 'segmentUnder', 'segmentHead', 'segmentWord', 'segmentA', 'segmentX', 'turnWord']
  .map((p: string) => p + seg164 + 'Count')
  .concat(['segment' + seg164 + 'sCount', 'segment' + seg164 + 'lyCount',
    'segmentCounterest' + 'er'.repeat(28) + 'Count']);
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
for (const stem of ["filecaptain", "sendcaptain", "dropcaptain", "sharecaptain", "uploadcaptain", "storecaptain", "transfercaptain", "filesailor", "sendsailor", "dropsailor", "sharesailor", "uploadsailor", "storesailor", "transfersailor"]) {
  for (const tld of ['port', 'sherry', 'madeira', 'marsala']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['filecaptain', 'port'], ['sendcaptain', 'sherry'],
  ['dropcaptain', 'madeira']]) {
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
for (const s of ["Boardingcaptain", "Boardingcaptains", "Boardingconductor", "Boardingconductors", "Boardinginspector", "Boardinginspectors"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة أعشارا واحد وثلاثين ساعة مساء'), '23:06', 'أعشارا واحد وثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا واحد وثلاثين ساعة مساء'), '16:54', 'إلا أعشارا واحد وثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أعشارا واحد وثلاثين ساعة مساء'), '23:06', 'و أعشارا واحد وثلاثين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا ثلاثين ساعة مساء'), '23:00', 'أعشارا ثلاثين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة أعشارا تسعة وعشرين ساعة مساء'), '22:54', 'أعشارا تسعة وعشرين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
const roman164 = ["CCCXXXI", "CCCXXXII", "CCCXXXIII", "CCCXXXIV", "CCCXXXV", "CCCXXXVI", "CCCXXXVII", "CCCXXXVIII", "CCCXXXIX", "CCCXL"];
const arab164 = ["الحادي والثلاثون", "الثاني والثلاثون", "الثالث والثلاثون", "الرابع والثلاثون", "الخامس والثلاثون", "السادس والثلاثون", "السابع والثلاثون", "الثامن والثلاثون", "التاسع والثلاثون", "الأربعون"];
const eng164 = ["thirty-first", "thirty-second", "thirty-third", "thirty-fourth", "thirty-fifth", "thirty-sixth", "thirty-seventh", "thirty-eighth", "thirty-ninth", "fortieth"];
const ger164 = ["einunddreißigster", "zweiunddreißigster", "dreiunddreißigster", "vierunddreißigster", "fünfunddreißigster", "sechsunddreißigster", "siebenunddreißigster", "achtunddreißigster", "neununddreißigster", "vierzigster"];
const egy164 = ["واحد وتلاتين", "اتنين وتلاتين", "تلاتة وتلاتين", "أربعة وتلاتين", "خمسة وتلاتين", "ستة وتلاتين", "سبعة وتلاتين", "تمانية وتلاتين", "تسعة وتلاتين", "أربعين"];
const suf164 = [
  ...roman164.flatMap((r: string) => ['Part ' + r, 'Teil ' + r]),
  'Part CCCXXXI of CCCXXXI', 'Teil CCCXXXI von CCCXXXI',
  ...arab164.map((a: string) => 'الجزء ' + a + ' والثلاثمائة'),
  ...eng164.map((e: string) => 'Part three-hundred-' + e),
  ...ger164.map((g: string) => 'Teil dreihundert' + g),
  ...egy164.map((e: string) => 'جزء ' + e + ' وتلتمية'),
  'جزء الحادي والثلاثون والثلاثمائة من الحادي والثلاثون والثلاثمائة',
  'جزء الثاني والثلاثون والثلاثمائة من الثاني والثلاثون والثلاثمائة',
  'Part three-hundred-thirty-first of three-hundred-thirty-first',
  'Part three-hundred-thirty-second of three-hundred-thirty-second'];
for (const suf of suf164) {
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
ok(pySrc.includes('Part CCCXXXI')
  && pySrc.includes('الجزء الحادي والثلاثون والثلاثمائة')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R164');
const storage: any = await import('../services/storageService');
for (const m of [...["دائرية", "بيضاوية", "مربعة", "مستطيلة", "مثلثة", "خماسية", "سداسية", "سباعية", "ثمانية", "تساعية", "عشارية", "حلزونية", "لولبية", "مخروطية"].map((a: string) => 'مساحة متبقية ' + a),
  ...["دائرية", "بيضاوية", "مربعة", "مستطيلة", "مثلثة", "خماسية", "سداسية", "سباعية", "ثمانية", "تساعية", "عشارية", "حلزونية", "لولبية", "مخروطية"].map((a: string) => 'ذاكرة متبقية ' + a),
  ...["دائري", "بيضاوي", "مربع", "مستطيل", "مثلث", "خماسي", "سداسي", "سباعي", "ثماني", "تساعي", "عشاري", "حلزوني", "لولبي", "مخروطي"].map((a: string) => 'تخزين متبقي ' + a),
  ...["دائري", "بيضاوي", "مربع", "مستطيل", "مثلث", "خماسي", "سداسي", "سباعي", "ثماني", "تساعي", "عشاري", "حلزوني", "لولبي", "مخروطي"].map((a: string) => 'قرص متبقي ' + a)]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["مكفهر", "مكفهرة"], ["عابس", "عابسة"], ["مقطب", "مقطبة"], ["متبرم", "متبرمة"], ["متأفف", "متأففة"], ["متضجر", "متضجرة"], ["متململ", "متململة"], ["متذمر", "متذمرة"], ["شاكي", "شاكية"], ["متشكي", "متشكية"], ["مذلول", "مذلولة"], ["خفيف", "خفيفة"], ["سريع", "سريعة"], ["نعسان", "نعسانة"], ["وسنان", "وسنانة"], ["مشغول", "مشغولة"], ["متغير", "متغيرة"], ["متبدل", "متبدلة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["ألومنيومجي", "ألومنيومجية"], ["فيبرجي", "فيبرجية"], ["بلاستيكجي", "بلاستيكجية"], ["مطاطجي", "مطاطجية"], ["إسفنججي", "إسفنججية"], ["قماشجي", "قماشجية"], ["جلدجي", "جلدجية"], ["خشبجي", "خشبجية"], ["حديدجي", "حديدجية"], ["نحاسجي", "نحاسجية"], ["صاججي", "صاججية"], ["سلكجي", "سلكجية"], ["مساميرجي", "مساميرجية"], ["براغيجي", "براغيجية"], ["مفصلاتجي", "مفصلاتجية"], ["مقابضجي", "مقابضجية"], ["أقفالجي", "أقفالجية"], ["مفاتيحجي", "مفاتيحجية"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round164Grain20261221: ${n} checks passed`);
