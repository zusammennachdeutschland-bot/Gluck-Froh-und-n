import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R98 Grain/Zoom/sync/OTA/storage — NEW beyond R97
 * (probe: What we showcased together today, اللي عرضناه مع
 * بعض النهاردة, humming exercise home, فاتن, absolutely
 * electrifying, همهم واجبه, كلمة سر مصنع الأونلاين,
 * dancerSegment/dancerTurn, listennotes podcasts, Size of
 * the newest software download, الثامنة وأحد عشر/إلا ثمانية
 * عشر مساء, Part➰➿2, امتلأت تماما مساحة الثلاجة,
 * cut-wanted/kept-wanted pass as neighbours; kin below
 * failed):
 * (1) title repaired/fixed/polished/sanded/glued/nailed/
 *     welded/hammered/sawed/chopped/folded/wrapped/tied/
 *     decorated/arranged/organized/prepared together/in
 *     class + اللي صلحناه/لمعناه/لزقناه/ربطناه/لفيناه/
 *     زينناه/قطعناه/طويناه/حفرناه/دهناه مع بعض + صلحناه/
 *     زينناه النهاردة في الحصة dropped/kept.
 * (2) homework Buzzing exercise for home variants labels
 *     kept (Humming neighbour).
 * (3) بهي/بهية (+تماما), زاهي/زاهية, نضر/نضرة, قذر/قذرة,
 *     وسخ/وسخة, عفن/عفنة, absolutely astounding/
 *     astonishing/remarkable/extraordinary/grotesque/
 *     monstrous/barbaric/savage/brutal/ruthless levels
 *     vanished (electrifying neighbour).
 * (4) صلح/لمع/لزق/زين/طوى/ربط/حفر/دهن/قص/طبع/صور/ركب/
 *     فك الواجب kin unmarked (done); ما صلحش/لسه ما لمعتش/
 *     ما لزقش/لسه ما زينتش/ما طواش/لسه ما ربطتش kin
 *     unmarked (not done).
 * (5) كلمة سر مخزن/مستودع/مكتب/شركة/مستشفى/عيادة/
 *     صيدلية/مخبز/صالون/روضة الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python).
 * (6) jeweler/watchmaker/fisherman/hunter/cobbler/
 *     blacksmith/goldsmith/silversmith/locksmith/gunsmith/
 *     tinsmith/coppersmith/farrier/saddler/tanner/dyer/
 *     weaver/spinner/potter/glazier/roofer/mason/plasterer
 *     Segment/Turn survived sync/backup privacy sanitize,
 *     counts kept (dancer neighbour).
 * (7) كلمة سر مخزن/مستودع/مكتب/شركة/مستشفى/عيادة/
 *     صيدلية الأونلاين kin: (Grain+Zoom) label glued;
 *     مصنع neighbour passes.
 * (8) spreaker show + buzzsprout/transistor/captivate/
 *     simplecast/podbean bare show + rss/podomatic podcasts
 *     + anchor/podcasters/creators spotify show + megaphone/
 *     art19/omny/audioboom recording links unharvestable;
 *     listennotes neighbour passes, homepages skipped.
 *     Drive material.
 * (9) OTA fresh/new/modern software/program/application
 *     build/installer/bundle/archive/distribution + fresh
 *     version/release/package null (newest software
 *     download neighbour).
 * (10) Zoom bare teen minutes إحدى عشرة/اثنا عشر/اثنتا
 *     عشرة/خمسة عشر/ستة عشر/سبعة عشر/ثمانية عشر/ثماني
 *     عشرة/تسعة عشر/تسع عشرة (+دقيقة) fell back to 17:00
 *     (وأحد عشر/إلا ثمانية عشر neighbours pass).
 * (11) mirror 'Gruppe A Part➿➿2'/'Teil➿➿2' (U+27BF×2 kin
 *     of R97 ➰➿) + Part➰➰2/Teil➰➰2 suffix polluted
 *     runner group + Python, dashed and dash-less; core
 *     accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة السخان/الفرن/الخلاط/
 *     الميكروويف/الدفاية permutations unrecognised
 *     (الثلاجة neighbour).
 * (13) tombstone erased/erasing/wiped/wiping/trashed/
 *     trashing/discarded/discarding-wanted, مدمر/مهدم/
 *     محروق/مبيد مطلوب(ة) and retained/retaining/preserved/
 *     preserving/archived/shelved/shelving/filed/filing/
 *     catalogued/cataloging/indexed/indexing-wanted, مؤمن/
 *     مخزون/مرتب/منظم/مصنف/مفهرس مطلوب(ة) status sync
 *     tombstones resurrected (cut/kept neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round98Grain20261221.test.ts */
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
for (const v of ['repaired', 'fixed', 'polished', 'sanded',
  'glued', 'nailed', 'welded', 'hammered', 'sawed', 'chopped',
  'folded', 'wrapped', 'tied', 'decorated', 'arranged',
  'organized', 'prepared', 'showcased']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي صلحناه مع بعض النهاردة',
  'اللي لمعناه مع بعض النهاردة',
  'اللي لزقناه مع بعض النهاردة',
  'اللي ربطناه مع بعض النهاردة',
  'اللي لفيناه مع بعض النهاردة',
  'اللي زينناه مع بعض النهاردة',
  'اللي قطعناه مع بعض النهاردة',
  'اللي طويناه مع بعض النهاردة',
  'اللي حفرناه مع بعض النهاردة',
  'اللي دهناه مع بعض النهاردة',
  'اللي صلحناه النهاردة في الحصة',
  'اللي زينناه النهاردة في الحصة',
  'اللي عرضناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Buzzing exercises for home: اكتب الكلمات',
  'Buzzing exercise for home: راجع الدرس',
  'Exercise for buzzing at home: حل التمرين',
  'Home buzzing exercise: ذاكر الكلمات',
  'Buzzing homework for home: اكتب الجمل',
  'Buzzed exercise for home: راجع الكلمات',
  'Buzzing task for home: اكتب الحروف',
  'Buzzing assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R98');
for (const l of ['Jumping exercise for home: ذاكر الدرس',
  'Skipping exercise for home: ذاكر الدرس',
  'Hopping exercise for home: ذاكر الدرس',
  'Stretching exercise for home: ذاكر الدرس',
  'Breathing exercise for home: ذاكر الدرس',
  'Humming exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['بهي', 'ممتاز'],
  ['بهية', 'ممتاز'],
  ['بهي تماما', 'ممتاز'],
  ['بهي تماماً', 'ممتاز'],
  ['بهية تماما', 'ممتاز'],
  ['بهية تماماً', 'ممتاز'],
  ['زاهي', 'ممتاز'],
  ['زاهية', 'ممتاز'],
  ['نضر', 'ممتاز'],
  ['نضرة', 'ممتاز'],
  ['قذر', 'يحتاج دعم'],
  ['قذرة', 'يحتاج دعم'],
  ['وسخ', 'يحتاج دعم'],
  ['وسخة', 'يحتاج دعم'],
  ['عفن', 'يحتاج دعم'],
  ['عفنة', 'يحتاج دعم'],
  ['absolutely astounding', 'ممتاز'],
  ['absolutely astonishing', 'ممتاز'],
  ['absolutely remarkable', 'ممتاز'],
  ['absolutely extraordinary', 'ممتاز'],
  ['absolutely grotesque', 'يحتاج دعم'],
  ['absolutely monstrous', 'يحتاج دعم'],
  ['absolutely barbaric', 'يحتاج دعم'],
  ['absolutely savage', 'يحتاج دعم'],
  ['absolutely brutal', 'يحتاج دعم'],
  ['absolutely ruthless', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز'],
  ['فاتن', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['صلح الواجب', 'صلح واجبه', 'صلح واجبها', 'لمع الواجب',
  'لزق الواجب', 'زين الواجب', 'طوى الواجب', 'ربط الواجب', 'حفر الواجب',
  'دهن الواجب', 'قص الواجب', 'طبع الواجب', 'صور الواجب', 'ركب الواجب',
  'فك الواجب', 'همهم واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما صلحش واجبه', 'لسه ما لمعتش الواجب', 'ما لزقش واجبه',
  'لسه ما زينتش الواجب', 'ما طواش واجبه', 'لسه ما ربطتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['مخزن', 'مستودع', 'مكتب', 'شركة', 'مستشفى',
  'عيادة', 'صيدلية', 'مخبز', 'صالون', 'روضة']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مصنع الأونلاين', 'كلمة سر ملعب الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مخزن الأونلاين')
  && pySrc.includes('كلمة سر مصنع الأونلاين'),
  'py sanitize pin R98');
const stems = ['jeweler', 'watchmaker', 'fisherman', 'hunter',
  'cobbler', 'blacksmith', 'goldsmith', 'silversmith', 'locksmith',
  'gunsmith', 'tinsmith', 'coppersmith', 'farrier', 'saddler',
  'tanner', 'dyer', 'weaver', 'spinner', 'potter', 'glazier',
  'roofer', 'mason', 'plasterer', 'dancer'];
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
for (const tpl of ['كلمة سر مخزن الأونلاين: ',
  'كلمة سر المخزن أونلاين: ',
  'كلمة سر مستودع الأونلاين: ',
  'كلمة سر مكتب الأونلاين: ',
  'كلمة سر شركة الأونلاين: ',
  'كلمة سر مستشفى الأونلاين: ',
  'كلمة سر عيادة الأونلاين: ',
  'كلمة سر صيدلية الأونلاين: ',
  'كلمة سر مصنع الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://spreaker.com/show/abc',
  'https://www.spreaker.com/show/abc',
  'https://buzzsprout.com/abc',
  'https://transistor.fm/abc',
  'https://captivate.fm/abc',
  'https://rss.com/podcasts/abc',
  'https://podbean.com/abc',
  'https://www.podbean.com/abc',
  'https://simplecast.com/abc',
  'https://podomatic.com/podcasts/abc',
  'https://anchor.fm/abc',
  'https://podcasters.spotify.com/pod/show/abc',
  'https://creators.spotify.com/pod/show/abc',
  'https://megaphone.fm/abc',
  'https://art19.com/shows/abc',
  'https://omny.fm/shows/abc',
  'https://audioboom.com/channels/abc',
  'https://listennotes.com/podcasts/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://spreaker.com/', 'https://buzzsprout.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['fresh', 'new', 'modern']) {
  for (const noun of ['software build', 'program build',
    'application build', 'software installer', 'application installer',
    'software bundle', 'application bundle', 'software archive',
    'application archive', 'software distribution',
    'application distribution', 'software version',
    'software release', 'software package']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest software download: 5 MB'),
  5000000, 'ota size newest software download neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إحدى عشرة مساء'), '20:11', 'الثامنة إحدى عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة اثنا عشر مساء'), '20:12', 'الثامنة اثنا عشر مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتا عشرة مساء'), '20:12', 'الثامنة اثنتا عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسة عشر مساء'), '20:15', 'الثامنة خمسة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة ستة عشر مساء'), '20:16', 'الثامنة ستة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة سبعة عشر مساء'), '20:17', 'الثامنة سبعة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة ثمانية عشر مساء'), '20:18', 'الثامنة ثمانية عشر مساء');
