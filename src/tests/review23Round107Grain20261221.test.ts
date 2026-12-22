import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R107 Grain/Zoom/sync/OTA/storage — NEW beyond R106
 * (probe: What we counted together today, اللي عددناه مع
 * بعض النهاردة, whimpering/neighing exercise home, أوضح,
 * absolutely glistering/superb, عد/حفر واجبه, كلمة سر
 * سور/كورنيش الأونلاين, candlemaker/fuller Segment/Turn,
 * ok.ru bare, Size of the main/foremost software build,
 * الثامنة عشرين واثنتين/دقيقة مساء, Part➿×10,
 * امتلأت تماما مساحة الباب/الفلتر, quenched/sorted-wanted
 * pass as neighbours; kin below failed):
 * (1) title harvested/picked/gathered/collected/plucked/
 *     reaped/mowed/threshed/winnowed together/in class +
 *     اللي حصدناه/قطفناه/جمعناه/لميناه/رويناه/سقيناه/
 *     جززناه/حشيناه/رعيناه/ذريناه/نثرناه/بذرناه/حرثناه
 *     مع بعض + حصدناه/قطفناه/جمعناه/لميناه النهاردة في
 *     الحصة dropped/kept (sowed/زرعناه pass).
 * (2) homework Neigh exercise for home variants labels
 *     kept; Bleat/Moo/Oink/Bark/Meow/Roar/Howl/Growl/
 *     Purr/Whinny/Bray/Grunt/Squeal/Chirp/Tweet/Caw/Coo/
 *     Hoot/Quack/Cluck/Crow/Hiss/Buzz exercise labels kept
 *     (Neighing neighbour).
 * (3) ألطف (+تماما), أعذب, أشهى, أطيب, ألذ, أمتع, أشيق,
 *     أرق, أنعم, أهدأ, مستهتر/مستهترة, مفرط/مفرطة,
 *     absolutely unblemished/peerless/matchless/unrivalled/
 *     unmatched/incomparable/unequalled levels vanished
 *     (أصفى neighbour).
 * (4) حصد/قطف/جمع/لم/زرع/روى/جز/حش/رعى/درس/نثر/بذر/
 *     حرث/سقى الواجب kin unmarked (done); ما حصدش/لسه ما
 *     قطفتش/ما جمعش/لسه ما لمتش/ما زرعش/ما جزش/لسه ما
 *     حشتش/ما رواش/ما سقاش/ما درسش/ما نثرش/لسه ما بذرتش
 *     kin unmarked (not done).
 * (5) كلمة سر عطفة/ممر/مزلقان/قناة/ترعة/مصرف/ممشى/سلم/
 *     بدروم الأونلاين (+ال/أونلاين kin): leaked Grain+Zoom
 *     (+Python).
 * (6) cordwainer/currier/founder/glover/hostler/drover/
 *     grazier/yeoman/husbandman/falconer/fowler/fisher/
 *     trapper/forester/woodman/miner/stonemason/carver/
 *     knitter/seamstress/laundress/washerwoman/innkeeper/
 *     victualler/monger/tallowchandler/soapmaker/perfumer/
 *     apothecary/druggist/surgeon/wigdresser Segment/Turn
 *     survived sync/backup privacy sanitize, counts kept
 *     (fuller neighbour).
 * (7) كلمة سر عطفة/ممر/مزلقان/قناة/ترعة/مصرف/ممشى/سلم/
 *     بدروم الأونلاين kin: (Grain+Zoom) label glued; سور
 *     neighbour passes.
 * (8) d.tube/lbry/player.vimeo/mixer/beam/smashcast/
 *     hitbox/mgtv/ixigua/nimo/booyah/snackvideo/mojapp/
 *     sharechat/chingari/roposo/vidio/viu/iflix/catchplay/
 *     mewatch bare recording links unharvestable; ok.ru
 *     neighbour passes, homepages skipped. Drive material.
 * (9) OTA head/top/focal/pivotal/crucial/essential/vital/
 *     fundamental/basic/core software/program/application
 *     build/installer/bundle/archive/distribution/version/
 *     release/package null (main/foremost neighbour).
 * (10) Zoom tens + دقيقتان/دقيقةٌ units (عشرين ودقيقتان,
 *     أربعين ودقيقةٌ), unit-first دقيقتان/دقيقةٌ/واحدةٌ/
 *     اثنتانٌ/خمسٌ وعشرين, damma-tanwin units عشرين
 *     وواحدٌ/وواحدةٌ/وثلاثٌ/وثلاثةٌ, ثلاثين وخمسٌ/وخمسةٌ,
 *     kasra اثنتانٍ, tail عشرين ودقيقتان دقيقة/واثنتانٍ
 *     دقيقة and و-less عشرين دقيقتان fell back to 17:00
 *     (عشرين واثنتين neighbour, عشرين دقيقة stays 20:20).
 * (11) mirror 'Gruppe A Part➿×11'/'Teil➿×11' (undeca
 *     glyph kin of R106 ×10) + Part➰×11/Teil➰×11 + mixed
 *     alternating ×11 suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة السفرة/النيش/البوفيه/
 *     الشوفنيرة/الأباجورة/النجفة/الجزامة/الشيزلونج/
 *     البانكيت/الكونسول/الفاترينة/الدريسوار/البارافان
 *     permutations unrecognised (الفلتر neighbour).
 * (13) tombstone pounding/shattering/smashing/quenching/
 *     dousing-wanted, مباد/ممحى/مستأصل مطلوب(ة) and
 *     witnessed/notarised/notarized/certified/registered/
 *     stocktaken + witnessing/notarising/notarizing/
 *     certifying/registering/stocktaking-wanted, موقع/
 *     موثق/مسجل/مجرد/مصدق/مشهود/معتمد/مقيد/محصور
 *     مطلوب(ة) status sync tombstones resurrected
 *     (vaporised/sorted neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round107Grain20261221.test.ts */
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
for (const v of ['harvested', 'picked', 'gathered', 'collected',
  'plucked', 'reaped', 'mowed', 'threshed', 'winnowed',
  'counted', 'sowed']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي حصدناه مع بعض النهاردة',
  'اللي قطفناه مع بعض النهاردة',
  'اللي جمعناه مع بعض النهاردة',
  'اللي لميناه مع بعض النهاردة',
  'اللي رويناه مع بعض النهاردة',
  'اللي سقيناه مع بعض النهاردة',
  'اللي جززناه مع بعض النهاردة',
  'اللي حشيناه مع بعض النهاردة',
  'اللي رعيناه مع بعض النهاردة',
  'اللي ذريناه مع بعض النهاردة',
  'اللي نثرناه مع بعض النهاردة',
  'اللي بذرناه مع بعض النهاردة',
  'اللي حرثناه مع بعض النهاردة',
  'اللي حصدناه النهاردة في الحصة',
  'اللي قطفناه النهاردة في الحصة',
  'اللي جمعناه النهاردة في الحصة',
  'اللي لميناه النهاردة في الحصة',
  'اللي عددناه مع بعض النهاردة',
  'اللي زرعناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Neigh exercises for home: اكتب الكلمات',
  'Neigh exercise for home: راجع الدرس',
  'Exercise for neigh at home: حل التمرين',
  'Home neigh exercise: ذاكر الكلمات',
  'Neigh homework for home: اكتب الجمل',
  'Neighed exercise for home: راجع الكلمات',
  'Neigh task for home: اكتب الحروف',
  'Neigh assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R107');
for (const l of ['Bleat exercise for home: ذاكر الدرس',
  'Moo exercise for home: ذاكر الدرس',
  'Oink exercise for home: ذاكر الدرس',
  'Bark exercise for home: ذاكر الدرس',
  'Meow exercise for home: ذاكر الدرس',
  'Roar exercise for home: ذاكر الدرس',
  'Howl exercise for home: ذاكر الدرس',
  'Growl exercise for home: ذاكر الدرس',
  'Purr exercise for home: ذاكر الدرس',
  'Whinny exercise for home: ذاكر الدرس',
  'Bray exercise for home: ذاكر الدرس',
  'Grunt exercise for home: ذاكر الدرس',
  'Squeal exercise for home: ذاكر الدرس',
  'Chirp exercise for home: ذاكر الدرس',
  'Tweet exercise for home: ذاكر الدرس',
  'Caw exercise for home: ذاكر الدرس',
  'Coo exercise for home: ذاكر الدرس',
  'Hoot exercise for home: ذاكر الدرس',
  'Quack exercise for home: ذاكر الدرس',
  'Cluck exercise for home: ذاكر الدرس',
  'Crow exercise for home: ذاكر الدرس',
  'Hiss exercise for home: ذاكر الدرس',
  'Buzz exercise for home: ذاكر الدرس',
  'Neighing exercise for home: ذاكر الدرس',
  'Whimpering exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['ألطف', 'ممتاز'],
  ['ألطف تماما', 'ممتاز'],
  ['ألطف تماماً', 'ممتاز'],
  ['أعذب', 'ممتاز'],
  ['أشهى', 'ممتاز'],
  ['أطيب', 'ممتاز'],
  ['ألذ', 'ممتاز'],
  ['أمتع', 'ممتاز'],
  ['أشيق', 'ممتاز'],
  ['أرق', 'ممتاز'],
  ['أنعم', 'ممتاز'],
  ['أهدأ', 'ممتاز'],
  ['مستهتر', 'يحتاج دعم'],
  ['مستهترة', 'يحتاج دعم'],
  ['مفرط', 'يحتاج دعم'],
  ['مفرطة', 'يحتاج دعم'],
  ['absolutely unblemished', 'ممتاز'],
  ['absolutely peerless', 'ممتاز'],
  ['absolutely matchless', 'ممتاز'],
  ['absolutely unrivalled', 'ممتاز'],
  ['absolutely unmatched', 'ممتاز'],
  ['absolutely incomparable', 'ممتاز'],
  ['absolutely unequalled', 'ممتاز'],
  ['absolutely superb', 'ممتاز'],
  ['أصفى', 'ممتاز'],
  ['متقاعس', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['حصد الواجب', 'قطف الواجب', 'جمع الواجب', 'لم الواجب',
  'زرع الواجب', 'روى الواجب', 'جز الواجب', 'حش الواجب',
  'رعى الواجب', 'درس الواجب', 'نثر الواجب', 'بذر الواجب',
  'حرث الواجب', 'سقى الواجب', 'حفر الواجب', 'كنس الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما حصدش واجبه', 'لسه ما قطفتش الواجب', 'ما جمعش واجبه',
  'لسه ما لمتش الواجب', 'ما زرعش واجبه', 'لسه ما جمعتش الواجب',
  'ما جزش واجبه', 'لسه ما حشتش الواجب', 'ما رواش واجبه',
  'لسه ما روتش الواجب', 'ما سقاش واجبه', 'لسه ما سقتش الواجب',
  'ما درسش واجبه', 'ما نثرش واجبه', 'لسه ما بذرتش الواجب',
  'ما حرثش واجبه', 'لسه ما رعيتش الواجب', 'ما رعاش واجبه',
  'لسه ما درستش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['عطفة', 'ممر', 'مزلقان', 'قناة', 'ترعة',
  'مصرف', 'ممشى', 'سلم', 'بدروم']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر سور الأونلاين', 'كلمة سر كورنيش الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر عطفة الأونلاين')
  && pySrc.includes('كلمة سر سور الأونلاين'),
  'py sanitize pin R107');
const stems = ['cordwainer', 'currier', 'founder', 'glover',
  'hostler', 'drover', 'grazier', 'yeoman', 'husbandman',
  'falconer', 'fowler', 'fisher', 'trapper', 'forester',
  'woodman', 'miner', 'stonemason', 'carver', 'knitter',
  'seamstress', 'laundress', 'washerwoman', 'innkeeper',
  'victualler', 'monger', 'tallowchandler', 'soapmaker',
  'perfumer', 'apothecary', 'druggist', 'surgeon',
  'wigdresser', 'fuller'];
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
for (const tpl of ['كلمة سر عطفة الأونلاين: ',
  'كلمة سر العطفة أونلاين: ',
  'كلمة سر ممر الأونلاين: ',
  'كلمة سر مزلقان الأونلاين: ',
  'كلمة سر قناة الأونلاين: ',
  'كلمة سر ترعة الأونلاين: ',
  'كلمة سر مصرف الأونلاين: ',
  'كلمة سر ممشى الأونلاين: ',
  'كلمة سر سلم الأونلاين: ',
  'كلمة سر بدروم الأونلاين: ',
  'كلمة سر سور الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://d.tube/abc',
  'https://lbry.tv/abc',
  'https://player.vimeo.com/abc',
  'https://mixer.com/abc',
  'https://beam.pro/abc',
  'https://smashcast.tv/abc',
  'https://hitbox.tv/abc',
  'https://mgtv.com/abc',
  'https://ixigua.com/abc',
  'https://nimo.tv/abc',
  'https://booyah.live/abc',
  'https://snackvideo.com/abc',
  'https://mojapp.in/abc',
  'https://sharechat.com/abc',
  'https://chingari.io/abc',
  'https://roposo.com/abc',
  'https://vidio.com/abc',
  'https://viu.com/abc',
  'https://iflix.com/abc',
  'https://catchplay.com/abc',
  'https://mewatch.sg/abc',
  'https://ok.ru/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://d.tube/', 'https://mixer.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['head', 'top', 'focal', 'pivotal',
  'crucial', 'essential', 'vital', 'fundamental', 'basic',
  'core']) {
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
for (const adj of ['main', 'foremost', 'leading', 'chief',
  'principal']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتان مساء'), '20:22', 'الثامنة عشرين ودقيقتان مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين ودقيقتان مساء'), '20:32', 'الثامنة ثلاثين ودقيقتان مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقتان مساء'), '20:42', 'الثامنة أربعين ودقيقتان مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين ودقيقتان مساء'), '20:52', 'الثامنة خمسين ودقيقتان مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقةٌ مساء'), '20:41', 'الثامنة أربعين ودقيقةٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقةٌ مساء'), '20:21', 'الثامنة عشرين ودقيقةٌ مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتان وعشرين مساء'), '20:22', 'الثامنة دقيقتان وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتان وثلاثين مساء'), '20:32', 'الثامنة دقيقتان وثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقةٌ وعشرين مساء'), '20:21', 'الثامنة دقيقةٌ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة واحدةٌ وعشرين مساء'), '20:21', 'الثامنة واحدةٌ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتانٌ وعشرين مساء'), '20:22', 'الثامنة اثنتانٌ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسٌ وثلاثين مساء'), '20:35', 'الثامنة خمسٌ وثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدٌ مساء'), '20:21', 'الثامنة عشرين وواحدٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدةٌ مساء'), '20:21', 'الثامنة عشرين وواحدةٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثٌ مساء'), '20:23', 'الثامنة عشرين وثلاثٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثةٌ مساء'), '20:23', 'الثامنة عشرين وثلاثةٌ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمسٌ مساء'), '20:35', 'الثامنة ثلاثين وخمسٌ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمسةٌ مساء'), '20:35', 'الثامنة ثلاثين وخمسةٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانٍ مساء'), '20:22', 'الثامنة عشرين واثنتانٍ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتان دقيقة مساء'), '20:22', 'الثامنة عشرين ودقيقتان دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانٍ دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتانٍ دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقتان مساء'), '20:22', 'الثامنة عشرين دقيقتان مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens minute noun neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتين مساء'), '20:22', 'الثامنة عشرين واثنتين مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(11) + '2', 'Teil' + '➿'.repeat(11) + '2',
  'Part' + '➰'.repeat(11) + '2', 'Teil' + '➰'.repeat(11) + '2',
  'Part' + '➿➰'.repeat(5) + '➿2', 'Part' + '➰➿'.repeat(5) + '➰2',
  'Part' + '➿'.repeat(11) + ' 2', 'Part ' + '➿'.repeat(11) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(11) + '2', 'Teil' + '➿'.repeat(11) + '2',
  'Part' + '➰'.repeat(11) + '2', 'Teil' + '➰'.repeat(11) + '2',
  'Part' + '➿➰'.repeat(5) + '➿2', 'Part' + '➰➿'.repeat(5) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(11))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R107');
const storage: any = await import('../services/storageService');
for (const dev of ['السفرة', 'النيش', 'البوفيه', 'الشوفنيرة',
  'الأباجورة', 'النجفة', 'الجزامة', 'الشيزلونج', 'البانكيت',
  'الكونسول', 'الفاترينة', 'الدريسوار', 'البارافان']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الفلتر')), true, 'quota فلتر neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['pounding-wanted', 'shattering-wanted',
  'smashing-wanted', 'quenching-wanted', 'dousing-wanted',
  'مباد مطلوب', 'مباد مطلوبة', 'مبادة مطلوبة', 'مبادة مطلوب',
  'ممحى مطلوب', 'ممحى مطلوبة', 'ممحية مطلوبة', 'ممحية مطلوب',
  'مستأصل مطلوب', 'مستأصل مطلوبة', 'مستأصلة مطلوبة', 'مستأصلة مطلوب',
  'vaporised-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['witnessed-wanted', 'witnessing-wanted',
  'notarised-wanted', 'notarising-wanted',
  'notarized-wanted', 'notarizing-wanted',
  'certified-wanted', 'certifying-wanted',
  'registered-wanted', 'registering-wanted',
  'stocktaken-wanted', 'stocktaking-wanted',
  'موقع مطلوب', 'موقع مطلوبة', 'موقعة مطلوبة', 'موقعة مطلوب',
  'موثق مطلوب', 'موثق مطلوبة', 'موثقة مطلوبة', 'موثقة مطلوب',
  'مسجل مطلوب', 'مسجل مطلوبة', 'مسجلة مطلوبة', 'مسجلة مطلوب',
  'مجرد مطلوب', 'مجرد مطلوبة', 'مجردة مطلوبة', 'مجردة مطلوب',
  'مصدق مطلوب', 'مصدق مطلوبة', 'مصدقة مطلوبة', 'مصدقة مطلوب',
  'مشهود مطلوب', 'مشهود مطلوبة', 'مشهودة مطلوبة', 'مشهودة مطلوب',
  'معتمد مطلوب', 'معتمد مطلوبة', 'معتمدة مطلوبة', 'معتمدة مطلوب',
  'مقيد مطلوب', 'مقيد مطلوبة', 'مقيدة مطلوبة', 'مقيدة مطلوب',
  'محصور مطلوب', 'محصور مطلوبة', 'محصورة مطلوبة', 'محصورة مطلوب',
  'sorted-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round107Grain20261221: ${n} checks passed`);
