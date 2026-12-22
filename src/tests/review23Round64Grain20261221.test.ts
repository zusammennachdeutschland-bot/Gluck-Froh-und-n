import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R64 Grain/Zoom/sync/OTA/storage — NEW beyond R63:
 * (1) title Today's lesson topic/Lesson topic today/What we
 *     learned today/Today we covered/In today's lesson/Heute
 *     gelernt/Heute haben wir gelernt/In der heutigen Stunde
 *     kept as text; موضوع درس اليوم:/درس اليوم عن:/شرحنا اليوم:/
 *     تعلمنا اليوم:/النهارده أخدنا:/أخدنا النهارده:/حصة النهارده عن:
 *     dropped whole title.
 * (2) homework Do at home:/حل التمرين في البيت:/راجع في البيت:
 *     labels kept.
 * (3) رائع جدا/هادي/مشاغب/سرحان/نعسان/قلقان/sleepy/
 *     enthusiastic/müde/begeistert/aktiv levels vanished.
 * (4) الواجب اتحل/حل الواجب كله/كتب الواجب/عمل الواجب كامل/
 *     homework completed/finished/completed the homework/
 *     Hausaufgabe fertig/abgeschlossen marks unmarked;
 *     الواجب ناقص/الواجب مش كامل/ما كتبش الواجب/homework
 *     incomplete/missing/no homework/Hausaufgabe fehlt/
 *     unvollständig unmarked.
 * (5) رقم الدخول: leaked Grain+Zoom (+Python).
 * (6) audioContent/meetingContent/callContent/lessonContent/
 *     turnContent/conversationTurns/speechTurns/rawDialogue/
 *     fullDialogue/dialogueBody/conversationBody/dialogueData/
 *     conversationData/dialoguePayload/dialogueRaw/
 *     dialogueVerbatim/spokenVerbatim survived sync/backup
 *     privacy sanitize, while transcriptWordCount/
 *     dialogueDuration metadata was stripped.
 * (7) Access/Entry/Join code:/Meeting/Room password:/
 *     رقم الدخول:/كلمة سر الاجتماع:/Zugangscode:/Einwahlcode:/
 *     Meeting-Passwort:/Raum-Passwort:/Your code:/كودك:/
 *     Dein Code: (Grain+Zoom) labels glued.
 * (8) read.ai meetings/meetgeek share/sembly meeting/notta
 *     share/sonix r/trint share/happyscribe transcriptions
 *     recording links unharvestable; homepages skipped.
 *     Drive material-only.
 * (9) OTA 'Size of (the) update:/Total/Full download size:/
 *     Update download:/Größe des Updates:/Größe der App:/
 *     حجم تحديث البرنامج:/5 MB حجم التنزيل/الحزمة/الملف/
 *     البرنامج/التطبيق' null.
 * (10) Zoom الثانية عشرة/الواحدة/الثانية ظهرا, الثانية عشرة
 *     منتصف الليل, الثانية عشرة والنصف/الواحدة والنصف/
 *     الثانية والربع ظهرا, الثانية عشرة إلا ربع منتصف الليل,
 *     الثالثة/الرابعة/الخامسة فجرا fell back to 17:00.
 * (11) mirror 'Part #2'/'Teil #2'/'{2/2}'/'(2 of 2)'/
 *     '[2 of 2]'/'{2 of 2}'/'(2 von 2)'/'Part: 2'/'Teil: 2'/
 *     'Part=2'/'Part.2' suffix polluted group core+runner+
 *     Python. '(Part 2)' stays terminal.
 * (12) storage quota 'drive full'/'no storage left'/
 *     'out of disk space'/nicht genug Platz unrecognised
 *     (no eviction).
 * (13) tombstone delete-pending/حذف مؤجل/مؤجل الحذف/
 *     löschbereit/zum-löschen-markiert and marked-for-archive/
 *     أرشفة مؤجلة/archivierung-ausstehend/zum-archivieren
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round64Grain20261221.test.ts */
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
for (const l of ["Today's lesson topic", 'Lesson topic today',
  'What we learned today', 'Today we covered', "In today's lesson",
  'Heute gelernt', 'Heute haben wir gelernt',
  'In der heutigen Stunde', 'موضوع درس اليوم', 'درس اليوم عن',
  'شرحنا اليوم', 'تعلمنا اليوم', 'النهارده أخدنا',
  'أخدنا النهارده', 'حصة النهارده عن']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Do at home: اقرأ النص',
  'حل التمرين في البيت: اكتب الكلمات', 'راجع في البيت: حل التمرين',
  'اكتب الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين',
  'composer homework labels R64');
