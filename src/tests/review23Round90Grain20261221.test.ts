import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R90 Grain/Zoom/sync/OTA/storage — NEW beyond R89
 * (probe: narratorSegment/narratorTurn, امتلأت تماماً مساحة
 * القرص, 'Size of the latest application release',
 * الثامنة وثلاث وخمسون مساء, absolutely breathtaking already
 * pass as neighbours; their kin below failed):
 * (1) title What we summarized together today/
 *     اللي لخصناه مع بعض النهاردة kept/dropped whole title.
 * (2) homework Summary exercise for home variants labels
 *     kept (Revision exercise for home neighbour).
 * (3) ساحر/مفجع تماما/absolutely mesmerizing levels
 *     vanished (باهر/مخز تماما/absolutely breathtaking neighbours).
 * (4) لخص واجبه/لخصت الواجب unmarked (done);
 *     ما لخصتش واجبه/لسه ما لخصتش الواجب unmarked (not done);
 *     راجعت واجبه/لسه ما راجعتش واجبه neighbours pass.
 * (5) كلمة سر ملتقى الأونلاين (+الملتقى/ملتقى أونلاين,
 *     منتدى/تجمع kin): leaked Grain+Zoom (+Python);
 *     كلمة سر مؤتمر/لقاء الأونلاين neighbours pass.
 * (6) storyteller/broadcaster/voiceover/reader/reciter
 *     Segment/Turn survived sync/backup privacy sanitize,
 *     counts kept (narrator neighbour).
 * (7) كلمة سر ملتقى الأونلاين: (Grain+Zoom) label glued;
 *     كلمة سر مؤتمر الأونلاين: neighbour passes.
 * (8) hungama/saavn share (+song/track) recording links
 *     unharvestable; jiosaavn share neighbour passes,
 *     homepage skipped. Drive material-only.
 * (9) OTA 'Size of the latest app package:' + newest/most
 *     recent/current/freshest app package, most-recent/
 *     freshest app build null (latest application release
 *     neighbour).
 * (10) Zoom فصحى compounds ثلاث وأربعون/ثلاث وثلاثون/
 *     ثلاث وعشرون, اثنان/اثنتان وخمسون fell back
 *     (ثلاث وخمسون neighbour).
 * (11) mirror dash-less 'Gruppe A Part➻2'/'Teil➻2' (U+27BB)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➺ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota امتلأت تماماً مساحة الجهاز/الهاتف/
 *     الموبايل/وحدة التخزين unrecognised
 *     (امتلأت تماماً مساحة القرص neighbour).
 * (13) tombstone dice-wanted/مكعبات مطلوبة and
 *     safeguard-wanted status sync tombstones resurrected
 *     (slice-wanted/preserve-wanted neighbours pass).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round90Grain20261221.test.ts */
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
for (const l of ['What we summarized together today',
  'What we summarised together today',
  'اللي لخصناه مع بعض النهاردة',
  'اللي لخصناها مع بعض النهاردة',
  'What we summarized in class today',
  'What we summarised in class today',
  'What we summed up together today',
  'What we recapped together today',
  'اللي أوجزناه مع بعض النهاردة',
  'اللي اختصرناه مع بعض النهاردة',
  'Was wir heute zusammengefasst haben',
  'What we revised together today']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Summary exercise for home: اكتب الكلمات',
  'Summarizing exercise for home: راجع الدرس',
  'Summary exercises for home: حل التمرين',
  'Exercise for summarizing at home: ذاكر الكلمات',
  'Home summary exercise: اكتب الجمل',
  'Summary homework for home: راجع الكلمات',
  'Summarised exercise for home: احفظ الكلمات',
  'Summarized exercise for home: اكتب الملخص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الملخص',
  'composer homework labels R90');
eq(comp.parseLectureHomeworkOptions(['Zusammenfassungsübung zuhause: احفظ الجمل'])[0],
  'احفظ الجمل', 'composer homework label German summary');
