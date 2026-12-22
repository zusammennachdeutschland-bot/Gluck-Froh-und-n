import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R94 Grain/Zoom/sync/OTA/storage — NEW beyond R93
 * (probe: What we performed together today, اللي مثلناها مع
 * بعض النهاردة, demonstration exercise home, ساحر/بشع,
 * absolutely mesmerising, أظهر واجبه, كلمة سر ملتقى/منتدى
 * الأونلاين, mentorSegment/mentorTurn, castbox episode,
 * Size of the newest app archive, الثامنة وتنين وخمسون مساء,
 * Part➾2, امتلأت تماما مساحة المحمول, slice-wanted/
 * shield-wanted pass as neighbours; their kin below failed):
 * (1) title enacted/staged/played out/dramatized/dramatised/
 *     role-played/simulated/rendered/executed/delivered/
 *     recited/narrated/portrayed/mimed together/in class +
 *     اللي أديناه/أديناها/جسدناه/جسدناها/نفذناه/طبقناه/
 *     لعبناه مع بعض + أديناه/مثلناه النهاردة في الحصة
 *     dropped/kept.
 * (2) homework Performance exercise for home variants
 *     labels kept (Demonstration neighbour).
 * (3) مذهل/مذهلة (+تماما), بشع/بشعة (+تماما), absolutely
 *     electrifying/exhilarating/sensational/gruesome/
 *     revolting levels vanished (mesmerising neighbour).
 * (4) أدى/أدت/مثل/مثلت/نفذ/جسد الواجب kin unmarked
 *     (done); ما أدتش/لسه ما أدتش/ما مثلتش/ما نفذتش kin
 *     unmarked (not done).
 * (5) كلمة سر نادي/مجلس/ديوان/جناح/ركن/زاوية/بوابة/مدخل/
 *     استوديو/معمل/مختبر الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python).
 * (6) principal/dean/alumnus/graduate/researcher/author/
 *     writer/editor/publisher/librarian/curator/archivist/
 *     journalist/reporter/photographer/artist/musician/
 *     singer/actor/actress Segment/Turn survived sync/backup
 *     privacy sanitize, counts kept (mentor neighbour).
 * (7) كلمة سر نادي/مجلس/استوديو الأونلاين kin:
 *     (Grain+Zoom) label glued; ملتقى neighbour passes.
 * (8) pocketcasts share/podcast/episode + podbay p/podcast
 *     recording links unharvestable; castbox neighbour
 *     passes, homepages skipped. Drive material-only.
 * (9) OTA latest/current/most-recent/freshest/newest
 *     software/program build/release/version null
 *     (newest app archive neighbour).
 * (10) Zoom واحدا/ثلاثا/أربعا/خمسا/ستا/سبعا/ثمانيا/تسعا
 *     وخمسون (+إلا, bare after ordinal) fell back
 *     (تنين وخمسون neighbour).
 * (11) mirror 'Gruppe A Part➿2'/'Teil➿2' (U+27BF) suffix
 *     polluted runner group + Python, dashed and dash-less;
 *     core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الآيباد/الآيفون/
 *     الأندرويد/اللوحي permutations unrecognised
 *     (المحمول neighbour).
 * (13) tombstone sliced/slicing-wanted, مقطع/مقطعة/قطع
 *     مطلوب(ة) and shielded/shielding-wanted, درع/تدرع/
 *     مدرع/مدرعة مطلوب(ة) status sync tombstones
 *     resurrected (slice/shield neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round94Grain20261221.test.ts */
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
for (const v of ['enacted', 'staged', 'played out', 'dramatized',
  'dramatised', 'role-played', 'simulated', 'rendered', 'executed',
  'delivered', 'recited', 'narrated', 'portrayed', 'mimed', 'performed']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي أديناه مع بعض النهاردة',
  'اللي أديناها مع بعض النهاردة',
  'اللي جسدناه مع بعض النهاردة',
  'اللي جسدناها مع بعض النهاردة',
  'اللي نفذناه مع بعض النهاردة',
  'اللي طبقناه مع بعض النهاردة',
  'اللي لعبناه مع بعض النهاردة',
  'اللي أديناه النهاردة في الحصة',
  'اللي أديناها النهاردة في الحصة',
  'اللي مثلناه النهاردة في الحصة',
  'اللي مثلناها مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Performance exercises for home: اكتب الكلمات',
  'Performing exercise for home: راجع الدرس',
  'Exercise for performing at home: حل التمرين',
  'Home performance exercise: ذاكر الكلمات',
  'Performance homework for home: اكتب الجمل',
  'Performed exercise for home: راجع الكلمات',
  'Aufführungsübung zuhause: احفظ الكلمات',
  'Performance task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R94');
eq(comp.parseLectureHomeworkOptions(['Performance assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label performance assignment');
eq(comp.parseLectureHomeworkOptions(['Performance exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label performance');
eq(comp.parseLectureHomeworkOptions(['Enactment exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label enactment');
eq(comp.parseLectureHomeworkOptions(['Staging exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label staging');
eq(comp.parseLectureHomeworkOptions(['Demonstration exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label demonstration neighbour');
for (const [level, ar] of [['مذهل', 'ممتاز'],
  ['مذهلة', 'ممتاز'],
  ['مذهل تماما', 'ممتاز'],
  ['مذهل تماماً', 'ممتاز'],
  ['مذهلة تماما', 'ممتاز'],
  ['مذهلة تماماً', 'ممتاز'],
  ['بشع', 'يحتاج دعم'],
  ['بشعة', 'يحتاج دعم'],
  ['بشع تماما', 'يحتاج دعم'],
  ['بشع تماماً', 'يحتاج دعم'],
  ['بشعة تماما', 'يحتاج دعم'],
  ['بشعة تماماً', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز'],
  ['absolutely exhilarating', 'ممتاز'],
  ['absolutely sensational', 'ممتاز'],
  ['absolutely gruesome', 'يحتاج دعم'],
  ['absolutely revolting', 'يحتاج دعم'],
  ['absolutely mesmerising', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['أدى واجبه', 'أدى واجبها', 'أدت الواجب', 'مثل الواجب',
  'مثلت الواجب', 'نفذ الواجب', 'جسد الواجب', 'أظهر واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما أدتش واجبه', 'لسه ما أدتش الواجب', 'ما مثلتش واجبه',
  'لسه ما مثلتش الواجب', 'ما نفذتش واجبه', 'لسه ما نفذتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['نادي', 'مجلس', 'ديوان', 'جناح', 'ركن', 'زاوية',
  'بوابة', 'مدخل', 'استوديو', 'معمل', 'مختبر']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر ملتقى الأونلاين', 'كلمة سر منتدى الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر نادي الأونلاين')
  && pySrc.includes('كلمة سر قاعة الأونلاين'),
  'py sanitize pin R94');
const stems = ['principal', 'dean', 'alumnus', 'graduate', 'researcher',
  'author', 'writer', 'editor', 'publisher', 'librarian', 'curator',
  'archivist', 'journalist', 'reporter', 'photographer', 'artist',
  'musician', 'singer', 'actor', 'actress', 'mentor'];
const entity: any = { keep: 1 };
for (const st of stems) {
  entity[st + 'Segment'] = 'T'; entity[st + 'Turn'] = 'T';
  entity[st + 'SegmentCount'] = 3; entity[st + 'TurnCount'] = 4;
}
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const st of stems) {
  eq(clean[st + 'Segment'], undefined, `privacy ${st}Segment stripped`);
  eq(clean[st + 'Turn'], undefined, `privacy ${st}Turn stripped`);
  eq(clean[st + 'SegmentCount'], 3, `privacy ${st}SegmentCount kept`);
  eq(clean[st + 'TurnCount'], 4, `privacy ${st}TurnCount kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر نادي الأونلاين: ',
  'كلمة سر النادي أونلاين: ',
  'كلمة سر مجلس الأونلاين: ',
  'كلمة سر استوديو الأونلاين: ',
  'كلمة سر معمل الأونلاين: ',
  'كلمة سر ملتقى الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://pocketcasts.com/share/abc',
  'https://pocketcasts.com/podcast/abc',
  'https://pocketcasts.com/episode/abc',
  'https://www.pocketcasts.com/podcast/abc',
  'https://podbay.fm/p/abc',
  'https://podbay.fm/podcast/abc',
  'https://castbox.fm/episode/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://pocketcasts.com/', 'https://podbay.fm/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['latest', 'current', 'most recent', 'freshest', 'newest']) {
  for (const noun of ['software build', 'software release',
    'software version', 'program build', 'program release',
    'program version']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest app archive: 5 MB'),
  5000000, 'ota size newest app archive neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وواحدا وخمسون مساء'), '20:51', 'الثامنة وواحدا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاثا وخمسون مساء'), '20:53', 'الثامنة وثلاثا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعا وخمسون مساء'), '20:54', 'الثامنة وأربعا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسا وخمسون مساء'), '20:55', 'الثامنة وخمسا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وستا وخمسون مساء'), '20:56', 'الثامنة وستا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وسبعا وخمسون مساء'), '20:57', 'الثامنة وسبعا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثمانيا وخمسون مساء'), '20:58', 'الثامنة وثمانيا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وتسعا وخمسون مساء'), '20:59', 'الثامنة وتسعا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثا وخمسون مساء'), '20:53', 'الثامنة ثلاثا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا واحدا وخمسون مساء'), '19:09', 'الثامنة إلا واحدا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثا وخمسون مساء'), '19:07', 'الثامنة إلا ثلاثا وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وتنين وخمسون مساء'), '20:52', 'الثامنة وتنين وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿2', 'Teil➿2', 'Part➿ 2', 'Part ➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿2', 'Teil➿2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R94');
const storage: any = await import('../services/storageService');
for (const dev of ['الآيباد', 'الآيفون', 'الأندرويد', 'اللوحي']) {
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
for (const s of ['sliced-wanted', 'slicing-wanted',
  'مقطع مطلوب', 'مقطع مطلوبة', 'مقطعة مطلوبة', 'مقطعة مطلوب',
  'قطع مطلوب', 'قطع مطلوبة', 'slice-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['shielded-wanted', 'shielding-wanted',
  'درع مطلوب', 'درع مطلوبة', 'تدرع مطلوب', 'تدرع مطلوبة',
  'مدرع مطلوب', 'مدرع مطلوبة', 'مدرعة مطلوبة', 'مدرعة مطلوب',
  'shield-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round94Grain20261221: ${n} checks passed`);
