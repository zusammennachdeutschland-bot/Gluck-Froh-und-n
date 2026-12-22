import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R93 Grain/Zoom/sync/OTA/storage — NEW beyond R92
 * (probe: What we demonstrated together today, اللي أظهرناه مع
 * بعض النهاردة, demonstration exercise home, فاتن/مهول تماما,
 * absolutely riveting, demonstrated homework verb, كلمة سر
 * قاعة الأونلاين, mentorSegment/mentorTurn, youtube music
 * share, Size of the newest app archive, الثامنة واثنتا
 * وخمسون مساء, Part➾2, امتلأت تماما مساحة المحمول,
 * peel-wanted/مقشر مطلوب/shelter-wanted; demonstrated/
 * riveting/قاعة/mentor/newest-archive/اثنتا/المحمول pass as
 * neighbours, their kin below failed):
 * (1) title showed/displayed/presented/exhibited/exemplified/
 *     modelled/modeled/performed/acted out/revealed/unveiled/
 *     showcased/manifested together/in class + illustrated
 *     in class + اللي أظهرناه/عرضناه/قدمناه/مثلناه مع بعض +
 *     أظهرناه/عرضناه/قدمناه النهاردة في الحصة dropped/kept.
 * (2) homework Demonstration exercise for home variants
 *     labels kept (Clarification neighbour).
 * (3) فاتن/فاتنة (+تماما), مهول/مهولة (+تماما), absolutely
 *     mesmerising/compelling/thrilling/terrible/horrendous
 *     levels vanished (riveting neighbour).
 * (4) أظهر/عرض/قدم الواجب kin unmarked (done); ما أظهرش/
 *     لسه ما أظهرتش/ما عرضتش/ما قدمتش kin unmarked (not
 *     done); بين الواجب bare also unmarked.
 * (5) كلمة سر صالة/بهو/مسرح/مدرج/غرفة/حجرة/مكان/فضاء/
 *     ساحة/مقر/مركز الأونلاين (+ال/أونلاين kin, القاعة/
 *     المنصة أونلاين): leaked Grain+Zoom (+Python).
 * (6) mentee/trainee/apprentice/intern/candidate/visitor/
 *     caller/translator/interpreter/assistant/delegate/
 *     spokesperson/director/manager/leader/president/
 *     colleague/classmate/parent/guardian Segment/Turn +
 *     chairSegment/secretaryTurn/observerSegment/
 *     intervieweeSegment/sessionTurn survived sync/backup
 *     privacy sanitize, counts kept (mentor neighbour).
 * (7) كلمة سر صالة/غرفة/مكان الأونلاين kin: (Grain+Zoom)
 *     label glued; قاعة neighbour passes.
 * (8) music.youtube.com share/podcast/album + youtube.com
 *     share recording links unharvestable; watch neighbour
 *     passes, homepage skipped. Drive material-only.
 * (9) OTA latest/current/most-recent/freshest/newest
 *     software/program archive/installer null
 *     (newest app archive neighbour).
 * (10) Zoom تنين وخمسون/وأربعون (+إلا, bare after ordinal),
 *     اثنتا/إحدى عشر fell back (اثنتا وخمسون neighbour).
 * (11) mirror dash-less 'Gruppe A Part➾2'/'Teil➾2' (U+27BE)
 *     suffix polluted runner group + Python; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الكمبيوتر/الحاسوب/اللابتوب/
 *     التابلت permutations unrecognised (المحمول neighbour).
 * (13) tombstone peel/peeled/peeling-wanted, مقشر/مقشرة/
 *     تقشير/قشر مطلوب(ة) and shelter/sheltered/sheltering-
 *     wanted, مأوى/ملجأ/إيواء/احتماء مطلوب(ة) status sync
 *     tombstones resurrected (grate/protect neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round93Grain20261221.test.ts */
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
for (const v of ['showed', 'shown', 'displayed', 'presented', 'exhibited',
  'exemplified', 'modelled', 'modeled', 'performed', 'acted out',
  'revealed', 'unveiled', 'showcased', 'manifested']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['What we illustrated in class today',
  'What we demonstrated together today',
  'اللي أظهرناه مع بعض النهاردة',
  'اللي أظهرناها مع بعض النهاردة',
  'اللي ظهرناه مع بعض النهاردة',
  'اللي عرضناه مع بعض النهاردة',
  'اللي عرضناها مع بعض النهاردة',
  'اللي قدمناه مع بعض النهاردة',
  'اللي قدمناها مع بعض النهاردة',
  'اللي مثلناه مع بعض النهاردة',
  'اللي مثلناها مع بعض النهاردة',
  'اللي أظهرناه النهاردة في الحصة',
  'اللي أظهرناها النهاردة في الحصة',
  'اللي عرضناه النهاردة في الحصة',
  'اللي قدمناه النهاردة في الحصة',
  'اللي بيناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Demonstration exercises for home: اكتب الكلمات',
  'Demonstrating exercise for home: راجع الدرس',
  'Exercise for demonstrating at home: حل التمرين',
  'Home demonstration exercise: ذاكر الكلمات',
  'Demonstration homework for home: اكتب الجمل',
  'Demonstrated exercise for home: راجع الكلمات',
  'Demonstrationsübung zuhause: احفظ الكلمات',
  'Demonstration task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R93');
eq(comp.parseLectureHomeworkOptions(['Demonstration assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label demonstration assignment');
eq(comp.parseLectureHomeworkOptions(['Demonstration exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label demonstration');
eq(comp.parseLectureHomeworkOptions(['Showcase exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label showcase');
eq(comp.parseLectureHomeworkOptions(['Presentation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label presentation');
eq(comp.parseLectureHomeworkOptions(['Clarification exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label clarification neighbour');
for (const [level, ar] of [['فاتن', 'ممتاز'],
  ['فاتنة', 'ممتاز'],
  ['فاتن تماما', 'ممتاز'],
  ['فاتن تماماً', 'ممتاز'],
  ['فاتنة تماما', 'ممتاز'],
  ['فاتنة تماماً', 'ممتاز'],
  ['مهول', 'يحتاج دعم'],
  ['مهولة', 'يحتاج دعم'],
  ['مهول تماما', 'يحتاج دعم'],
  ['مهول تماماً', 'يحتاج دعم'],
  ['مهولة تماما', 'يحتاج دعم'],
  ['مهولة تماماً', 'يحتاج دعم'],
  ['absolutely mesmerising', 'ممتاز'],
  ['absolutely compelling', 'ممتاز'],
  ['absolutely thrilling', 'ممتاز'],
  ['absolutely terrible', 'يحتاج دعم'],
  ['absolutely horrendous', 'يحتاج دعم'],
  ['absolutely riveting', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['أظهر واجبه', 'أظهر واجبها', 'أظهرت الواجب', 'ظهر الواجب',
  'عرض واجبه', 'عرضت الواجب', 'قدم واجبه', 'قدمت الواجب', 'بين الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما أظهرش واجبه', 'لسه ما أظهرتش الواجب', 'ما عرضتش واجبه',
  'لسه ما عرضتش الواجب', 'ما قدمتش واجبه', 'لسه ما قدمتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['صالة', 'بهو', 'مسرح', 'مدرج', 'غرفة', 'حجرة',
  'مكان', 'فضاء', 'ساحة', 'مقر', 'مركز']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر القاعة أونلاين', 'كلمة سر المنصة أونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر صالة الأونلاين')
  && pySrc.includes('كلمة سر قاعة الأونلاين'),
  'py sanitize pin R93');
const stems = ['mentee', 'trainee', 'apprentice', 'intern', 'candidate',
  'visitor', 'caller', 'translator', 'interpreter', 'assistant',
  'delegate', 'spokesperson', 'director', 'manager', 'leader',
  'president', 'colleague', 'classmate', 'parent', 'guardian', 'mentor'];
const entity: any = { keep: 1 };
for (const st of stems) {
  entity[st + 'Segment'] = 'T'; entity[st + 'Turn'] = 'T';
  entity[st + 'SegmentCount'] = 3; entity[st + 'TurnCount'] = 4;
}
entity.chairSegment = 'T'; entity.secretaryTurn = 'T';
entity.observerSegment = 'T'; entity.intervieweeSegment = 'T';
entity.sessionTurn = 'T';
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const st of stems) {
  eq(clean[st + 'Segment'], undefined, `privacy ${st}Segment stripped`);
  eq(clean[st + 'Turn'], undefined, `privacy ${st}Turn stripped`);
  eq(clean[st + 'SegmentCount'], 3, `privacy ${st}SegmentCount kept`);
  eq(clean[st + 'TurnCount'], 4, `privacy ${st}TurnCount kept`);
}
for (const k of ['chairSegment', 'secretaryTurn', 'observerSegment',
  'intervieweeSegment', 'sessionTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر صالة الأونلاين: ',
  'كلمة سر الصالة أونلاين: ',
  'كلمة سر غرفة الأونلاين: ',
  'كلمة سر مكان الأونلاين: ',
  'كلمة سر مركز الأونلاين: ',
  'كلمة سر القاعة أونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://music.youtube.com/share/abc',
  'https://music.youtube.com/podcast/abc',
  'https://music.youtube.com/album/abc',
  'https://www.youtube.com/share/abc',
  'https://youtube.com/share/abc',
  'https://music.youtube.com/watch?v=abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://music.youtube.com/'),
  undefined, 'link homepage music.youtube');
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['latest', 'current', 'most recent', 'freshest', 'newest']) {
  for (const noun of ['software archive', 'software installer',
    'program archive', 'program installer']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest app archive: 5 MB'),
  5000000, 'ota size newest app archive neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وتنين وخمسون مساء'), '20:52', 'الثامنة وتنين وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة تنين وخمسون مساء'), '20:52', 'الثامنة تنين وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وتنين وأربعون مساء'), '20:42', 'الثامنة وتنين وأربعون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تنين وخمسون مساء'), '19:08', 'الثامنة إلا تنين وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتا عشر مساء'), '20:12', 'الثامنة واثنتا عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وإحدى عشر مساء'), '20:11', 'الثامنة وإحدى عشر مساء');
eq(zstd.normalize24HourTime('الثامنة واثنتا وخمسون مساء'), '20:52', 'الثامنة واثنتا وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➾2', 'Teil➾2', 'Part➾ 2', 'Part ➾2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➾2', 'Teil➾2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➾')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R93');
const storage: any = await import('../services/storageService');
for (const dev of ['الكمبيوتر', 'الحاسوب', 'اللابتوب', 'التابلت']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة المحمول')), true, 'quota محمول neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['peel-wanted', 'peeled-wanted', 'peeling-wanted',
  'مقشر مطلوب', 'مقشر مطلوبة', 'مقشرة مطلوبة', 'مقشرة مطلوب',
  'تقشير مطلوب', 'تقشير مطلوبة', 'قشر مطلوب', 'قشر مطلوبة',
  'grate-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['shelter-wanted', 'sheltered-wanted', 'sheltering-wanted',
  'مأوى مطلوب', 'مأوى مطلوبة', 'ملجأ مطلوب', 'ملجأ مطلوبة',
  'إيواء مطلوب', 'إيواء مطلوبة', 'احتماء مطلوب', 'احتماء مطلوبة',
  'protect-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round93Grain20261221: ${n} checks passed`);