for (const [level, ar] of [['رائع جدا', 'ممتاز'], ['هادي', 'في تطور'],
  ['مشاغب', 'يحتاج دعم'], ['سرحان', 'يحتاج دعم'],
  ['نعسان', 'في تطور'], ['قلقان', 'في تطور'],
  ['sleepy', 'في تطور'], ['enthusiastic', 'جيد'],
  ['müde', 'في تطور'], ['begeistert', 'جيد'],
  ['aktiv', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['الواجب اتحل', 'حل الواجب كله', 'كتب الواجب',
  'عمل الواجب كامل', 'homework completed', 'homework finished',
  'completed the homework', 'Hausaufgabe fertig',
  'Hausaufgabe abgeschlossen']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['الواجب ناقص', 'الواجب مش كامل', 'ما كتبش الواجب',
  'homework incomplete', 'homework missing', 'no homework',
  'Hausaufgabe fehlt', 'Hausaufgabe unvollständig']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
ok(!grain.redactGrainSecrets('رقم الدخول: ' + SECRET).includes(SECRET), 'grain redact رقم الدخول');
ok(!zoom.redactZoomSecrets('رقم الدخول: ' + SECRET).includes(SECRET), 'zoom redact رقم الدخول');
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('رقم الدخول'), 'py sanitize pin R64');
const clean = grain.sanitizeEntityForGrainPrivacy({ audioContent: 'T',
  meetingContent: 'T', callContent: 'T', lessonContent: 'T',
  turnContent: 'T', conversationTurns: 'T', speechTurns: 'T',
  rawDialogue: 'T', fullDialogue: 'T', dialogueBody: 'T',
  conversationBody: 'T', dialogueData: 'T', conversationData: 'T',
  dialoguePayload: 'T', dialogueRaw: 'T', dialogueVerbatim: 'T',
  spokenVerbatim: 'T', transcriptWordCount: 9,
  dialogueDuration: 7, keep: 1 });
for (const k of ['audioContent', 'meetingContent', 'callContent',
  'lessonContent', 'turnContent', 'conversationTurns', 'speechTurns',
  'rawDialogue', 'fullDialogue', 'dialogueBody', 'conversationBody',
  'dialogueData', 'conversationData', 'dialoguePayload',
  'dialogueRaw', 'dialogueVerbatim', 'spokenVerbatim']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptWordCount, 9, 'privacy transcriptWordCount kept');
eq(clean.dialogueDuration, 7, 'privacy dialogueDuration kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Access code: ', 'Entry code: ', 'Join code: ',
  'Meeting password: ', 'Room password: ', 'رقم الدخول: ',
  'كلمة سر الاجتماع: ', 'Zugangscode: ', 'Einwahlcode: ',
  'Meeting-Passwort: ', 'Raum-Passwort: ', 'Your code: ',
  'كودك: ', 'Dein Code: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.read.ai/analytics/meetings/abc',
  'https://meetgeek.ai/share/abc', 'https://app.sembly.ai/meeting/abc',
  'https://www.notta.ai/share/abc', 'https://my.sonix.ai/r/abc',
  'https://app.trint.com/share/abc',
  'https://www.happyscribe.com/transcriptions/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.read.ai/', 'https://meetgeek.ai/',
  'https://app.sembly.ai/', 'https://www.notta.ai/',
  'https://my.sonix.ai/', 'https://app.trint.com/',
  'https://www.happyscribe.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of update: 5 MB', 'Size of the update: 5 MB',
  'Total download size: 5 MB', 'Full download size: 5 MB',
  'Update download: 5 MB', 'Größe des Updates: 5 MB',
  'Größe der App: 5 MB', 'حجم تحديث البرنامج: 5 MB',
  '5 MB حجم التنزيل', '5 MB حجم الحزمة', '5 MB حجم الملف',
  '5 MB حجم البرنامج', '5 MB حجم التطبيق']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثانية عشرة ظهرا'), '12:00', 'الثانية عشرة ظهرا');
eq(zstd.normalize24HourTime('الواحدة ظهرا'), '13:00', 'الواحدة ظهرا');
eq(zstd.normalize24HourTime('الثانية ظهرا'), '14:00', 'الثانية ظهرا');
eq(zstd.normalize24HourTime('الثانية عشرة منتصف الليل'), '00:00', 'الثانية عشرة منتصف الليل');
eq(zstd.normalize24HourTime('الثانية عشرة والنصف ظهرا'), '12:30', 'الثانية عشرة والنصف ظهرا');
eq(zstd.normalize24HourTime('الواحدة والنصف ظهرا'), '13:30', 'الواحدة والنصف ظهرا');
eq(zstd.normalize24HourTime('الثانية والربع ظهرا'), '14:15', 'الثانية والربع ظهرا');
eq(zstd.normalize24HourTime('الثانية عشرة إلا ربع منتصف الليل'), '23:45', 'الثانية عشرة إلا ربع منتصف الليل');
eq(zstd.normalize24HourTime('الثالثة فجرا'), '03:00', 'الثالثة فجرا');
eq(zstd.normalize24HourTime('الرابعة فجرا'), '04:00', 'الرابعة فجرا');
eq(zstd.normalize24HourTime('الخامسة فجرا'), '05:00', 'الخامسة فجرا');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part #2', 'Teil #2', '{2/2}', '(2 of 2)',
  '[2 of 2]', '{2 of 2}', '(2 von 2)', 'Part: 2', 'Teil: 2',
  'Part=2', 'Part.2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('(?:Teil|Part)\\s*(?:#|:|=|\\.)')
  && pySrc.includes('\\{\\s*\\d+\\s*\\/\\s*\\d+')
  && pySrc.includes('[\\(\\[\\{]\\s*\\d+\\s+(?:of|von)'), 'py mirror suffix pin R64');
const storage: any = await import('../services/storageService');
for (const m of ['drive full', 'no storage left',
  'out of disk space', 'nicht genug Platz']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['delete-pending', 'حذف مؤجل', 'مؤجل الحذف',
  'löschbereit', 'zum-löschen-markiert']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['marked-for-archive', 'أرشفة مؤجلة',
  'archivierung-ausstehend', 'zum-archivieren']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round64Grain20261221: ${n} checks passed`);
