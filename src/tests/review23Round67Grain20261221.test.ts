import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R67 Grain/Zoom/sync/OTA/storage — NEW beyond R66:
 * (1) title Material/Topics covered today/In today's session/
 *     Session content today/Heutiger Stoff/Stoff der heutigen
 *     Stunde/In der heutigen Sitzung/Was heute gelernt wurde
 *     kept as text; اللي أخدناه النهاردة:/موضوع حصة النهاردة:/
 *     شرحنا النهاردة:/اتعلمنا النهاردة:/درسنا النهاردة:
 *     dropped whole title.
 * (2) homework Exercises to do at home:/Hausaufgabe für
 *     daheim:/المطلوب في البيت:/واجب للمنزل:/تدريب للمنزل:
 *     labels kept.
 * (3) ممتاز جدا جدا/شاطرة جدا/very good student/quite weak/
 *     sehr gut gemacht levels vanished.
 * (4) عمل الواجب كله/الواجب معمول marks unmarked;
 *     الواجب لسه ما اتعملش/لسه معملش الواجب unmarked.
 * (5) Passwort für die Sitzung:/Kennwort für die Sitzung:/
 *     Raumkennwort:/beitrittspasswort: and كلمة مرور الحصة:/
 *     رمز دخول الحصة:/كود دخول الحصة:/باسورد الحصة:/
 *     رمز دخول الغرفة: leaked Grain+Zoom (+Python).
 * (6) speakerSpeech/teacherSpeech/studentSpeech/fullSpeech/
 *     dialogueVerbatim/conversationVerbatim/verbatimTurns/
 *     originalVoice survived sync/backup privacy sanitize,
 *     while utteranceWordCount/captionSpeakerCount/
 *     subtitleSpeakerCount metadata was stripped.
 * (7) Meeting passcode:/Sitzungscode:/Raumkennwort:/
 *     كلمة مرور الغرفة:/رمز دخول الاجتماع: (Grain+Zoom)
 *     labels glued.
 * (8) tactiq meeting/voicenotes note/plaud share/limitless
 *     share/clari call/dovetail share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the app update:/App update download
 *     size:/حجم النسخة الجديدة:/حجم ملف النسخة:/Größe des
 *     App-Updates:/App-Update-Größe:/Downloadgröße des
 *     Updates:' null.
 * (10) Zoom الثامنة وأربعين/وخمسة وتلاتين/وتلاتين/إلا
 *     أربعين/إلا خمسة وتلاتين مساء fell back to 17:00.
 * (11) mirror 'Part^2'/'Part*2'/'Part$2'/'Part!2'/'Teil^2'
 *     suffix polluted group core+runner+Python. '(Part-2)'
 *     stays terminal.
 * (12) storage quota 'storage is exhausted'/'no space
 *     remaining'/'insufficient disk space'/التخزين خلص/
 *     الذاكرة خلصت/'Speicherplatz ist erschöpft'/'Speicher
 *     ist erschöpft' unrecognised (no eviction).
 * (13) tombstone deletion-awaiting/removal-queued/queued-
 *     for-removal/منتظر الحذف/ausstehendes-löschen and
 *     archival-queued/queued-for-archival/منتظرة الأرشفة/
 *     ausstehende-archivierung status sync tombstones
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round67Grain20261221.test.ts */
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
for (const l of ['Material covered today', 'Topics covered today',
  "In today's session", 'Session content today', 'Heutiger Stoff',
  'Stoff der heutigen Stunde', 'In der heutigen Sitzung',
  'Was heute gelernt wurde',
  'اللي أخدناه النهاردة', 'موضوع حصة النهاردة', 'شرحنا النهاردة',
  'اتعلمنا النهاردة', 'درسنا النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Exercises to do at home: اقرأ النص',
  'Hausaufgabe für daheim: اكتب الكلمات', 'المطلوب في البيت: حل التمرين',
  'واجب للمنزل: راجع الدرس', 'تدريب للمنزل: احفظ الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس|احفظ الكلمات',
  'composer homework labels R67');
for (const [level, ar] of [['ممتاز جدا جدا', 'ممتاز'],
  ['شاطرة جدا', 'جيد جدًا'], ['very good student', 'جيد جدًا'],
  ['quite weak', 'يحتاج دعم'], ['sehr gut gemacht', 'جيد جدًا']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['عمل الواجب كله', 'الواجب معمول']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['الواجب لسه ما اتعملش', 'لسه معملش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Passwort für die Sitzung', 'Kennwort für die Sitzung',
  'Raumkennwort', 'beitrittspasswort', 'كلمة مرور الحصة',
  'رمز دخول الحصة', 'كود دخول الحصة', 'باسورد الحصة',
  'رمز دخول الغرفة']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة مرور الحصة') && pySrc.includes('passwort für die sitzung'),
  'py sanitize pin R67');
const clean = grain.sanitizeEntityForGrainPrivacy({ speakerSpeech: 'T',
  teacherSpeech: 'T', studentSpeech: 'T', fullSpeech: 'T',
  dialogueVerbatim: 'T', conversationVerbatim: 'T',
  verbatimTurns: 'T', originalVoice: 'T',
  utteranceWordCount: 9, captionSpeakerCount: 3,
  subtitleSpeakerCount: 2, keep: 1 });
for (const k of ['speakerSpeech', 'teacherSpeech', 'studentSpeech',
  'fullSpeech', 'dialogueVerbatim', 'conversationVerbatim',
  'verbatimTurns', 'originalVoice']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.utteranceWordCount, 9, 'privacy utteranceWordCount kept');
eq(clean.captionSpeakerCount, 3, 'privacy captionSpeakerCount kept');
eq(clean.subtitleSpeakerCount, 2, 'privacy subtitleSpeakerCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Meeting passcode: ', 'Sitzungscode: ',
  'Raumkennwort: ', 'كلمة مرور الغرفة: ', 'رمز دخول الاجتماع: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.tactiq.io/meeting/abc',
  'https://voicenotes.com/note/abc', 'https://app.plaud.ai/share/abc',
  'https://limitless.ai/share/abc', 'https://app.clari.com/call/abc',
  'https://app.dovetail.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.tactiq.io/', 'https://voicenotes.com/',
  'https://app.plaud.ai/', 'https://limitless.ai/',
  'https://app.clari.com/', 'https://app.dovetail.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the app update: 5 MB',
  'App update download size: 5 MB', 'حجم النسخة الجديدة: 5 MB',
  'حجم ملف النسخة: 5 MB', 'Größe des App-Updates: 5 MB',
  'App-Update-Größe: 5 MB', 'Downloadgröße des Updates: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وأربعين دقيقة مساء'), '20:40', 'الثامنة وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسة وتلاتين مساء'), '20:35', 'الثامنة وخمسة وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة وتلاتين مساء'), '20:30', 'الثامنة وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا أربعين مساء'), '19:20', 'الثامنة إلا أربعين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا خمسة وتلاتين مساء'), '19:25', 'الثامنة إلا خمسة وتلاتين مساء');
eq(zstd.normalize24HourTime('السابعة وأربعين صباحا'), '07:40', 'السابعة وأربعين صباحا');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part^2', 'Part*2', 'Part$2', 'Part!2', 'Teil^2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R67');
const storage: any = await import('../services/storageService');
for (const m of ['storage is exhausted', 'no space remaining',
  'insufficient disk space', 'التخزين خلص', 'الذاكرة خلصت',
  'Speicherplatz ist erschöpft', 'Speicher ist erschöpft']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deletion-awaiting', 'removal-queued',
  'queued-for-removal', 'منتظر الحذف', 'ausstehendes-löschen']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archival-queued', 'queued-for-archival',
  'منتظرة الأرشفة', 'ausstehende-archivierung']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round67Grain20261221: ${n} checks passed`);
