import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R82 Grain/Zoom/sync/OTA/storage — NEW beyond R81
 * (probe: Passwort/Kennwort für den Onlinekurs, reviewerSegment,
 * Onlinekurskennwort, murf/elevenlabs/resemble/speechify/lovo,
 * حجم أحدث نسخة, سبع وخمسون فصحى مساء, مساحة التخزين مليانة
 * خالص/التخزين خلص خالص already pass as neighbours — the last
 * two via التخزين مليان/التخزين خلص substrings, so quota uses
 * the genuinely failing انتهت forms; Size of the latest
 * version probed null too, not a neighbour):
 * (1) title What we explained in class today/
 *     اللي شرحناه النهاردة في الحصة kept as text.
 * (2) homework Explanation exercise for home/
 *     Übung zur Erklärung zuhause labels kept.
 * (3) عبقري خالص/فاشل خالص/totally outstanding levels vanished
 *     (ممتاز خالص/utterly outstanding neighbours).
 * (4) شرحت واجبه marks unmarked;
 *     لسه ما شرحتش واجبه unmarked (not done).
 * (5) كلمة سر كورس الأونلاين: leaked Grain+Zoom (+Python);
 *     Passwort/Kennwort für den Onlinekurs neighbours pass.
 * (6) graderSegment/graderTurn survived sync/backup privacy
 *     sanitize, counts kept (reviewer neighbour).
 * (7) كلمة سر كورس الأونلاين: (Grain+Zoom) label glued, and
 *     كلمة سر الكورس الأونلاين: glued too;
 *     Onlinekurskennwort: neighbour passes.
 * (8) aiva.ai/soundraw.io share recording links
 *     unharvestable; speechify/lovo/elevenlabs/resemble/murf/
 *     tavus neighbours pass, homepage skipped.
 *     Drive material-only.
 * (9) OTA 'Size of the current version:' and 'Size of the
 *     latest version:' null (حجم أحدث نسخة/newest neighbours).
 * (10) Zoom الثامنة إلا تمان وخمسون مساء (and ثمان وخمسون)
 *     fell back (سبع وخمسون neighbour already passes).
 * (11) mirror dash-less 'Gruppe A Part➳2'/'Teil➳2' (U+27B3)
 *     suffix polluted group core+runner+Python; dashed form
 *     and dash-less ➲ neighbour pass. '(Part-2)' terminal.
 * (12) storage quota مساحة التخزين انتهت خالص/مساحة القرص
 *     انتهت خالص unrecognised (مساحة التخزين مليانة خالص/
 *     التخزين خلص خالص neighbours pass via substrings).
 * (13) tombstone annihilate-wanted/إبادة مطلوبة and
 *     stop-wanted status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round82Grain20261221.test.ts */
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
for (const l of ['What we explained in class today',
  'اللي شرحناه النهاردة في الحصة',
  'What we reviewed in class today',
  'اللي راجعناه النهاردة في الحصة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Explanation exercise for home: اكتب الكلمات',
  'Übung zur Erklärung zuhause: راجع الدرس',
  'Review exercise for home: حل التمرين',
  'Übung zur Wiederholung zuhause: ذاكر الكلمات']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات',
  'composer homework labels R82');
for (const [level, ar] of [['عبقري خالص', 'ممتاز'],
  ['فاشل خالص', 'يحتاج دعم'],
  ['totally outstanding', 'ممتاز'],
  ['ممتاز خالص', 'ممتاز'],
  ['ضعيف خالص', 'يحتاج دعم'],
  ['utterly outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'شرحت واجبه')?.includes('الواجب السابق: تم'), 'hwDone yes شرحت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما شرحتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone no لسه ما شرحتش واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'راجعت واجبه')?.includes('الواجب السابق: تم'), 'hwDone neighbour راجعت واجبه');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'لسه ما راجعتش واجبه')?.includes('الواجب السابق: لم يتم'), 'hwDone neighbour لسه ما راجعتش واجبه');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['كلمة سر كورس الأونلاين',
  'Passwort für den Onlinekurs',
  'Kennwort für den Onlinekurs',
  'كلمة سر الكورس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر كورس الأونلاين')
  && pySrc.includes('kennwort für den onlinekurs'),
  'py sanitize pin R82');
const clean = grain.sanitizeEntityForGrainPrivacy({ graderSegment: 'T',
  graderTurn: 'T', reviewerSegment: 'T', reviewerTurn: 'T',
  graderSegmentCount: 4, graderTurnCount: 5, keep: 1 });
for (const k of ['graderSegment', 'graderTurn', 'reviewerSegment', 'reviewerTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.graderSegmentCount, 4, 'privacy graderSegmentCount kept');
eq(clean.graderTurnCount, 5, 'privacy graderTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر كورس الأونلاين: ',
  'كلمة سر الكورس الأونلاين: ',
  'Onlinekurskennwort: ',
  'Passwort für den Onlinekurs: ',
  'Kennwort für den Onlinekurs: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://aiva.ai/share/abc',
  'https://soundraw.io/share/abc',
  'https://speechify.com/share/abc',
  'https://lovo.ai/share/abc',
  'https://elevenlabs.io/share/abc',
  'https://resemble.ai/share/abc',
  'https://murf.ai/share/abc',
  'https://tavus.io/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://aiva.ai/', 'https://soundraw.io/',
  'https://speechify.com/', 'https://lovo.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the current version: 5 MB',
  'Size of the latest version: 5 MB',
  'حجم أحدث نسخة: 5 MB',
  'Size of the newest version: 5 MB',
  'Size of the latest release: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا تمان وخمسون مساء'), '19:02', 'الثامنة إلا تمان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثمان وخمسون مساء'), '19:02', 'الثامنة إلا ثمان وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا سبع وخمسون مساء'), '19:03', 'الثامنة إلا سبع وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا تمانية وخمسون مساء'), '19:02', 'الثامنة إلا تمانية وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➳2', 'Teil➳2', 'Part➲2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➳2', 'Teil➳2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➳')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R82');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة التخزين انتهت خالص',
  'مساحة القرص انتهت خالص',
  'مساحة التخزين مليانة خالص',
  'التخزين خلص خالص',
  'مساحة الذاكرة مليانة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['annihilate-wanted', 'إبادة مطلوبة', 'obliterate-wanted', 'سحق مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['stop-wanted', 'halt-wanted', 'suspend-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round82Grain20261221: ${n} checks passed`);
