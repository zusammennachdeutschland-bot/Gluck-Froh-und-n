import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R87 Grain/Zoom/sync/OTA/storage — NEW beyond R86
 * (probe: evaluatorSegment/evaluatorTurn and
 * استنفدت تماما مساحة القرص already pass as neighbours;
 * inspector/critic/judge/validator/verifier/checker/auditor
 * keys and استنفدت مساحة… without تماما are the genuinely
 * failing kin):
 * (1) title What we drilled together today/
 *     اللي اتمرنا عليه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Drill exercise for home variants labels kept
 *     (Practice exercise for home neighbour).
 * (3) أسطوري/كارثي تماما/absolutely spectacular levels
 *     vanished (خارق/absolutely phenomenal neighbours).
 * (4) اتمرنت على واجبه marks unmarked;
 *     لسه ما اتمرنتش على واجبه unmarked (not done).
 * (5) كلمة سر اجتماع الأونلاين (+الاجتماع/اجتماع أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر لقاء الأونلاين neighbour passes.
 * (6) inspector/critic/judge/validator/verifier/checker/
 *     auditor Segment/Turn survived sync/backup privacy
 *     sanitize, counts kept (evaluator neighbour).
 * (7) كلمة سر اجتماع الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر لقاء الأونلاين: neighbour passes.
 * (8) napster/anghami share (+track/song) recording links
 *     unharvestable; qobuz share neighbour passes,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the most recent application version:'
 *     null (most-recent app / latest application neighbours).
 * (10) Zoom الثامنة وست وخمسون مساء fell back
 *     (وستة وخمسون, وسبع وخمسون, إلا ست وخمسون neighbours).
 * (11) mirror dash-less 'Gruppe A Part➸2'/'Teil➸2' (U+27B8)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➷ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota استنفدت مساحة القرص/الذاكرة/التخزين
 *     unrecognised (استنفدت تماما مساحة القرص neighbour).
 * (13) tombstone grind-wanted/فرم مطلوب and
 *     clutch-wanted status sync tombstones resurrected
 *     (pulverize-wanted/طحن مطلوب/grip-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round87Grain20261221.test.ts */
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
for (const l of ['What we drilled together today',
  'اللي اتمرنا عليه مع بعض النهاردة',
  'اللي تمرنا عليه مع بعض النهاردة',
  'What we rehearsed together today',
  'What we practiced together today',
  'اللي اتدربنا عليه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Drill exercise for home: اكتب الكلمات',
  'Drilling exercise for home: راجع الدرس',
  'Drill exercises for home: حل التمرين',
  'Exercise for drilling at home: ذاكر الكلمات',
  'Home drill exercise: اكتب الجمل',
  'Übung zum Drillen zuhause: راجع الكلمات',
  'Practice exercise for home: ذاكر الدرس']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|ذاكر الدرس',
  'composer homework labels R87');
for (const [level, ar] of [['أسطوري', 'ممتاز'],
  ['أسطورية', 'ممتاز'],
  ['أسطوري تماما', 'ممتاز'],
  ['أسطوري تماماً', 'ممتاز'],
  ['كارثي تماما', 'يحتاج دعم'],
  ['كارثي تماماً', 'يحتاج دعم'],
  ['كارثية تماما', 'يحتاج دعم'],
  ['كارثي', 'يحتاج دعم'],
  ['absolutely spectacular', 'ممتاز'],
  ['خارق', 'ممتاز'],
  ['مخيب تماما', 'يحتاج دعم'],
  ['absolutely phenomenal', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتمرنت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes اتمرنت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتمرنت على واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes اتمرنت على واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اتمرنتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما اتمرنتش على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اتمرنتش على واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما اتمرنتش على واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تمرنت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone تمرنت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تمرنتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما تمرنتش على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتدربت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour اتدربت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اتدربتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما اتدربتش على واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر اجتماع الأونلاين',
  'كلمة سر الاجتماع الأونلاين',
  'كلمة سر اجتماع أونلاين',
  'كلمة سر لقاء الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر اجتماع الأونلاين')
  && pySrc.includes('كلمة سر لقاء الأونلاين'),
  'py sanitize pin R87');
const clean = grain.sanitizeEntityForGrainPrivacy({ inspectorSegment: 'T',
  inspectorTurn: 'T', criticSegment: 'T', criticTurn: 'T',
  judgeSegment: 'T', judgeTurn: 'T',
  validatorSegment: 'T', validatorTurn: 'T',
  verifierSegment: 'T', verifierTurn: 'T',
  checkerSegment: 'T', checkerTurn: 'T',
  auditorSegment: 'T', auditorTurn: 'T',
  evaluatorSegment: 'T', evaluatorTurn: 'T',
  inspectorSegmentCount: 4, inspectorTurnCount: 5,
  evaluatorSegmentCount: 6, keep: 1 });
for (const k of ['inspectorSegment', 'inspectorTurn',
  'criticSegment', 'criticTurn', 'judgeSegment', 'judgeTurn',
  'validatorSegment', 'validatorTurn',
  'verifierSegment', 'verifierTurn',
  'checkerSegment', 'checkerTurn',
  'auditorSegment', 'auditorTurn',
  'evaluatorSegment', 'evaluatorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.inspectorSegmentCount, 4, 'privacy inspectorSegmentCount kept');
eq(clean.inspectorTurnCount, 5, 'privacy inspectorTurnCount kept');
eq(clean.evaluatorSegmentCount, 6, 'privacy evaluatorSegmentCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر اجتماع الأونلاين: ',
  'كلمة سر الاجتماع الأونلاين: ',
  'كلمة سر اجتماع أونلاين: ',
  'كلمة سر لقاء الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://napster.com/share/abc',
  'https://anghami.com/share/abc',
  'https://napster.com/track/123',
  'https://anghami.com/song/123',
  'https://qobuz.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://napster.com/', 'https://anghami.com/',
  'https://qobuz.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the most recent application version: 5 MB',
  'Size of the freshest application version: 5 MB',
  'Size of the newest application version: 5 MB',
  'Size of the current application version: 5 MB',
  'Size of the most recent app version: 5 MB',
  'Size of the latest application version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وست وخمسون مساء'), '20:56', 'الثامنة وست وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وستة وخمسون مساء'), '20:56', 'الثامنة وستة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وسبع وخمسون مساء'), '20:57', 'الثامنة وسبع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ست وخمسون مساء'), '19:04', 'الثامنة إلا ست وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➸2', 'Teil➸2', 'Part➷2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➸2', 'Teil➸2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➸')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R87');
const storage: any = await import('../services/storageService');
for (const m of ['استنفدت مساحة القرص',
  'استنفدت مساحة الذاكرة',
  'استنفدت مساحة التخزين',
  'استنفدت تماما مساحة القرص',
  'نفدت تماما مساحة القرص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['grind-wanted', 'فرم مطلوب', 'فرم مطلوبة', 'pulverize-wanted', 'طحن مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['clutch-wanted', 'grip-wanted', 'clamp-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round87Grain20261221: ${n} checks passed`);
