import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R81 Grain/Zoom/sync/OTA/storage — NEW beyond R80
 * (probe: murf/wellsaid/resemble/play.ht, synthesia/pictory/
 * invideo/fliki/d-id, Kennwort für den Distanzunterricht,
 * Distanzunterrichtskennwort, حجم أحدث نسخة, ست وخمسون فصحى
 * مساء, Part➱2 already done neighbours; tavus.io was the
 * genuinely missing host in that chain):
 * (1) title What we reviewed in class today/
 *     اللي راجعناه النهاردة في الحصة kept as text.
 * (2) homework Review exercise for home/
 *     Übung zur Wiederholung zuhause labels kept.
 * (3) ممتاز خالص/ضعيف خالص/utterly outstanding levels vanished
 *     (absolutely outstanding neighbour).
 * (4) راجعت واجبه marks unmarked;
 *     لسه ما راجعتش واجبه unmarked (not done).
 * (5) كلمة سر الكورس عن بعد: leaked Grain+Zoom (+Python);
 *     Kennwort für den Distanzunterricht neighbour passes.
 * (6) reviewerSegment/reviewerTurn survived sync/backup
 *     privacy sanitize, counts kept (evaluator neighbour).
 * (7) كلمة سر الكورس عن بعد: (Grain+Zoom) label glued;
 *     Distanzunterrichtskennwort: neighbour passes.
 * (8) tavus.io share recording links unharvestable;
 *     murf/wellsaid/resemble/play.ht + synthesia/pictory/
 *     invideo/fliki/d-id neighbours pass, homepage skipped.
 *     Drive material-only.
 * (9) OTA 'Size of the newest version:' null
 *     (Size of the latest release/حجم أحدث نسخة neighbours).
 * (10) Zoom الثامنة إلا سبع وخمسون فصحى مساء fell back
 *     (ست وخمسون neighbour already passes).
 * (11) mirror dash-less 'Gruppe A Part➲2'/'Teil➲2' (U+27B2)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➱ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota الذاكرة خلصت خالص/مساحة الذاكرة مليانة
 *     unrecognised (مساحة الذاكرة خلصت neighbour passes).
 * (13) tombstone obliterate-wanted/سحق مطلوب and
 *     halt-wanted status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round81Grain20261221.test.ts */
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
for (const l of ['What we reviewed in class today',
  'اللي راجعناه النهاردة في الحصة',
  'What we practiced in class today',
  'اللي تدربنا عليه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Review exercise for home: اكتب الكلمات',
  'Übung zur Wiederholung zuhause: راجع الدرس',
  'Practice exercise for home: حل التمرين',
  'Übung für zuhause üben: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R81');
for (const [level, ar] of [['ممتاز خالص', 'ممتاز'],
  ['ضعيف خالص', 'يحتاج دعم'],
  ['utterly outstanding', 'ممتاز'],
  ['absolutely outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجعت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes راجعت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما راجعتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما راجعتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تدربت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour تدربت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تدربتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما تدربتش على واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر الكورس عن بعد',
  'Kennwort für den Distanzunterricht',
  'كلمة سر الدرس عن بعد',
  'Passwort für den Distanzunterricht']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر الكورس عن بعد')
  && pySrc.includes('kennwort für den distanzunterricht'),
  'py sanitize pin R81');
const clean = grain.sanitizeEntityForGrainPrivacy({ reviewerSegment: 'T',
  reviewerTurn: 'T', evaluatorSegment: 'T', evaluatorTurn: 'T',
  reviewerSegmentCount: 4, reviewerTurnCount: 5, keep: 1 });
for (const k of ['reviewerSegment', 'reviewerTurn', 'evaluatorSegment', 'evaluatorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.reviewerSegmentCount, 4, 'privacy reviewerSegmentCount kept');
eq(clean.reviewerTurnCount, 5, 'privacy reviewerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر الكورس عن بعد: ',
  'Distanzunterrichtskennwort: ',
  'كلمة سر الدرس عن بعد: ',
  'Distanzunterrichtspasswort: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://tavus.io/share/abc',
  'https://murf.ai/share/abc',
  'https://wellsaidlabs.com/share/abc',
  'https://resemble.ai/share/abc',
  'https://play.ht/share/abc',
  'https://synthesia.io/share/abc',
  'https://pictory.ai/share/abc',
  'https://invideo.io/share/abc',
  'https://fliki.ai/share/abc',
  'https://d-id.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://tavus.io/', 'https://murf.ai/',
  'https://wellsaidlabs.com/', 'https://resemble.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest version: 5 MB',
  'Size of the latest release: 5 MB',
  'حجم أحدث نسخة: 5 MB',
  'Size of the newest release: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا سبع وخمسون مساء'), '19:03', 'الثامنة إلا سبع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ست وخمسون مساء'), '19:04', 'الثامنة إلا ست وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➲2', 'Teil➲2', 'Part➱2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➲2', 'Teil➲2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➲')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R81');
const storage: any = await import('../services/storageService');
for (const m of ['الذاكرة خلصت خالص',
  'مساحة الذاكرة مليانة',
  'مساحة الذاكرة خلصت',
  'الذاكرة امتلأت تماما']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['obliterate-wanted', 'سحق مطلوب', 'destroy-wanted', 'إتلاف مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['halt-wanted', 'suspend-wanted', 'pause-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round81Grain20261221: ${n} checks passed`);