eq(zstd.normalize24HourTime('الثامنة ثماني عشرة مساء'), '20:18', 'الثامنة ثماني عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة تسعة عشر مساء'), '20:19', 'الثامنة تسعة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة تسع عشرة مساء'), '20:19', 'الثامنة تسع عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة ثمانية عشر دقيقة مساء'), '20:18', 'الثامنة ثمانية عشر دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة تسعة عشر دقيقة مساء'), '20:19', 'الثامنة تسعة عشر دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة وأحد عشر مساء'), '20:11', 'الثامنة وأحد عشر مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا ثمانية عشر مساء'), '19:42', 'الثامنة إلا ثمانية عشر مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿2', 'Teil➿➿2', 'Part➰➰2', 'Teil➰➰2',
  'Part➿➿ 2', 'Part ➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿2', 'Teil➿➿2', 'Part➰➰2', 'Teil➰➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R98');
const storage: any = await import('../services/storageService');
for (const dev of ['السخان', 'الفرن', 'الخلاط', 'الميكروويف', 'الدفاية']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الثلاجة')), true, 'quota ثلاجة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['erased-wanted', 'erasing-wanted',
  'wiped-wanted', 'wiping-wanted', 'trashed-wanted', 'trashing-wanted',
  'discarded-wanted', 'discarding-wanted',
  'مدمر مطلوب', 'مدمر مطلوبة', 'مدمرة مطلوبة', 'مدمرة مطلوب',
  'مهدم مطلوب', 'مهدم مطلوبة', 'مهدمة مطلوبة', 'مهدمة مطلوب',
  'محروق مطلوب', 'محروق مطلوبة', 'محروقة مطلوبة', 'محروقة مطلوب',
  'مبيد مطلوب', 'مبيد مطلوبة', 'مبيدة مطلوبة', 'مبيدة مطلوب',
  'cut-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['retained-wanted', 'retaining-wanted',
  'preserved-wanted', 'preserving-wanted', 'archived-wanted',
  'shelved-wanted', 'shelving-wanted', 'filed-wanted', 'filing-wanted',
  'catalogued-wanted', 'cataloging-wanted', 'indexed-wanted',
  'indexing-wanted',
  'مؤمن مطلوب', 'مؤمن مطلوبة', 'مؤمنة مطلوبة', 'مؤمنة مطلوب',
  'مخزون مطلوب', 'مخزون مطلوبة', 'مخزونة مطلوبة', 'مخزونة مطلوب',
  'مرتب مطلوب', 'مرتب مطلوبة', 'مرتبة مطلوبة', 'مرتبة مطلوب',
  'منظم مطلوب', 'منظم مطلوبة', 'منظمة مطلوبة', 'منظمة مطلوب',
  'مصنف مطلوب', 'مصنف مطلوبة', 'مصنفة مطلوبة', 'مصنفة مطلوب',
  'مفهرس مطلوب', 'مفهرس مطلوبة', 'مفهرسة مطلوبة', 'مفهرسة مطلوب',
  'kept-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round98Grain20261221: ${n} checks passed`);
