import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R102 Grain/Zoom/sync/OTA/storage — NEW beyond R101
 * (probe: What we crocheted together today, اللي حيكناه مع
 * بعض النهاردة, gobbling exercise home, متلألئ, absolutely
 * scintillating, حيك واجبه, كلمة سر بقالة الأونلاين,
 * greengrocerSegment/greengrocerTurn, vidyard bare, Size of
 * the proposed software build, الثامنة عشرون وواحد مساء,
 * Part➿➿➿➿➿2, امتلأت تماما مساحة الكيبورد, crushed-
 * wanted/warehoused-wanted pass as neighbours; kin below
 * failed):
 * (1) title chiseled/forged/riveted/engraved/bound/typed/
 *     photocopied/laminated/framed/mounted/dismantled/
 *     tightened/loosened/sharpened together/in class + اللي
 *     غرزناه/نقشناه/صببناه/طرقناه/برشمناه/ختمناه/فككناه/
 *     شديناه/رخيناه/سنناه مع بعض + خيطناه/نسجناه/غرزناه/
 *     نقشناه/طرقناه النهاردة في الحصة dropped/kept.
 * (2) homework Squeaking exercise for home variants labels
 *     kept (Gobbling neighbour).
 * (3) مضيء/مضيئة (+تماما), مشع/مشعة, متألق, دنيء/دنيئة,
 *     حقير/حقيرة, خسيس/خسيسة, وضيع/وضيعة, absolutely
 *     refulgent levels vanished (متلألئ/scintillating
 *     neighbours).
 * (4) غرز/نقش/صب/طرق/برشم/ختم/فكك/شد/رخى/سن الواجب kin
 *     unmarked (done); ما غرزش/لسه ما غرزتش/ما نقشش/ما صبش/
 *     ما طرقش/ما برشمش/لسه ما ختمتش/لسه ما فككتش/ما شدش/
 *     لسه ما رخيتش/ما سنش kin unmarked (not done).
 * (5) كلمة سر قبو/سرداب/علية/سطح/شرفة/بلكونة/فناء/ميدان/
 *     شارع/حارة/زقاق/رصيف/كوبري/منارة/سد/خزان/بئر/واحة/ضفة
 *     الأونلاين (+ال/أونلاين kin): leaked Grain+Zoom
 *     (+Python).
 * (6) bookseller/jeweller/newsdealer/millwright/shipwright/
 *     bladesmith/ostler/coachman/ferryman/boatman/huntsman/
 *     shepherd/goatherd/cowherd/swineherd Segment/Turn
 *     survived sync/backup privacy sanitize, counts kept
 *     (greengrocer neighbour).
 * (7) كلمة سر قبو/سرداب/علية/سطح/شرفة/بلكونة/فناء/ميدان
 *     الأونلاين kin: (Grain+Zoom) label glued; بقالة
 *     neighbour passes.
 * (8) spreaker/redcircle/fireside/audioboom/art19/loom/
 *     podomatic/blogtalkradio/soundcloud/reverbnation/
 *     audius/bandlab/clyp/vocaroo/speakpipe/chirbit/fountain/
 *     goodpods/podurama bare recording links unharvestable;
 *     vidyard neighbour passes, homepages skipped. Drive
 *     material.
 * (9) OTA impending/awaited/approaching/nearing/ultimate/
 *     final/definitive software/program/application build/
 *     installer/bundle/archive/distribution/version/release/
 *     package null (proposed neighbour).
 * (10) Zoom tens-nominative-first عشرون/ثلاثون/أربعون/
 *     خمسون واثنان/وثلاثة/وأربعة/وستة/وسبعة/وثمانية/وتسعة
 *     (+دقيقة), أربعون/خمسون وواحد and و-less عشرون اثنان
 *     fell back to 17:00 (عشرون وواحد neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿➿2'/'Teil➿➿➿➿➿➿2'
 *     (hexa glyph kin of R101 ➿➿➿➿➿) + Part➰➰➰➰➰➰2/
 *     Teil➰➰➰➰➰➰2 + mixed Part➿➰➿➰➿➰2/Part➰➿➰➿➰➿2
 *     suffix polluted runner group + Python, dashed and
 *     dash-less; core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة التكييف/الكولدير/
 *     الديسبنسر/البويلر/الهيتر/العجانة/المضرب/الكبة/القلاية/
 *     الشواية/المحمصة/التوستر/الكاتل/الاسبريسو permutations
 *     unrecognised (الكيبورد neighbour).
 * (13) tombstone eradicated/extinguished/wrecked/ruined/
 *     decimated/exterminated/annihilating/eradicating/
 *     wrecking/ruining/decimating/exterminating/
 *     extinguishing-wanted, مخرب/منسف مطلوب(ة) and
 *     cataloged/bagged/bagging/crating-wanted, مركون
 *     مطلوب(ة) status sync tombstones resurrected
 *     (crushed/warehoused neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round102Grain20261221.test.ts */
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
for (const v of ['chiseled', 'forged', 'riveted', 'engraved',
  'bound', 'typed', 'photocopied', 'laminated', 'framed',
  'mounted', 'dismantled', 'tightened', 'loosened',
  'sharpened', 'crocheted']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي غرزناه مع بعض النهاردة',
  'اللي نقشناه مع بعض النهاردة',
  'اللي صببناه مع بعض النهاردة',
  'اللي طرقناه مع بعض النهاردة',
  'اللي برشمناه مع بعض النهاردة',
  'اللي ختمناه مع بعض النهاردة',
  'اللي فككناه مع بعض النهاردة',
  'اللي شديناه مع بعض النهاردة',
  'اللي رخيناه مع بعض النهاردة',
  'اللي سنناه مع بعض النهاردة',
  'اللي خيطناه النهاردة في الحصة',
  'اللي نسجناه النهاردة في الحصة',
  'اللي غرزناه النهاردة في الحصة',
  'اللي نقشناه النهاردة في الحصة',
  'اللي طرقناه النهاردة في الحصة',
  'اللي حيكناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Squeaking exercises for home: اكتب الكلمات',
  'Squeaking exercise for home: راجع الدرس',
  'Exercise for squeaking at home: حل التمرين',
  'Home squeaking exercise: ذاكر الكلمات',
  'Squeaking homework for home: اكتب الجمل',
  'Squeaked exercise for home: راجع الكلمات',
  'Squeaking task for home: اكتب الحروف',
  'Squeaking assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R102');
for (const l of ['Chirruping exercise for home: ذاكر الدرس',
  'Twittering exercise for home: ذاكر الدرس',
  'Chattering exercise for home: ذاكر الدرس',
  'Gibbering exercise for home: ذاكر الدرس',
  'Babbling exercise for home: ذاكر الدرس',
  'Murmuring exercise for home: ذاكر الدرس',
  'Whispering exercise for home: ذاكر الدرس',
  'Shouting exercise for home: ذاكر الدرس',
  'Screaming exercise for home: ذاكر الدرس',
  'Laughing exercise for home: ذاكر الدرس',
  'Giggling exercise for home: ذاكر الدرس',
  'Chuckling exercise for home: ذاكر الدرس',
  'Snoring exercise for home: ذاكر الدرس',
  'Sneezing exercise for home: ذاكر الدرس',
  'Coughing exercise for home: ذاكر الدرس',
  'Yawning exercise for home: ذاكر الدرس',
  'Hiccuping exercise for home: ذاكر الدرس',
  'Gobbling exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['مضيء', 'ممتاز'],
  ['مضيئة', 'ممتاز'],
  ['مضيء تماما', 'ممتاز'],
  ['مضيء تماماً', 'ممتاز'],
  ['مضيئة تماما', 'ممتاز'],
  ['مضيئة تماماً', 'ممتاز'],
  ['مشع', 'ممتاز'],
  ['مشعة', 'ممتاز'],
  ['متألق', 'ممتاز'],
  ['متألقة', 'ممتاز'],
  ['دنيء', 'يحتاج دعم'],
  ['دنيئة', 'يحتاج دعم'],
  ['حقير', 'يحتاج دعم'],
  ['حقيرة', 'يحتاج دعم'],
  ['خسيس', 'يحتاج دعم'],
  ['خسيسة', 'يحتاج دعم'],
  ['وضيع', 'يحتاج دعم'],
  ['وضيعة', 'يحتاج دعم'],
  ['absolutely refulgent', 'ممتاز'],
  ['absolutely scintillating', 'ممتاز'],
  ['متلألئ', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['غرز الواجب', 'غرز واجبه', 'غرز واجبها', 'نقش الواجب',
  'صب الواجب', 'طرق الواجب', 'برشم الواجب', 'ختم الواجب',
  'فكك الواجب', 'شد الواجب', 'رخى الواجب', 'سن الواجب', 'حيك الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما غرزش واجبه', 'لسه ما غرزتش الواجب', 'ما نقشش واجبه',
  'ما صبش واجبه', 'ما طرقش واجبه', 'ما برشمش واجبه',
  'لسه ما ختمتش الواجب', 'لسه ما فككتش الواجب', 'ما شدش واجبه',
  'لسه ما رخيتش الواجب', 'ما سنش واجبه', 'ما حيكش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['قبو', 'سرداب', 'علية', 'سطح', 'شرفة',
  'بلكونة', 'فناء', 'ميدان', 'شارع', 'حارة', 'زقاق', 'رصيف',
  'كوبري', 'منارة', 'سد', 'خزان', 'بئر', 'واحة', 'ضفة']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر بقالة الأونلاين', 'كلمة سر بحر الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر قبو الأونلاين')
  && pySrc.includes('كلمة سر بقالة الأونلاين'),
  'py sanitize pin R102');
const stems = ['bookseller', 'jeweller', 'newsdealer',
  'millwright', 'shipwright', 'bladesmith', 'ostler',
  'coachman', 'ferryman', 'boatman', 'huntsman', 'shepherd',
  'goatherd', 'cowherd', 'swineherd', 'greengrocer'];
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
for (const tpl of ['كلمة سر قبو الأونلاين: ',
  'كلمة سر القبو أونلاين: ',
  'كلمة سر سرداب الأونلاين: ',
  'كلمة سر علية الأونلاين: ',
  'كلمة سر سطح الأونلاين: ',
  'كلمة سر شرفة الأونلاين: ',
  'كلمة سر بلكونة الأونلاين: ',
  'كلمة سر فناء الأونلاين: ',
  'كلمة سر ميدان الأونلاين: ',
  'كلمة سر بقالة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://spreaker.com/abc',
  'https://redcircle.com/abc',
  'https://fireside.fm/abc',
  'https://audioboom.com/abc',
  'https://art19.com/abc',
  'https://loom.com/abc',
  'https://podomatic.com/abc',
  'https://blogtalkradio.com/abc',
  'https://soundcloud.com/abc',
  'https://reverbnation.com/abc',
  'https://audius.co/abc',
  'https://bandlab.com/abc',
  'https://clyp.it/abc',
  'https://vocaroo.com/abc',
  'https://speakpipe.com/abc',
  'https://chirbit.com/abc',
  'https://fountain.fm/abc',
  'https://goodpods.com/abc',
  'https://podurama.com/abc',
  'https://vidyard.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://spreaker.com/', 'https://fireside.fm/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['impending', 'awaited', 'approaching',
  'nearing', 'ultimate', 'final', 'definitive']) {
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
eq(ota.otaManifestSizeBytes('Size of the proposed software build: 5 MB'),
  5000000, 'ota size proposed software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرون واثنان مساء'), '20:22', 'الثامنة عشرون واثنان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثلاثة مساء'), '20:23', 'الثامنة عشرون وثلاثة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وأربعة مساء'), '20:24', 'الثامنة عشرون وأربعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وستة مساء'), '20:26', 'الثامنة عشرون وستة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وسبعة مساء'), '20:27', 'الثامنة عشرون وسبعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثمانية مساء'), '20:28', 'الثامنة عشرون وثمانية مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وتسعة مساء'), '20:29', 'الثامنة عشرون وتسعة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثون واثنان مساء'), '20:32', 'الثامنة ثلاثون واثنان مساء');
