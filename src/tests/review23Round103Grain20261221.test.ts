import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R103 Grain/Zoom/sync/OTA/storage — NEW beyond R102
 * (probe: What we chiseled together today, اللي غرزناه مع
 * بعض النهاردة, squeaking exercise home, مضيء, absolutely
 * refulgent, غرز واجبه, كلمة سر قبو الأونلاين,
 * booksellerSegment/booksellerTurn, spreaker bare, Size of
 * the impending software build, الثامنة عشرون واثنان مساء,
 * Part➿➿➿➿➿➿2, امتلأت تماما مساحة التكييف, eradicated-
 * wanted/cataloged-wanted pass as neighbours; kin below
 * failed):
 * (1) title whittled/planed/screwed/bolted/clamped/hinged/
 *     latched/padlocked/unlocked/oiled/greased/waxed/buffed/
 *     burnished together/in class + اللي خرمناه/صقلناه/
 *     شحمناه/زيتناه/قفلناه/فتحناه/ثبتناه/ركبناه/نجرناه
 *     مع بعض + خرمناه/صقلناه/قفلناه/ثبتناه النهاردة في
 *     الحصة dropped/kept.
 * (2) homework Panting exercise for home variants labels
 *     kept (Squeaking neighbour).
 * (3) أبلج/بلجاء (+تماما), أزهر/زهراء, أغر/غراء, أسطع,
 *     ألمع, أبهى, أنور, أضوأ, سافل/سافلة, منحط/منحطة,
 *     رديء/رديئة, بائس/بائسة, تافه/تافهة, مقصر/مقصرة,
 *     absolutely nitid/splendent levels vanished
 *     (مضيء/refulgent neighbours).
 * (4) خرم/صقل/شحم/زيت/قفل/ثبت/نجر الواجب kin unmarked
 *     (done); ما خرمش/لسه ما صقلتش/ما شحمش/ما زيتش/
 *     لسه ما قفلتش/ما ثبتش/لسه ما نجرتش kin unmarked
 *     (not done).
 * (5) كلمة سر استاد/موقف/كورنيش/بنك/محل/حمام/مطبخ/شقة/
 *     عمارة/فيلا/كوخ/خيمة/مخيم/استراحة/كافيه/بوفيه/
 *     كانتين/مقصف الأونلاين (+ال/أونلاين kin): leaked
 *     Grain+Zoom (+Python).
 * (6) wainwright/cartwright/ploughman/milkman/postman/
 *     dustman/ragman/tallyman/lamplighter/watchman/
 *     gatekeeper/gamekeeper/parkkeeper/zookeeper Segment/
 *     Turn survived sync/backup privacy sanitize, counts
 *     kept (bookseller neighbour).
 * (7) كلمة سر استاد/موقف/كورنيش/بنك/محل/حمام/مطبخ/شقة
 *     الأونلاين kin: (Grain+Zoom) label glued; قبو
 *     neighbour passes.
 * (8) player.fm/podchaser/listennotes/stitcher/tunein/
 *     iheart/deezer/tidal/qobuz/napster/anghami/dailymotion/
 *     twitch/bitchute bare recording links unharvestable;
 *     spreaker neighbour passes, homepages skipped. Drive
 *     material.
 * (9) OTA looming/oncoming/following/succeeding/subsequent/
 *     later/future software/program/application build/
 *     installer/bundle/archive/distribution/version/release/
 *     package null (impending neighbour).
 * (10) Zoom tens-first feminine units عشرون واثنتان/وثلاث/
 *     وأربع/وخمس/وست/وسبع/وثمان/وتسع, ثلاثون وثلاث,
 *     أربعون وأربع, خمسون وتسع, عشرون وواحدة and و-less
 *     عشرون اثنتان/ثلاث fell back to 17:00 (عشرون واثنان
 *     neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿➿➿2'/'Teil➿➿➿➿➿➿➿2'
 *     (hepta glyph kin of R102 ➿➿➿➿➿➿) + Part➰➰➰➰➰➰➰2/
 *     Teil➰➰➰➰➰➰➰2 + mixed Part➿➰➿➰➿➰➿2/Part➰➿➰➿➰➿➰2
 *     suffix polluted runner group + Python, dashed and
 *     dash-less; core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الديب فريزر/الميني بار/
 *     الآيس ميكر/صانعة الثلج/غسالة الأطباق/الجلاية/
 *     الإير فراير/الطباخ/حلة الضغط/البراد/الكولر/
 *     الهاند بلندر/محضرة الطعام/المفرمة permutations
 *     unrecognised (التكييف neighbour).
 * (13) tombstone cremated/cremating/leveled/leveling/
 *     levelling/flattened/flattening/vaporizing/incinerating-
 *     wanted, منهار/مدفون/محترق/متهدم مطلوب(ة) and
 *     inventoried/inventorying/archiving/cataloguing/
 *     warehousing-wanted, مجدول/مبوب مطلوب(ة) status sync
 *     tombstones resurrected (eradicated/cataloged
 *     neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round103Grain20261221.test.ts */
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
for (const v of ['whittled', 'planed', 'screwed', 'bolted',
  'clamped', 'hinged', 'latched', 'padlocked', 'unlocked',
  'oiled', 'greased', 'waxed', 'buffed', 'burnished',
  'chiseled']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي خرمناه مع بعض النهاردة',
  'اللي صقلناه مع بعض النهاردة',
  'اللي شحمناه مع بعض النهاردة',
  'اللي زيتناه مع بعض النهاردة',
  'اللي قفلناه مع بعض النهاردة',
  'اللي فتحناه مع بعض النهاردة',
  'اللي ثبتناه مع بعض النهاردة',
  'اللي ركبناه مع بعض النهاردة',
  'اللي نجرناه مع بعض النهاردة',
  'اللي خرمناه النهاردة في الحصة',
  'اللي صقلناه النهاردة في الحصة',
  'اللي قفلناه النهاردة في الحصة',
  'اللي ثبتناه النهاردة في الحصة',
  'اللي غرزناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Panting exercises for home: اكتب الكلمات',
  'Panting exercise for home: راجع الدرس',
  'Exercise for panting at home: حل التمرين',
  'Home panting exercise: ذاكر الكلمات',
  'Panting homework for home: اكتب الجمل',
  'Panted exercise for home: راجع الكلمات',
  'Panting task for home: اكتب الحروف',
  'Panting assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R103');
for (const l of ['Gasping exercise for home: ذاكر الدرس',
  'Sobbing exercise for home: ذاكر الدرس',
  'Weeping exercise for home: ذاكر الدرس',
  'Wailing exercise for home: ذاكر الدرس',
  'Moaning exercise for home: ذاكر الدرس',
  'Groaning exercise for home: ذاكر الدرس',
  'Sighing exercise for home: ذاكر الدرس',
  'Squeaking exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أبلج', 'ممتاز'],
  ['بلجاء', 'ممتاز'],
  ['أبلج تماما', 'ممتاز'],
  ['أبلج تماماً', 'ممتاز'],
  ['بلجاء تماما', 'ممتاز'],
  ['بلجاء تماماً', 'ممتاز'],
  ['أزهر', 'ممتاز'],
  ['زهراء', 'ممتاز'],
  ['أغر', 'ممتاز'],
  ['غراء', 'ممتاز'],
  ['أسطع', 'ممتاز'],
  ['ألمع', 'ممتاز'],
  ['أبهى', 'ممتاز'],
  ['أنور', 'ممتاز'],
  ['أضوأ', 'ممتاز'],
  ['سافل', 'يحتاج دعم'],
  ['سافلة', 'يحتاج دعم'],
  ['منحط', 'يحتاج دعم'],
  ['منحطة', 'يحتاج دعم'],
  ['رديء', 'يحتاج دعم'],
  ['رديئة', 'يحتاج دعم'],
  ['بائس', 'يحتاج دعم'],
  ['بائسة', 'يحتاج دعم'],
  ['تافه', 'يحتاج دعم'],
  ['تافهة', 'يحتاج دعم'],
  ['مقصر', 'يحتاج دعم'],
  ['مقصرة', 'يحتاج دعم'],
  ['absolutely nitid', 'ممتاز'],
  ['absolutely splendent', 'ممتاز'],
  ['absolutely refulgent', 'ممتاز'],
  ['مضيء', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['خرم الواجب', 'خرم واجبه', 'خرم واجبها', 'صقل الواجب',
  'شحم الواجب', 'زيت الواجب', 'قفل الواجب', 'ثبت الواجب',
  'نجر الواجب', 'غرز الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما خرمش واجبه', 'لسه ما صقلتش الواجب', 'ما شحمش واجبه',
  'ما زيتش واجبه', 'لسه ما قفلتش الواجب', 'ما ثبتش واجبه',
  'لسه ما نجرتش الواجب', 'ما غرزش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['استاد', 'موقف', 'كورنيش', 'بنك', 'محل',
  'حمام', 'مطبخ', 'شقة', 'عمارة', 'فيلا', 'كوخ', 'خيمة',
  'مخيم', 'استراحة', 'كافيه', 'بوفيه', 'كانتين', 'مقصف']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر قبو الأونلاين', 'كلمة سر بقالة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر استاد الأونلاين')
  && pySrc.includes('كلمة سر قبو الأونلاين'),
  'py sanitize pin R103');
const stems = ['wainwright', 'cartwright', 'ploughman',
  'milkman', 'postman', 'dustman', 'ragman', 'tallyman',
  'lamplighter', 'watchman', 'gatekeeper', 'gamekeeper',
  'parkkeeper', 'zookeeper', 'bookseller'];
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
for (const tpl of ['كلمة سر استاد الأونلاين: ',
  'كلمة سر الاستاد أونلاين: ',
  'كلمة سر موقف الأونلاين: ',
  'كلمة سر كورنيش الأونلاين: ',
  'كلمة سر بنك الأونلاين: ',
  'كلمة سر محل الأونلاين: ',
  'كلمة سر حمام الأونلاين: ',
  'كلمة سر مطبخ الأونلاين: ',
  'كلمة سر شقة الأونلاين: ',
  'كلمة سر قبو الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://player.fm/abc',
  'https://podchaser.com/abc',
  'https://listennotes.com/abc',
  'https://stitcher.com/abc',
  'https://tunein.com/abc',
  'https://iheart.com/abc',
  'https://deezer.com/abc',
  'https://tidal.com/abc',
  'https://qobuz.com/abc',
  'https://napster.com/abc',
  'https://anghami.com/abc',
  'https://dailymotion.com/abc',
  'https://twitch.tv/abc',
  'https://bitchute.com/abc',
  'https://spreaker.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://player.fm/', 'https://twitch.tv/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['looming', 'oncoming', 'following',
  'succeeding', 'subsequent', 'later', 'future']) {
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
eq(ota.otaManifestSizeBytes('Size of the impending software build: 5 MB'),
  5000000, 'ota size impending software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرون واثنتان مساء'), '20:22', 'الثامنة عشرون واثنتان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثلاث مساء'), '20:23', 'الثامنة عشرون وثلاث مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وأربع مساء'), '20:24', 'الثامنة عشرون وأربع مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وخمس مساء'), '20:25', 'الثامنة عشرون وخمس مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وست مساء'), '20:26', 'الثامنة عشرون وست مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وسبع مساء'), '20:27', 'الثامنة عشرون وسبع مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثمان مساء'), '20:28', 'الثامنة عشرون وثمان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وتسع مساء'), '20:29', 'الثامنة عشرون وتسع مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثون وثلاث مساء'), '20:33', 'الثامنة ثلاثون وثلاث مساء');
