import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R104 Grain/Zoom/sync/OTA/storage — NEW beyond R103
 * (probe: What we whittled together today, اللي خرمناه مع
 * بعض النهاردة, panting exercise home, أبلج, absolutely
 * nitid, خرم واجبه, كلمة سر استاد الأونلاين,
 * wainwrightSegment/wainwrightTurn, player.fm bare, Size of
 * the looming software build, الثامنة عشرون وثلاثة مساء,
 * Part➿➿➿➿➿➿➿2, امتلأت تماما مساحة الديب فريزر,
 * cremated-wanted/inventoried-wanted pass as neighbours;
 * kin below failed):
 * (1) title taped/stapled/chipped/filed/shaved/trimmed/
 *     pruned/grafted/potted/watered/weeded/raked/hoed/dug/
 *     sowed together/in class + اللي صنفرناه/دقيناه/
 *     سمكرناه/بيضناه/محارناه/بلطناه/حزمناه/كشفناه/
 *     نورناه/ضلمناه/سخناه/بردناه/جمدناه/دوبناه مع بعض +
 *     صنفرناه/دقيناه/سمكرناه/بيضناه النهاردة في الحصة
 *     dropped/kept.
 * (2) homework Wheezing exercise for home variants labels
 *     kept (Panting neighbour).
 * (3) أسنى/سنياء (+تماما), أرفع, أسمى, أعلى, أجل, أعظم,
 *     أفخم, أبهج, أسعد, أهنأ, خامل/خاملة, متهاون/متهاونة,
 *     متكاسل/متكاسلة, متراخي/متراخية, متقاعس/متقاعسة,
 *     absolutely effulgent/coruscant/lambent/fulgent/lucent
 *     levels vanished (أبلج/nitid neighbours).
 * (4) صنفر/دق/سمكر/بيض/محر/بلط/حزم/كشف/نور/ضلم/سخن/
 *     برد/جمد/دوب الواجب kin unmarked (done); ما صنفرش/
 *     لسه ما دقتش/ما سمكرش/لسه ما بيضتش/ما محرش/لسه ما
 *     بلطتش/ما حزمش/لسه ما كشفتش/ما نورش/لسه ما ضلمتش/
 *     ما سخنش/لسه ما بردتش/ما جمدش/لسه ما دوبتش kin
 *     unmarked (not done).
 * (5) كلمة سر كنيسة/دير/مقبرة/مدفن/ضريح/نزل/موتيل/
 *     منتجع/شاليه/كابينة/عوامة/هليكوبتر/كازينو/خمارة/
 *     ملهى/أوبرا/سيرك/محمية الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python).
 * (6) thatcher/fletcher/bowyer/armourer/cutler/pewterer/
 *     brazier/foundryman/smelter/collier/quarryman/woodsman/
 *     poacher/hawker/pedlar/tinker/mercer Segment/Turn
 *     survived sync/backup privacy sanitize, counts kept
 *     (wainwright neighbour).
 * (7) كلمة سر كنيسة/دير/مقبرة/مدفن/ضريح/نزل/موتيل/منتجع
 *     الأونلاين kin: (Grain+Zoom) label glued; استاد
 *     neighbour passes.
 * (8) veoh/metacafe/vbox7/dzen/youku/iqiyi/v.qq/acfun/56/
 *     myvideo/clipfish/sevenload/maxdome/joyn bare recording
 *     links unharvestable; player.fm neighbour passes,
 *     homepages skipped. Drive material.
 * (9) OTA ensuing/consequent/resultant/resulting/immediate/
 *     instant/prompt software/program/application build/
 *     installer/bundle/archive/distribution/version/release/
 *     package null (looming neighbour).
 * (10) Zoom oblique tens عشرين واثنان/وثلاثة/وأربعة/وستة/
 *     وسبعة/وثمانية/وتسعة, ثلاثين وثلاثة, أربعين وأربعة,
 *     خمسين وتسعة, عشرين وواحدة/واثنتان/وثلاث and و-less
 *     عشرين ثلاثة fell back to 17:00 (عشرون وثلاثة
 *     neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿➿➿➿2'/'Teil➿➿➿➿➿➿➿➿2'
 *     (octa glyph kin of R103 ➿➿➿➿➿➿➿) + Part➰➰➰➰➰➰➰➰2/
 *     Teil➰➰➰➰➰➰➰➰2 + mixed Part➿➰➿➰➿➰➿➰2/Part➰➿➰➿➰➿➰➿2
 *     suffix polluted runner group + Python, dashed and
 *     dash-less; core accepted. '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الروبوت/الممسحة/النافورة/
 *     المدخنة/المصعد/السلم/البوابة/الجراج/الحديقة/المسبح/
 *     الجاكوزي/الساونا/البانيو/الدش permutations
 *     unrecognised (الديب فريزر neighbour).
 * (13) tombstone bulldozed/bulldozing/dismantled/
 *     dismantling/pulverised/pulverising/atomizing/burned/
 *     burning/torched/torching/scorched/charred-wanted,
 *     مهدوم/معصور مطلوب(ة) and piling/heaped/heaping/
 *     covered/covering/locked/locking/signed/signing/
 *     stamped-wanted, مجلد/مكوم/مصفوف/مغطى/مقفل مطلوب(ة)
 *     status sync tombstones resurrected (cremated/
 *     inventoried neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round104Grain20261221.test.ts */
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
for (const v of ['taped', 'stapled', 'chipped', 'filed',
  'shaved', 'trimmed', 'pruned', 'grafted', 'potted',
  'watered', 'weeded', 'raked', 'hoed', 'dug', 'sowed',
  'whittled']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي صنفرناه مع بعض النهاردة',
  'اللي دقيناه مع بعض النهاردة',
  'اللي سمكرناه مع بعض النهاردة',
  'اللي بيضناه مع بعض النهاردة',
  'اللي محارناه مع بعض النهاردة',
  'اللي بلطناه مع بعض النهاردة',
  'اللي حزمناه مع بعض النهاردة',
  'اللي كشفناه مع بعض النهاردة',
  'اللي نورناه مع بعض النهاردة',
  'اللي ضلمناه مع بعض النهاردة',
  'اللي سخناه مع بعض النهاردة',
  'اللي بردناه مع بعض النهاردة',
  'اللي جمدناه مع بعض النهاردة',
  'اللي دوبناه مع بعض النهاردة',
  'اللي صنفرناه النهاردة في الحصة',
  'اللي دقيناه النهاردة في الحصة',
  'اللي سمكرناه النهاردة في الحصة',
  'اللي بيضناه النهاردة في الحصة',
  'اللي خرمناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Wheezing exercises for home: اكتب الكلمات',
  'Wheezing exercise for home: راجع الدرس',
  'Exercise for wheezing at home: حل التمرين',
  'Home wheezing exercise: ذاكر الكلمات',
  'Wheezing homework for home: اكتب الجمل',
  'Wheezed exercise for home: راجع الكلمات',
  'Wheezing task for home: اكتب الحروف',
  'Wheezing assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R104');
for (const l of ['Huffing exercise for home: ذاكر الدرس',
  'Puffing exercise for home: ذاكر الدرس',
  'Blowing exercise for home: ذاكر الدرس',
  'Breathing exercise for home: ذاكر الدرس',
  'Inhaling exercise for home: ذاكر الدرس',
  'Exhaling exercise for home: ذاكر الدرس',
  'Sniffing exercise for home: ذاكر الدرس',
  'Snorting exercise for home: ذاكر الدرس',
  'Panting exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أسنى', 'ممتاز'],
  ['سنياء', 'ممتاز'],
  ['أسنى تماما', 'ممتاز'],
  ['أسنى تماماً', 'ممتاز'],
  ['سنياء تماما', 'ممتاز'],
  ['سنياء تماماً', 'ممتاز'],
  ['أرفع', 'ممتاز'],
  ['أسمى', 'ممتاز'],
  ['أعلى', 'ممتاز'],
  ['أجل', 'ممتاز'],
  ['أعظم', 'ممتاز'],
  ['أفخم', 'ممتاز'],
  ['أبهج', 'ممتاز'],
  ['أسعد', 'ممتاز'],
  ['أهنأ', 'ممتاز'],
  ['خامل', 'يحتاج دعم'],
  ['خاملة', 'يحتاج دعم'],
  ['متهاون', 'يحتاج دعم'],
  ['متهاونة', 'يحتاج دعم'],
  ['متكاسل', 'يحتاج دعم'],
  ['متكاسلة', 'يحتاج دعم'],
  ['متراخي', 'يحتاج دعم'],
  ['متراخية', 'يحتاج دعم'],
  ['متقاعس', 'يحتاج دعم'],
  ['متقاعسة', 'يحتاج دعم'],
  ['absolutely effulgent', 'ممتاز'],
  ['absolutely coruscant', 'ممتاز'],
  ['absolutely lambent', 'ممتاز'],
  ['absolutely fulgent', 'ممتاز'],
  ['absolutely lucent', 'ممتاز'],
  ['absolutely nitid', 'ممتاز'],
  ['أبلج', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['صنفر الواجب', 'صنفر واجبه', 'صنفر واجبها', 'دق الواجب',
  'سمكر الواجب', 'بيض الواجب', 'محر الواجب', 'بلط الواجب',
  'حزم الواجب', 'كشف الواجب', 'نور الواجب', 'ضلم الواجب',
  'سخن الواجب', 'برد الواجب', 'جمد الواجب', 'دوب الواجب',
  'خرم الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما صنفرش واجبه', 'لسه ما دقتش الواجب', 'ما سمكرش واجبه',
  'لسه ما بيضتش الواجب', 'ما محرش واجبه', 'لسه ما بلطتش الواجب',
  'ما حزمش واجبه', 'لسه ما كشفتش الواجب', 'ما نورش واجبه',
  'لسه ما ضلمتش الواجب', 'ما سخنش واجبه', 'لسه ما بردتش الواجب',
  'ما جمدش واجبه', 'لسه ما دوبتش الواجب', 'ما خرمش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['كنيسة', 'دير', 'مقبرة', 'مدفن', 'ضريح',
  'نزل', 'موتيل', 'منتجع', 'شاليه', 'كابينة', 'عوامة',
  'هليكوبتر', 'كازينو', 'خمارة', 'ملهى', 'أوبرا', 'سيرك',
  'محمية']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر استاد الأونلاين', 'كلمة سر قبو الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر كنيسة الأونلاين')
  && pySrc.includes('كلمة سر استاد الأونلاين'),
  'py sanitize pin R104');
const stems = ['thatcher', 'fletcher', 'bowyer', 'armourer',
  'cutler', 'pewterer', 'brazier', 'foundryman', 'smelter',
  'collier', 'quarryman', 'woodsman', 'poacher', 'hawker',
  'pedlar', 'tinker', 'mercer', 'wainwright'];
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
for (const tpl of ['كلمة سر كنيسة الأونلاين: ',
  'كلمة سر الكنيسة أونلاين: ',
  'كلمة سر دير الأونلاين: ',
  'كلمة سر مقبرة الأونلاين: ',
  'كلمة سر مدفن الأونلاين: ',
  'كلمة سر ضريح الأونلاين: ',
  'كلمة سر نزل الأونلاين: ',
  'كلمة سر موتيل الأونلاين: ',
  'كلمة سر منتجع الأونلاين: ',
  'كلمة سر استاد الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://veoh.com/abc',
  'https://metacafe.com/abc',
  'https://vbox7.com/abc',
  'https://dzen.ru/abc',
  'https://youku.com/abc',
  'https://iqiyi.com/abc',
  'https://v.qq.com/abc',
  'https://acfun.cn/abc',
  'https://56.com/abc',
  'https://myvideo.de/abc',
  'https://clipfish.de/abc',
  'https://sevenload.com/abc',
  'https://maxdome.de/abc',
  'https://joyn.de/abc',
  'https://player.fm/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://veoh.com/', 'https://joyn.de/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['ensuing', 'consequent', 'resultant',
  'resulting', 'immediate', 'instant', 'prompt']) {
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
eq(ota.otaManifestSizeBytes('Size of the looming software build: 5 MB'),
  5000000, 'ota size looming software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنان مساء'), '20:22', 'الثامنة عشرين واثنان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثة مساء'), '20:23', 'الثامنة عشرين وثلاثة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعة مساء'), '20:24', 'الثامنة عشرين وأربعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وستة مساء'), '20:26', 'الثامنة عشرين وستة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وسبعة مساء'), '20:27', 'الثامنة عشرين وسبعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثمانية مساء'), '20:28', 'الثامنة عشرين وثمانية مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وتسعة مساء'), '20:29', 'الثامنة عشرين وتسعة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وثلاثة مساء'), '20:33', 'الثامنة ثلاثين وثلاثة مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين وأربعة مساء'), '20:44', 'الثامنة أربعين وأربعة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين وتسعة مساء'), '20:59', 'الثامنة خمسين وتسعة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدة مساء'), '20:21', 'الثامنة عشرين وواحدة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتان مساء'), '20:22', 'الثامنة عشرين واثنتان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاث مساء'), '20:23', 'الثامنة عشرين وثلاث مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثة دقائق مساء'), '20:23', 'الثامنة عشرين وثلاثة دقائق مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ثلاثة مساء'), '20:23', 'الثامنة عشرين ثلاثة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون وثلاثة مساء'), '20:23', 'الثامنة عشرون وثلاثة مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة تلاتين وثلاثة مساء'), '20:33', 'الثامنة تلاتين وثلاثة مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿➰2', 'Part➰➿➰➿➰➿➰➿2',
  'Part➿➿➿➿➿➿➿➿ 2', 'Part ➿➿➿➿➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿➰2', 'Part➰➿➰➿➰➿➰➿2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R104');
