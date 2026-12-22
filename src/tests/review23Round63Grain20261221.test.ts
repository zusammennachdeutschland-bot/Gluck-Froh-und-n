import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R63 Grain/Zoom/sync/OTA/storage — NEW beyond R62:
 * (1) title Subject of the lesson kept as text; موضوع حصة
 *     النهارده:/درس النهارده عن:/النهارده شرحنا:/اتعلمنا النهارده:
 *     dropped whole title.
 * (2) homework Homework due next lesson:/تمرين في البيت:/
 *     تدريب في البيت:/حل في البيت: labels kept.
 * (3) ممتاز جدا/mittelmäßig/مهمل/careless/مركز/تايه/lost/
 *     confused/متلخبط/eager/bored/زهقان/ملان/unmotiviert
 *     levels vanished.
 * (4) تم حل الواجب/الواجب خلص/finished homework/did the
 *     homework/Hausaufgabe gemacht/erledigt marks unmarked;
 *     معملتش الواجب/لم أحل الواجب/الواجب ما اتعملش/forgot
 *     homework/homework not done/Hausaufgabe vergessen/nicht
 *     gemacht/مش عامل الواجب unmarked.
 * (5) Meeting code:/Zoom code:/كلمة دخول: leaked Grain+Zoom
 *     (+Python).
 * (6) turnWords/dialogueWords/conversationWords/spokenDialogue/
 *     audioDialogue/meetingDialogue/callDialogue/lessonDialogue/
 *     speechDialogue/voiceDialogue/dialogueContent/
 *     conversationContent/spokenTurns/voiceTurns/audioTurns/
 *     meetingTurns survived sync/backup privacy sanitize, while
 *     dialogueCount/conversationCount/spokenWordCount/
 *     dialogueLength metadata was stripped.
 * (7) Your secret:/سر الدخول:/رمز المرور:/Dein Passwort:/
 *     Kennwort lautet: (Grain+Zoom) labels glued.
 * (8) podbean ew/libsyn show/transistor s/zencastr z/veed view/
 *     otter u/fireflies view/tldv app meetings recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'App size:/Total size:/Full size:/Complete size:/
 *     App-Größe:/حجم البرنامج:/حجم التطبيق:/5 MB update size/
 *     5 MB app size/5 MB total size/5 MB Größe/5 MB حجم التحديث'
 *     null.
 * (10) Zoom Arabic ordinal hours الخامسة..العاشرة مساء,
 *     الثامنة والنصف/التاسعة والربع/العاشرة إلا ربع/
 *     الحادية عشرة والنصف مساء, خمسة وخمسة وخمسين بالليل
 *     fell back to 17:00.
 * (11) mirror 'Part (2)'/'Part [2]'/'Teil (2)'/'(2/2)'/'[2/2]'
 *     suffix polluted group core+runner+Python. '(Part 2)'
 *     stays terminal.
 * (12) storage quota 'no space available'/'space unavailable'/
 *     'storage unavailable'/'filesystem full'/'file system full'/
 *     القرص لا يتسع/لا مساحة متاحة/ذاكرة ممتلئة/Platzmangel/
 *     kein Platz unrecognised (no eviction).
 * (13) tombstone deleted-pending/awaiting-deletion/
 *     deletion-queued/queued-for-deletion/scheduled-for-deletion/
 *     حذف معلق/بانتظار الحذف/قيد الحذف/löschung-ausstehend/
 *     removal-pending/pending-removal/awaiting-removal and
 *     pending-archive/awaiting-archive/to-be-archived/
 *     pending-archival/archival-pending/sent-to-archive/
 *     put-in-archive/أرشفة معلقة/بانتظار الأرشفة/قيد الأرشفة
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round63Grain20261221.test.ts */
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
for (const l of ['Subject of the lesson', 'موضوع حصة النهارده',
  'درس النهارده عن', 'النهارده شرحنا', 'اتعلمنا النهارده']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework due next lesson: اقرأ النص',
  'تمرين في البيت: اكتب الكلمات', 'تدريب في البيت: حل التمرين',
  'حل في البيت: راجع الدرس']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس',
  'composer homework labels R63');
