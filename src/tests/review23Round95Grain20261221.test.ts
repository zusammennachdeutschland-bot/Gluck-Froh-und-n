import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R95 Grain/Zoom/sync/OTA/storage — NEW beyond R94
 * (probe: What we showcased together today, اللي عرضناه مع
 * بعض النهاردة, performance exercise home, خلاب/آسر,
 * absolutely electrifying/enchanting, أدى واجبه, كلمة سر
 * نادي الأونلاين, principalSegment/principalTurn,
 * pocketcasts share, Size of the newest software build,
 * الثامنة وواحدا وخمسون مساء, Part➿2, امتلأت تماما
 * مساحة الآيباد, shred-wanted/guard-wanted pass as
 * neighbours; their kin below failed):
 * (1) title improvised/reenacted/re-enacted/impersonated/
 *     mimicked/chanted/sang/sung/acted/played/role played/
 *     read aloud/voiced/intoned/declaimed/parodied together/
 *     in class + اللي ارتجلناه/ارتجلناها/قلدناه/حاكيناه/
 *     غنيناه/أنشدناه/تلوناه مع بعض + جسدناه/نفذناه/طبقناه/
 *     لعبناه النهاردة في الحصة dropped/kept.
 * (2) homework Improvisation exercise for home variants
 *     labels kept (Performance neighbour).
 * (3) بديع/بديعة (+تماما), أخاذ/أخاذة, مقزز/مقززة (+تماما),
 *     فظيع/فظيعة, absolutely disgusting/repulsive/
 *     nauseating levels vanished (electrifying neighbour).
 * (4) ارتجل/ارتجلت/قلد/قلدت/حاكى/أنشد/غنى الواجب kin
 *     unmarked (done); ما ارتجلش/لسه ما ارتجلتش/ما قلدش/
 *     ما أنشدش/لسه ما غنتش kin unmarked (not done).
 * (5) كلمة سر مكتبة/متحف/معرض/سينما/مقهى/فندق/مدرسة/
 *     جامعة/معهد/أكاديمية/حضانة الأونلاين (+ال/أونلاين
 *     kin): leaked Grain+Zoom (+Python).
 * (6) dancer/painter/sculptor/poet/novelist/playwright/
 *     composer/conductor/chef/baker/farmer/engineer/doctor/
 *     nurse/lawyer/scientist Segment/Turn survived sync/
 *     backup privacy sanitize, counts kept (principal
 *     neighbour).
 * (7) كلمة سر مكتبة/متحف/سينما الأونلاين kin: (Grain+Zoom)
 *     label glued; نادي neighbour passes.
 * (8) listennotes podcasts/e/channels + podchaser podcasts/
 *     episodes recording links unharvestable; pocketcasts
 *     neighbour passes, homepages skipped. Drive material.
 * (9) OTA latest/current/most-recent/freshest/newest
 *     software/program/app download/file/update null
 *     (newest software build neighbour).
 * (10) Zoom واحداً/ثلاثاً/أربعاً/خمساً/ستاً/سبعاً/ثمانياً/
 *     تسعاً وخمسون (tanwin, +إلا, bare) fell back to 17:00
 *     (واحدا وخمسون neighbour).
 * (11) mirror 'Gruppe A Part➰2'/'Teil➰2' (U+27B0) suffix
 *     polluted runner group + Python, dashed and dash-less;
 *     core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الشاشة/الساعة/المتصفح/
 *     الكاميرا permutations unrecognised (الآيباد neighbour).
 * (13) tombstone shredded/shredding-wanted, ممزق/ممزقة/
 *     تمزق مطلوب(ة) and guarded/guarding-wanted, حارس/
 *     حراسة/محروس/محروسة مطلوب(ة) status sync tombstones
 *     resurrected (shred/guard neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round95Grain20261221.test.ts */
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
for (const v of ['improvised', 'reenacted', 're-enacted', 'impersonated',
  'mimicked', 'chanted', 'sang', 'sung', 'acted', 'played',
  'role played', 'read aloud', 'voiced', 'intoned', 'declaimed',
  'parodied', 'showcased']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي ارتجلناه مع بعض النهاردة',
  'اللي ارتجلناها مع بعض النهاردة',
  'اللي قلدناه مع بعض النهاردة',
  'اللي حاكيناه مع بعض النهاردة',
  'اللي غنيناه مع بعض النهاردة',
  'اللي أنشدناه مع بعض النهاردة',
  'اللي تلوناه مع بعض النهاردة',
  'اللي جسدناه النهاردة في الحصة',
  'اللي نفذناه النهاردة في الحصة',
  'اللي طبقناه النهاردة في الحصة',
  'اللي لعبناه النهاردة في الحصة',
  'اللي عرضناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Improvisation exercises for home: اكتب الكلمات',
  'Improvising exercise for home: راجع الدرس',
  'Exercise for improvising at home: حل التمرين',
  'Home improvisation exercise: ذاكر الكلمات',
  'Improvisation homework for home: اكتب الجمل',
  'Improvised exercise for home: راجع الكلمات',
  'Improvisationsübung zuhause: احفظ الكلمات',
  'Improvisation task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R95');
eq(comp.parseLectureHomeworkOptions(['Improvisation assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label improvisation assignment');
eq(comp.parseLectureHomeworkOptions(['Improvisation exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label improvisation');
eq(comp.parseLectureHomeworkOptions(['Reenactment exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label reenactment');
eq(comp.parseLectureHomeworkOptions(['Role-play exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label role-play');
eq(comp.parseLectureHomeworkOptions(['Acting exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label acting');
eq(comp.parseLectureHomeworkOptions(['Drama exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label drama');
eq(comp.parseLectureHomeworkOptions(['Performance exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label performance neighbour');
for (const [level, ar] of [['بديع', 'ممتاز'],
  ['بديعة', 'ممتاز'],
  ['بديع تماما', 'ممتاز'],
  ['بديع تماماً', 'ممتاز'],
  ['بديعة تماما', 'ممتاز'],
  ['بديعة تماماً', 'ممتاز'],
  ['أخاذ', 'ممتاز'],
  ['أخاذة', 'ممتاز'],
  ['مقزز', 'يحتاج دعم'],
  ['مقززة', 'يحتاج دعم'],
  ['مقزز تماما', 'يحتاج دعم'],
  ['مقزز تماماً', 'يحتاج دعم'],
  ['مقززة تماما', 'يحتاج دعم'],
  ['مقززة تماماً', 'يحتاج دعم'],
  ['فظيع', 'يحتاج دعم'],
  ['فظيعة', 'يحتاج دعم'],
  ['absolutely disgusting', 'يحتاج دعم'],
  ['absolutely repulsive', 'يحتاج دعم'],
  ['absolutely nauseating', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['ارتجل واجبه', 'ارتجل واجبها', 'ارتجلت الواجب', 'قلد الواجب',
  'قلدت الواجب', 'حاكى الواجب', 'أنشد الواجب', 'غنى الواجب', 'أدى واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما ارتجلش واجبه', 'لسه ما ارتجلتش الواجب', 'ما قلدش واجبه',
  'لسه ما قلدتش الواجب', 'ما أنشدش واجبه', 'لسه ما غنتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['مكتبة', 'متحف', 'معرض', 'سينما', 'مقهى', 'فندق',
  'مدرسة', 'جامعة', 'معهد', 'أكاديمية', 'حضانة']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر نادي الأونلاين', 'كلمة سر مجلس الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مكتبة الأونلاين')
  && pySrc.includes('كلمة سر نادي الأونلاين'),
  'py sanitize pin R95');
const stems = ['dancer', 'painter', 'sculptor', 'poet', 'novelist',
  'playwright', 'composer', 'conductor', 'chef', 'baker', 'farmer',
  'engineer', 'doctor', 'nurse', 'lawyer', 'scientist', 'principal'];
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
for (const tpl of ['كلمة سر مكتبة الأونلاين: ',
  'كلمة سر المكتبة أونلاين: ',
  'كلمة سر متحف الأونلاين: ',
  'كلمة سر سينما الأونلاين: ',
  'كلمة سر مدرسة الأونلاين: ',
  'كلمة سر نادي الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://listennotes.com/podcasts/abc',
  'https://listennotes.com/e/abc',
  'https://listennotes.com/channels/abc',
  'https://www.listennotes.com/podcasts/abc',
  'https://podchaser.com/podcasts/abc',
  'https://podchaser.com/episodes/abc',
  'https://pocketcasts.com/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://listennotes.com/', 'https://podchaser.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['latest', 'current', 'most recent', 'freshest', 'newest']) {
  for (const noun of ['software download', 'software file',
    'software update', 'program download', 'program file',
    'program update', 'app download', 'app file', 'app update']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest software build: 5 MB'),
  5000000, 'ota size newest software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وواحداً وخمسون مساء'), '20:51', 'الثامنة وواحداً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاثاً وخمسون مساء'), '20:53', 'الثامنة وثلاثاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعاً وخمسون مساء'), '20:54', 'الثامنة وأربعاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وخمساً وخمسون مساء'), '20:55', 'الثامنة وخمساً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وستاً وخمسون مساء'), '20:56', 'الثامنة وستاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وسبعاً وخمسون مساء'), '20:57', 'الثامنة وسبعاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وثمانياً وخمسون مساء'), '20:58', 'الثامنة وثمانياً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وتسعاً وخمسون مساء'), '20:59', 'الثامنة وتسعاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثاً وخمسون مساء'), '20:53', 'الثامنة ثلاثاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا واحداً وخمسون مساء'), '19:09', 'الثامنة إلا واحداً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثاً وخمسون مساء'), '19:07', 'الثامنة إلا ثلاثاً وخمسون مساء');
eq(zstd.normalize24HourTime('الثامنة وواحدا وخمسون مساء'), '20:51', 'الثامنة وواحدا وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➰2', 'Teil➰2', 'Part➰ 2', 'Part ➰2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➰2', 'Teil➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➰')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R95');
const storage: any = await import('../services/storageService');
for (const dev of ['الشاشة', 'الساعة', 'المتصفح', 'الكاميرا']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الآيباد')), true, 'quota آيباد neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['shredded-wanted', 'shredding-wanted',
  'ممزق مطلوب', 'ممزق مطلوبة', 'ممزقة مطلوبة', 'ممزقة مطلوب',
  'تمزق مطلوب', 'تمزق مطلوبة', 'shred-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['guarded-wanted', 'guarding-wanted',
  'حارس مطلوب', 'حارس مطلوبة', 'حراسة مطلوبة', 'حراسة مطلوب',
  'محروس مطلوب', 'محروس مطلوبة', 'محروسة مطلوبة', 'محروسة مطلوب',
  'guard-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round95Grain20261221: ${n} checks passed`);
