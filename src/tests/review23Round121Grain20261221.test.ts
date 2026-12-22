import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R121 Grain/Zoom/sync/OTA/storage — NEW beyond R119+R120
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, (Part-2) terminal 20:20):
 * (1) What we … earlier/this+last week/last night/day-before,
 *     during today's lesson/together during/in the morning;
 *     اللي …ناها, في المدرسة/البيت/أونلاين/الأسبوع اللي فات/
 *     أول امبارح/الدرس اللي فات/الحصة اللي جاية tails.
 * (2) <sound> homework next-week/due+by-tomorrow/before-next/
 *     after-school/evening/weekday, homework-assignment,
 *     noun-first practice-wham labels.
 * (3) منتظم/متعاون/موهوب (ممتاز), صبور/ذكي (جيد),
 *     incredibly/truly/… un… (+ mildly unmotivated support).
 * (4) two homework tails (كله معاه), بتاع امبارح, واجب امبارح
 *     +tail, تمارين الواجب + negations بتاعه/واجب امبارح.
 * (5) four/five-word venues, بتاعت/باسوورد/سرّ, trailing بتاعة,
 *     bare venue+colon/space leaked Grain+Zoom (+Python).
 * (6) segment/turn List/Items/Array/Object/Value/Info/Details/
 *     Json/Entries/Chunks/Parts/Blocks/Records, segmentsData,
 *     segment1Text/Text1 survived; segmentListCount kept.
 * (7) same venues label glued to token (bare-venue glued is
 *     ambiguous with the venue word itself, colon/space only).
 * (8) catbox/pixeldrain/gofile/mediafire/pcloud/filen/icedrive/
 *     koofr/opendrive/idrive/backblaze/wasabi/dropboxusercontent/
 *     mega.co.nz bare links unharvestable (youtube/social
 *     bare-path and cloudflarestream/mediadelivery/invideo
 *     intentionally excluded).
 * (9) OTA '<noun> size is'/'<noun> is', size-of file/app/version
 *     (no article), installed/disk size, حجم/حجم الإصدار/الباقة.
 * (10) Zoom دقيقة واحدة/دقيقه, <unit> دقائق, سبعين/ثمانين/تسعين,
 *     ربع/نص ساعة, spaced و <digit> fell back to 17:00
 *     (20:20 neighbour kept).
 * (11) mirror bare Part_2/Part:2/Part.2/Part/2/Part#2,
 *     Part (2)/Part [2]/{Part 2} polluted runner group + Python;
 *     {Part-2}/جزء-2/(Part-2) terminal at 20:20, standardized only.
 * (12) quota اتملت/مليانة/انتهت/نفدت, two-word object,
 *     verb-first انتهت/نفدت/اتملت مساحة.
 * (13) tombstone hidden/concealed/buried/destroyed/deleted/
 *     binned-wanted and extinct/defunct/obsolete/disabled/
 *     deactivated-wanted, معطل مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round121Grain20261221.test.ts */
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
for (const l of ['What we learned together earlier',
  'What we learned together this week',
  'What we learned together last week',
  "What we learned during today's lesson",
  'What we learned together during the lesson',
  'What we learned together in the morning',
  'What we learned together last night',
  'What we studied together the day before yesterday',
  'اللي درسناه سوا في المدرسة',
  'اللي درسناه مع بعض أونلاين',
  'اللي درسناها مع بعض النهاردة',
  'اللي درسناه مع بعض الأسبوع اللي فات',
  'اللي درسناه مع بعض أول امبارح',
  'اللي درسناه مع بعض في الدرس اللي فات',
  'اللي درسناه مع بعض في البيت',
  'اللي درسناه النهاردة في المدرسة سوا',
  'اللي أخدناه مع بعض الحصة اللي جاية']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework for next week: ذاكر الدرس',
  'Wham homework due tomorrow: ذاكر الدرس',
  'Wham homework by tomorrow: ذاكر الدرس',
  'Wham homework before next lesson: ذاكر الدرس',
  'Wham homework after school: ذاكر الدرس',
  'Wham homework this evening: ذاكر الدرس',
  'Wham homework tomorrow evening: ذاكر الدرس',
  'Wham homework for Monday: ذاكر الدرس',
  'Homework wham this week: ذاكر الدرس',
  'Wham homework assignment tonight: ذاكر الدرس',
  'Practice wham tonight: ذاكر الدرس',
  'Wham homework for the next lesson: ذاكر الدرس',
  'Wham task for next week: ذاكر الدرس',
  'Wham homework in the evening: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['منتظم', 'ممتاز'],
  ['منتظمة', 'ممتاز'],
  ['متعاون', 'ممتاز'],
  ['متعاونة', 'ممتاز'],
  ['موهوب', 'ممتاز'],
  ['موهوبة', 'ممتاز'],
  ['صبور', 'جيد'],
  ['صبورة', 'جيد'],
  ['ذكي', 'جيد'],
  ['ذكية', 'جيد'],
  ['incredibly unbowed', 'ممتاز'],
  ['truly unbowed', 'ممتاز'],
  ['genuinely unbowed', 'ممتاز'],
  ['remarkably unbowed', 'ممتاز'],
  ['fairly unbowed', 'ممتاز'],
  ['rather unbowed', 'ممتاز'],
  ['somewhat unbowed', 'ممتاز'],
  ['mildly unmotivated', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['خلص الواجب كله معاه', 'عمل الواجب بتاع امبارح',
  'جاب واجب امبارح معاه', 'عمل تمارين الواجب',
  'عمل الواجب كله بتاعه', 'جاب الواجب معاه كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب كله معاه', 'لم يعمل الواجب بتاعه',
  'ما جابش واجب امبارح', 'ما عملش واجبه بتاعه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الأونلاين',
  'كلمة سر بتاعة مكتب البريد الرئيسي الكبير الأونلاين',
  'باسورد بتاع مكتب البريد الرئيسي الكبير الأونلاين',
  'كلمة مرور بتاعة مكتب البريد الرئيسي الكبير الأونلاين',
  'كلمة السر بتاعت الحلاق الأونلاين',
  'باسوورد الحلاق الأونلاين',
  'كلمة سرّ الحلاق الأونلاين',
  'كلمة سر الحلاق الأونلاين بتاعة',
  'كلمة سر مكتب البريد الرئيسي الكبير الجديد الأونلاين'];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  // (7) glued: no colon/space between label and token.
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
// Bare venue (no الأونلاين): colon/space token only.
ok(!grain.redactGrainSecrets('كلمة سر الحلاق: ' + SECRET).includes(SECRET), 'grain bare venue redact');
ok(!zoom.redactZoomSecrets('كلمة سر الحلاق: ' + SECRET).includes(SECRET), 'zoom bare venue redact');
ok(!grain.redactGrainSecrets('كلمة سر الحلاق ' + SECRET).includes(SECRET), 'grain bare venue space redact');
eq(grain.normalizeGrainPersonalTokenInput('كلمة سر الحلاق: abc123'), 'abc123', 'grain bare venue token');
eq(zoom.normalizeZoomCredentialInput('كلمة سر الحلاق abc123'), 'abc123', 'zoom bare venue space token');
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر (?:ال)?[^\\s:]+ (?:الأونلاين|أونلاين)')
  && pySrc.includes('كلمة مرور|باسورد|كلمة السر بتاعة')
  && pySrc.includes('كلمة سرّ|باسوورد|كلمة السر بتاعت')
  && pySrc.includes('{1,5}')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R121');
const keys = ['segmentList', 'turnList', 'segmentItems', 'turnItems',
  'segmentArray', 'segmentObject', 'segmentValue', 'segmentInfo',
  'segmentDetails', 'segmentJson', 'segmentsData', 'turnsData',
  'segment1Text', 'segmentText1', 'segmentEntries', 'turnEntries',
  'segmentChunks', 'turnChunks', 'segmentParts', 'segmentBlocks',
  'segmentRecords'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentListCount: 7, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.segmentListCount, 4, 'privacy segmentListCount kept');
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://catbox.moe/abc',
  'https://files.catbox.moe/abc',
  'https://pixeldrain.com/abc',
  'https://gofile.io/abc',
  'https://mediafire.com/abc',
  'https://pcloud.com/abc',
  'https://filen.io/abc',
  'https://icedrive.net/abc',
  'https://koofr.net/abc',
  'https://opendrive.com/abc',
  'https://idrive.com/abc',
  'https://backblaze.com/abc',
  'https://wasabi.com/abc',
  'https://dl.dropboxusercontent.com/abc',
  'https://mega.co.nz/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://catbox.moe/', 'https://pixeldrain.com/',
  'https://gofile.io/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
for (const u of ['https://youtube.com/abc', 'https://facebook.com/abc',
  'https://instagram.com/abc', 'https://tiktok.com/abc',
  'https://cloudflarestream.com/abc', 'https://mediadelivery.net/abc',
  'https://invideo.io/abc', 'https://x.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link bare-path stays excluded ${u}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['File size is 5 MB',
  'Download is 5 MB',
  'Update is 5 MB',
  'App is 5 MB',
  'Size of file: 5 MB',
  'Size of app: 5 MB',
  'Size of version: 5 MB',
  'Version is 5 MB',
  'Package is 5 MB',
  'Installed size: 5 MB',
  'Size on disk: 5 MB',
  'Disk size: 5 MB',
  'حجم: 5 MB',
  'حجم الإصدار: 5 MB',
  'حجم الباقة: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة ودقيقة واحدة مساء'), '20:01', 'ودقيقة واحدة');
eq(zstd.normalize24HourTime('الثامنة إلا دقيقة واحدة مساء'), '19:59', 'إلا دقيقة واحدة');
eq(zstd.normalize24HourTime('الثامنة ودقيقه مساء'), '20:01', 'ودقيقه');
eq(zstd.normalize24HourTime('الثامنة إلا دقيقه مساء'), '19:59', 'إلا دقيقه');
eq(zstd.normalize24HourTime('الثامنة وثلاث دقائق مساء'), '20:03', 'وثلاث دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاث دقائق مساء'), '19:57', 'إلا ثلاث دقائق');
eq(zstd.normalize24HourTime('الثامنة وسبعين دقيقة مساء'), '21:10', 'وسبعين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا سبعين دقيقة مساء'), '18:50', 'إلا سبعين دقيقة');
eq(zstd.normalize24HourTime('الثامنة وسبعون دقيقة مساء'), '21:10', 'وسبعون دقيقة');
eq(zstd.normalize24HourTime('الثامنة وربع ساعة مساء'), '20:15', 'وربع ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ربع ساعة مساء'), '19:45', 'إلا ربع ساعة');
eq(zstd.normalize24HourTime('الثامنة ونص ساعة مساء'), '20:30', 'ونص ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا نص ساعة مساء'), '19:30', 'إلا نص ساعة');
eq(zstd.normalize24HourTime('الثامنة و 1 دقيقة مساء'), '20:01', 'و 1 دقيقة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part_2', 'Teil_2', 'Part:2', 'Part.2', 'Part/2',
  'Part#2', 'Part (2)', 'Part [2]', 'Teil (2)', '{Part 2}']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part-2)',
  'Friday - 20:20 - Gruppe A {Part-2}',
  'Friday - 20:20 - Gruppe A جزء-2',
  'Friday - 20:20 - Gruppe A الجزء-2',
  'Gruppe A Part-2']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('(?:Part|Teil)\\s*[➿➰]+')
  && pySrc.includes('➔+')
  && pySrc.includes('➜➤➢➣➥')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]')
  && pySrc.includes('Part#2')
  && pySrc.includes('جزء-2 terminal'), 'py mirror suffix pin R121');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة الحقيبة اتملت',
  'مساحة الحقيبة مليانة',
  'مساحة الحقيبة انتهت',
  'مساحة الحقيبة نفدت',
  'مساحة الحقيبة الكبيرة امتلأت',
  'انتهت مساحة الحقيبة',
  'نفدت مساحة الحقيبة',
  'اتملت مساحة الحقيبة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['hidden-wanted', 'concealed-wanted', 'buried-wanted',
  'destroyed-wanted', 'deleted-wanted', 'binned-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['extinct-wanted', 'defunct-wanted', 'obsolete-wanted',
  'disabled-wanted', 'deactivated-wanted',
  'معطل مطلوب', 'معطل مطلوبة', 'معطلة مطلوبة', 'معطلة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round121Grain20261221: ${n} checks passed`);