eq(zstd.normalize24HourTime('الثامنة أربعون وأربع مساء'), '20:44', 'الثامنة أربعون وأربع مساء');
eq(zstd.normalize24HourTime('الثامنة خمسون وتسع مساء'), '20:59', 'الثامنة خمسون وتسع مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وواحدة مساء'), '20:21', 'الثامنة عشرون وواحدة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثلاث دقائق مساء'), '20:23', 'الثامنة عشرون وثلاث دقائق مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون اثنتان مساء'), '20:22', 'الثامنة عشرون اثنتان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون ثلاث مساء'), '20:23', 'الثامنة عشرون ثلاث مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون واثنان مساء'), '20:22', 'الثامنة عشرون واثنان مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿2', 'Part➰➿➰➿➰➿➰2',
  'Part➿➿➿➿➿➿➿ 2', 'Part ➿➿➿➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿2', 'Part➰➿➰➿➰➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R103');
const storage: any = await import('../services/storageService');
for (const dev of ['الديب فريزر', 'الميني بار', 'الآيس ميكر',
  'صانعة الثلج', 'غسالة الأطباق', 'الجلاية', 'الإير فراير',
  'الطباخ', 'حلة الضغط', 'البراد', 'الكولر', 'الهاند بلندر',
  'محضرة الطعام', 'المفرمة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة التكييف')), true, 'quota تكييف neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['cremated-wanted', 'cremating-wanted',
  'leveled-wanted', 'leveling-wanted', 'levelling-wanted',
  'flattened-wanted', 'flattening-wanted', 'vaporizing-wanted',
  'incinerating-wanted',
  'منهار مطلوب', 'منهار مطلوبة', 'منهارة مطلوبة', 'منهارة مطلوب',
  'مدفون مطلوب', 'مدفون مطلوبة', 'مدفونة مطلوبة', 'مدفونة مطلوب',
  'محترق مطلوب', 'محترق مطلوبة', 'محترقة مطلوبة', 'محترقة مطلوب',
  'متهدم مطلوب', 'متهدم مطلوبة', 'متهدمة مطلوبة', 'متهدمة مطلوب',
  'eradicated-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['inventoried-wanted', 'inventorying-wanted',
  'archiving-wanted', 'cataloguing-wanted', 'warehousing-wanted',
  'مجدول مطلوب', 'مجدول مطلوبة', 'مجدولة مطلوبة', 'مجدولة مطلوب',
  'مبوب مطلوب', 'مبوب مطلوبة', 'مبوبة مطلوبة', 'مبوبة مطلوب',
  'cataloged-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round103Grain20261221: ${n} checks passed`);