const storage: any = await import('../services/storageService');
for (const dev of ['الروبوت', 'الممسحة', 'النافورة', 'المدخنة',
  'المصعد', 'السلم', 'البوابة', 'الجراج', 'الحديقة', 'المسبح',
  'الجاكوزي', 'الساونا', 'البانيو', 'الدش']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الديب فريزر')), true, 'quota ديب فريزر neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['bulldozed-wanted', 'bulldozing-wanted',
  'dismantled-wanted', 'dismantling-wanted',
  'pulverised-wanted', 'pulverising-wanted', 'atomizing-wanted',
  'burned-wanted', 'burning-wanted', 'torched-wanted',
  'torching-wanted', 'scorched-wanted', 'charred-wanted',
  'مهدوم مطلوب', 'مهدوم مطلوبة', 'مهدومة مطلوبة', 'مهدومة مطلوب',
  'معصور مطلوب', 'معصور مطلوبة', 'معصورة مطلوبة', 'معصورة مطلوب',
  'cremated-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['piling-wanted', 'heaped-wanted',
  'heaping-wanted', 'covered-wanted', 'covering-wanted',
  'locked-wanted', 'locking-wanted', 'signed-wanted',
  'signing-wanted', 'stamped-wanted',
  'مجلد مطلوب', 'مجلد مطلوبة', 'مجلدة مطلوبة', 'مجلدة مطلوب',
  'مكوم مطلوب', 'مكوم مطلوبة', 'مكومة مطلوبة', 'مكومة مطلوب',
  'مصفوف مطلوب', 'مصفوف مطلوبة', 'مصفوفة مطلوبة', 'مصفوفة مطلوب',
  'مغطى مطلوب', 'مغطى مطلوبة', 'مغطاة مطلوبة', 'مغطاة مطلوب',
  'مقفل مطلوب', 'مقفل مطلوبة', 'مقفلة مطلوبة', 'مقفلة مطلوب',
  'inventoried-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round104Grain20261221: ${n} checks passed`);
