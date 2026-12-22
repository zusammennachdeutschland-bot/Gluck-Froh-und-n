import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R74 Grain/Zoom/sync/OTA/storage — NEW beyond R73:
 * (1) title Subject matter covered today/Curriculum covered in
 *     class/Heutiger Klasseninhalt/Stoff der heutigen
 *     Unterrichtsstunde/Unterrichtsinhalt von heute kept as text;
 *     اللي اتشرح النهاردة في الحصة:/شرح درس النهاردة:/محتوى
 *     الحصة النهاردة:/اللي أخدناه في الدرس: dropped whole title.
 * (2) homework Home assignment task:/Assignment for home study:/
 *     Übungsaufgabe für zuhause:/Task to complete at home:/Home
 *     study task:/Assignment to do at home: labels kept/dropped.
 * (3) متفوق أوي/كسول أوي/متأخر أوي/incredibly brilliant/
 *     astonishingly excellent/appallingly poor/remarkably
 *     outstanding levels vanished.
 * (4) درست الواجب/أتمت الواجب/أكملت الواجب/الواجب اتذاكر
 *     بالكامل/الواجب اتراجع بالكامل/الواجب اتدرس بالكامل marks
 *     unmarked; لسه ما درستش الواجب/ما أتمتش واجبها/لسه الواجب
 *     ما اتذاكرش/ما أكملتش الواجب/لسه الواجب ما اتراجعش unmarked.
 * (5) Kennwort/Passwort für das Webinar:/Kennwort für die
 *     Online-Stunde:/Passwort für die Onlineklasse:/Kennwort/
 *     Passwort für das Onlineseminar:/Kennwort/Passwort für die
 *     Videokonferenz: leaked Grain+Zoom (+Python).
 * (6) speakerSegment/listenerTurn/guestSegment/narratorSegment/
 *     audienceTurn/panelistSegment/listenerSegment/narratorTurn
 *     survived sync/backup privacy sanitize, while
 *     speakerSegmentCount/listenerTurnCount/guestSegmentCount/
 *     narratorSegmentCount metadata must stay kept.
 * (7) Webinarkennwort:/Webinarpasswort:/كلمة سر الويبينار:/
 *     Passwort/Kennwort für das Webinar:/كود دخول الويبينار:/
 *     كلمة مرور الويبينار:/Onlineklassenkennwort: (Grain+Zoom)
 *     labels glued.
 * (8) pictory/invideo/runwayml/pika/lumalabs/kapwing share
 *     recording links unharvestable; homepages skipped.
 *     Drive material-only.
 * (9) OTA 'Size of the most recent app release:/Most recent app
 *     package size:/حجم أحدث نسخة من البرنامج:/حجم إصدار
 *     البرنامج الجديد:/Größe der jüngsten App:/Paketgröße der
 *     jüngsten App:/Größe des jüngsten App-Pakets:/Most recent
 *     app release size:' null.
 * (10) Zoom الثامنة إلا واحد وخمسين/إلا اتنين وخمسين مساء
 *     (and إلا ثلاثة وخمسين, morning أربعة وخمسين,
 *     وستة وخمسين, إلا تسعة وخمسين) fell back to 17:00.
 * (11) mirror 'Part➥2'/'Part➦2'/'Part➧2'/'Part➨2'/'Part➩2'/
 *     'Part➪2'/'Part➫2'/'Part➬2'/'Part➭2'/'Part➮2'/
 *     'Teil➥2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota الديسك اتملى/'memory capacity is full'/
 *     مساحة الديسك امتلأت/الديسك ممتلي/الديسك امتلأ/
 *     'Speicherplatzkapazität ist voll'/'disk capacity is
 *     full'/القرص اتملى/الديسك اتعبى/مساحة الديسك اتملت
 *     unrecognised (no eviction).
 * (13) tombstone deletion-desired/erase-desired/حذف مرغوب/
 *     مرغوبة للحذف/erase-wished/deletion-wished and
 *     archival-desired/أرشفة مرغوبة/مرغوبة للأرشفة/
 *     archival-wished/archive-desired status sync tombstones
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round74Grain20261221.test.ts */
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
for (const l of ['Subject matter covered today', 'Curriculum covered in class',
  'Heutiger Klasseninhalt', 'Stoff der heutigen Unterrichtsstunde',
  'Unterrichtsinhalt von heute', 'اللي اتشرح النهاردة في الحصة',
  'شرح درس النهاردة', 'محتوى الحصة النهاردة', 'اللي أخدناه في الدرس']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Home assignment task: اكتب الكلمات',
  'Assignment for home study: راجع الدرس',
  'Übungsaufgabe für zuhause: حل التمرين',
  'Task to complete at home: ذاكر الدرس',
  'Home study task: احفظ الكلمات',
  'Assignment to do at home: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R74');
