import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R120 Grain/Zoom/sync/OTA/storage — NEW beyond R118+R119
 * (probe beyond generic frames; مجتهدة already جيد, هادئ already
 * في تطور, الجزء-2 terminal, unsplash/social/cloudflarestream
 * bare-path not loosened):
 * (1) What we … together yesterday/last time/last lesson/online,
 *     at school/at home; اللي … سوا امبارح/النهاردة سوا/
 *     الحصة اللي فاتت tail tokens any order.
 * (2) <sound> homework/task/… bare, tonight, for tomorrow,
 *     this week, for the weekend; homework-first bare.
 * (3) مثابر/مبدع (جيد), هادئة (في تطور), ملتزم/منضبط (ممتاز),
 *     super/so/quite/pretty un… (+ unmotivated stays support).
 * (4) واجبه كله/معاه, واجبها كلها tails + negations.
 * (5) three-word venues (مكتب البريد الرئيسي …) and
 *     كلمة سر بتاعة/باسورد بتاع/كلمة مرور بتاعة leaked
 *     Grain+Zoom (+Python).
 * (6) bare segment/turn(s), speakerSegment1, segmentData/
 *     turnData survived; transcript/utterance SegmentCount
 *     metadata was stripped.
 * (7) same venues label glued to token (no colon/space).
 * (8) stackpathdns/kxcdn/cdnjs.cloudflare/storage.cloud.google/
 *     filestackcontent + regional S3 bare links unharvestable
 *     (youtube/social bare-path and cloudflarestream/
 *     mediadelivery/invideo intentionally excluded).
 * (9) OTA bare '<noun> size', size-of download/file/update,
 *     'shipped build is/:', حجم النسخة null.
 * (10) Zoom إلا/و دقيقة/دقيقتين, ستين/ستون دقيقة, ونصف/
 *     إلا نصف fell back to 17:00 (20:20 neighbour kept).
 * (11) mirror arrow-glyph runs ➜➤➢…➾×5 and bare Part-2/
 *     Part 2 polluted runner group + Python; '(Part-2)' /
 *     '(Teil-2)' / '[Part-2]' / الجزء-2 terminal at 20:20,
 *     standardized only.
 * (12) quota مساحة/سعة-first without تماما
 *     (مساحة الحقيبة امتلأت/خلصت).
 * (13) tombstone invisible/vanished/disappeared/missing/lost/
 *     removed-wanted, واضح/ظاهر/مخفي/مفقود/ضائع مطلوب(ة) and
 *     withdrawn/inactive/dormant-wanted resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round120Grain20261221.test.ts */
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
for (const l of ['What we learned together yesterday',
  'What we did together last time',
  'What we covered together last lesson',
  'What we learned together in the lesson',
  'What we studied together at school',
  'What we practised together at home',
  'What we have done together today',
  'What we have covered together today',
  'What we learned together online',
  'What we did together online',
  'اللي درسناه مع بعض امبارح',
  'اللي أخدناه مع بعض الحصة اللي فاتت',
  'اللي درسناه سوا امبارح',
  'اللي عملناه سوا في الحصة',
  'اللي راجعناه سوا النهاردة',
  'اللي ذاكرناه سوا امبارح',
  'اللي درسناه النهاردة سوا',
  'اللي أخدناه النهاردة مع بعض',
  'إللي عملناه النهاردة سوا',
  'اللي درسناه في الحصة اللي فاتت']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework for tomorrow: ذاكر الدرس',
  'Wham homework tonight: ذاكر الدرس',
  'Wham homework this week: ذاكر الدرس',
  'Wham homework: ذاكر الدرس',
  'Homework wham: ذاكر الدرس',
  'Wham exercise tonight: ذاكر الدرس',
  'Wham task tonight: ذاكر الدرس',
  'Wham practice tonight: ذاكر الدرس',
  'Wham assignment tonight: ذاكر الدرس',
  'Boom homework at home: ذاكر الدرس',
  'Wham homework for the weekend: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['مثابر', 'جيد'],
  ['مثابرة', 'جيد'],
  ['مجتهدة', 'جيد'],
  ['مبدع', 'جيد'],
  ['مبدعة', 'جيد'],
  ['هادئ', 'في تطور'],
  ['هادئة', 'في تطور'],
  ['ملتزم', 'ممتاز'],
  ['ملتزمة', 'ممتاز'],
  ['منضبط', 'ممتاز'],
  ['منضبطة', 'ممتاز'],
  ['super unbowed', 'ممتاز'],
  ['so unbowed', 'ممتاز'],
  ['quite unbowed', 'ممتاز'],
  ['pretty unbowed', 'ممتاز'],
  ['super unmotivated', 'يحتاج دعم'],
  ['quite unmotivated', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل واجبه كله', 'خلص واجبها كلها',
  'سلّم واجبه معاه', 'جاب واجبه معاه', 'كتب الواجب كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش واجبه كله', 'ما جابش واجبه معاه',
  'لم يعمل واجبه كله', 'نسي يجيب واجبه معاه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الأونلاين',
  'كلمة سر قاعة المحاضرات الكبيرة الأونلاين',
  'كلمة سر المدرسة الخاصة الجديدة الأونلاين',
  'كلمة سر صالون الحلاقة الرجالي الأونلاين',
  'كلمة سر مركز الشباب الرياضي الأونلاين',
  'كلمة سر الحلاق الرئيسي الأونلاين',
  'باسورد مكتب البريد الأونلاين',
  'كلمة مرور مكتب البريد الأونلاين',
  'كلمة السر بتاعة مكتب البريد الأونلاين',
  'كلمة سر بتاعة الحلاق الأونلاين',
  'باسورد بتاع الحلاق الأونلاين',
  'كلمة مرور بتاعة الحلاق الأونلاين',
  'كلمة سر الحلاق أونلاين',
  'كلمة سر حلاق أونلاين'];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  // (7) glued: no colon/space between label and token.
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر (?:ال)?[^\\s:]+ (?:الأونلاين|أونلاين)')
  && pySrc.includes('كلمة مرور|باسورد|كلمة السر بتاعة')
  && pySrc.includes('كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R120');
const keys = ['segmentData', 'turnData', 'segment', 'turn',
  'segments', 'turns', 'speakerSegment1', 'speakerTurn1',
  'segmentPayload', 'turnBody', 'segmentRaw'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  return: 'T', returns: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
entity.transcriptSegmentCount = 5;
entity.utteranceTurnCount = 6;
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.transcriptSegmentCount, 5, 'privacy transcriptSegmentCount kept');
eq(clean.utteranceTurnCount, 6, 'privacy utteranceTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 4, 'privacy segmentCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://stackpathdns.com/abc',
  'https://kxcdn.com/abc',
  'https://cdnjs.cloudflare.com/abc',
  'https://storage.cloud.google.com/abc',
  'https://s3.eu-west-1.amazonaws.com/abc',
  'https://bucket.s3.eu-west-1.amazonaws.com/abc',
  'https://cdn.filestackcontent.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://stackpathdns.com/', 'https://kxcdn.com/',
  'https://s3.eu-west-1.amazonaws.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://console.aws.amazon.com/abc'),
  undefined, 'link aws console stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
for (const u of ['https://youtube.com/abc', 'https://facebook.com/abc',
  'https://instagram.com/abc', 'https://tiktok.com/abc',
  'https://cloudflarestream.com/abc', 'https://mediadelivery.net/abc',
  'https://invideo.io/abc', 'https://x.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link bare-path stays excluded ${u}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['App build size: 5 MB',
  'Build size: 5 MB',
  'Download size: 5 MB',
  'Size of the download: 5 MB',
  'Size of the shipped file: 5 MB',
  'Shipped file size: 5 MB',
  'Size of the shipped update: 5 MB',
  'Shipped update size: 5 MB',
  'Version size: 5 MB',
  'The shipped build is 5 MB',
  'Shipped build: 5 MB',
  'حجم النسخة: 5 MB',
  'حجم التحديث: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا دقيقة مساء'), '19:59', 'إلا دقيقة');
eq(zstd.normalize24HourTime('الثامنة ودقيقة مساء'), '20:01', 'ودقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا دقيقتين مساء'), '19:58', 'إلا دقيقتين');
eq(zstd.normalize24HourTime('الثامنة ودقيقتين مساء'), '20:02', 'ودقيقتين');
eq(zstd.normalize24HourTime('الثامنة ونصف مساء'), '20:30', 'ونصف');
eq(zstd.normalize24HourTime('الثامنة إلا نصف مساء'), '19:30', 'إلا نصف');
eq(zstd.normalize24HourTime('الثامنة إلا ستين دقيقة مساء'), '19:00', 'إلا ستين دقيقة');
eq(zstd.normalize24HourTime('الثامنة وستين دقيقة مساء'), '21:00', 'وستين دقيقة');
eq(zstd.normalize24HourTime('الثامنة إلا ستون دقيقة مساء'), '19:00', 'إلا ستون دقيقة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(24) + '2',
  'Teil' + '➿'.repeat(24) + '2',
  'Part➜➜➜➜➜2', 'Part➤➤➤➤➤2', 'Part➢➢➢➢➢2',
  'Part➣➣➣➣➣2', 'Part➥➥➥➥➥2', 'Part➦➦➦➦➦2',
  'Part➧➧➧➧➧2', 'Part➨➨➨➨➨2', 'Part➩➩➩➩➩2',
  'Part➪➪➪➪➪2', 'Part➫➫➫➫➫2', 'Part➬➬➬➬➬2',
  'Part➭➭➭➭➭2', 'Part➮➮➮➮➮2', 'Part➯➯➯➯➯2',
  'Part➱➱➱➱➱2', 'Part➲➲➲➲➲2', 'Part➳➳➳➳➳2',
  'Part➴➴➴➴➴2', 'Part➵➵➵➵➵2', 'Part➶➶➶➶➶2',
  'Part➷➷➷➷➷2', 'Part➸➸➸➸➸2', 'Part➹➹➹➹➹2',
  'Part➺➺➺➺➺2', 'Part➻➻➻➻➻2', 'Part➼➼➼➼➼2',
  'Part➽➽➽➽➽2', 'Part➾➾➾➾➾2',
  'Part-2', 'Teil-2', 'Part 2', 'Teil 2']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part-2)',
  'Friday - 20:20 - Gruppe A (Teil-2)',
  'Friday - 20:20 - Gruppe A [Part-2]',
  'Friday - 20:20 - Gruppe A الجزء-2',
  'Friday - 20:20 - Gruppe A [الجزء 2]', /* bare الجزء 2 accepted since R128; bracketed stays terminal */
  'Gruppe A Part-2']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('(?:Part|Teil)\\s*[➿➰]+')
  && pySrc.includes('➔+')
  && pySrc.includes('➜➤➢➣➥')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R120');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة الحقيبة امتلأت',
  'مساحة الحقيبة خلصت',
  'سعة الحقيبة امتلأت',
  'مساحة الشنطة امتلأت',
  'مساحة الدرج خلصت',
  'امتلأت مساحة الحقيبة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['invisible-wanted', 'vanished-wanted',
  'disappeared-wanted', 'missing-wanted', 'lost-wanted',
  'removed-wanted',
  'واضح مطلوب', 'واضح مطلوبة', 'واضحة مطلوبة', 'واضحة مطلوب',
  'ظاهر مطلوب', 'ظاهر مطلوبة', 'ظاهرة مطلوبة', 'ظاهرة مطلوب',
  'مخفي مطلوب', 'مخفي مطلوبة', 'مخفية مطلوبة', 'مخفية مطلوب',
  'مفقود مطلوب', 'مفقود مطلوبة', 'مفقودة مطلوبة', 'مفقودة مطلوب',
  'ضائع مطلوب', 'ضائع مطلوبة', 'ضائعة مطلوبة', 'ضائعة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['withdrawn-wanted', 'inactive-wanted',
  'dormant-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round120Grain20261221: ${n} checks passed`);
