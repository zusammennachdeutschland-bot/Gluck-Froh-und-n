import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R101 Grain/Zoom/sync/OTA/storage — NEW beyond R100
 * (probe: What we cooked together today, اللي طبخناه مع
 * بعض النهاردة, hooting exercise home, منور, absolutely
 * glowing, طبخ واجبه, كلمة سر بحر الأونلاين,
 * fishmongerSegment/fishmongerTurn, wistia medias, Size of
 * the planned software build, الثامنة عشرين مساء,
 * Part➿➿➿➿2, امتلأت تماما مساحة النشافة, pulverized-
 * wanted/sealed-wanted pass as neighbours; kin below failed):
 * (1) title crocheted/pasted/coloured/colored/sculpted/
 *     braided/soldered/varnished/lacquered/enamelled/
 *     gilded together/in class + اللي حيكناه/لصقناه/
 *     قصصناه/لونناه/جدلناه/لحمناه/ثقبناه/دهنناه/طليناه/
 *     زخرفناه مع بعض + حيكناه/لصقناه/قصصناه/لونناه
 *     النهاردة في الحصة dropped/kept.
 * (2) homework Gobbling exercise for home variants labels
 *     kept (Hooting neighbour).
 * (3) متلألئ/متلألئة (+تماما), ساطع/ساطعة, وهاج/وهاجة,
 *     نير/نيرة, زاهر/زاهرة, مقيت/مقيتة, absolutely
 *     scintillating/incandescent/iridescent/opalescent/
 *     phosphorescent/luminescent levels vanished (glowing
 *     neighbour).
 * (4) حيك/لصق/نحت/جدل/لحم/ثقب الواجب kin unmarked
 *     (done); ما حيكش/لسه ما لصقتش/ما رسمش/لسه ما
 *     لونتش/ما نحتش/لسه ما جدلتش/ما لحمش/لسه ما ثقبتش
 *     kin unmarked (not done).
 * (5) كلمة سر بقالة/عطارة/جزارة/كشك/مول/بازار/جسر/
 *     نفق/قلعة/حصن/معبد/مسجد/دكان الأونلاين (+ال/أونلاين
 *     kin): leaked Grain+Zoom (+Python).
 * (6) greengrocer/poulterer/ironmonger/haberdasher/
 *     stationer/tobacconist/newsagent/optician/chemist/
 *     undertaker/pawnbroker/auctioneer/draper/hosier/
 *     chandler/costermonger Segment/Turn survived sync/
 *     backup privacy sanitize, counts kept (fishmonger
 *     neighbour).
 * (7) كلمة سر بقالة/عطارة/جزارة/كشك/مول/بازار/جسر/نفق
 *     الأونلاين kin: (Grain+Zoom) label glued; بحر
 *     neighbour passes.
 * (8) vidyard/libsyn/omny/sproutvideo/dacast/gumlet/mux/
 *     vdocipher/bunnycdn/api.video/jwplatform/mixcloud/
 *     hearthis/audiomack/bandcamp/castbox recording links
 *     unharvestable; wistia neighbour passes, homepages
 *     skipped. Drive material.
 * (9) OTA proposed/intended/slated/earmarked/designated/
 *     targeted/projected/forecast/predicted/promised/
 *     prospective/eventual software/program/application
 *     build/installer/bundle/archive/distribution/version/
 *     release/package null (planned neighbour).
 * (10) Zoom tens-nominative-first عشرون/ثلاثون/أربعون/
 *     خمسون وواحد/وخمسة (+دقيقة) and و-less عشرون/عشرين
 *     واحد fell back to 17:00 (عشرين neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿2'/'Teil➿➿➿➿➿2'
 *     (penta glyph kin of R100 ➿➿➿➿) + Part➰➰➰➰➰2/
 *     Teil➰➰➰➰➰2 + mixed Part➿➰➿➰➿2/Part➰➿➰➿➰2
 *     suffix polluted runner group + Python, dashed and
 *     dash-less; core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الكيبورد/الماوس/الروتر/
 *     السماعات/المودم/الهارد/الفلاشة/الكارت/الشريحة/
 *     الكابل/السلك/الفيشة/المشترك/المحول/الانفرتر/
 *     المولد/التلفاز/اللاب/الأيباد permutations
 *     unrecognised (النشافة neighbour).
 * (13) tombstone crushed/crushing/smashed/splintered/
 *     fragmented/shattered/crumbled/ground/grinding/
 *     pounded/hammered/battered-wanted, مهروس/مكسر/محطم/
 *     مدقوق/مكسور/مهشوم/مفرم مطلوب(ة) and warehoused/
 *     deposited/banked/closeted/stockpiled/hoarded/
 *     stashed/cached/squirreled/sequestered-wanted,
 *     مرفوف/محجوز مطلوب(ة) status sync tombstones
 *     resurrected (pulverized/sealed neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round101Grain20261221.test.ts */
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
for (const v of ['crocheted', 'pasted', 'coloured', 'colored',
  'sculpted', 'braided', 'soldered', 'varnished', 'lacquered',
  'enamelled', 'gilded', 'cooked']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي حيكناه مع بعض النهاردة',
  'اللي لصقناه مع بعض النهاردة',
  'اللي قصصناه مع بعض النهاردة',
  'اللي لونناه مع بعض النهاردة',
  'اللي جدلناه مع بعض النهاردة',
  'اللي لحمناه مع بعض النهاردة',
  'اللي ثقبناه مع بعض النهاردة',
  'اللي دهنناه مع بعض النهاردة',
  'اللي طليناه مع بعض النهاردة',
  'اللي زخرفناه مع بعض النهاردة',
  'اللي حيكناه النهاردة في الحصة',
  'اللي لصقناه النهاردة في الحصة',
  'اللي قصصناه النهاردة في الحصة',
  'اللي لونناه النهاردة في الحصة',
  'اللي طبخناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Gobbling exercises for home: اكتب الكلمات',
  'Gobbling exercise for home: راجع الدرس',
  'Exercise for gobbling at home: حل التمرين',
  'Home gobbling exercise: ذاكر الكلمات',
  'Gobbling homework for home: اكتب الجمل',
  'Gobbled exercise for home: راجع الكلمات',
  'Gobbling task for home: اكتب الحروف',
  'Gobbling assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R101');
for (const l of ['Clucking exercise for home: ذاكر الدرس',
  'Squawking exercise for home: ذاكر الدرس',
  'Hissing exercise for home: ذاكر الدرس',
  'Tweeting exercise for home: ذاكر الدرس',
  'Peeping exercise for home: ذاكر الدرس',
  'Cheeping exercise for home: ذاكر الدرس',
  'Cackling exercise for home: ذاكر الدرس',
  'Braying exercise for home: ذاكر الدرس',
  'Whinnying exercise for home: ذاكر الدرس',
  'Squealing exercise for home: ذاكر الدرس',
  'Yelping exercise for home: ذاكر الدرس',
  'Hooting exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['متلألئ', 'ممتاز'],
  ['متلألئة', 'ممتاز'],
  ['متلألئ تماما', 'ممتاز'],
  ['متلألئ تماماً', 'ممتاز'],
  ['متلألئة تماما', 'ممتاز'],
  ['متلألئة تماماً', 'ممتاز'],
  ['ساطع', 'ممتاز'],
  ['ساطعة', 'ممتاز'],
  ['وهاج', 'ممتاز'],
  ['وهاجة', 'ممتاز'],
  ['نير', 'ممتاز'],
  ['نيرة', 'ممتاز'],
  ['زاهر', 'ممتاز'],
  ['زاهرة', 'ممتاز'],
  ['مقيت', 'يحتاج دعم'],
  ['مقيتة', 'يحتاج دعم'],
  ['absolutely scintillating', 'ممتاز'],
  ['absolutely incandescent', 'ممتاز'],
  ['absolutely iridescent', 'ممتاز'],
  ['absolutely opalescent', 'ممتاز'],
  ['absolutely phosphorescent', 'ممتاز'],
  ['absolutely luminescent', 'ممتاز'],
  ['absolutely glowing', 'ممتاز'],
  ['منور', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['حيك الواجب', 'حيك واجبه', 'حيك واجبها', 'لصق الواجب',
  'نحت الواجب', 'جدل الواجب', 'لحم الواجب', 'ثقب الواجب', 'طبخ واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما حيكش واجبه', 'لسه ما لصقتش الواجب', 'ما رسمش واجبه',
  'لسه ما لونتش الواجب', 'ما نحتش واجبه', 'لسه ما جدلتش الواجب',
  'ما لحمش واجبه', 'لسه ما ثقبتش الواجب', 'لسه ما حيكتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['بقالة', 'عطارة', 'جزارة', 'كشك', 'مول',
  'بازار', 'جسر', 'نفق', 'قلعة', 'حصن', 'معبد', 'مسجد', 'دكان']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر بحر الأونلاين', 'كلمة سر سفينة الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر بقالة الأونلاين')
  && pySrc.includes('كلمة سر بحر الأونلاين'),
  'py sanitize pin R101');
const stems = ['greengrocer', 'poulterer', 'ironmonger',
  'haberdasher', 'stationer', 'tobacconist', 'newsagent',
  'optician', 'chemist', 'undertaker', 'pawnbroker',
  'auctioneer', 'draper', 'hosier', 'chandler', 'costermonger',
  'fishmonger'];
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
for (const tpl of ['كلمة سر بقالة الأونلاين: ',
  'كلمة سر البقالة أونلاين: ',
  'كلمة سر عطارة الأونلاين: ',
  'كلمة سر جزارة الأونلاين: ',
  'كلمة سر كشك الأونلاين: ',
  'كلمة سر مول الأونلاين: ',
  'كلمة سر بازار الأونلاين: ',
  'كلمة سر جسر الأونلاين: ',
  'كلمة سر نفق الأونلاين: ',
  'كلمة سر بحر الأونلاين: ',
  'كلمة سر سفينة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://vidyard.com/abc',
  'https://libsyn.com/abc',
  'https://omny.fm/abc',
  'https://sproutvideo.com/abc',
  'https://dacast.com/abc',
  'https://gumlet.com/abc',
  'https://mux.com/abc',
  'https://vdocipher.com/abc',
  'https://stream.bunnycdn.com/abc',
  'https://api.video/abc',
  'https://jwplatform.com/abc',
  'https://mixcloud.com/abc',
  'https://hearthis.at/abc',
  'https://audiomack.com/abc',
  'https://bandcamp.com/abc',
  'https://castbox.fm/abc',
  'https://wistia.com/medias/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://vidyard.com/', 'https://libsyn.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['proposed', 'intended', 'slated',
  'earmarked', 'designated', 'targeted', 'projected', 'forecast',
  'predicted', 'promised', 'prospective', 'eventual']) {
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
eq(ota.otaManifestSizeBytes('Size of the planned software build: 5 MB'),
  5000000, 'ota size planned software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرون وواحد مساء'), '20:21', 'الثامنة عشرون وواحد مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وخمسة مساء'), '20:25', 'الثامنة عشرون وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثون وواحد مساء'), '20:31', 'الثامنة ثلاثون وواحد مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثون وخمسة مساء'), '20:35', 'الثامنة ثلاثون وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة أربعون وخمسة مساء'), '20:45', 'الثامنة أربعون وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسون وخمسة مساء'), '20:55', 'الثامنة خمسون وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وواحد دقيقة مساء'), '20:21', 'الثامنة عشرون وواحد دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون واحد مساء'), '20:21', 'الثامنة عشرون واحد مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واحد مساء'), '20:21', 'الثامنة عشرين واحد مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين مساء'), '20:20', 'الثامنة عشرين مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿➿2', 'Teil➿➿➿➿➿2', 'Part➰➰➰➰➰2',
  'Teil➰➰➰➰➰2', 'Part➿➰➿➰➿2', 'Part➰➿➰➿➰2',
  'Part➿➿➿➿➿ 2', 'Part ➿➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿➿2', 'Teil➿➿➿➿➿2', 'Part➰➰➰➰➰2',
  'Teil➰➰➰➰➰2', 'Part➿➰➿➰➿2', 'Part➰➿➰➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R101');