eq(zstd.normalize24HourTime('الثامنة أربعون وواحد مساء'), '20:41', 'الثامنة أربعون وواحد مساء');
eq(zstd.normalize24HourTime('الثامنة أربعون واثنان مساء'), '20:42', 'الثامنة أربعون واثنان مساء');
eq(zstd.normalize24HourTime('الثامنة خمسون وواحد مساء'), '20:51', 'الثامنة خمسون وواحد مساء');
eq(zstd.normalize24HourTime('الثامنة خمسون وتسعة مساء'), '20:59', 'الثامنة خمسون وتسعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون واثنان دقيقة مساء'), '20:22', 'الثامنة عشرون واثنان دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون اثنان مساء'), '20:22', 'الثامنة عشرون اثنان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وواحد مساء'), '20:21', 'الثامنة عشرون وواحد مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰2', 'Part➰➿➰➿➰➿2',
  'Part➿➿➿➿➿➿ 2', 'Part ➿➿➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰2', 'Part➰➿➰➿➰➿2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R102');
const storage: any = await import('../services/storageService');
for (const dev of ['التكييف', 'الكولدير', 'الديسبنسر', 'البويلر',
  'الهيتر', 'العجانة', 'المضرب', 'الكبة', 'القلاية', 'الشواية',
  'المحمصة', 'التوستر', 'الكاتل', 'الاسبريسو']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الكيبورد')), true, 'quota كيبورد neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['eradicated-wanted', 'extinguished-wanted',
  'wrecked-wanted', 'ruined-wanted', 'decimated-wanted',
  'exterminated-wanted', 'annihilating-wanted',
  'eradicating-wanted', 'wrecking-wanted', 'ruining-wanted',
  'decimating-wanted', 'exterminating-wanted',
  'extinguishing-wanted',
  'مخرب مطلوب', 'مخرب مطلوبة', 'مخربة مطلوبة', 'مخربة مطلوب',
  'منسف مطلوب', 'منسف مطلوبة', 'منسفة مطلوبة', 'منسفة مطلوب',
  'crushed-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['cataloged-wanted', 'bagged-wanted',
  'bagging-wanted', 'crating-wanted',
  'مركون مطلوب', 'مركون مطلوبة', 'مركونة مطلوبة', 'مركونة مطلوب',
  'warehoused-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round102Grain20261221: ${n} checks passed`);