eq(comp.parseLectureHomeworkOptions(['Revision exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label revision neighbour');
for (const [level, ar] of [['ساحر', 'ممتاز'],
  ['ساحرة', 'ممتاز'],
  ['ساحر تماما', 'ممتاز'],
  ['ساحر تماماً', 'ممتاز'],
  ['مفجع تماما', 'يحتاج دعم'],
  ['مفجع تماماً', 'يحتاج دعم'],
  ['مفجعة تماما', 'يحتاج دعم'],
  ['مفجع', 'يحتاج دعم'],
  ['breathtaking', 'ممتاز'],
  ['absolutely mesmerizing', 'ممتاز'],
  ['absolutely enchanting', 'ممتاز'],
  ['absolutely spellbinding', 'ممتاز'],
  ['absolutely captivating', 'ممتاز'],
  ['absolutely horrifying', 'يحتاج دعم'],
  ['absolutely appalling', 'يحتاج دعم'],
  ['باهر', 'ممتاز'],
  ['مخز تماما', 'يحتاج دعم'],
  ['absolutely breathtaking', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لخص واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes لخص واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لخص واجبها')?.includes('الواجب السابق: تم'), 'hwDone yes لخص واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لخصت الواجب')?.includes('الواجب السابق: تم'), 'hwDone yes لخصت الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما لخصتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما لخصتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما لخصتش واجبها')?.includes('الواجب السابق: لم يتم'), 'hwDone no ما لخصتش واجبها');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما لخصتش الواجب')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما لخصتش الواجب');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجعت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour راجعت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما راجعتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما راجعتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر ملتقى الأونلاين',
  'كلمة سر الملتقى الأونلاين',
  'كلمة سر ملتقى أونلاين',
  'كلمة سر منتدى الأونلاين',
  'كلمة سر تجمع الأونلاين',
  'كلمة سر مؤتمر الأونلاين',
  'كلمة سر لقاء الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر ملتقى الأونلاين')
  && pySrc.includes('كلمة سر مؤتمر الأونلاين'),
  'py sanitize pin R90');
const clean = grain.sanitizeEntityForGrainPrivacy({ storytellerSegment: 'T',
  storytellerTurn: 'T', broadcasterSegment: 'T', broadcasterTurn: 'T',
  voiceoverSegment: 'T', voiceoverTurn: 'T',
  readerSegment: 'T', readerTurn: 'T',
  reciterSegment: 'T', reciterTurn: 'T',
  narratorSegment: 'T', narratorTurn: 'T',
  storytellerSegmentCount: 4, storytellerTurnCount: 5,
  narratorSegmentCount: 6, narratorTurnCount: 7, keep: 1 });
for (const k of ['storytellerSegment', 'storytellerTurn',
  'broadcasterSegment', 'broadcasterTurn',
  'voiceoverSegment', 'voiceoverTurn',
  'readerSegment', 'readerTurn',
  'reciterSegment', 'reciterTurn',
  'narratorSegment', 'narratorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.storytellerSegmentCount, 4, 'privacy storytellerSegmentCount kept');
eq(clean.storytellerTurnCount, 5, 'privacy storytellerTurnCount kept');
eq(clean.narratorSegmentCount, 6, 'privacy narratorSegmentCount kept');
eq(clean.narratorTurnCount, 7, 'privacy narratorTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر ملتقى الأونلاين: ',
  'كلمة سر الملتقى الأونلاين: ',
  'كلمة سر ملتقى أونلاين: ',
  'كلمة سر منتدى الأونلاين: ',
  'كلمة سر مؤتمر الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://hungama.com/share/abc',
  'https://saavn.com/share/abc',
  'https://hungama.com/song/123',
  'https://saavn.com/song/123',
  'https://hungama.com/track/123',
  'https://saavn.com/track/123',
  'https://www.hungama.com/share/abc',
  'https://jiosaavn.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://hungama.com/', 'https://saavn.com/',
  'https://jiosaavn.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the latest app package: 5 MB',
  'Size of the newest app package: 5 MB',
  'Size of the most recent app package: 5 MB',
  'Size of the current app package: 5 MB',
  'Size of the freshest app package: 5 MB',
  'Size of the most recent app build: 5 MB',
  'Size of the freshest app build: 5 MB',
  'Size of the latest application release: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وثلاث وأربعون مساء'), '20:43', 'الثامنة وثلاث وأربعون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاث وثلاثون مساء'), '20:33', 'الثامنة وثلاث وثلاثون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاث وعشرون مساء'), '20:23', 'الثامنة وثلاث وعشرون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنان وخمسون مساء'), '20:52', 'الثامنة واثنان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتان وخمسون مساء'), '20:52', 'الثامنة واثنتان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاث وخمسون مساء'), '20:53', 'الثامنة وثلاث وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاث وأربعون مساء'), '19:17', 'الثامنة إلا ثلاث وأربعون مساء');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➻2', 'Teil➻2', 'Part➺2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➻2', 'Teil➻2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➻')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R90');
const storage: any = await import('../services/storageService');
for (const m of ['امتلأت تماماً مساحة الجهاز',
  'امتلأت تماماً مساحة الهاتف',
  'امتلأت تماماً مساحة الموبايل',
  'امتلأت تماماً وحدة التخزين',
  'امتلأت تماماً مساحة وحدة التخزين',
  'امتلأت تماماً مساحة القرص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['dice-wanted', 'مكعبات مطلوبة', 'مكعبات مطلوب', 'مكعب مطلوب', 'slice-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['safeguard-wanted', 'protect-wanted', 'shield-wanted', 'preserve-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round90Grain20261221: ${n} checks passed`);
