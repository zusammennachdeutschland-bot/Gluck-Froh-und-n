import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R96 Grain/Zoom/sync/OTA/storage — NEW beyond R95
 * (probe: What we showcased together today, اللي عرضناه مع
 * بعض النهاردة, improvisation exercise home, فاتن,
 * absolutely electrifying, ارتجل واجبه, كلمة سر مكتبة
 * الأونلاين, dancerSegment/dancerTurn, listennotes podcasts,
 * Size of the newest software download, الثامنة وواحداً
 * وخمسون/وخمسين مساء, Part➰2 (➱ dash-less already passes),
 * امتلأت تماما مساحة الشاشة, shred-wanted/protected-wanted
 * pass as neighbours; their kin below failed):
 * (1) title debated/discussed/brainstormed/sketched/painted/
 *     drew/designed/invented/created/composed/wrote/
 *     translated/argued/explored/compared/solved together/
 *     in class + اللي ذاكرناه/رسمناه/كتبناه/صممناه/بنناه/
 *     ناقشناه/حللناه/ترجمناه/لوناه/اخترعناه/صنعناه مع بعض
 *     + رسمناه/كتبناه النهاردة في الحصة dropped/kept.
 * (2) homework Singing exercise for home variants labels
 *     kept (Improvisation neighbour).
 * (3) مقرف/مقرفة (+تماما), كريه/كريهة, منفر/منفرة,
 *     absolutely gorgeous/splendid/marvelous/marvellous/
 *     fabulous/fantastic/wonderful/horrible/awful/
 *     loathsome/detestable/abominable/vile/foul/gross/
 *     sickening levels vanished (electrifying neighbour).
 * (4) رتل/رتلت/دندن/لحن/عزف/رسم/لون/صمم/ناقش/ترجم/حلل
 *     الواجب kin unmarked (done); ما رتلش/لسه ما رتلتش/
 *     ما دندنش/لسه ما لحنتش/ما عزفش/لسه ما رسمتش kin
 *     unmarked (not done).
 * (5) كلمة سر ملعب/قصر/برج/مطار/محطة/ميناء/سوق/حديقة/
 *     منتزه/مسبح/مطعم الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python).
 * (6) athlete/player/referee/officer/soldier/pilot/driver/
 *     sailor/captain/guard/clerk/producer/designer/
 *     architect/technician/mechanic Segment/Turn survived
 *     sync/backup privacy sanitize, counts kept (dancer
 *     neighbour).
 * (7) كلمة سر ملعب/قصر/مطار/سوق/حديقة/مطعم الأونلاين kin:
 *     (Grain+Zoom) label glued; مكتبة neighbour passes.
 * (8) castro episode + podcastaddict episode/podcast +
 *     stitcher/radiopublic/breaker show + amazon podcasts
 *     recording links unharvestable; listennotes neighbour
 *     passes, homepages skipped. Drive material.
 * (9) OTA latest/current/most-recent/freshest/newest
 *     software/program/app/application edition +
 *     application download/file/update null (newest
 *     software download neighbour).
 * (10) Zoom bare nominative tens وخمسون/وأربعون/وثلاثون/
 *     وعشرون (+إلا, bare, دقيقة) fell back to 17:00
 *     (وخمسين and واحداً وخمسون neighbours pass).
 * (11) mirror 'Gruppe A Part➿➰2'/'Teil➿➰2' (U+27BF+U+27B0
 *     kin of R94 ➿/R95 ➰) suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الطابعة/التلفزيون/
 *     الراوتر/السماعة permutations unrecognised (الشاشة
 *     neighbour).
 * (13) tombstone ripped/ripping/torn/tearing/chopped/
 *     chopping-wanted, مفروم/مفرومة/مزق/مقطوع/مقطوعة
 *     مطلوب(ة) and protecting/safeguarded/safeguarding-
 *     wanted, محمي/محمية/محفوظ/محفوظة/مصون مطلوب(ة)
 *     status sync tombstones resurrected (shred/protected
 *     neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round96Grain20261221.test.ts */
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
for (const v of ['debated', 'discussed', 'brainstormed', 'sketched',
  'painted', 'drew', 'designed', 'invented', 'created', 'composed',
  'wrote', 'translated', 'argued', 'explored', 'compared', 'solved',
  'showcased']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي ذاكرناه مع بعض النهاردة',
  'اللي رسمناه مع بعض النهاردة',
  'اللي كتبناه مع بعض النهاردة',
  'اللي صممناه مع بعض النهاردة',
  'اللي بنيناه مع بعض النهاردة',
  'اللي ناقشناه مع بعض النهاردة',
  'اللي حللناه مع بعض النهاردة',
  'اللي ترجمناه مع بعض النهاردة',
  'اللي لوناه مع بعض النهاردة',
  'اللي اخترعناه مع بعض النهاردة',
  'اللي صنعناه مع بعض النهاردة',
  'اللي رسمناه النهاردة في الحصة',
  'اللي كتبناه النهاردة في الحصة',
  'اللي عرضناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Singing exercises for home: اكتب الكلمات',
  'Singing exercise for home: راجع الدرس',
  'Exercise for singing at home: حل التمرين',
  'Home singing exercise: ذاكر الكلمات',
  'Singing homework for home: اكتب الجمل',
  'Sung exercise for home: راجع الكلمات',
  'Gesangsübung zuhause: احفظ الكلمات',
  'Singing task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R96');
eq(comp.parseLectureHomeworkOptions(['Singing assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label singing assignment');
eq(comp.parseLectureHomeworkOptions(['Recitation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label recitation');
eq(comp.parseLectureHomeworkOptions(['Chanting exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label chanting');
eq(comp.parseLectureHomeworkOptions(['Storytelling exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label storytelling');
eq(comp.parseLectureHomeworkOptions(['Debate exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label debate');
eq(comp.parseLectureHomeworkOptions(['Discussion exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label discussion');
eq(comp.parseLectureHomeworkOptions(['Improvisation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label improvisation neighbour');
for (const [level, ar] of [['مقرف', 'يحتاج دعم'],
  ['مقرفة', 'يحتاج دعم'],
  ['مقرف تماما', 'يحتاج دعم'],
  ['مقرف تماماً', 'يحتاج دعم'],
  ['مقرفة تماما', 'يحتاج دعم'],
  ['مقرفة تماماً', 'يحتاج دعم'],
  ['كريه', 'يحتاج دعم'],
  ['كريهة', 'يحتاج دعم'],
  ['منفر', 'يحتاج دعم'],
  ['منفرة', 'يحتاج دعم'],
  ['absolutely gorgeous', 'ممتاز'],
  ['absolutely splendid', 'ممتاز'],
  ['absolutely marvelous', 'ممتاز'],
  ['absolutely marvellous', 'ممتاز'],
  ['absolutely fabulous', 'ممتاز'],
  ['absolutely fantastic', 'ممتاز'],
  ['absolutely wonderful', 'ممتاز'],
  ['absolutely horrible', 'يحتاج دعم'],
  ['absolutely awful', 'يحتاج دعم'],
  ['absolutely loathsome', 'يحتاج دعم'],
  ['absolutely detestable', 'يحتاج دعم'],
  ['absolutely abominable', 'يحتاج دعم'],
  ['absolutely vile', 'يحتاج دعم'],
  ['absolutely foul', 'يحتاج دعم'],
  ['absolutely gross', 'يحتاج دعم'],
  ['absolutely sickening', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز'],
  ['فاتن', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['رتل واجبه', 'رتل واجبها', 'رتلت الواجب', 'دندن الواجب',
  'لحن الواجب', 'عزف الواجب', 'رسم الواجب', 'لون الواجب', 'صمم الواجب',
  'ناقش الواجب', 'ترجم الواجب', 'حلل الواجب', 'ارتجل واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما رتلش واجبه', 'لسه ما رتلتش الواجب', 'ما دندنش واجبه',
  'لسه ما لحنتش الواجب', 'ما عزفش واجبه', 'لسه ما رسمتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['ملعب', 'قصر', 'برج', 'مطار', 'محطة', 'ميناء',
  'سوق', 'حديقة', 'منتزه', 'مسبح', 'مطعم']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مكتبة الأونلاين', 'كلمة سر مسرح الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر ملعب الأونلاين')
  && pySrc.includes('كلمة سر مكتبة الأونلاين'),
  'py sanitize pin R96');
const stems = ['athlete', 'player', 'referee', 'officer', 'soldier',
  'pilot', 'driver', 'sailor', 'captain', 'guard', 'clerk',
  'producer', 'designer', 'architect', 'technician', 'mechanic',
  'dancer'];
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
for (const tpl of ['كلمة سر ملعب الأونلاين: ',
  'كلمة سر الملعب أونلاين: ',
  'كلمة سر قصر الأونلاين: ',
  'كلمة سر مطار الأونلاين: ',
  'كلمة سر سوق الأونلاين: ',
  'كلمة سر حديقة الأونلاين: ',
  'كلمة سر مطعم الأونلاين: ',
  'كلمة سر مكتبة الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://castro.fm/episode/abc',
  'https://podcastaddict.com/episode/abc',
  'https://www.podcastaddict.com/podcast/abc',
  'https://stitcher.com/show/abc',
  'https://www.stitcher.com/show/abc',
  'https://radiopublic.com/show/abc',
  'https://breaker.audio/show/abc',
  'https://music.amazon.com/podcasts/abc',
  'https://listennotes.com/podcasts/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://castro.fm/', 'https://stitcher.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['latest', 'current', 'most recent', 'freshest', 'newest']) {
  for (const noun of ['software edition', 'program edition',
    'app edition', 'application edition', 'application download',
    'application file', 'application update']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest software download: 5 MB'),
  5000000, 'ota size newest software download neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وخمسون مساء'), '20:50', 'الثامنة وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعون مساء'), '20:40', 'الثامنة وأربعون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاثون مساء'), '20:30', 'الثامنة وثلاثون مساء');
eq(zstd.normalize24HourTime('الثامنة وعشرون مساء'), '20:20', 'الثامنة وعشرون مساء');
eq(zstd.normalize24HourTime('الثامنة خمسون مساء'), '20:50', 'الثامنة خمسون مساء');
eq(zstd.normalize24HourTime('الثامنة أربعون مساء'), '20:40', 'الثامنة أربعون مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسون دقيقة مساء'), '20:50', 'الثامنة وخمسون دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعون دقيقة مساء'), '20:40', 'الثامنة وأربعون دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة إلا خمسون مساء'), '19:10', 'الثامنة إلا خمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا أربعون مساء'), '19:20', 'الثامنة إلا أربعون مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسين مساء'), '20:50', 'الثامنة وخمسين مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وواحداً وخمسون مساء'), '20:51', 'الثامنة وواحداً وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➰2', 'Teil➿➰2', 'Part➿➰ 2', 'Part ➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➰2', 'Teil➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➰')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R96');
const storage: any = await import('../services/storageService');
for (const dev of ['الطابعة', 'التلفزيون', 'الراوتر', 'السماعة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الشاشة')), true, 'quota شاشة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['ripped-wanted', 'ripping-wanted',
  'torn-wanted', 'tearing-wanted', 'chopped-wanted', 'chopping-wanted',
  'مفروم مطلوب', 'مفروم مطلوبة', 'مفرومة مطلوبة', 'مفرومة مطلوب',
  'مزق مطلوب', 'مزق مطلوبة', 'مقطوع مطلوب', 'مقطوع مطلوبة',
  'مقطوعة مطلوبة', 'مقطوعة مطلوب', 'shred-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['protecting-wanted', 'safeguarded-wanted',
  'safeguarding-wanted', 'محمي مطلوب', 'محمي مطلوبة',
  'محمية مطلوبة', 'محمية مطلوب', 'محفوظ مطلوب', 'محفوظ مطلوبة',
  'محفوظة مطلوبة', 'محفوظة مطلوب', 'مصون مطلوب', 'مصون مطلوبة',
  'protected-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round96Grain20261221: ${n} checks passed`);
