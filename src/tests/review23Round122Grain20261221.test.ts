import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R122 Grain/Zoom/sync/OTA/storage — NEW beyond R120+R121
 * (probe beyond generic frames; social/cloudflarestream bare-path
 * not loosened, mirror standardized only, (Part-2) terminal 20:20;
 * bare-venue glued FIXED for Arabic-script venues via the
 * Arabic→Latin boundary, Latin-venue glued stays partial):
 * (1) What we … on-weekday/Zoom/in-person/face-to-face/today's
 *     class, evening/afternoon/night/month/after-school tails,
 *     we've; اللي … بكرة/الأسبوع ده/على زوم/حضوري/في السنتر/
 *     إمبارح/الحصة الجاية/الصبح/بالليل/أون لاين tails.
 * (2) <sound> homework on/due/by-weekday, next-lesson bare,
 *     before/after class, morning/afternoon, over/during weekend,
 *     holidays, homework-task hyphen, practices plural.
 * (3) واثق/شاطر/منتبه (ممتاز), deeply/highly/utterly/… un…
 *     (+ deeply/highly/slightly unmotivated support).
 * (4) كامل/تماما/بتاع الحصة اللي فاتت tails, واجب الحصة/الدرس
 *     اللي فات + كل الواجب, three tails; negations تمارين الواجب/
 *     بتاع امبارح/كل الواجب.
 * (5) six-word venues, كلمة السر/الباسورد label, trailing
 *     بتاعت/بتاعه, الأونلاين+adjective, bare 2–3-word venues
 *     leaked Grain+Zoom (+Python).
 * (6) segment/turn TextContent/ContentText/Transcript/Speech/
 *     Audio/Voice/Speaker/WordsText/Line/Message/Dialogue/
 *     Conversation/RawText/RawData/FullText, segmentA survived;
 *     *Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token
 *     (كلمة سر الحلاقabc123, مكتب البريدabc123).
 * (8) transfer.sh/file.io/anonfiles/…/wetransfer/fromsmash/
 *     box/sync/tresorit/ipfs bare links unharvestable (youtube/
 *     social bare-path and cloudflarestream/mediadelivery/
 *     invideo intentionally excluded).
 * (9) OTA bundle/release/artifact/total/file is, size-of
 *     bundle/release/artifact, artifact/total size, size on
 *     device, حجمها/حجمه.
 * (10) Zoom تلات/تلاتة دقائق/دقايق, تلت/ثلث ساعة fell back to
 *     17:00 (20:20 neighbour kept).
 * (11) mirror bare Part+2/Part~2/Part=2/Part@2/Part%2/Part&2/
 *     Part*2/Part|2/Part\2/Part;2/Part,2/Part<2>/Part{2}/
 *     Part−2/Part·2/Part•2, glued Part2 polluted runner group +
 *     Python; (Part+2)/[Part+2]/{Part+2}/جزء+2/(Part-2)
 *     terminal at 20:20, standardized only.
 * (12) quota المساحة اتملت/امتلأت, التخزين اتملى, الحقيبة/
 *     الشنطة مليانة, verb-first اتملى التخزين.
 * (13) tombstone junked/scrapped-wanted, معدوم مطلوب(ة) and
 *     paused/halted/stopped/closed/ended/expired/lapsed/void/
 *     invalid-wanted, متوقف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round122Grain20261221.test.ts */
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
for (const l of ['What we learned together on Monday',
  'What we learned together on Zoom',
  'What we learned via Zoom today',
  'What we learned over Zoom today',
  'What we learned together in person',
  'What we learned face to face today',
  "What we learned during today's class",
  "What we learned together during today's lesson",
  'What we learned together in the evening',
  'What we learned together in the afternoon',
  'What we learned together at night',
  'What we learned together last month',
  'What we learned together this month',
  'What we learned together tomorrow',
  "What we've learned together today",
  'What we learned together next time',
  'What we learned together during the week',
  'What we learned together after school',
  'What we learned together before class',
  'اللي درسناه مع بعض بكرة',
  'اللي درسناه مع بعض الأسبوع ده',
  'اللي درسناه مع بعض الشهر اللي فات',
  'اللي درسناه مع بعض على زوم',
  'اللي درسناه مع بعض في زوم',
  'اللي درسناه مع بعض وجه لوجه',
  'اللي درسناه مع بعض حضوري',
  'اللي درسناه مع بعض في السنتر',
  'اللي درسناه مع بعض في الفصل',
  'اللي درسناه مع بعض إمبارح',
  'اللي درسناه مع بعض الحصة الجاية',
  'اللي درسناه مع بعض الدرس الجاي',
  'اللي درسناه مع بعض الحصة دي',
  'اللي درسناه مع بعض النهاردة الصبح',
  'اللي درسناه مع بعض بالليل',
  'اللي درسناه مع بعض أول إمبارح',
  'اللي درسناه مع بعض الأسبوع الجاي',
  'اللي درسناه مع بعض في الكورس',
  'اللي درسناه مع بعض أون لاين']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const l of ['Wham homework on Friday: ذاكر الدرس',
  'Wham homework due Friday: ذاكر الدرس',
  'Wham homework by Friday: ذاكر الدرس',
  'Wham homework next lesson: ذاكر الدرس',
  'Wham homework before class: ذاكر الدرس',
  'Wham homework after class: ذاكر الدرس',
  'Wham homework in the morning: ذاكر الدرس',
  'Wham homework tomorrow morning: ذاكر الدرس',
  'Wham homework this afternoon: ذاكر الدرس',
  'Wham homework over the weekend: ذاكر الدرس',
  'Wham homework during the weekend: ذاكر الدرس',
  'Wham homework for the holidays: ذاكر الدرس',
  'Wham homework-task tonight: ذاكر الدرس',
  'Wham practices tonight: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['واثق', 'ممتاز'],
  ['واثقة', 'ممتاز'],
  ['شاطر', 'ممتاز'],
  ['شاطرة', 'ممتاز'],
  ['منتبه', 'ممتاز'],
  ['منتبهة', 'ممتاز'],
  ['deeply unbowed', 'ممتاز'],
  ['highly unbowed', 'ممتاز'],
  ['utterly unbowed', 'ممتاز'],
  ['entirely unbowed', 'ممتاز'],
  ['fully unbowed', 'ممتاز'],
  ['especially unbowed', 'ممتاز'],
  ['particularly unbowed', 'ممتاز'],
  ['unusually unbowed', 'ممتاز'],
  ['exceptionally unbowed', 'ممتاز'],
  ['surprisingly unbowed', 'ممتاز'],
  ['slightly unbowed', 'ممتاز'],
  ['deeply unmotivated', 'يحتاج دعم'],
  ['highly unmotivated', 'يحتاج دعم'],
  ['slightly unmotivated', 'يحتاج دعم'],
  ['utterly unmotivated', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عمل الواجب كامل', 'عمل الواجب كله كامل',
  'عمل الواجب تماما', 'عمل الواجب كله تماما',
  'عمل الواجب بتاع الحصة اللي فاتت',
  'عمل الواجب بتاع الدرس اللي فات',
  'عمل واجب الحصة اللي فاتت', 'عمل واجب الدرس اللي فات',
  'عمل كل الواجب', 'عمل الواجب كله معاه تماما',
  'عمل واجبه كله تماما']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب كامل', 'ما عملش الواجب كله تماما',
  'ما عملش الواجب بتاع الحصة اللي فاتت',
  'ما جابش واجب الحصة اللي فاتت', 'ما عملش تمارين الواجب',
  'لم يعمل تمارين الواجب', 'نسي يجيب الواجب بتاع امبارح',
  'ما عملش كل الواجب', 'لم يعمل الواجب كله تماما']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['كلمة سر مكتب البريد الرئيسي الكبير الجديد الرائع الأونلاين',
  'كلمة سر الحلاق الأونلاين بتاعت',
  'كلمة سر الحلاق الأونلاين بتاعه',
  'كلمة سر الحلاق الأونلاين الجديد',
  'كلمة السر الحلاق الأونلاين',
  'الباسورد الحلاق الأونلاين',
  'كلمة سر مكتب البريد',
  'كلمة سر مكتب البريد الرئيسي',
  'باسورد مكتب البريد',
  'كلمة مرور مكتب البريد',
  'كلمة سر الحلاق الجديد',
  'كلمة سر الحلاق'];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  // (7) glued: no colon/space between label and token. Bare
  // Arabic-script venue is safe: venue letters end where the
  // Latin/digit token begins.
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة السر|الباسورد|كلمة سرّ')
  && pySrc.includes('{1,6}')
  && pySrc.includes('[\\u0621-\\u064A')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R122');
const keys = ['segmentTextContent', 'turnTextContent',
  'segmentContentText', 'segmentTranscript', 'turnTranscript',
  'segmentSpeech', 'segmentAudio', 'segmentVoice',
  'segmentSpeaker', 'segmentWordsText', 'segmentLine',
  'turnLine', 'segmentMessage', 'turnMessage',
  'segmentDialogue', 'segmentConversation', 'segmentA',
  'segmentX', 'segmentRawText', 'segmentRawData',
  'segmentFullText'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentTextCount: 9, return: 'T' };
for (const k of keys) { entity[k] = 'T'; entity[k + 'Count'] = 4; }
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
  eq(clean[k + 'Count'], 4, `privacy ${k}Count kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentTextCount, 9, 'privacy segmentTextCount kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://transfer.sh/abc',
  'https://file.io/abc',
  'https://anonfiles.com/abc',
  'https://bayfiles.com/abc',
  'https://letsupload.io/abc',
  'https://uploadfiles.io/abc',
  'https://sendspace.com/abc',
  'https://zippyshare.com/abc',
  'https://solidfiles.com/abc',
  'https://tusfiles.com/abc',
  'https://krakenfiles.com/abc',
  'https://qiwi.gg/abc',
  'https://filebin.net/abc',
  'https://tmpfiles.org/abc',
  'https://filetransfer.io/abc',
  'https://wetransfer.com/abc',
  'https://fromsmash.com/abc',
  'https://transfernow.net/abc',
  'https://swisstransfer.com/abc',
  'https://jumpshare.com/abc',
  'https://hightail.com/abc',
  'https://box.com/abc',
  'https://sync.com/abc',
  'https://tresorit.com/abc',
  'https://seafile.com/abc',
  'https://nextcloud.com/abc',
  'https://owncloud.com/abc',
  'https://arweave.net/abc',
  'https://ipfs.io/abc',
  'https://dweb.link/abc',
  'https://gateway.pinata.cloud/abc',
  'https://cloudflare-ipfs.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://transfer.sh/', 'https://wetransfer.com/',
  'https://box.com/']) {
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
for (const s of ['Bundle is 5 MB',
  'Size of bundle: 5 MB',
  'Release is 5 MB',
  'Size of release: 5 MB',
  'Artifact size: 5 MB',
  'Artifact is 5 MB',
  'Size of artifact: 5 MB',
  'Total size: 5 MB',
  'Total is 5 MB',
  'File is 5 MB',
  'Size on device: 5 MB',
  'حجمها: 5 MB',
  'حجمه: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وتلات دقائق مساء'), '20:03', 'وتلات دقائق');
eq(zstd.normalize24HourTime('الثامنة إلا تلات دقائق مساء'), '19:57', 'إلا تلات دقائق');
eq(zstd.normalize24HourTime('الثامنة وتلاتة دقايق مساء'), '20:03', 'وتلاتة دقايق');
eq(zstd.normalize24HourTime('الثامنة إلا تلاتة دقايق مساء'), '19:57', 'إلا تلاتة دقايق');
eq(zstd.normalize24HourTime('الثامنة وتلت ساعة مساء'), '20:20', 'وتلت ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا تلت ساعة مساء'), '19:40', 'إلا تلت ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلث ساعة مساء'), '20:20', 'وثلث ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثلث ساعة مساء'), '19:40', 'إلا ثلث ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part+2', 'Teil+2', 'Part~2', 'Part=2', 'Part@2',
  'Part%2', 'Part&2', 'Part*2', 'Part|2', 'Part\\2', 'Part;2',
  'Part,2', 'Part<2>', 'Part{2}', 'Part−2', 'Part·2', 'Part•2',
  'Part2', 'Teil2']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A (Part-2)',
  'Friday - 20:20 - Gruppe A (Part+2)',
  'Friday - 20:20 - Gruppe A [Part+2]',
  'Friday - 20:20 - Gruppe A {Part+2}',
  'Friday - 20:20 - Gruppe A جزء+2',
  'Friday - 20:20 - Gruppe A الجزء+2',
  'Gruppe A Part+2']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('(?:Part|Teil)\\s*[+~=@%&*|')
  && pySrc.includes('Part+2')
  && pySrc.includes('جزء+2 terminal'), 'py mirror suffix pin R122');
const storage: any = await import('../services/storageService');
for (const m of ['الحقيبة مليانة',
  'الشنطة مليانة',
  'المساحة اتملت',
  'المساحة امتلأت',
  'التخزين اتملى',
  'اتملى التخزين',
  'اتملت المساحة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['junked-wanted', 'scrapped-wanted',
  'معدوم مطلوب', 'معدوم مطلوبة', 'معدومة مطلوبة', 'معدومة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['paused-wanted', 'halted-wanted', 'stopped-wanted',
  'closed-wanted', 'ended-wanted', 'expired-wanted',
  'lapsed-wanted', 'void-wanted', 'invalid-wanted',
  'متوقف مطلوب', 'متوقف مطلوبة', 'متوقفة مطلوبة', 'متوقفة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round122Grain20261221: ${n} checks passed`);
