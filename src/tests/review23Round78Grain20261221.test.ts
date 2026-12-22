import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R78 Grain/Zoom/sync/OTA/storage — NEW beyond R77
 * (probe: Task to complete at home, coachSegment, instructorSegment/
 * instructorTurn/mentorTurn, haiper/d-id, dashed Part➭2 already done):
 * (1) title What we learned in today's class/
 *     اللي تعلمناه النهاردة في الحصة kept as text.
 * (2) homework Übung zuhause zu machen label kept
 *     (Task to complete at home neighbour passes).
 * (3) عبقري جدا/فاشل جدا/absolutely brilliant levels vanished.
 * (4) تعلمت واجبه marks unmarked;
 *     لسه ما تعلمتش واجبه unmarked (not done).
 * (5) Passwort für den Onlineunterricht/كلمة سر الدرس الأونلاين:
 *     leaked Grain+Zoom (+Python).
 * (6) lecturerSegment/lecturerTurn/examinerSegment survived
 *     sync/backup privacy sanitize, counts kept.
 * (7) Onlineunterrichtspasswort:/كلمة سر الدرس الأونلاين:
 *     (Grain+Zoom) labels glued.
 * (8) viggle/hedra share recording links unharvestable;
 *     homepages skipped (haiper/d-id neighbours pass).
 *     Drive material-only.
 * (9) OTA 'Size of the current build/حجم البيلد الحالي:' null.
 * (10) Zoom الثامنة إلا أربع وخمسون فصحى مساء fell back
 *     (ثلاث وخمسون neighbour already passes).
 * (11) mirror dash-less 'Gruppe A Part➭2'/'Teil➭2' (U+27AD)
 *     suffix polluted group core+runner+Python; dashed form
 *     neighbour passes. '(Part-2)' stays terminal.
 * (12) storage quota التخزين مليان على الآخر/
 *     مساحة الذاكرة خلصت خالص unrecognised (no eviction)
 *     (مساحة التخزين خلصت خالص neighbour passes).
 * (13) tombstone wipe-wanted/إزالة مطلوبة and freeze-wanted
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round78Grain20261221.test.ts */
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
for (const l of ["What we learned in today's class",
  'اللي تعلمناه النهاردة في الحصة',
  'What we learned in class',
  'اللي اتعلمناه']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Übung zuhause zu machen: اكتب الكلمات',
  'Task to complete at home: راجع الدرس',
  'Übungsaufgabe für zuhause: حل التمرين']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين',
  'composer homework labels R78');
for (const [level, ar] of [['عبقري جدا', 'ممتاز'],
  ['فاشل جدا', 'يحتاج دعم'],
  ['absolutely brilliant', 'ممتاز'],
  ['عبقري أوي', 'ممتاز'], ['فاشل أوي', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تعلمت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes تعلمت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تعلمتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما تعلمتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'درست واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour درست واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما درستش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما درستش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Passwort für den Onlineunterricht',
  'Kennwort für den Onlineunterricht',
  'كلمة سر الدرس الأونلاين',
  'Passwort für den Livekurs',
  'كلمة سر الكورس المباشر']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('passwort für den onlineunterricht')
  && pySrc.includes('كلمة سر الدرس الأونلاين'),
  'py sanitize pin R78');
const clean = grain.sanitizeEntityForGrainPrivacy({ lecturerSegment: 'T',
  lecturerTurn: 'T', examinerSegment: 'T', instructorSegment: 'T',
  lecturerSegmentCount: 4, lecturerTurnCount: 5, keep: 1 });
for (const k of ['lecturerSegment', 'lecturerTurn', 'examinerSegment', 'instructorSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.lecturerSegmentCount, 4, 'privacy lecturerSegmentCount kept');
eq(clean.lecturerTurnCount, 5, 'privacy lecturerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Onlineunterrichtspasswort: ',
  'Onlineunterrichtskennwort: ',
  'Passwort für den Onlineunterricht: ',
  'كلمة سر الدرس الأونلاين: ',
  'Livekurskennwort: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://viggle.ai/share/abc',
  'https://hedra.com/share/abc',
  'https://haiper.ai/share/abc',
  'https://d-id.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://viggle.ai/', 'https://hedra.com/',
  'https://haiper.ai/', 'https://d-id.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the current build: 5 MB',
  'حجم البيلد الحالي: 5 MB',
  'Size of the newest app build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا أربع وخمسون مساء'), '19:06', 'الثامنة إلا أربع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاث وخمسون مساء'), '19:07', 'الثامنة إلا ثلاث وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➭2', 'Teil➭2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➭2', 'Teil➭2', 'Part➬2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➭')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R78');
const storage: any = await import('../services/storageService');
for (const m of ['التخزين مليان على الآخر',
  'مساحة الذاكرة خلصت خالص',
  'مساحة التخزين خلصت خالص',
  'امتلأت تماما مساحة التخزين',
  'مليانة ذاكرة التخزين']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['wipe-wanted', 'إزالة مطلوبة', 'erase-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['freeze-wanted', 'hold-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round78Grain20261221: ${n} checks passed`);
