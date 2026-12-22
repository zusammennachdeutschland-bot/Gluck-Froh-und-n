import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R70 Grain/Zoom/sync/OTA/storage — NEW beyond R69:
 * (1) title Today's lesson covered/Lesson covered today/What we
 *     studied today/Heutige Lektion/Inhalt der heutigen Lektion
 *     kept as text; شرحنا إيه النهاردة:/أخدنا إيه النهاردة:/
 *     اللي خدناه في الحصة:/محتوى النهاردة:/عنوان درس النهاردة:
 *     dropped whole title.
 * (2) homework Tasks for home:/Übungen für daheim:/Hausaufgaben
 *     zu Hause:/Work to do at home:/Aufgabe zu Hause:/Homework
 *     exercises for home: labels kept.
 * (3) ممتاز أوي/شاطر أوي/رائع أوي/really excellent/extremely
 *     weak levels vanished.
 * (4) خلصت واجبها/أنجزت واجبها/كتبت واجبها/عملت واجبها/
 *     الواجب خلص كله/سلمت واجبها marks unmarked; ما خلصتش
 *     الواجب/لسه ما عملتش الواجب/الواجب لسه ما اتكتبش/لسه
 *     واجبها ناقص/ما سلمتش الواجب/ما أنجزتش واجبها unmarked.
 * (5) Kennwort für die Lektion:/Passwort für die Lektion:/
 *     Kennwort für den Kurs:/Passwort für den Kurs:/كلمة سر
 *     الكورس:/رمز دخول الكورس:/كود دخول الكورس:/كلمة مرور
 *     الكورس: leaked Grain+Zoom (+Python).
 * (6) audioTurn/meetingTurn/callTurn/lessonTurn/teacherTurn/
 *     studentTurn/dialogueSegment/speechSegment/voiceSegment/
 *     audioSegment/conversationSegment survived sync/backup
 *     privacy sanitize, while meetingTurnCount/
 *     dialogueSegmentCount/speechSegmentCount/segmentCount
 *     metadata must stay kept.
 * (7) Lektionspasswort:/Kurspasswort:/كلمة مرور الكورس:/رمز
 *     دخول الكورس:/Passwort für die Lektion:/كود دخول الكورس:
 *     (Grain+Zoom) labels glued.
 * (8) speechmatics share/gladia share/rev.ai transcript/balto
 *     share/observe call/cresta share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the newest app version:/Latest version
 *     package size:/حجم أحدث نسخة:/حجم الإصدار الأحدث:/Größe
 *     der aktuellsten Version:/Paketgröße der aktuellsten
 *     Version:/Größe des neuesten Pakets:/Latest app version
 *     size:' null.
 * (10) Zoom الثامنة إلا ستة عشر/إلا ست عشر مساء (and الا
 *     سبعة عشر, morning ثمانية عشر, وستة عشر, إلا تسعة عشر)
 *     fell back to 17:00.
 * (11) mirror 'Part«2'/'Part»2'/'Part‹2'/'Part›2'/'Part“2'/
 *     'Part”2'/'Part‘2'/'Part’2'/'Part„2'/'Part؛2'/'Part،2'/
 *     'Teil«2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota 'storage capacity is exhausted'/'disk
 *     capacity exhausted'/'Festplattenkapazität erschöpft'/
 *     القرص خلص/الذاكرة خلصانة/'no disk capacity'/'capacity
 *     is exhausted'/'Speicherkapazität ist erschöpft'
 *     unrecognised (no eviction).
 * (13) tombstone delete-scheduled/removal-scheduled/حذف مجدول/
 *     مجدولة للحذف/löschung-eingeplant/حذف مخطط له and
 *     archiving-scheduled/archive-in-progress/أرشفة مجدولة/
 *     مجدولة للأرشفة/archivierung-eingeplant/أرشفة مخططة
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round70Grain20261221.test.ts */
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
for (const l of ["Today's lesson covered", 'Lesson covered today',
  'What we studied today', 'Heutige Lektion',
  'Inhalt der heutigen Lektion', 'شرحنا إيه النهاردة',
  'أخدنا إيه النهاردة', 'اللي خدناه في الحصة', 'محتوى النهاردة',
  'عنوان درس النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Tasks for home: اكتب الكلمات',
  'Übungen für daheim: راجع الدرس', 'Hausaufgaben zu Hause: حل التمرين',
  'Work to do at home: ذاكر الدرس', 'Aufgabe zu Hause: احفظ الكلمات',
  'Homework exercises for home: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R70');
for (const [level, ar] of [['ممتاز أوي', 'ممتاز'],
  ['شاطر أوي', 'جيد جدًا'], ['رائع أوي', 'ممتاز'],
  ['really excellent', 'ممتاز'], ['extremely weak', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['خلصت واجبها', 'أنجزت واجبها', 'كتبت واجبها',
  'عملت واجبها', 'الواجب خلص كله', 'سلمت واجبها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما خلصتش الواجب', 'لسه ما عملتش الواجب',
  'الواجب لسه ما اتكتبش', 'لسه واجبها ناقص', 'ما سلمتش الواجب',
  'ما أنجزتش واجبها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für die Lektion', 'Passwort für die Lektion',
  'Kennwort für den Kurs', 'Passwort für den Kurs', 'كلمة سر الكورس',
  'رمز دخول الكورس', 'كود دخول الكورس', 'كلمة مرور الكورس']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر الكورس') && pySrc.includes('kennwort für die lektion'),
  'py sanitize pin R70');
const clean = grain.sanitizeEntityForGrainPrivacy({ audioTurn: 'T',
  meetingTurn: 'T', callTurn: 'T', lessonTurn: 'T', teacherTurn: 'T',
  studentTurn: 'T', dialogueSegment: 'T', speechSegment: 'T',
  voiceSegment: 'T', audioSegment: 'T', conversationSegment: 'T',
  meetingTurnCount: 4, dialogueSegmentCount: 5,
  speechSegmentCount: 6, segmentCount: 7, keep: 1 });
for (const k of ['audioTurn', 'meetingTurn', 'callTurn', 'lessonTurn',
  'teacherTurn', 'studentTurn', 'dialogueSegment', 'speechSegment',
  'voiceSegment', 'audioSegment', 'conversationSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.meetingTurnCount, 4, 'privacy meetingTurnCount kept');
eq(clean.dialogueSegmentCount, 5, 'privacy dialogueSegmentCount kept');
eq(clean.speechSegmentCount, 6, 'privacy speechSegmentCount kept');
eq(clean.segmentCount, 7, 'privacy segmentCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Lektionspasswort: ', 'Kurspasswort: ',
  'كلمة مرور الكورس: ', 'رمز دخول الكورس: ',
  'Passwort für die Lektion: ', 'كود دخول الكورس: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.speechmatics.com/share/abc',
  'https://app.gladia.io/share/abc', 'https://www.rev.ai/transcript/abc',
  'https://app.balto.ai/share/abc', 'https://app.observe.ai/call/abc',
  'https://app.cresta.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.speechmatics.com/', 'https://app.gladia.io/',
  'https://www.rev.ai/', 'https://app.balto.ai/',
  'https://app.observe.ai/', 'https://app.cresta.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest app version: 5 MB',
  'Latest version package size: 5 MB', 'حجم أحدث نسخة: 5 MB',
  'حجم الإصدار الأحدث: 5 MB', 'Größe der aktuellsten Version: 5 MB',
  'Paketgröße der aktuellsten Version: 5 MB',
  'Größe des neuesten Pakets: 5 MB', 'Latest app version size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا ستة عشر مساء'), '19:44', 'الثامنة إلا ستة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ست عشر مساء'), '19:44', 'الثامنة إلا ست عشر مساء');
eq(zstd.normalize24HourTime('الثامنة الا سبعة عشر مساء'), '19:43', 'الثامنة الا سبعة عشر مساء');
eq(zstd.normalize24HourTime('السابعة إلا ثمانية عشر صباحا'), '06:42', 'السابعة إلا ثمانية عشر صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة عشر مساء'), '20:16', 'الثامنة وستة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة عشر مساء'), '19:41', 'الثامنة إلا تسعة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part«2', 'Part»2', 'Part‹2', 'Part›2', 'Part“2',
  'Part”2', 'Part‘2', 'Part’2', 'Part„2', 'Part؛2', 'Part،2', 'Teil«2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && [...'•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶'].every((g) => pySrc.includes(g)) && pySrc.includes(String.raw`(?:\(|\)|\[|\]|{|}|\x22|,|\x27|«|»|‹|›|“|”|‘|’|„|؛|،`)
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R70');
const storage: any = await import('../services/storageService');
for (const m of ['storage capacity is exhausted',
  'disk capacity exhausted', 'Festplattenkapazität erschöpft',
  'القرص خلص', 'الذاكرة خلصانة', 'no disk capacity',
  'capacity is exhausted', 'Speicherkapazität ist erschöpft']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['delete-scheduled', 'removal-scheduled', 'حذف مجدول',
  'مجدولة للحذف', 'löschung-eingeplant', 'حذف مخطط له']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archiving-scheduled', 'archive-in-progress',
  'أرشفة مجدولة', 'مجدولة للأرشفة', 'archivierung-eingeplant',
  'أرشفة مخططة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round70Grain20261221: ${n} checks passed`);
