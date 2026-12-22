import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R119 Grain/Zoom/sync/OTA/storage — NEW beyond R118
 * (R118 generic frames probed beyond: composer/sound/
 * homework-verb/password-venue/Segment-Turn/OTA-sizeof/
 * quota/mirror-glyph; Part➿×23 itself PASSES generic, swapped
 * to dash/➔ kin; نشيط/مجتهد already جيد, خجول في تطور, الجزء
 * suffix terminal, social bare-path not loosened):
 * (1) What we … this morning/evening, during class, today's
 *     lesson, have+verb, together in class; اللي … النهاردة
 *     مع بعض/سوا/إللي/في حصة النهاردة/مع بعض في الحصة.
 * (2) <sound> homework/task/assignment/exercises at home,
 *     tasks/assignments/practice for home, hyphen, homework-first.
 * (3) كبرى/عظمى, elative+جدا/أوي/خالص, extremely/really/very/
 *     totally/completely un…, مهذب/مطيع, عنيد levels vanished.
 * (4) الواجب كله/بتاعه/معاه, واجب امبارح, قام بعمل, سلّم +
 *     ما…ش خالص/معاه, ما/لم+verb, نسي+verb negations.
 * (5) two-word venues (مكتب البريد/قاعة المحاضرات/المدرسة
 *     الخاصة/صالون الحلاقة/مركز الشباب) + كلمة مرور/باسورد/
 *     كلمة السر بتاعة leaked Grain+Zoom (+Python).
 * (6) speakerSegments/audioSegments/aiSegment/aiTurn/
 *     ioSegment/speaker1Segment/segmentContent/
 *     speakerSegmentText survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) s3.amazonaws/storage.googleapis/blob.core.windows/
 *     vimeocdn/edgecast/backblazeb2/wasabisys/storjshare/
 *     filestackapi/ucarecdn bare links unharvestable
 *     (youtube/social bare-path and cloudflarestream/
 *     mediadelivery/invideo intentionally excluded).
 * (9) OTA this/two-adjective/app/bare-build/bare-software/
 *     build-file/build-size/download-size-of null.
 * (10) Zoom tatweel units (أربــعة/خمــسة) + إلا عشرين/
 *     ثلاثين/أربعين/خمسين دقيقة fell back to 17:00
 *     (إلا عشرون دقيقة=19:40 neighbour).
 * (11) mirror Part➿×23 passes; Part➿×23-2 / Part➔×23 /
 *     Teil➔×23 polluted runner group + Python; '(Part-2)'
 *     terminal, standardized only.
 * (12) quota امتلأ/امتلات/خلصت, بالكامل, سعة, تمامًا,
 *     مساحة-first order.
 * (13) tombstone clear/glassy/crystal/see-through-wanted,
 *     صاف/رقراق/شفاف/نقي/بلوري مطلوب(ة) and departed/gone/
 *     left/exited-wanted, مغادر/منصرف/منسحب مطلوب(ة)
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round119Grain20261221.test.ts */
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
for (const l of ['What we learned together this morning',
  'What we did in class this morning',
  'What we covered during class today',
  "What we learned in today's lesson",
  'What we did together in class',
  'What we studied together this evening',
  'What we have learned together today',
  'What we practised together today',
  'اللي درسناه النهاردة مع بعض',
  'اللي أخدناه سوا النهاردة',
  'اللي درسناه في حصة النهاردة',
  'إللي درسناه مع بعض النهاردة',
  'اللي عملناه مع بعض في الحصة',
  'اللي راجعناه مع بعض امبارح',
  'اللي ذاكرناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework at home: ذاكر الدرس',
  'Wham task at home: ذاكر الدرس',
  'Wham assignment at home: ذاكر الدرس',
  'Wham exercises at home: ذاكر الدرس',
  'Wham tasks for home: ذاكر الدرس',
  'Wham assignments for home: ذاكر الدرس',
  'Wham practice for home: ذاكر الدرس',
  'Wham-exercise for home: ذاكر الدرس',
  'Homework wham for home: ذاكر الدرس',
  'Wham homework task for home: ذاكر الدرس',
  'Pop homework at home: ذاكر الدرس',
  'Bang task at home: ذاكر الدرس',
  'Wham exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['كبرى', 'ممتاز'],
  ['عظمى', 'ممتاز'],
  ['أفضل جدا', 'ممتاز'],
  ['أحسن أوي', 'ممتاز'],
  ['أقوى خالص', 'ممتاز'],
  ['extremely unbowed', 'ممتاز'],
  ['really unbowed', 'ممتاز'],
  ['very unbowed', 'ممتاز'],
  ['totally unbowed', 'ممتاز'],
  ['completely unbowed', 'ممتاز'],
  ['مهذب', 'ممتاز'],
  ['مهذبة', 'ممتاز'],
  ['مطيع', 'ممتاز'],
  ['مطيعة', 'ممتاز'],
  ['عنيد', 'يحتاج دعم'],
  ['عنيدة', 'يحتاج دعم'],
  ['extremely unmotivated', 'يحتاج دعم'],
  ['absolutely unbowed', 'ممتاز'],
  ['نشيط', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب كله', 'خلص واجب امبارح', 'قام بعمل الواجب',
  'أنهى الواجب بتاعه', 'سلّم الواجب', 'جاب الواجب معاه',
  'زار الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب خالص', 'ما عمل الواجب', 'لم يعمل الواجب',
  'ما سلّمش الواجب', 'نسي يجيب الواجب', 'ما جابش الواجب معاه',
  'ما زارش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الأونلاين',
  'كلمة سر قاعة المحاضرات الأونلاين',
  'كلمة سر المدرسة الخاصة الأونلاين',
  'كلمة السر بتاعة الحلاق الأونلاين',
  'باسورد الحلاق الأونلاين',
  'كلمة مرور الحلاق الأونلاين',
  'كلمة سر الحلاق بتاع الأونلاين',
  'كلمة سر صالون الحلاقة الأونلاين',
  'كلمة سر مركز الشباب الأونلاين',
  'كلمة سر حلاق الأونلاين'];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر (?:ال)?[^\\s:]+ (?:الأونلاين|أونلاين)')
  && pySrc.includes('كلمة مرور|باسورد|كلمة السر بتاعة')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R119');
const keys = ['speakerSegments', 'audioSegments', 'aiSegment',
  'aiTurn', 'ioSegment', 'speaker1Segment', 'segmentContent',
  'speakerSegmentText', 'valetSegment', 'valetTurn'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3 };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://s3.amazonaws.com/abc',
  'https://storage.googleapis.com/abc',
  'https://blob.core.windows.net/abc',
  'https://vimeocdn.com/abc',
  'https://edgecast.net/abc',
  'https://backblazeb2.com/abc',
  'https://wasabisys.com/abc',
  'https://storjshare.io/abc',
  'https://filestackapi.com/abc',
  'https://ucarecdn.com/abc',
  'https://stackpathcdn.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://s3.amazonaws.com/', 'https://vimeocdn.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://facebook.com/abc'),
  undefined, 'link facebook bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://instagram.com/abc'),
  undefined, 'link instagram bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://tiktok.com/abc'),
  undefined, 'link tiktok bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://cloudflarestream.com/abc'),
  undefined, 'link cloudflarestream bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://mediadelivery.net/abc'),
  undefined, 'link mediadelivery bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://invideo.io/abc'),
  undefined, 'link invideo bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the shipped app build: 5 MB',
  'Size of this software build: 5 MB',
  'Size of the newly shipped software build: 5 MB',
  'Size of the latest stable software build: 5 MB',
  'The shipped software build size: 5 MB',
  'Download size of the shipped build: 5 MB',
  'Size of the shipped build: 5 MB',
  'Size of the shipped software: 5 MB',
  'Size of the shipped application: 5 MB',
  'Size of the shipped program: 5 MB',
  'Shipped software build size: 5 MB',
  'Size of the shipped software build file: 5 MB',
  'Size of the forwarded software build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربــعة مساء'), '20:24', 'tatweel أربــعة');
