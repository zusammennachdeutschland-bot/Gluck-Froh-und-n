import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R68 Grain/Zoom/sync/OTA/storage — NEW beyond R67:
 * (1) title Content of today's lesson/Today's material/What we
 *     covered in class/Lesson material today/Thema von heute/
 *     Heute gelernter Stoff/In der heutigen Stunde besprochen
 *     kept as text; اللي شرحته النهاردة:/موضوع درس النهاردة:/
 *     درس اليوم كان:/اتشرح النهاردة:/أخدنا في الحصة:/
 *     اللي اتقال في الحصة: dropped whole title.
 * (2) homework Homework to complete at home:/Übungen für zu
 *     Hause:/المطلوب منزليا:/Exercises to complete at home:/
 *     Aufgaben für daheim: labels kept.
 * (3) ممتازة جدا/ضعيفة جدا/really good/very weak student/
 *     ausgezeichnet gemacht levels vanished.
 * (4) كمل الواجب/الواجب كامل/أنهى الواجب marks unmarked;
 *     الواجب ما خلصش/لسه ما كملش الواجب/الواجب لسه ناقص
 *     unmarked.
 * (5) Passwort für den Raum:/Kennwort für den Raum:/Passwort
 *     für die Stunde:/Kennwort für die Stunde:/رمز دخول
 *     الدرس:/كود دخول الدرس:/كلمة مرور الدرس:/باسورد
 *     الدرس:/رمز دخول اللقاء: leaked Grain+Zoom (+Python).
 * (6) verbatimSpeech/originalSpeech/turnSpeech/verbatim-
 *     Dialogue/verbatimConversation/speechBody/voiceBody/
 *     originalDialogue survived sync/backup privacy sanitize,
 *     while utteranceCount/captionWordCount/subtitleWordCount
 *     metadata must stay kept.
 * (7) Sitzungspasswort:/Raumpasswort:/كلمة مرور الاجتماع:/
 *     رمز دخول الدرس:/Passwort für den Raum: (Grain+Zoom)
 *     labels glued.
 * (8) wudpecker meeting/nyota meeting/hyprnote note/spellar
 *     share/meetily share/assemblyai share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of update package:/App package size:/حجم
 *     حزمة النسخة:/حجم التحديث الجديد:/Größe des Update-
 *     Pakets:/Update-Paketgröße:/Größe der neuen Version:'
 *     null.
 * (10) Zoom الثامنة إلا خمسة وخمسين/إلا خمسة وأربعين مساء
 *     (and الا spelling, morning) fell back to 17:00.
 * (11) mirror 'Part?2'/'Part\2'/'Part<2'/'Part>2'/'Teil?2'
 *     suffix polluted group core+runner+Python. '(Part-2)'
 *     stays terminal.
 * (12) storage quota 'no disk space'/التخزين انتهى/الذاكرة
 *     انتهت/'insufficient disk'/'storage space is exhausted'/
 *     'kein Festplattenplatz'/'Festplattenplatz erschöpft'/
 *     القرص امتلأ unrecognised (no eviction).
 * (13) tombstone منتظرة الحذف/حذف قيد التنفيذ/löschen-
 *     ausstehend/removal-awaiting/منتظر حذف and archive-
 *     awaiting/منتظر الأرشفة/archivierungsbereit/zur-
 *     archivierung-markiert status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round68Grain20261221.test.ts */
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
for (const l of ["Content of today's lesson", "Today's material",
  'What we covered in class', 'Lesson material today',
  'Thema von heute', 'Heute gelernter Stoff',
  'In der heutigen Stunde besprochen',
  'اللي شرحته النهاردة', 'موضوع درس النهاردة', 'درس اليوم كان',
  'اتشرح النهاردة', 'أخدنا في الحصة', 'اللي اتقال في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework to complete at home: اقرأ النص',
  'Übungen für zu Hause: اكتب الكلمات', 'المطلوب منزليا: حل التمرين',
  'Exercises to complete at home: راجع الدرس',
  'Aufgaben für daheim: احفظ الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس|احفظ الكلمات',
  'composer homework labels R68');
for (const [level, ar] of [['ممتازة جدا', 'ممتاز'],
  ['ضعيفة جدا', 'يحتاج دعم'], ['really good', 'جيد جدًا'],
  ['very weak student', 'يحتاج دعم'],
  ['ausgezeichnet gemacht', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['كمل الواجب', 'الواجب كامل', 'أنهى الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['الواجب ما خلصش', 'لسه ما كملش الواجب', 'الواجب لسه ناقص']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Passwort für den Raum', 'Kennwort für den Raum',
  'Passwort für die Stunde', 'Kennwort für die Stunde',
  'رمز دخول الدرس', 'كود دخول الدرس', 'كلمة مرور الدرس',
  'باسورد الدرس', 'رمز دخول اللقاء']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('رمز دخول الدرس') && pySrc.includes('passwort für den raum'),
  'py sanitize pin R68');
const clean = grain.sanitizeEntityForGrainPrivacy({ verbatimSpeech: 'T',
  originalSpeech: 'T', turnSpeech: 'T', verbatimDialogue: 'T',
  verbatimConversation: 'T', speechBody: 'T', voiceBody: 'T',
  originalDialogue: 'T',
  utteranceCount: 9, captionWordCount: 3,
  subtitleWordCount: 2, keep: 1 });
for (const k of ['verbatimSpeech', 'originalSpeech', 'turnSpeech',
  'verbatimDialogue', 'verbatimConversation', 'speechBody',
  'voiceBody', 'originalDialogue']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.utteranceCount, 9, 'privacy utteranceCount kept');
eq(clean.captionWordCount, 3, 'privacy captionWordCount kept');
eq(clean.subtitleWordCount, 2, 'privacy subtitleWordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Sitzungspasswort: ', 'Raumpasswort: ',
  'كلمة مرور الاجتماع: ', 'رمز دخول الدرس: ',
  'Passwort für den Raum: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.wudpecker.io/meeting/abc',
  'https://app.nyota.ai/meeting/abc', 'https://app.hyprnote.com/note/abc',
  'https://app.spellar.ai/share/abc', 'https://app.meetily.ai/share/abc',
  'https://app.assemblyai.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.wudpecker.io/', 'https://app.nyota.ai/',
  'https://app.hyprnote.com/', 'https://app.spellar.ai/',
  'https://app.meetily.ai/', 'https://app.assemblyai.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of update package: 5 MB',
  'App package size: 5 MB', 'حجم حزمة النسخة: 5 MB',
  'حجم التحديث الجديد: 5 MB', 'Größe des Update-Pakets: 5 MB',
  'Update-Paketgröße: 5 MB', 'Größe der neuen Version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا خمسة وخمسين مساء'), '19:05', 'الثامنة إلا خمسة وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا خمسة وأربعين مساء'), '19:15', 'الثامنة إلا خمسة وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة الا خمسة وخمسين مساء'), '19:05', 'الثامنة الا خمسة وخمسين مساء');
eq(zstd.normalize24HourTime('السابعة إلا خمسة وأربعين صباحا'), '06:15', 'السابعة إلا خمسة وأربعين صباحا');
eq(zstd.normalize24HourTime('الثامنة وخمسة وخمسين مساء'), '20:55', 'الثامنة وخمسة وخمسين مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part?2', 'Part\\2', 'Part<2', 'Part>2', 'Teil?2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R68');
const storage: any = await import('../services/storageService');
for (const m of ['no disk space', 'التخزين انتهى', 'الذاكرة انتهت',
  'insufficient disk', 'storage space is exhausted',
  'kein Festplattenplatz', 'Festplattenplatz erschöpft',
  'القرص امتلأ']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['منتظرة الحذف', 'حذف قيد التنفيذ',
  'löschen-ausstehend', 'removal-awaiting', 'منتظر حذف']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archive-awaiting', 'منتظر الأرشفة',
  'archivierungsbereit', 'zur-archivierung-markiert']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round68Grain20261221: ${n} checks passed`);
