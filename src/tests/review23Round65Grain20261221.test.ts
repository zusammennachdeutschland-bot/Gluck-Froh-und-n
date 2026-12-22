import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R65 Grain/Zoom/sync/OTA/storage — NEW beyond R64:
 * (1) title In today's class/What we did today/Today's class
 *     topic/Lesson content today/Heute besprochen/In der
 *     heutigen Lektion/Was wir heute gelernt haben/Today in
 *     class/Class content today/Heutiger Unterricht/Unterricht
 *     heute kept as text; النهارده درسنا:/درسنا النهارده:/
 *     اللي أخدناه اليوم:/موضوع حصة اليوم:/شرحنا في الحصة:/
 *     اتكلمنا النهارده عن: dropped whole title.
 * (2) homework Homework for home:/Practice for home:/
 *     Assignment at home:/اكتب في البيت:/ذاكر في البيت:/
 *     حل الواجب في البيت:/واجب للحصة اللي جاية:/
 *     تمرين للحصة اللي جاية: labels kept.
 * (3) شاطر جدا/متشتت/بيتحسن/ضعيف جدا/هادئ جدا/نشيط جدا/
 *     very shy/very focused/extremely good/sehr fleißig/sehr
 *     konzentriert/unaufmerksam/laut/leise levels vanished.
 * (4) خلص الواجب/أنجز الواجب/homework done marks unmarked;
 *     ما عملش الواجب/didn't do the homework/Hausaufgabe nicht
 *     erledigt/الواجب غير مكتمل/واجبه ناقص unmarked.
 * (5) كلمة دخول الاجتماع:/كلمة دخول الغرفة:/كلمة سر الغرفة:/
 *     باسورد الغرفة:/رمز الغرفة:/كود الغرفة:/
 *     Zugangspasswort:/Raumpasswort:/Meetingpasswort: leaked
 *     Grain+Zoom (+Python).
 * (6) rawSpeech/speechRaw/voiceRaw/wordForWord/speechPayload/
 *     voicePayload/turnsText/verbatim/speech survived sync/
 *     backup privacy sanitize, while transcriptSpeakerCount
 *     metadata was stripped.
 * (7) Passcode:/Meeting code:/Room code:/كود الاجتماع:/
 *     كلمة دخول:/Meeting-Code:/Raumcode:/Beitrittscode:/
 *     رمز الاجتماع:/كود الغرفة: (Grain+Zoom) labels glued.
 * (8) avoma meetings/chorus meeting/gong call/airgram share/
 *     supernormal meeting/meetjamie share/bluedot share/
 *     meetgeek meeting recording links unharvestable;
 *     homepages skipped. Drive material-only.
 * (9) OTA 'Download size of update:/Update file size:/App
 *     update size:/Size to download:/Update download size:/
 *     حجم ملف التحديث:/حجم تنزيل التحديث:/حجم تحديث التطبيق:'
 *     null.
 * (10) Zoom الثانية عشرة ظهرًا, الواحدة/الثانية بعد الظهر,
 *     الثالثة عصرا, الرابعة عصراً, السادسة/الثانية عشرة قبل
 *     الظهر, الواحدة والنصف بعد الظهر, الثالثة والربع عصرا,
 *     الثامنة إلا ربع في المساء, السابعة في الصباح fell back
 *     to 17:00.
 * (11) mirror 'Part~2'/'Part|2'/'Part/2'/'Teil/2'/'Part+2'/
 *     'Part:2/2'/'الجزء-2'/'الجزء: 2' suffix polluted group
 *     core+runner+Python. '(Part-2)' stays terminal.
 * (12) storage quota 'no room on device'/'no room to write'/
 *     'out of room' unrecognised (no eviction).
 * (13) tombstone حذف منتظر/zum-loeschen/delete-queued and
 *     zum-archivieren-markiert/archive-queued/queued-for-
 *     archive/أرشفة منتظرة status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round65Grain20261221.test.ts */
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
for (const l of ["In today's class", 'What we did today',
  "Today's class topic", 'Lesson content today',
  'Heute besprochen', 'In der heutigen Lektion',
  'Was wir heute gelernt haben', 'Today in class',
  'Class content today', 'Heutiger Unterricht',
  'Unterricht heute', 'النهارده درسنا', 'درسنا النهارده',
  'اللي أخدناه اليوم', 'موضوع حصة اليوم', 'شرحنا في الحصة',
  'اتكلمنا النهارده عن']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework for home: اقرأ النص',
  'Practice for home: اكتب الكلمات',
  'Assignment at home: حل التمرين', 'اكتب في البيت: راجع الدرس',
  'ذاكر في البيت: احفظ الكلمات', 'حل الواجب في البيت: اكتب الجمل',
  'واجب للحصة اللي جاية: اقرأ الحوار',
  'تمرين للحصة اللي جاية: حل الأسئلة']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس|احفظ الكلمات|اكتب الجمل|اقرأ الحوار|حل الأسئلة',
  'composer homework labels R65');
