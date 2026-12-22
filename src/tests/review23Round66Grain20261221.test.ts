import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R66 Grain/Zoom/sync/OTA/storage — NEW beyond R65:
 * (1) title What was covered today/Covered in class/In class
 *     we covered/Class topic today/Thema der heutigen Stunde/
 *     In der Stunde besprochen/Was heute besprochen wurde/
 *     Stoff von heute kept as text; محتوى حصة النهاردة:/
 *     اللي درسناه النهاردة:/درس النهاردة كان عن:/شرح النهاردة:/
 *     اللي اتشرح النهاردة: dropped whole title.
 * (2) homework Exercises for home:/Hausaufgabe zu Hause:/
 *     الواجب للبيت:/اكتب الواجب: labels kept.
 * (3) جيد جدا جدا/مجتهد جدا/مش مركز/خجول جدا/excellent
 *     student/quite good levels vanished.
 * (4) عمل الواجب/الواجب اتعمل marks unmarked; معملش الواجب/
 *     الواجب مش معمول unmarked.
 * (5) كلمة مرور الغرفة:/رمز دخول الاجتماع:/كود دخول
 *     الاجتماع:/Passwort für das Meeting:/Passcode for
 *     meeting: leaked Grain+Zoom (+Python).
 * (6) meetingSpeech/callSpeech/lessonSpeech/audioSpeech/
 *     rawVoice/voiceVerbatim/speechVerbatim/rawTurns/
 *     turnsRaw/dialogueSpeech/conversationSpeech survived
 *     sync/backup privacy sanitize, while
 *     transcriptDurationSec/captionDurationSec/
 *     utteranceDurationSec metadata was stripped.
 * (7) باسورد:/Meeting-Kennwort:/Room passcode:/رمز الغرفة:/
 *     كلمة سر الغرفة: (Grain+Zoom) labels glued.
 * (8) granola note/krisp meeting/circleback meeting/
 *     meetrecord share/fellow meeting/scribbl share/read.ai
 *     meeting recording links unharvestable; homepages
 *     skipped. Drive material-only.
 * (9) OTA 'File size of update:/Update package size:/
 *     حجم حزمة التحديث:/حجم نسخة التحديث:/Größe der
 *     Aktualisierung:/Aktualisierungsgröße:' null.
 * (10) Zoom الثامنة والثلث/وثلث/إلا ثلث/إلا الثلث مساء fell
 *     back to 17:00.
 * (11) mirror 'Part@2'/'Part%2'/'Part&2'/'Part;2'/'Teil@2'
 *     suffix polluted group core+runner+Python. '(Part-2)'
 *     stays terminal.
 * (12) storage quota 'exceeded storage capacity'/'cannot
 *     write: no space'/المساحة نفدت/نفدت المساحة/
 *     'Speicherplatz voll' unrecognised (no eviction).
 * (13) tombstone awaiting-delete/حذف قيد الانتظار/في انتظار
 *     الحذف/zum-löschen-bereit and archiving-pending/
 *     pending-archiving/awaiting-archiving/أرشفة قيد
 *     الانتظار/في انتظار الأرشفة/archivbereit/
 *     zum-archivieren-bereit status sync tombstones
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round66Grain20261221.test.ts */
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
for (const l of ['What was covered today', 'Covered in class',
  'In class we covered', 'Class topic today',
  'Thema der heutigen Stunde', 'In der Stunde besprochen',
  'Was heute besprochen wurde', 'Stoff von heute',
  'محتوى حصة النهاردة', 'اللي درسناه النهاردة',
  'درس النهاردة كان عن', 'شرح النهاردة', 'اللي اتشرح النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Exercises for home: اقرأ النص',
  'Hausaufgabe zu Hause: اكتب الكلمات', 'الواجب للبيت: حل التمرين',
  'اكتب الواجب: راجع الدرس']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس',
  'composer homework labels R66');
