import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R80 Grain/Zoom/sync/OTA/storage — NEW beyond R79
 * (probe: assessorSegment, fliki/synthesia/heygen/d-id/colossyan,
 * كلمة سر التعليم عن بعد, رائع جدا/ضعيف جدا, خمس وخمسون فصحى
 * مساء, الذاكرة امتلأت تماما already done neighbours):
 * (1) title What we practiced in class today/
 *     اللي تدربنا عليه النهاردة في الحصة kept as text.
 * (2) homework Practice exercise for home/Übung für zuhause
 *     üben labels kept.
 * (3) completely outstanding level vanished
 *     (رائع جدا/ضعيف جدا neighbours pass).
 * (4) تدربت على واجبه marks unmarked;
 *     لسه ما تدربتش على واجبه unmarked (not done).
 * (5) Passwort für den Distanzunterricht/كلمة سر الدرس عن بعد:
 *     leaked Grain+Zoom (+Python).
 * (6) evaluatorSegment/evaluatorTurn survived sync/backup
 *     privacy sanitize, counts kept.
 * (7) Distanzunterrichtspasswort:/كلمة سر الدرس عن بعد:
 *     (Grain+Zoom) labels glued.
 * (8) elai/hourone/deepbrain share recording links
 *     unharvestable; colossyan/fliki neighbours pass,
 *     homepages skipped. Drive material-only.
 * (9) OTA 'Size of the newest release:' null
 *     (current release/حجم النسخة الحالية neighbours).
 * (10) Zoom الثامنة إلا ست وخمسون فصحى مساء fell back
 *     (خمس وخمسون neighbour already passes).
 * (11) mirror dash-less 'Gruppe A Part➯2'/'Teil➯2' (U+27AF)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➮ neighbours pass. '(Part-2)' terminal.
 * (12) storage quota مساحة الذاكرة خلصت unrecognised
 *     (الذاكرة امتلأت تماما neighbour passes).
 * (13) tombstone destroy-wanted/إتلاف مطلوب and
 *     suspend-wanted status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round80Grain20261221.test.ts */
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
for (const l of ['What we practiced in class today',
  'اللي تدربنا عليه النهاردة في الحصة',
  'What we discussed in class today',
  'اللي ناقشناه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Practice exercise for home: اكتب الكلمات',
  'Übung für zuhause üben: راجع الدرس',
  'Exercise to do at home: حل التمرين',
  'Übung zuhause machen: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R80');
for (const [level, ar] of [['completely outstanding', 'ممتاز'],
  ['رائع جدا', 'ممتاز'],
  ['ضعيف جدا', 'يحتاج دعم'],
  ['truly outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تدربت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes تدربت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تدربتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما تدربتش على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ناقشت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour ناقشت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما ناقشتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما ناقشتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Passwort für den Distanzunterricht',
  'كلمة سر الدرس عن بعد',
  'كلمة سر التعليم عن بعد',
  'Passwort für den Fernunterricht']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('passwort für den distanzunterricht')
  && pySrc.includes('كلمة سر الدرس عن بعد'),
  'py sanitize pin R80');
const clean = grain.sanitizeEntityForGrainPrivacy({ evaluatorSegment: 'T',
  evaluatorTurn: 'T', assessorSegment: 'T', assessorTurn: 'T',
  evaluatorSegmentCount: 4, evaluatorTurnCount: 5, keep: 1 });
for (const k of ['evaluatorSegment', 'evaluatorTurn', 'assessorSegment', 'assessorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.evaluatorSegmentCount, 4, 'privacy evaluatorSegmentCount kept');
eq(clean.evaluatorTurnCount, 5, 'privacy evaluatorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Distanzunterrichtspasswort: ',
  'كلمة سر الدرس عن بعد: ',
  'Fernunterrichtspasswort: ',
  'كلمة سر التعليم عن بعد: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://elai.io/share/abc',
  'https://hourone.ai/share/abc',
  'https://deepbrain.io/share/abc',
  'https://colossyan.com/share/abc',
  'https://fliki.ai/share/abc',
  'https://synthesia.io/share/abc',
  'https://heygen.com/share/abc',
  'https://d-id.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://elai.io/', 'https://hourone.ai/',
  'https://deepbrain.io/', 'https://colossyan.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest release: 5 MB',
  'Size of the current release: 5 MB',
  'حجم النسخة الحالية: 5 MB',
  'Size of the newest build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا ست وخمسون مساء'), '19:04', 'الثامنة إلا ست وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا خمس وخمسون مساء'), '19:05', 'الثامنة إلا خمس وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➯2', 'Teil➯2', 'Part➮2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➯2', 'Teil➯2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➯')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R80');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة الذاكرة خلصت',
  'الذاكرة امتلأت تماما',
  'مساحة الذاكرة خلصت خالص',
  'الذاكرة مليانة على الآخر']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['destroy-wanted', 'إتلاف مطلوب', 'shred-wanted', 'تدمير مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['suspend-wanted', 'pause-wanted', 'freeze-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round80Grain20261221: ${n} checks passed`);
