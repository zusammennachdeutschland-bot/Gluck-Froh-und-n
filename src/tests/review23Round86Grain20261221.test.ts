import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R86 Grain/Zoom/sync/OTA/storage — NEW beyond R85
 * (probe: assessorSegment/assessorTurn, deezer/tidal track,
 * Size of the latest app version, وسبعة وخمسون,
 * خلصت تماما مساحة القرص already pass as neighbours;
 * appraiser/adjudicator keys, deezer/tidal share + qobuz,
 * and most-recent/freshest app version are the genuinely
 * failing variants):
 * (1) title What we practiced together today/
 *     اللي اتدربنا عليه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Übung zum Üben zuhause/Practise exercise for
 *     home labels kept (Practice exercise for home neighbour).
 * (3) خارق/مخيب تماما/absolutely phenomenal levels
 *     vanished (عبقري تماما/absolutely exceptional neighbours).
 * (4) اتدربت على واجبه marks unmarked;
 *     لسه ما اتدربتش على واجبه unmarked (not done).
 * (5) كلمة سر لقاء الأونلاين (+اللقاء/لقاء أونلاين):
 *     leaked Grain+Zoom (+Python);
 *     كلمة سر جلسة الأونلاين neighbour passes.
 * (6) appraiserSegment/appraiserTurn + adjudicatorSegment/
 *     adjudicatorTurn survived sync/backup privacy sanitize,
 *     counts kept (assessor neighbour).
 * (7) كلمة سر لقاء الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر جلسة الأونلاين: neighbour passes.
 * (8) deezer/tidal share + qobuz share recording links
 *     unharvestable; deezer/tidal track + audius neighbours
 *     pass, homepage skipped. Drive material-only.
 * (9) OTA 'Size of the most recent app version:' null
 *     (latest/current/newest app version neighbours).
 * (10) Zoom الثامنة وسبع وخمسون مساء fell back
 *     (وسبعة وخمسون, وتمان وخمسون, إلا سبع وخمسون neighbours).
 * (11) mirror dash-less 'Gruppe A Part➷2'/'Teil➷2' (U+27B7)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➶ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota نفدت تماما مساحة القرص/الذاكرة/التخزين
 *     unrecognised (خلصت تماما مساحة القرص neighbour).
 * (13) tombstone pulverize-wanted/طحن مطلوب and
 *     grip-wanted status sync tombstones resurrected
 *     (disintegrate-wanted/clamp-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round86Grain20261221.test.ts */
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
for (const l of ['What we practiced together today',
  'اللي اتدربنا عليه مع بعض النهاردة',
  'اللي تدربنا عليه مع بعض النهاردة',
  'What we worked on together today',
  'اللي اشتغلنا عليه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Übung zum Üben zuhause: اكتب الكلمات',
  'Übung zur Übung zuhause: راجع الدرس',
  'Practise exercise for home: حل التمرين',
  'Practice exercises for home: ذاكر الكلمات',
  'Exercise for practice at home: اكتب الجمل',
  'Practice exercise for home: راجع الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات',
  'composer homework labels R86');
for (const [level, ar] of [['خارق', 'ممتاز'],
  ['خارقة', 'ممتاز'],
  ['خارق تماما', 'ممتاز'],
  ['خارق تماماً', 'ممتاز'],
  ['مخيب تماما', 'يحتاج دعم'],
  ['مخيب تماماً', 'يحتاج دعم'],
  ['مخيبة تماما', 'يحتاج دعم'],
  ['absolutely phenomenal', 'ممتاز'],
  ['عبقري تماما', 'ممتاز'],
  ['فاشل تماما', 'يحتاج دعم'],
  ['absolutely exceptional', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتدربت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes اتدربت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'اتدربت على واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes اتدربت على واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اتدربتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما اتدربتش على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما اتدربتش على واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما اتدربتش على واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'تدربت على واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour تدربت على واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما تدربتش على واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما تدربتش على واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر لقاء الأونلاين',
  'كلمة سر اللقاء الأونلاين',
  'كلمة سر لقاء أونلاين',
  'كلمة سر جلسة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر لقاء الأونلاين')
  && pySrc.includes('كلمة سر جلسة الأونلاين'),
  'py sanitize pin R86');
const clean = grain.sanitizeEntityForGrainPrivacy({ appraiserSegment: 'T',
  appraiserTurn: 'T', adjudicatorSegment: 'T', adjudicatorTurn: 'T',
  assessorSegment: 'T', assessorTurn: 'T',
  appraiserSegmentCount: 4, appraiserTurnCount: 5,
  assessorSegmentCount: 6, keep: 1 });
for (const k of ['appraiserSegment', 'appraiserTurn',
  'adjudicatorSegment', 'adjudicatorTurn',
  'assessorSegment', 'assessorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.appraiserSegmentCount, 4, 'privacy appraiserSegmentCount kept');
eq(clean.appraiserTurnCount, 5, 'privacy appraiserTurnCount kept');
eq(clean.assessorSegmentCount, 6, 'privacy assessorSegmentCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر لقاء الأونلاين: ',
  'كلمة سر اللقاء الأونلاين: ',
  'كلمة سر لقاء أونلاين: ',
  'كلمة سر جلسة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://deezer.com/share/abc',
  'https://tidal.com/share/abc',
  'https://qobuz.com/share/abc',
  'https://deezer.com/track/123',
  'https://tidal.com/track/123',
  'https://audius.co/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://deezer.com/', 'https://tidal.com/',
  'https://qobuz.com/', 'https://audius.co/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the most recent app version: 5 MB',
  'Size of the freshest app version: 5 MB',
  'Size of the latest application version: 5 MB',
  'Size of the latest app version: 5 MB',
  'Size of the current app version: 5 MB',
  'Size of the newest app version: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وسبع وخمسون مساء'), '20:57', 'الثامنة وسبع وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وسبعة وخمسون مساء'), '20:57', 'الثامنة وسبعة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وتمان وخمسون مساء'), '20:58', 'الثامنة وتمان وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا سبع وخمسون مساء'), '19:03', 'الثامنة إلا سبع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➷2', 'Teil➷2', 'Part➶2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➷2', 'Teil➷2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➷')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R86');
const storage: any = await import('../services/storageService');
for (const m of ['نفدت تماما مساحة القرص',
  'نفدت تماما مساحة الذاكرة',
  'نفدت تماما مساحة التخزين',
  'خلصت تماما مساحة القرص',
  'انتهت تماما مساحة الذاكرة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['pulverize-wanted', 'طحن مطلوب', 'طحن مطلوبة', 'disintegrate-wanted', 'تفكيك مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['grip-wanted', 'clamp-wanted', 'seal-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round86Grain20261221: ${n} checks passed`);