for (const [level, ar] of [['جيد جدا جدا', 'جيد جدًا'],
  ['مجتهد جدا', 'جيد'], ['مش مركز', 'يحتاج دعم'],
  ['خجول جدا', 'في تطور'], ['excellent student', 'ممتاز'],
  ['quite good', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['عمل الواجب', 'الواجب اتعمل']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['معملش الواجب', 'الواجب مش معمول']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة مرور الغرفة', 'رمز دخول الاجتماع',
  'كود دخول الاجتماع', 'Passwort für das Meeting',
  'Passcode for meeting']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة مرور الغرفة') && pySrc.includes('passwort für das meeting'),
  'py sanitize pin R66');
const clean = grain.sanitizeEntityForGrainPrivacy({ meetingSpeech: 'T',
  callSpeech: 'T', lessonSpeech: 'T', audioSpeech: 'T',
  rawVoice: 'T', voiceVerbatim: 'T', speechVerbatim: 'T',
  rawTurns: 'T', turnsRaw: 'T', dialogueSpeech: 'T',
  conversationSpeech: 'T', transcriptDurationSec: 9,
  captionDurationSec: 8, utteranceDurationSec: 7, keep: 1 });
for (const k of ['meetingSpeech', 'callSpeech', 'lessonSpeech',
  'audioSpeech', 'rawVoice', 'voiceVerbatim', 'speechVerbatim',
  'rawTurns', 'turnsRaw', 'dialogueSpeech', 'conversationSpeech']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptDurationSec, 9, 'privacy transcriptDurationSec kept');
eq(clean.captionDurationSec, 8, 'privacy captionDurationSec kept');
eq(clean.utteranceDurationSec, 7, 'privacy utteranceDurationSec kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['باسورد: ', 'Meeting-Kennwort: ',
  'Room passcode: ', 'رمز الغرفة: ', 'كلمة سر الغرفة: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.granola.ai/note/abc',
  'https://notes.granola.ai/d/abc', 'https://app.krisp.ai/meeting/abc',
  'https://app.circleback.ai/meeting/abc',
  'https://app.meetrecord.com/share/abc',
  'https://app.fellow.app/meeting/abc',
  'https://app.scribbl.co/share/abc',
  'https://read.ai/meeting/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.granola.ai/', 'https://app.krisp.ai/',
  'https://app.circleback.ai/', 'https://app.meetrecord.com/',
  'https://app.fellow.app/', 'https://app.scribbl.co/',
  'https://read.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['File size of update: 5 MB',
  'Update package size: 5 MB', 'حجم حزمة التحديث: 5 MB',
  'حجم نسخة التحديث: 5 MB', 'Größe der Aktualisierung: 5 MB',
  'Aktualisierungsgröße: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة والثلث مساء'), '20:20', 'الثامنة والثلث مساء');
eq(zstd.normalize24HourTime('الثامنة وثلث مساء'), '20:20', 'الثامنة وثلث مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلث مساء'), '19:40', 'الثامنة إلا ثلث مساء');
eq(zstd.normalize24HourTime('الثامنة إلا الثلث مساء'), '19:40', 'الثامنة إلا الثلث مساء');
eq(zstd.normalize24HourTime('السابعة والثلث صباحا'), '07:20', 'السابعة والثلث صباحا');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part@2', 'Part%2', 'Part&2', 'Part;2', 'Teil@2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('[-_~|/+:@%&;?<>\\\\]?')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R66');
const storage: any = await import('../services/storageService');
for (const m of ['exceeded storage capacity', 'cannot write: no space',
  'المساحة نفدت', 'نفدت المساحة', 'Speicherplatz voll']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['awaiting-delete', 'حذف قيد الانتظار',
  'في انتظار الحذف', 'zum-löschen-bereit']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archiving-pending', 'pending-archiving',
  'awaiting-archiving', 'أرشفة قيد الانتظار', 'في انتظار الأرشفة',
  'archivbereit', 'zum-archivieren-bereit']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round66Grain20261221: ${n} checks passed`);