const storage: any = await import('../services/storageService');
for (const dev of ['الكيبورد', 'الماوس', 'الروتر', 'السماعات',
  'المودم', 'الهارد', 'الفلاشة', 'الكارت', 'الشريحة', 'الكابل',
  'السلك', 'الفيشة', 'المشترك', 'المحول', 'الانفرتر', 'المولد',
  'التلفاز', 'اللاب', 'الأيباد']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة النشافة')), true, 'quota نشافة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['crushed-wanted', 'crushing-wanted',
  'smashed-wanted', 'splintered-wanted', 'fragmented-wanted',
  'shattered-wanted', 'crumbled-wanted', 'ground-wanted',
  'grinding-wanted', 'pounded-wanted', 'hammered-wanted',
  'battered-wanted',
  'مهروس مطلوب', 'مهروس مطلوبة', 'مهروسة مطلوبة', 'مهروسة مطلوب',
  'مكسر مطلوب', 'مكسر مطلوبة', 'مكسرة مطلوبة', 'مكسرة مطلوب',
  'محطم مطلوب', 'محطم مطلوبة', 'محطمة مطلوبة', 'محطمة مطلوب',
  'مدقوق مطلوب', 'مدقوق مطلوبة', 'مدقوقة مطلوبة', 'مدقوقة مطلوب',
  'مكسور مطلوب', 'مكسور مطلوبة', 'مكسورة مطلوبة', 'مكسورة مطلوب',
  'مهشوم مطلوب', 'مهشوم مطلوبة', 'مهشومة مطلوبة', 'مهشومة مطلوب',
  'مفرم مطلوب', 'مفرم مطلوبة', 'مفرمة مطلوبة', 'مفرمة مطلوب',
  'pulverized-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['warehoused-wanted', 'deposited-wanted',
  'banked-wanted', 'closeted-wanted', 'stockpiled-wanted',
  'hoarded-wanted', 'stashed-wanted', 'cached-wanted',
  'squirreled-wanted', 'sequestered-wanted',
  'مرفوف مطلوب', 'مرفوف مطلوبة', 'مرفوفة مطلوبة', 'مرفوفة مطلوب',
  'محجوز مطلوب', 'محجوز مطلوبة', 'محجوزة مطلوبة', 'محجوزة مطلوب',
  'sealed-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round101Grain20261221: ${n} checks passed`);
