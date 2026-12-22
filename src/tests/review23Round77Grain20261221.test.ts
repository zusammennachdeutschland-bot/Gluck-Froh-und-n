import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R77 Grain/Zoom/sync/OTA/storage — NEW beyond R76:
 * (1) title What we covered in class today/
 *     اللي أخدناه النهاردة في الحصة kept as text.
 * (2) homework Homework to finish at home/
 *     Übungsaufgabe für zuhause labels kept.
 * (3) ممتاز أوي/سيئ أوي/incredibly outstanding levels vanished.
 * (4) أخدت واجبه marks unmarked;
 *     لسه ما أخدتش واجبه unmarked (not done).
 * (5) Kennwort für den Livekurs:/كلمة سر الكورس المباشر: leaked
 *     Grain+Zoom (+Python).
 * (6) mentorSegment/tutorTurn survived sync/backup privacy
 *     sanitize, while mentorSegmentCount/tutorTurnCount kept.
 * (7) Livekurskennwort:/كلمة سر الكورس المباشر: (Grain+Zoom)
 *     labels glued.
 * (8) midjourney/stability/playgroundai/lexica share recording
 *     links unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the newest app build:/
 *     حجم أحدث بيلد من التطبيق:' null.
 * (10) Zoom الثامنة إلا ثلاث وخمسون فصحى مساء fell back
 *     (ثلاثة وخمسون/إلا اثنان وخمسون neighbours already pass).
 * (11) mirror dash-less 'Gruppe A Part➬2'/'Teil➬2' (U+27AC)
 *     suffix polluted group core+runner+Python; dashed form
 *     neighbour passes. '(Part-2)' stays terminal.
 * (12) storage quota امتلأت تماما مساحة التخزين/
 *     مليانة ذاكرة التخزين unrecognised (no eviction);
 *     مساحة التخزين امتلأت تماما/ذاكرة التخزين مليانة pass.
 * (13) tombstone erase-wanted/محو مطلوب and hold-wanted
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round77Grain20261221.test.ts */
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
for (const l of ['What we covered in class today',
  'اللي أخدناه النهاردة في الحصة',
  'What we studied today',
  'اللي درسناه النهاردة في الدرس']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework to finish at home: اكتب الكلمات',
  'Übungsaufgabe für zuhause: راجع الدرس',
  'Exercise to complete at home: حل التمرين']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين',
  'composer homework labels R77');
for (const [level, ar] of [['ممتاز أوي', 'ممتاز'],
  ['سيئ أوي', 'يحتاج دعم'],
  ['incredibly outstanding', 'ممتاز'],
  ['رائع أوي', 'ممتاز'], ['ضعيف أوي', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'أخدت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes أخدت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما أخدتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما أخدتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'درست واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour درست واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما درستش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما درستش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für den Livekurs', 'Passwort für den Livekurs',
  'كلمة سر الكورس المباشر',
  'Kennwort für den Videokurs',
  'كلمة سر كورس الفيديو']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kennwort für den livekurs')
  && pySrc.includes('كلمة سر الكورس المباشر'),
  'py sanitize pin R77');
const clean = grain.sanitizeEntityForGrainPrivacy({ mentorSegment: 'T',
  tutorTurn: 'T', mentorTurn: 'T',
  mentorSegmentCount: 4, tutorTurnCount: 5, keep: 1 });
for (const k of ['mentorSegment', 'tutorTurn', 'mentorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.mentorSegmentCount, 4, 'privacy mentorSegmentCount kept');
eq(clean.tutorTurnCount, 5, 'privacy tutorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Livekurskennwort: ', 'Livekurspasswort: ',
  'Kennwort für den Livekurs: ',
  'كلمة سر الكورس المباشر: ',
  'Videokurspasswort: ', 'كلمة سر الكورس: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://midjourney.com/share/abc',
  'https://stability.ai/share/abc',
  'https://playgroundai.com/share/abc',
  'https://lexica.art/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://midjourney.com/', 'https://stability.ai/',
  'https://playgroundai.com/', 'https://lexica.art/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest app build: 5 MB',
  'حجم أحدث بيلد من التطبيق: 5 MB',
  'Size of the latest app version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاث وخمسون مساء'), '19:07', 'الثامنة إلا ثلاث وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثة وخمسون مساء'), '19:07', 'الثامنة إلا ثلاثة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا اثنان وخمسون مساء'), '19:08', 'الثامنة إلا اثنان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا تلاتة وخمسون مساء'), '19:07', 'الثامنة إلا تلاتة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➬2', 'Teil➬2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➬2', 'Teil➬2', 'Part➫2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➬')
  && pySrc.includes('➬')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R77');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماما مساحة التخزين',
  'مليانة ذاكرة التخزين',
  'مساحة التخزين امتلأت تماما',
  'ذاكرة التخزين مليانة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['erase-wanted', 'محو مطلوب', 'purge-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['hold-wanted', 'retention-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round77Grain20261221: ${n} checks passed`);
