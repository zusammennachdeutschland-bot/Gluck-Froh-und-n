import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R89 Grain/Zoom/sync/OTA/storage — NEW beyond R88
 * (probe: presenterSegment/presenterTurn, امتلأت تماما مساحة
 * التخزين, 'Size of the newest application build', راجعت واجبه
 * already pass as neighbours; their kin below failed):
 * (1) title What we revised together today/
 *     اللي راجعناه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Revision exercise for home variants labels
 *     kept (Review exercise for home neighbour).
 * (3) باهر/مخز تماما/absolutely stunning levels
 *     vanished (فائق/مريع تماما/absolutely magnificent neighbours).
 * (4) راجع واجبه/راجعت الواجب unmarked (done);
 *     ما راجعتش واجبه/لسه ما راجعتش الواجب unmarked (not done);
 *     راجعت واجبه/لسه ما راجعتش واجبه neighbours pass.
 * (5) كلمة سر مؤتمر الأونلاين (+المؤتمر/مؤتمر أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر ندوة/اجتماع الأونلاين neighbours pass.
 * (6) orator/debater/panellist/discussant/interlocutor/
 *     respondent Segment/Turn survived sync/backup privacy
 *     sanitize, counts kept (presenter neighbour).
 * (7) كلمة سر مؤتمر الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر ندوة الأونلاين: neighbour passes.
 * (8) wynk/gaana share (+song/track) recording links
 *     unharvestable; boomplay share neighbour passes,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the newest application release/package:'
 *     + most-recent/current/latest application release/package/
 *     build null (newest application build neighbour).
 * (10) Zoom الثامنة وأربع وخمسون مساء fell back
 *     (وأربعة وخمسون, وخمس وخمسون neighbours).
 * (11) mirror dash-less 'Gruppe A Part➺2'/'Teil➺2' (U+27BA)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➹ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota امتلأت تماماً مساحة التخزين/القرص/الذاكرة
 *     unrecognised (امتلأت تماما مساحة التخزين neighbour).
 * (13) tombstone slice-wanted/شرائح مطلوبة and
 *     preserve-wanted status sync tombstones resurrected
 *     (shred-wanted/retain-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round89Grain20261221.test.ts */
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
for (const l of ['What we revised together today',
  'اللي راجعناه مع بعض النهاردة',
  'اللي راجعناها مع بعض النهاردة',
  'What we reviewed together today',
  'What we revisited together today',
  'What we went over together today',
  'What we revised in class today',
  'اللي استعرضناه مع بعض النهاردة',
  'اللي كررناه مع بعض النهاردة',
  'Was wir heute wiederholt haben',
  'What we memorized together today']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Revision exercise for home: اكتب الكلمات',
  'Revising exercise for home: راجع الدرس',
  'Revision exercises for home: حل التمرين',
  'Exercise for revising at home: ذاكر الكلمات',
  'Home revision exercise: اكتب الجمل',
  'Revision homework for home: راجع الكلمات',
  'Wiederholungsübung zuhause: احفظ الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات',
  'composer homework labels R89');
eq(comp.parseLectureHomeworkOptions(['Review exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label review neighbour');
for (const [level, ar] of [['باهر', 'ممتاز'],
  ['باهرة', 'ممتاز'],
  ['باهر تماما', 'ممتاز'],
  ['باهر تماماً', 'ممتاز'],
  ['مخز تماما', 'يحتاج دعم'],
  ['مخز تماماً', 'يحتاج دعم'],
  ['مخزي تماما', 'يحتاج دعم'],
  ['مخزية تماما', 'يحتاج دعم'],
  ['مخز', 'يحتاج دعم'],
  ['absolutely stunning', 'ممتاز'],
  ['stunning', 'ممتاز'],
  ['absolutely dazzling', 'ممتاز'],
  ['absolutely breathtaking', 'ممتاز'],
  ['فائق', 'ممتاز'],
  ['مريع تماما', 'يحتاج دعم'],
  ['absolutely magnificent', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجع واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes راجع واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجع واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes راجع واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجعت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes راجعت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما راجعتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما راجعتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما راجعتش واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما راجعتش واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما راجعتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما راجعتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجعت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour راجعت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما راجعتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما راجعتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر مؤتمر الأونلاين',
  'كلمة سر المؤتمر الأونلاين',
  'كلمة سر مؤتمر أونلاين',
  'كلمة سر ندوة الأونلاين',
  'كلمة سر اجتماع الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مؤتمر الأونلاين')
  && pySrc.includes('كلمة سر ندوة الأونلاين'),
  'py sanitize pin R89');
const clean = grain.sanitizeEntityForGrainPrivacy({ oratorSegment: 'T',
  oratorTurn: 'T', debaterSegment: 'T', debaterTurn: 'T',
  panellistSegment: 'T', panellistTurn: 'T',
  discussantSegment: 'T', discussantTurn: 'T',
  interlocutorSegment: 'T', interlocutorTurn: 'T',
  respondentSegment: 'T', respondentTurn: 'T',
  presenterSegment: 'T', presenterTurn: 'T',
  oratorSegmentCount: 4, oratorTurnCount: 5,
  presenterSegmentCount: 6, presenterTurnCount: 7, keep: 1 });
for (const k of ['oratorSegment', 'oratorTurn',
  'debaterSegment', 'debaterTurn',
  'panellistSegment', 'panellistTurn',
  'discussantSegment', 'discussantTurn',
  'interlocutorSegment', 'interlocutorTurn',
  'respondentSegment', 'respondentTurn',
  'presenterSegment', 'presenterTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.oratorSegmentCount, 4, 'privacy oratorSegmentCount kept');
eq(clean.oratorTurnCount, 5, 'privacy oratorTurnCount kept');
eq(clean.presenterSegmentCount, 6, 'privacy presenterSegmentCount kept');
eq(clean.presenterTurnCount, 7, 'privacy presenterTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر مؤتمر الأونلاين: ',
  'كلمة سر المؤتمر الأونلاين: ',
  'كلمة سر مؤتمر أونلاين: ',
  'كلمة سر ندوة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://wynk.in/share/abc',
  'https://gaana.com/share/abc',
  'https://wynk.in/song/123',
  'https://gaana.com/song/123',
  'https://wynk.in/track/123',
  'https://gaana.com/track/123',
  'https://boomplay.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://wynk.in/', 'https://gaana.com/',
  'https://boomplay.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest application release: 5 MB',
  'Size of the newest application package: 5 MB',
  'Size of the most recent application release: 5 MB',
  'Size of the most recent application package: 5 MB',
  'Size of the current application release: 5 MB',
  'Size of the current application package: 5 MB',
  'Size of the latest application build: 5 MB',
  'Size of the latest application release: 5 MB',
  'Size of the latest application package: 5 MB',
  'Size of the newest application build: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وأربع وخمسون مساء'), '20:54', 'الثامنة وأربع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاث وخمسون مساء'), '20:53', 'الثامنة وثلاث وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعة وخمسون مساء'), '20:54', 'الثامنة وأربعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وخمس وخمسون مساء'), '20:55', 'الثامنة وخمس وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا أربع وخمسون مساء'), '19:06', 'الثامنة إلا أربع وخمسون مساء');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➺2', 'Teil➺2', 'Part➹2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➺2', 'Teil➺2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➺')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R89');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماماً مساحة التخزين',
  'امتلأت تماماً مساحة القرص',
  'امتلأت تماماً مساحة الذاكرة',
  'امتلأت تماما مساحة التخزين',
  'امتلأت مساحة التخزين تماما']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['slice-wanted', 'شرائح مطلوبة', 'شرائح مطلوب', 'شريحة مطلوبة', 'shred-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['preserve-wanted', 'retain-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round89Grain20261221: ${n} checks passed`);
