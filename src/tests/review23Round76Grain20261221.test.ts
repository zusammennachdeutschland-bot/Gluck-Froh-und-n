import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R76 Grain/Zoom/sync/OTA/storage — NEW beyond R75:
 * (1) title What we studied today/اللي درسناه النهاردة في الدرس
 *     kept as text (label dropped, title kept).
 * (2) homework Exercise to complete at home/
 *     Übung für zuhause zu erledigen labels kept.
 * (3) رائع أوي/ضعيف أوي/remarkably excellent levels vanished.
 * (4) درست تمارين الواجب marks unmarked;
 *     لسه ما درستش تمارين الواجب unmarked (not done).
 * (5) Passwort für den Videokurs:/كلمة سر كورس الفيديو: leaked
 *     Grain+Zoom (+Python).
 * (6) tutorSegment/coachTurn survived sync/backup privacy
 *     sanitize, while tutorSegmentCount/coachTurnCount kept.
 * (7) Videokurspasswort:/كلمة سر كورس الفيديو: (Grain+Zoom)
 *     labels glued.
 * (8) ideogram/freepik/krea/recraft share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the latest app version:/
 *     حجم أحدث نسخة من التطبيق:' null.
 * (10) Zoom الثامنة إلا اثنان وخمسون/إلا واحد وخمسون فصحى مساء
 *     fell back / wrong.
 * (11) mirror 'Part➫2'/'Teil➫2' (U+27AB) suffix polluted
 *     group core+runner+Python. '(Part-2)' stays terminal.
 * (12) storage quota مساحة التخزين خلصت/
 *     التخزين وصل للحد الأقصى unrecognised (no eviction).
 * (13) tombstone purge-wanted/مسح مطلوب and retention-wanted
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round76Grain20261221.test.ts */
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
for (const l of ['What we studied today',
  'اللي درسناه النهاردة في الدرس',
  "Topics covered in today's lesson",
  'اللي شرحته النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Exercise to complete at home: اكتب الكلمات',
  'Übung für zuhause zu erledigen: راجع الدرس',
  'Task for home study: حل التمرين']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين',
  'composer homework labels R76');
for (const [level, ar] of [['رائع أوي', 'ممتاز'],
  ['ضعيف أوي', 'يحتاج دعم'],
  ['remarkably excellent', 'ممتاز'],
  ['عبقري أوي', 'ممتاز'], ['فاشل أوي', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'درست تمارين الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes درست تمارين الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما درستش تمارين الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما درستش تمارين الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'درست واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour درست واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما درستش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما درستش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Passwort für den Videokurs', 'Kennwort für den Videokurs',
  'كلمة سر كورس الفيديو',
  'Passwort für den Onlinekurs',
  'كلمة سر الكورس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('passwort für den videokurs')
  && pySrc.includes('كلمة سر كورس الفيديو'),
  'py sanitize pin R76');
const clean = grain.sanitizeEntityForGrainPrivacy({ tutorSegment: 'T',
  coachTurn: 'T', coachSegment: 'T',
  tutorSegmentCount: 4, coachTurnCount: 5, keep: 1 });
for (const k of ['tutorSegment', 'coachTurn', 'coachSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.tutorSegmentCount, 4, 'privacy tutorSegmentCount kept');
eq(clean.coachTurnCount, 5, 'privacy coachTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Videokurspasswort: ', 'Videokurskennwort: ',
  'Passwort für den Videokurs: ',
  'كلمة سر كورس الفيديو: ',
  'Onlinekurspasswort: ', 'كلمة سر الكورس: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://ideogram.ai/share/abc',
  'https://freepik.com/share/abc',
  'https://krea.ai/share/abc',
  'https://recraft.ai/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://ideogram.ai/', 'https://freepik.com/',
  'https://krea.ai/', 'https://recraft.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the latest app version: 5 MB',
  'حجم أحدث نسخة من التطبيق: 5 MB',
  'Size of the current app release: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا اثنان وخمسون مساء'), '19:08', 'الثامنة إلا اثنان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وخمسون مساء'), '19:09', 'الثامنة إلا واحد وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وخمسون مساء'), '19:08', 'الثامنة إلا اتنين وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➫2', 'Teil➫2', 'Part➱2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('➫')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R76');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة التخزين خلصت',
  'التخزين وصل للحد الأقصى',
  'التخزين ممتلي']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['purge-wanted', 'مسح مطلوب', 'deletion-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['retention-wanted', 'archival-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round76Grain20261221: ${n} checks passed`);