for (const [level, ar] of [['ممتاز جدا', 'ممتاز'], ['mittelmäßig', 'في تطور'],
  ['مهمل', 'يحتاج دعم'], ['careless', 'يحتاج دعم'], ['مركز', 'جيد'],
  ['تايه', 'يحتاج دعم'], ['lost', 'يحتاج دعم'],
  ['confused', 'يحتاج دعم'], ['متلخبط', 'يحتاج دعم'],
  ['eager', 'جيد'], ['bored', 'في تطور'], ['زهقان', 'في تطور'],
  ['ملان', 'في تطور'], ['unmotiviert', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['تم حل الواجب', 'الواجب خلص', 'finished homework',
  'did the homework', 'Hausaufgabe gemacht', 'Hausaufgabe erledigt']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['معملتش الواجب', 'لم أحل الواجب', 'الواجب ما اتعملش',
  'forgot homework', 'homework not done', 'Hausaufgabe vergessen',
  'Hausaufgabe nicht gemacht', 'مش عامل الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Meeting code: ', 'Zoom code: ', 'كلمة دخول: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('meeting[\\s-]?code') && pySrc.includes('zoom[\\s-]?code')
  && pySrc.includes('كلمة دخول'), 'py sanitize pin R63');
const clean = grain.sanitizeEntityForGrainPrivacy({ turnWords: 'T',
  dialogueWords: 'T', conversationWords: 'T', spokenDialogue: 'T',
  audioDialogue: 'T', meetingDialogue: 'T', callDialogue: 'T',
  lessonDialogue: 'T', speechDialogue: 'T', voiceDialogue: 'T',
  dialogueContent: 'T', conversationContent: 'T', spokenTurns: 'T',
  voiceTurns: 'T', audioTurns: 'T', meetingTurns: 'T',
  dialogueCount: 3, conversationCount: 2, spokenWordCount: 9,
  dialogueLength: 7, keep: 1 });
for (const k of ['turnWords', 'dialogueWords', 'conversationWords',
  'spokenDialogue', 'audioDialogue', 'meetingDialogue', 'callDialogue',
  'lessonDialogue', 'speechDialogue', 'voiceDialogue', 'dialogueContent',
  'conversationContent', 'spokenTurns', 'voiceTurns', 'audioTurns',
  'meetingTurns']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.dialogueCount, 3, 'privacy dialogueCount kept');
eq(clean.conversationCount, 2, 'privacy conversationCount kept');
eq(clean.spokenWordCount, 9, 'privacy spokenWordCount kept');
eq(clean.dialogueLength, 7, 'privacy dialogueLength kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Your secret: ', 'سر الدخول: ', 'رمز المرور: ',
  'Dein Passwort: ', 'Kennwort lautet: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://www.podbean.com/ew/pb-abc',
  'https://www.libsyn.com/show/ep', 'https://transistor.fm/s/abc',
  'https://zencastr.com/z/abc', 'https://www.veed.io/view/abc',
  'https://otter.ai/u/abc', 'https://fireflies.ai/view/abc',
  'https://app.fireflies.ai/view/abc',
  'https://tldv.io/app/meetings/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://www.podbean.com/', 'https://www.libsyn.com/',
  'https://transistor.fm/', 'https://zencastr.com/',
  'https://www.veed.io/', 'https://otter.ai/',
  'https://fireflies.ai/', 'https://tldv.io/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['App size: 5 MB', 'Total size: 5 MB',
  'Full size: 5 MB', 'Complete size: 5 MB', 'App-Größe: 5 MB',
  'حجم البرنامج: 5 MB', 'حجم التطبيق: 5 MB', '5 MB update size',
  '5 MB app size', '5 MB total size', '5 MB Größe',
  '5 MB حجم التحديث']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الخامسة مساء'), '17:00', 'الخامسة مساء');
eq(zstd.normalize24HourTime('السادسة مساء'), '18:00', 'السادسة مساء');
eq(zstd.normalize24HourTime('السابعة مساء'), '19:00', 'السابعة مساء');
eq(zstd.normalize24HourTime('الثامنة مساء'), '20:00', 'الثامنة مساء');
eq(zstd.normalize24HourTime('التاسعة مساء'), '21:00', 'التاسعة مساء');
eq(zstd.normalize24HourTime('العاشرة مساء'), '22:00', 'العاشرة مساء');
eq(zstd.normalize24HourTime('الثامنة والنصف مساء'), '20:30', 'الثامنة والنصف مساء');
eq(zstd.normalize24HourTime('التاسعة والربع مساء'), '21:15', 'التاسعة والربع مساء');
eq(zstd.normalize24HourTime('العاشرة إلا ربع مساء'), '21:45', 'العاشرة إلا ربع مساء');
eq(zstd.normalize24HourTime('الحادية عشرة والنصف مساء'), '23:30', 'الحادية عشرة والنصف مساء');
eq(zstd.normalize24HourTime('خمسة وخمسة وخمسين بالليل'), '17:55', 'خمسة وخمسة وخمسين بالليل');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part (2)', 'Part [2]', 'Teil (2)', '(2/2)', '[2/2]']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('(?:Teil|Part)\\s*[\\(\\[\\{]')
  && pySrc.includes('[\\(\\[]\\s*\\d+\\s*\\/\\s*\\d+'), 'py mirror suffix pin R63');
const storage: any = await import('../services/storageService');
for (const m of ['no space available', 'space unavailable',
  'storage unavailable', 'filesystem full', 'file system full',
  'القرص لا يتسع', 'لا مساحة متاحة', 'ذاكرة ممتلئة',
  'Platzmangel', 'kein Platz']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deleted-pending', 'awaiting-deletion',
  'deletion-queued', 'queued-for-deletion', 'scheduled-for-deletion',
  'حذف معلق', 'بانتظار الحذف', 'قيد الحذف', 'löschung-ausstehend',
  'ausstehende-löschung', 'removal-pending', 'pending-removal',
  'awaiting-removal']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['pending-archive', 'awaiting-archive',
  'to-be-archived', 'pending-archival', 'archival-pending',
  'sent-to-archive', 'put-in-archive', 'أرشفة معلقة',
  'بانتظار الأرشفة', 'قيد الأرشفة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round63Grain20261221: ${n} checks passed`);