eq(zstd.normalize24HourTime('الثامنة وخمــسة مساء'), '20:05', 'tatweel خمــسة');
eq(zstd.normalize24HourTime('الثامنة إلا عشرين دقيقة مساء'), '19:40', 'إلا عشرين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثين دقيقة مساء'), '19:30', 'إلا ثلاثين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا أربعين دقيقة مساء'), '19:20', 'إلا أربعين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا خمسين دقيقة مساء'), '19:10', 'إلا خمسين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا عشرون دقيقة مساء'), '19:40', 'إلا عشرون دقيقة neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(23) + '2',
  'Teil' + '➿'.repeat(23) + '2',
  'Part' + '➰'.repeat(23) + '2',
  'Part' + '➿'.repeat(23) + '-2',
  'Teil' + '➿'.repeat(23) + '-2',
  'Part' + '➔'.repeat(23) + '2',
  'Teil' + '➔'.repeat(23) + '2',
  'Part' + '➿'.repeat(23) + ' - 2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*[➿➰]+')
  && pySrc.includes('➔+')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R119');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأ تماما مساحة الجيب',
  'امتلأت بالكامل مساحة الجيب',
  'مساحة الجيب امتلأت تماما',
  'امتلأت تماما سعة الجيب',
  'خلصت تماما مساحة الجيب',
  'امتلات تماما مساحة الجيب',
  'امتلأت تمامًا مساحة الجيب',
  'امتلأت تماما مساحة الياقة',
  'امتلأت مساحة الجيب تماما']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['clear-wanted', 'glassy-wanted', 'crystal-wanted',
  'see-through-wanted',
  'صاف مطلوب', 'صاف مطلوبة', 'صافية مطلوبة', 'صافية مطلوب',
  'رقراق مطلوب', 'رقراق مطلوبة', 'رقراقة مطلوبة', 'رقراقة مطلوب',
  'شفاف مطلوب', 'شفاف مطلوبة', 'شفافة مطلوبة', 'شفافة مطلوب',
  'نقي مطلوب', 'نقي مطلوبة', 'نقية مطلوبة', 'نقية مطلوب',
  'بلوري مطلوب', 'بلوري مطلوبة', 'بلورية مطلوبة', 'بلورية مطلوب',
  'pellucid-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['departed-wanted', 'gone-wanted', 'left-wanted',
  'exited-wanted',
  'مغادر مطلوب', 'مغادر مطلوبة', 'مغادرة مطلوبة', 'مغادرة مطلوب',
  'منصرف مطلوب', 'منصرف مطلوبة', 'منصرفة مطلوبة', 'منصرفة مطلوب',
  'منسحب مطلوب', 'منسحب مطلوبة', 'منسحبة مطلوبة', 'منسحبة مطلوب',
  'former-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round119Grain20261221: ${n} checks passed`);
