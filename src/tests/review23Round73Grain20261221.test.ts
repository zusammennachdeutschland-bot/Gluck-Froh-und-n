import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R73 Grain/Zoom/sync/OTA/storage — NEW beyond R72:
 * (1) title Material covered in class/Content covered in class/
 *     Taught material today/Heutiger Lernstoff/Lernstoff der
 *     heutigen Stunde/Heutiges Unterrichtsthema kept as text;
 *     اللي اتشرح في الحصة:/اللي اتشرح في الدرس:/شرح الحصة
 *     النهاردة:/درس النهاردة كان عن إيه: dropped whole title.
 * (2) homework Homework task for home:/Hausaufgaben für
 *     zuhause:/Home task:/Homework assignment for home:/Practice
 *     task for home:/Übung für zuhause: labels kept/dropped.
 * (3) نشيط أوي/مبهر أوي/متفوقة أوي/كسولة أوي/متأخرة أوي/
 *     exceptionally brilliant/unbelievably excellent/dreadfully
 *     poor levels vanished.
 * (4) درست واجبها/أتمت واجبها/أكملت واجبها/الواجب اتذاكر كله/
 *     الواجب اتراجع كله/الواجب اتدرس كله marks unmarked;
 *     لسه ما درستش واجبها/ما أتمتش الواجب/لسه واجبها ما
 *     اتذاكرش/ما أكملتش واجبها/لسه واجبها ما اتراجعش unmarked.
 * (5) Kennwort/Passwort für die Unterrichtsstunde:/Kennwort/
 *     Passwort für die Vorlesung:/كلمة سر المحاضرة:/رمز دخول
 *     المحاضرة:/كود دخول المحاضرة:/كلمة مرور المحاضرة:
 *     leaked Grain+Zoom (+Python).
 * (6) sessionSegment/hostSegment/audienceSegment/panelistTurn/
 *     webinarTurn/courseTurn/classTurn/groupTurn/
 *     presenterSegment/attendeeTurn/instructorSegment survived
 *     sync/backup privacy sanitize, while sessionSegmentCount/
 *     hostSegmentCount/audienceSegmentCount/panelistTurnCount
 *     metadata must stay kept.
 * (7) Unterrichtsstundenpasswort:/Unterrichtskennwort:/
 *     Klassenkennwort:/كلمة سر الدرس:/كلمة مرور الدرس:/
 *     Passwort für den Unterricht:/كود دخول الحصة:/Kennwort
 *     für die Unterrichtsstunde: (Grain+Zoom) labels glued.
 * (8) narakeet/fliki/synthesia/heygen/d-id/colossyan share
 *     recording links unharvestable; homepages skipped.
 *     Drive material-only.
 * (9) OTA 'Size of the freshest app release:/Freshest app
 *     package size:/حجم أحدث إصدار من التطبيق:/حجم نسخة
 *     البرنامج الأحدث:/Größe der frischesten App:/Paketgröße
 *     der frischesten App:/Größe des frischesten App-Pakets:/
 *     Freshest app release size:' null.
 * (10) Zoom الثامنة إلا واحد وأربعين/إلا اتنين وأربعين مساء
 *     (and إلا ثلاثة وأربعين, morning أربعة وأربعين,
 *     وستة وأربعين, إلا تسعة وأربعين) fell back to 17:00.
 * (11) mirror 'Part✦2'/'Part✧2'/'Part❖2'/'Part⬢2'/'Part⬣2'/
 *     'Part✿2'/'Part❀2'/'Part➔2'/'Part➜2'/'Part⟶2'/
 *     'Teil✦2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota 'Festplattenkapazität ist voll'/
 *     الديسك مليان/'memory capacity exhausted'/الديسك خلصان/
 *     مساحة الديسك خلصت/'Speicherkapazität ist voll'/
 *     'Festplattenplatz ist voll'/'drive capacity is full'/
 *     'storage capacity is full'/الديسك ممتلئ unrecognised
 *     (no eviction).
 * (13) tombstone deletion-intended/erase-intended/حذف منوي/
 *     منوية للحذف/erase-planned/deletion-planned and
 *     archival-intended/أرشفة منوية/منوية للأرشفة/
 *     archival-planned/archive-wanted status sync tombstones
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round73Grain20261221.test.ts */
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
for (const l of ['Material covered in class', 'Content covered in class',
  'Taught material today', 'Heutiger Lernstoff',
  'Lernstoff der heutigen Stunde', 'Heutiges Unterrichtsthema',
  'اللي اتشرح في الحصة', 'اللي اتشرح في الدرس',
  'شرح الحصة النهاردة', 'درس النهاردة كان عن إيه']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework task for home: اكتب الكلمات',
  'Hausaufgaben für zuhause: راجع الدرس', 'Home task: حل التمرين',
  'Homework assignment for home: ذاكر الدرس',
  'Practice task for home: احفظ الكلمات',
  'Übung für zuhause: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R73');