for (const [level, ar] of [['شاطر جدا', 'جيد جدًا'],
  ['متشتت', 'يحتاج دعم'], ['بيتحسن', 'في تطور'],
  ['ضعيف جدا', 'يحتاج دعم'], ['هادئ جدا', 'في تطور'],
  ['نشيط جدا', 'جيد'], ['very shy', 'في تطور'],
  ['very focused', 'جيد'], ['extremely good', 'ممتاز'],
  ['sehr fleißig', 'جيد'], ['sehr konzentriert', 'جيد'],
  ['unaufmerksam', 'يحتاج دعم'], ['laut', 'يحتاج دعم'],
  ['leise', 'في تطور']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['خلص الواجب', 'أنجز الواجب', 'homework done']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما عملش الواجب', "didn't do the homework",
  'Hausaufgabe nicht erledigt', 'الواجب غير مكتمل', 'واجبه ناقص']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة دخول الاجتماع', 'كلمة دخول الغرفة',
  'كلمة سر الغرفة', 'باسورد الغرفة', 'رمز الغرفة', 'كود الغرفة',
  'Zugangspasswort', 'Raumpasswort', 'Meetingpasswort']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة دخول الاجتماع') && pySrc.includes('zugangspasswort'),
  'py sanitize pin R65');
const clean = grain.sanitizeEntityForGrainPrivacy({ rawSpeech: 'T',
  speechRaw: 'T', voiceRaw: 'T', wordForWord: 'T',
  speechPayload: 'T', voicePayload: 'T', turnsText: 'T',
  verbatim: 'T', speech: 'T', transcriptSpeakerCount: 9,
  speechWordCount: 7, keep: 1 });
for (const k of ['rawSpeech', 'speechRaw', 'voiceRaw', 'wordForWord',
  'speechPayload', 'voicePayload', 'turnsText', 'verbatim', 'speech']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptSpeakerCount, 9, 'privacy transcriptSpeakerCount kept');
eq(clean.speechWordCount, 7, 'privacy speechWordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Passcode: ', 'Meeting code: ', 'Room code: ',
  'كود الاجتماع: ', 'كلمة دخول: ', 'Meeting-Code: ', 'Raumcode: ',
  'Beitrittscode: ', 'رمز الاجتماع: ', 'كود الغرفة: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.avoma.com/meetings/abc',
  'https://chorus.ai/meeting/abc', 'https://app.gong.io/call/abc',
  'https://www.airgram.io/share/abc',
  'https://app.supernormal.com/meeting/abc',
  'https://www.meetjamie.ai/share/abc',
  'https://www.bluedothq.com/share/abc',
  'https://app.bluedot.so/share/abc',
  'https://meetgeek.ai/meeting/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.avoma.com/', 'https://chorus.ai/',
  'https://app.gong.io/', 'https://www.airgram.io/',
  'https://app.supernormal.com/', 'https://www.meetjamie.ai/',
  'https://www.bluedothq.com/', 'https://app.bluedot.so/',
  'https://meetgeek.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Download size of update: 5 MB',
  'Update file size: 5 MB', 'App update size: 5 MB',
  'Size to download: 5 MB', 'Update download size: 5 MB',
  'حجم ملف التحديث: 5 MB', 'حجم تنزيل التحديث: 5 MB',
  'حجم تحديث التطبيق: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثانية عشرة ظهرًا'), '12:00', 'الثانية عشرة ظهرًا');
eq(zstd.normalize24HourTime('الواحدة بعد الظهر'), '13:00', 'الواحدة بعد الظهر');
eq(zstd.normalize24HourTime('الثانية بعد الظهر'), '14:00', 'الثانية بعد الظهر');
eq(zstd.normalize24HourTime('الثالثة عصرا'), '15:00', 'الثالثة عصرا');
eq(zstd.normalize24HourTime('الرابعة عصراً'), '16:00', 'الرابعة عصراً');
eq(zstd.normalize24HourTime('السادسة قبل الظهر'), '06:00', 'السادسة قبل الظهر');
eq(zstd.normalize24HourTime('الثانية عشرة قبل الظهر'), '00:00', 'الثانية عشرة قبل الظهر');
eq(zstd.normalize24HourTime('الواحدة والنصف بعد الظهر'), '13:30', 'الواحدة والنصف بعد الظهر');
eq(zstd.normalize24HourTime('الثالثة والربع عصرا'), '15:15', 'الثالثة والربع عصرا');
eq(zstd.normalize24HourTime('الثامنة إلا ربع في المساء'), '19:45', 'الثامنة إلا ربع في المساء');
eq(zstd.normalize24HourTime('السابعة في الصباح'), '07:00', 'السابعة في الصباح');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part~2', 'Part|2', 'Part/2', 'Teil/2', 'Part+2',
  'Part:2/2', 'الجزء-2', 'الجزء: 2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('[-_~|/+:@%&;?<>\\\\]?')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R65');
const storage: any = await import('../services/storageService');
for (const m of ['no room on device', 'no room to write', 'out of room']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['حذف منتظر', 'zum-loeschen', 'delete-queued']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['zum-archivieren-markiert', 'archive-queued',
  'queued-for-archive', 'أرشفة منتظرة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round65Grain20261221: ${n} checks passed`);