for (const [level, ar] of [['متفوق أوي', 'ممتاز'],
  ['كسول أوي', 'يحتاج دعم'], ['متأخر أوي', 'يحتاج دعم'],
  ['incredibly brilliant', 'ممتاز'],
  ['astonishingly excellent', 'ممتاز'],
  ['appallingly poor', 'يحتاج دعم'],
  ['remarkably outstanding', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['درست الواجب', 'أتمت الواجب', 'أكملت الواجب',
  'الواجب اتذاكر بالكامل', 'الواجب اتراجع بالكامل', 'الواجب اتدرس بالكامل']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['لسه ما درستش الواجب', 'ما أتمتش واجبها',
  'لسه الواجب ما اتذاكرش', 'ما أكملتش الواجب',
  'لسه الواجب ما اتراجعش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ذاكرت واجبها')?.includes('الواجب السابق: تم'), 'hwDone neighbour ذاكرت واجبها');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für das Webinar',
  'Passwort für das Webinar', 'Kennwort für die Online-Stunde',
  'Passwort für die Onlineklasse', 'Kennwort für das Onlineseminar',
  'Passwort für das Onlineseminar', 'Kennwort für die Videokonferenz',
  'Passwort für die Videokonferenz']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kennwort für das webinar')
  && pySrc.includes('passwort für die videokonferenz'),
  'py sanitize pin R74');
const clean = grain.sanitizeEntityForGrainPrivacy({ speakerSegment: 'T',
  listenerTurn: 'T', guestSegment: 'T', narratorSegment: 'T',
  audienceTurn: 'T', panelistSegment: 'T', listenerSegment: 'T',
  narratorTurn: 'T', speakerSegmentCount: 4, listenerTurnCount: 5,
  guestSegmentCount: 6, narratorSegmentCount: 7, keep: 1 });
for (const k of ['speakerSegment', 'listenerTurn', 'guestSegment',
  'narratorSegment', 'audienceTurn', 'panelistSegment',
  'listenerSegment', 'narratorTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.speakerSegmentCount, 4, 'privacy speakerSegmentCount kept');
eq(clean.listenerTurnCount, 5, 'privacy listenerTurnCount kept');
eq(clean.guestSegmentCount, 6, 'privacy guestSegmentCount kept');
eq(clean.narratorSegmentCount, 7, 'privacy narratorSegmentCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Webinarkennwort: ',
  'Webinarpasswort: ', 'كلمة سر الويبينار: ',
  'Passwort für das Webinar: ', 'Kennwort für das Webinar: ',
  'كود دخول الويبينار: ', 'كلمة مرور الويبينار: ',
  'Onlineklassenkennwort: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://pictory.ai/share/abc',
  'https://invideo.io/share/abc',
  'https://runwayml.com/share/abc',
  'https://pika.art/share/abc', 'https://lumalabs.ai/share/abc',
  'https://www.kapwing.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://pictory.ai/', 'https://invideo.io/',
  'https://runwayml.com/', 'https://pika.art/',
  'https://lumalabs.ai/', 'https://www.kapwing.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the most recent app release: 5 MB',
  'Most recent app package size: 5 MB', 'حجم أحدث نسخة من البرنامج: 5 MB',
  'حجم إصدار البرنامج الجديد: 5 MB',
  'Größe der jüngsten App: 5 MB',
  'Paketgröße der jüngsten App: 5 MB',
  'Größe des jüngsten App-Pakets: 5 MB',
  'Most recent app release size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وخمسين مساء'), '19:09', 'الثامنة إلا واحد وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وخمسين مساء'), '19:08', 'الثامنة إلا اتنين وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة الا ثلاثة وخمسين مساء'), '19:07', 'الثامنة الا ثلاثة وخمسين مساء');
eq(zstd.normalize24HourTime('السابعة إلا أربعة وخمسين صباحا'), '06:06', 'السابعة إلا أربعة وخمسين صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة وخمسين مساء'), '20:56', 'الثامنة وستة وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وخمسين مساء'), '19:01', 'الثامنة إلا تسعة وخمسين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➥2', 'Part➦2', 'Part➧2', 'Part➨2', 'Part➩2',
  'Part➪2', 'Part➫2', 'Part➬2', 'Part➭2', 'Part➮2',
  'Teil➥2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('➥➦➧➨➩➪➫➬➭➮➯')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R74');
const storage: any = await import('../services/storageService');
for (const m of ['الديسك اتملى',
  'memory capacity is full', 'مساحة الديسك امتلأت',
  'الديسك ممتلي', 'الديسك امتلأ',
  'Speicherplatzkapazität ist voll',
  'disk capacity is full', 'القرص اتملى',
  'الديسك اتعبى', 'مساحة الديسك اتملت']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deletion-desired', 'erase-desired', 'حذف مرغوب',
  'مرغوبة للحذف', 'erase-wished', 'deletion-wished']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archival-desired', 'أرشفة مرغوبة',
  'مرغوبة للأرشفة', 'archival-wished', 'archive-desired']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round74Grain20261221: ${n} checks passed`);