for (const [level, ar] of [['نشيط أوي', 'جيد'],
  ['مبهر أوي', 'ممتاز'], ['متفوقة أوي', 'ممتاز'],
  ['كسولة أوي', 'يحتاج دعم'], ['متأخرة أوي', 'يحتاج دعم'],
  ['exceptionally brilliant', 'ممتاز'],
  ['unbelievably excellent', 'ممتاز'],
  ['dreadfully poor', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['درست واجبها', 'أتمت واجبها', 'أكملت واجبها',
  'الواجب اتذاكر كله', 'الواجب اتراجع كله', 'الواجب اتدرس كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['لسه ما درستش واجبها', 'ما أتمتش الواجب',
  'لسه واجبها ما اتذاكرش', 'ما أكملتش واجبها',
  'لسه واجبها ما اتراجعش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ذاكرت واجبها')?.includes('الواجب السابق: تم'), 'hwDone neighbour ذاكرت واجبها');
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für die Unterrichtsstunde',
  'Passwort für die Unterrichtsstunde', 'Kennwort für die Vorlesung',
  'Passwort für die Vorlesung', 'كلمة سر المحاضرة',
  'رمز دخول المحاضرة', 'كود دخول المحاضرة', 'كلمة مرور المحاضرة']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر المحاضرة') && pySrc.includes('kennwort für die unterrichtsstunde'),
  'py sanitize pin R73');
const clean = grain.sanitizeEntityForGrainPrivacy({ sessionSegment: 'T',
  hostSegment: 'T', audienceSegment: 'T', panelistTurn: 'T',
  webinarTurn: 'T', courseTurn: 'T', classTurn: 'T', groupTurn: 'T',
  presenterSegment: 'T', attendeeTurn: 'T', instructorSegment: 'T',
  sessionSegmentCount: 4, hostSegmentCount: 5,
  audienceSegmentCount: 6, panelistTurnCount: 7, keep: 1 });
for (const k of ['sessionSegment', 'hostSegment', 'audienceSegment',
  'panelistTurn', 'webinarTurn', 'courseTurn', 'classTurn',
  'groupTurn', 'presenterSegment', 'attendeeTurn',
  'instructorSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.sessionSegmentCount, 4, 'privacy sessionSegmentCount kept');
eq(clean.hostSegmentCount, 5, 'privacy hostSegmentCount kept');
eq(clean.audienceSegmentCount, 6, 'privacy audienceSegmentCount kept');
eq(clean.panelistTurnCount, 7, 'privacy panelistTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Unterrichtsstundenpasswort: ',
  'Unterrichtskennwort: ', 'Klassenkennwort: ',
  'كلمة سر الدرس: ', 'كلمة مرور الدرس: ',
  'Passwort für den Unterricht: ', 'كود دخول الحصة: ',
  'Kennwort für die Unterrichtsstunde: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://www.narakeet.com/share/abc',
  'https://fliki.ai/share/abc',
  'https://www.synthesia.io/share/abc',
  'https://www.heygen.com/share/abc', 'https://www.d-id.com/share/abc',
  'https://www.colossyan.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://www.narakeet.com/', 'https://fliki.ai/',
  'https://www.synthesia.io/', 'https://www.heygen.com/',
  'https://www.d-id.com/', 'https://www.colossyan.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the freshest app release: 5 MB',
  'Freshest app package size: 5 MB', 'حجم أحدث إصدار من التطبيق: 5 MB',
  'حجم نسخة البرنامج الأحدث: 5 MB',
  'Größe der frischesten App: 5 MB',
  'Paketgröße der frischesten App: 5 MB',
  'Größe des frischesten App-Pakets: 5 MB',
  'Freshest app release size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وأربعين مساء'), '19:19', 'الثامنة إلا واحد وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وأربعين مساء'), '19:18', 'الثامنة إلا اتنين وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة الا ثلاثة وأربعين مساء'), '19:17', 'الثامنة الا ثلاثة وأربعين مساء');
eq(zstd.normalize24HourTime('السابعة إلا أربعة وأربعين صباحا'), '06:16', 'السابعة إلا أربعة وأربعين صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة وأربعين مساء'), '20:46', 'الثامنة وستة وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وأربعين مساء'), '19:11', 'الثامنة إلا تسعة وأربعين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part✦2', 'Part✧2', 'Part❖2', 'Part⬢2', 'Part⬣2',
  'Part✿2', 'Part❀2', 'Part➔2', 'Part➜2', 'Part⟶2',
  'Teil✦2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('✦✧❖⬢⬣✿❀➔➜⟶')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R73');
const storage: any = await import('../services/storageService');
for (const m of ['Festplattenkapazität ist voll',
  'الديسك مليان', 'memory capacity exhausted', 'الديسك خلصان',
  'مساحة الديسك خلصت', 'Speicherkapazität ist voll',
  'Festplattenplatz ist voll', 'drive capacity is full',
  'storage capacity is full', 'الديسك ممتلئ']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deletion-intended', 'erase-intended', 'حذف منوي',
  'منوية للحذف', 'erase-planned', 'deletion-planned']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archival-intended', 'أرشفة منوية',
  'منوية للأرشفة', 'archival-planned', 'archive-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round73Grain20261221: ${n} checks passed`);
