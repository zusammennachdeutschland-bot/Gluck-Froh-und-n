import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R79 Grain/Zoom/sync/OTA/storage — NEW beyond R78
 * (probe: examinerTurn/lecturerSegment, capcut/descript/veed/
 * runway, Size of the latest build/حجم أحدث بيلد, إلا أربع
 * وخمسون فصحى مساء already done neighbours):
 * (1) title What we discussed in class today/
 *     اللي ناقشناه النهاردة في الحصة kept as text.
 * (2) homework Exercise to do at home/Übung zuhause machen
 *     labels kept (Übung zuhause zu machen neighbour passes).
 * (3) مذهل أوي/محبط أوي/truly outstanding levels vanished.
 * (4) ناقشت واجبه marks unmarked;
 *     لسه ما ناقشتش واجبه unmarked (not done).
 * (5) Kennwort für den Fernunterricht/كلمة سر التعليم عن بعد:
 *     leaked Grain+Zoom (+Python).
 * (6) assessorSegment/assessorTurn survived sync/backup
 *     privacy sanitize, counts kept.
 * (7) Fernunterrichtskennwort:/كلمة سر التعليم عن بعد:
 *     (Grain+Zoom) labels glued.
 * (8) opusclip share recording links unharvestable;
 *     kapwing/pictory/invideo neighbours pass, homepages
 *     skipped. Drive material-only.
 * (9) OTA 'Size of the newest build:' null
 *     (latest/حجم أحدث بيلد neighbours pass).
 * (10) Zoom الثامنة إلا خمس وخمسون فصحى مساء fell back
 *     (أربع وخمسون neighbour already passes).
 * (11) mirror dash-less 'Gruppe A Part➮2'/'Teil➮2' (U+27AE)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➭ neighbours pass. '(Part-2)' terminal.
 * (12) storage quota الذاكرة مليانة على الآخر/
 *     مساحة الذاكرة امتلأت unrecognised (no eviction).
 * (13) tombstone shred-wanted/تدمير مطلوب and pause-wanted
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round79Grain20261221.test.ts */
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
for (const l of ['What we discussed in class today',
  'اللي ناقشناه النهاردة في الحصة',
  "What we learned in today's class",
  'اللي تعلمناه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Exercise to do at home: اكتب الكلمات',
  'Übung zuhause machen: راجع الدرس',
  'Übung zuhause zu machen: حل التمرين',
  'Task to complete at home: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R79');
for (const [level, ar] of [['مذهل أوي', 'ممتاز'],
  ['محبط أوي', 'يحتاج دعم'],
  ['truly outstanding', 'ممتاز'],
  ['عبقري أوي', 'ممتاز'], ['فاشل أوي', 'يحتاج دعم'],
  ['absolutely brilliant', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ناقشت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes ناقشت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما ناقشتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما ناقشتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تعلمت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour تعلمت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تعلمتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما تعلمتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für den Fernunterricht',
  'Passwort für den Fernunterricht',
  'كلمة سر التعليم عن بعد',
  'Passwort für den Onlineunterricht',
  'كلمة سر الدرس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kennwort für den fernunterricht')
  && pySrc.includes('كلمة سر التعليم عن بعد'),
  'py sanitize pin R79');
const clean = grain.sanitizeEntityForGrainPrivacy({ assessorSegment: 'T',
  assessorTurn: 'T', examinerTurn: 'T', lecturerSegment: 'T',
  assessorSegmentCount: 4, assessorTurnCount: 5, keep: 1 });
for (const k of ['assessorSegment', 'assessorTurn', 'examinerTurn', 'lecturerSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.assessorSegmentCount, 4, 'privacy assessorSegmentCount kept');
eq(clean.assessorTurnCount, 5, 'privacy assessorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Fernunterrichtskennwort: ',
  'Fernunterrichtspasswort: ',
  'Kennwort für den Fernunterricht: ',
  'كلمة سر التعليم عن بعد: ',
  'Onlineunterrichtspasswort: ',
  'كلمة سر الدرس الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://opusclip.com/share/abc',
  'https://kapwing.com/share/abc',
  'https://pictory.ai/share/abc',
  'https://invideo.io/share/abc',
  'https://descript.com/view/abc',
  'https://veed.io/view/abc',
  'https://runwayml.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://opusclip.com/', 'https://kapwing.com/',
  'https://pictory.ai/', 'https://invideo.io/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest build: 5 MB',
  'Size of the latest build: 5 MB',
  'حجم أحدث بيلد: 5 MB',
  'Size of the newest app build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا خمس وخمسون مساء'), '19:05', 'الثامنة إلا خمس وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا أربع وخمسون مساء'), '19:06', 'الثامنة إلا أربع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➮2', 'Teil➮2', 'Part➭2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➮2', 'Teil➮2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➮')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R79');
const storage: any = await import('../services/storageService');
for (const m of ['الذاكرة مليانة على الآخر',
  'مساحة الذاكرة امتلأت',
  'التخزين مليان على الآخر',
  'مساحة الذاكرة خلصت خالص',
  'مساحة التخزين خلصت خالص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['shred-wanted', 'تدمير مطلوب', 'wipe-wanted', 'إزالة مطلوبة']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['pause-wanted', 'freeze-wanted', 'hold-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round79Grain20261221: ${n} checks passed`);
