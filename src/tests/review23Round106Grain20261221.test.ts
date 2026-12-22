import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R106 Grain/Zoom/sync/OTA/storage — NEW beyond R105
 * (probe: What we swept together today, اللي كنسناه مع
 * بعض النهاردة, burping/grunting exercise home, أزهى,
 * absolutely scintillant/luminous, كنس/صب واجبه, كلمة سر
 * مرفأ/قلعة الأونلاين, fuller/watchmaker Segment/Turn,
 * smotrim/streamable bare, Size of the concluding/current
 * software build, الثامنة عشرين واثنتين/اثنتين وعشرين مساء,
 * Part➿➿➿➿➿➿➿➿➿2, امتلأت تماما مساحة الفلتر,
 * vaporised/sorted-wanted pass as neighbours; kin below
 * failed):
 * (1) title counted/weighed/shook/sifted/kneaded/rolled/
 *     diced/grated/drained/minced/whisked/beaten/melted/
 *     steamed/spread/sprinkled together/in class + اللي
 *     عددناه/وزناه/صبيناه/خلطناه/قلبناه/سكبناه/عايرناه/
 *     عجناه/فردناه/بشرناه/قشرناه/صفيناه/طحناه/هرسناه/
 *     عصرناه مع بعض + عددناه/وزناه/صبيناه/خلطناه النهاردة
 *     في الحصة dropped/kept (measured/poured/قسناه pass).
 * (2) homework Whimpering exercise for home variants labels
 *     kept; Choking/Gagging/Retching/Vomiting/Spitting/
 *     Drooling exercise labels kept (Grunting neighbour).
 * (3) أوضح (+تماما), أجلى, أبين, أظهر, أفصح, أبلغ, أحسن,
 *     أفضل, أجمل, أروع, أبدع, أمهر, أبرع, أذكى, أفطن, أنبه,
 *     متساهل/متساهلة, متخاذل/متخاذلة, متهرب/متهربة,
 *     متواكل/متواكلة, absolutely glistering/flawless/
 *     impeccable/faultless/spotless/pristine/immaculate
 *     levels vanished (أزهى neighbour).
 * (4) عد/قاس/وزن/خلط/قلب/سكب/قطع/بشر/قشر/صفى/طحن/هرس/
 *     عصر/رش/حلب/كبس/ملح الواجب kin unmarked (done);
 *     ما عدش/لسه ما قاستش/ما وزنش/ما خلطش/لسه ما قلبتش/
 *     ما سكبش/لسه ما عجنتش/ما فردش/لسه ما قطعتش/ما بشرش/
 *     لسه ما قشرتش/لسه ما صفتش/لسه ما طحنتش kin unmarked
 *     (not done).
 * (5) كلمة سر سور/حي/خان/وكالة/سراي/كلية/عنبر/هنجر/جرن/
 *     زريبة/عشة/دهليز/رواق/باحة/حوش/درب/طريق الأونلاين
 *     (+ال/أونلاين kin): leaked Grain+Zoom (+Python).
 * (6) candlemaker/clockmaker/hatmaker/glovemaker/netmaker/
 *     sailmaker/tentmaker/trunkmaker/chairmaker/toymaker/
 *     dollmaker/wigmaker/staymaker/corsetmaker/bootmaker/
 *     boatbuilder/swordsmith/furrier Segment/Turn survived
 *     sync/backup privacy sanitize, counts kept (fuller
 *     neighbour).
 * (7) كلمة سر سور/حي/خان/وكالة/سراي/كلية/عنبر/هنجر/جرن/
 *     زريبة الأونلاين kin: (Grain+Zoom) label glued; مرفأ
 *     neighbour passes.
 * (8) ok/rutube/archive/bilibili/nicovideo/niconico/fc2/
 *     pandatv/afreecatv/sooplive/chzzk/kwai/likee/triller/
 *     coub/9gag/tenor bare recording links unharvestable;
 *     smotrim neighbour passes, homepages skipped. Drive
 *     material.
 * (9) OTA main/major/key/central/primary/original/actual/
 *     present software/program/application build/installer/
 *     bundle/archive/distribution/version/release/package
 *     + supreme/paramount/utmost/prime/premier/preeminent/
 *     dominant/predominant/overriding/overarching/cardinal
 *     software build null (concluding neighbour).
 * (10) Zoom tens + اثنتا/دقيقتين/دقيقة/اثنتي/اثني units
 *     (عشرين واثنتا, ثلاثين ودقيقتين, أربعين ودقيقة),
 *     unit-first دقيقتين/دقيقة وعشرين, kasra-tanwin units
 *     عشرين وواحدٍ/وثلاثٍ/وثلاثةٍ, ثلاثين وخمسٍ, tail
 *     عشرين واثنتين دقيقتين/واثنتي دقيقة/واثنتا دقيقة and
 *     و-less عشرين اثنتا/دقيقتين fell back to 17:00
 *     or 20:20 (عشرين واثنتين neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿➿➿➿➿➿2'/'Teil➿➿➿➿➿➿➿➿➿➿2'
 *     (deca glyph kin of R105 ➿➿➿➿➿➿➿➿➿) + Part➰➰➰➰➰➰➰➰➰➰2/
 *     Teil➰➰➰➰➰➰➰➰➰➰2 + mixed Part➿➰➿➰➿➰➿➰➿➰2/
 *     Part➰➿➰➿➰➿➰➿➰➿2 suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الباب/الشباك/الحيطة/
 *     الأرضية/السقف/البلكونة/المدخل/الصالة/الأوضة/المطبخ/
 *     الحمام/المنور/الطرقة/الأسانسير permutations
 *     unrecognised (الفلتر neighbour).
 * (13) tombstone quenched/doused/smothered/suffocated/
 *     strangled/hanged/executed/slaughtered-wanted, منحل/
 *     مهشم/مضغوط/مكبوس/مصهر مطلوب(ة) and stamping/counted/
 *     counting/weighed/measured/inspected/checked/verified/
 *     audited/reviewed/approved/dated/numbered/coded/
 *     barcoded-wanted, مرفف/مصندق/معدود/موزون/مقاس/مفحوص
 *     مطلوب(ة) status sync tombstones resurrected
 *     (vaporised/sorted neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round106Grain20261221.test.ts */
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
for (const v of ['counted', 'weighed', 'shook', 'sifted',
  'kneaded', 'rolled', 'diced', 'grated', 'drained', 'minced',
  'whisked', 'beaten', 'melted', 'steamed', 'spread',
  'sprinkled', 'swept', 'measured']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي عددناه مع بعض النهاردة',
  'اللي وزناه مع بعض النهاردة',
  'اللي صبيناه مع بعض النهاردة',
  'اللي خلطناه مع بعض النهاردة',
  'اللي قلبناه مع بعض النهاردة',
  'اللي سكبناه مع بعض النهاردة',
  'اللي عايرناه مع بعض النهاردة',
  'اللي عجناه مع بعض النهاردة',
  'اللي فردناه مع بعض النهاردة',
  'اللي بشرناه مع بعض النهاردة',
  'اللي قشرناه مع بعض النهاردة',
  'اللي صفيناه مع بعض النهاردة',
  'اللي طحناه مع بعض النهاردة',
  'اللي هرسناه مع بعض النهاردة',
  'اللي عصرناه مع بعض النهاردة',
  'اللي عددناه النهاردة في الحصة',
  'اللي وزناه النهاردة في الحصة',
  'اللي صبيناه النهاردة في الحصة',
  'اللي خلطناه النهاردة في الحصة',
  'اللي كنسناه مع بعض النهاردة',
  'اللي قسناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Whimpering exercises for home: اكتب الكلمات',
  'Whimpering exercise for home: راجع الدرس',
  'Exercise for whimpering at home: حل التمرين',
  'Home whimpering exercise: ذاكر الكلمات',
  'Whimpering homework for home: اكتب الجمل',
  'Whimpered exercise for home: راجع الكلمات',
  'Whimpering task for home: اكتب الحروف',
  'Whimpering assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R106');
for (const l of ['Choking exercise for home: ذاكر الدرس',
  'Gagging exercise for home: ذاكر الدرس',
  'Retching exercise for home: ذاكر الدرس',
  'Vomiting exercise for home: ذاكر الدرس',
  'Spitting exercise for home: ذاكر الدرس',
  'Drooling exercise for home: ذاكر الدرس',
  'Grunting exercise for home: ذاكر الدرس',
  'Burping exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أوضح', 'ممتاز'],
  ['أوضح تماما', 'ممتاز'],
  ['أوضح تماماً', 'ممتاز'],
  ['أجلى', 'ممتاز'],
  ['أبين', 'ممتاز'],
  ['أظهر', 'ممتاز'],
  ['أفصح', 'ممتاز'],
  ['أبلغ', 'ممتاز'],
  ['أحسن', 'ممتاز'],
  ['أفضل', 'ممتاز'],
  ['أجمل', 'ممتاز'],
  ['أروع', 'ممتاز'],
  ['أبدع', 'ممتاز'],
  ['أمهر', 'ممتاز'],
  ['أبرع', 'ممتاز'],
  ['أذكى', 'ممتاز'],
  ['أفطن', 'ممتاز'],
  ['أنبه', 'ممتاز'],
  ['متساهل', 'يحتاج دعم'],
  ['متساهلة', 'يحتاج دعم'],
  ['متخاذل', 'يحتاج دعم'],
  ['متخاذلة', 'يحتاج دعم'],
  ['متهرب', 'يحتاج دعم'],
  ['متهربة', 'يحتاج دعم'],
  ['متواكل', 'يحتاج دعم'],
  ['متواكلة', 'يحتاج دعم'],
  ['absolutely glistering', 'ممتاز'],
  ['absolutely flawless', 'ممتاز'],
  ['absolutely impeccable', 'ممتاز'],
  ['absolutely faultless', 'ممتاز'],
  ['absolutely spotless', 'ممتاز'],
  ['absolutely pristine', 'ممتاز'],
  ['absolutely immaculate', 'ممتاز'],
  ['absolutely scintillant', 'ممتاز'],
  ['أزهى', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['عد الواجب', 'قاس الواجب', 'وزن الواجب', 'خلط الواجب',
  'قلب الواجب', 'سكب الواجب', 'قطع الواجب', 'بشر الواجب',
  'قشر الواجب', 'صفى الواجب', 'طحن الواجب', 'هرس الواجب',
  'عصر الواجب', 'رش الواجب', 'حلب الواجب', 'كبس الواجب',
  'ملح الواجب', 'كنس الواجب', 'صب الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عدش واجبه', 'لسه ما قاستش الواجب', 'ما وزنش واجبه',
  'ما خلطش واجبه', 'لسه ما قلبتش الواجب', 'ما سكبش واجبه',
  'لسه ما عجنتش الواجب', 'ما فردش واجبه', 'لسه ما قطعتش الواجب',
  'ما بشرش واجبه', 'لسه ما قشرتش الواجب', 'لسه ما صفتش الواجب',
  'لسه ما طحنتش الواجب', 'ما كنسش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['سور', 'حي', 'خان', 'وكالة', 'سراي', 'كلية',
  'عنبر', 'هنجر', 'جرن', 'زريبة', 'عشة', 'دهليز', 'رواق',
  'باحة', 'حوش', 'درب', 'طريق']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مرفأ الأونلاين', 'كلمة سر قلعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر سور الأونلاين')
  && pySrc.includes('كلمة سر مرفأ الأونلاين'),
  'py sanitize pin R106');
const stems = ['candlemaker', 'clockmaker', 'hatmaker', 'glovemaker',
  'netmaker', 'sailmaker', 'tentmaker', 'trunkmaker',
  'chairmaker', 'toymaker', 'dollmaker', 'wigmaker',
  'staymaker', 'corsetmaker', 'bootmaker', 'boatbuilder',
  'swordsmith', 'furrier', 'fuller'];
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
for (const tpl of ['كلمة سر سور الأونلاين: ',
  'كلمة سر السور أونلاين: ',
  'كلمة سر حي الأونلاين: ',
  'كلمة سر خان الأونلاين: ',
  'كلمة سر وكالة الأونلاين: ',
  'كلمة سر سراي الأونلاين: ',
  'كلمة سر كلية الأونلاين: ',
  'كلمة سر عنبر الأونلاين: ',
  'كلمة سر هنجر الأونلاين: ',
  'كلمة سر جرن الأونلاين: ',
  'كلمة سر زريبة الأونلاين: ',
  'كلمة سر مرفأ الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://ok.ru/abc',
  'https://rutube.ru/abc',
  'https://archive.org/abc',
  'https://bilibili.com/abc',
  'https://nicovideo.jp/abc',
  'https://niconico.jp/abc',
  'https://fc2.com/abc',
  'https://pandatv.com/abc',
  'https://afreecatv.com/abc',
  'https://sooplive.com/abc',
  'https://chzzk.com/abc',
  'https://kwai.com/abc',
  'https://likee.video/abc',
  'https://triller.co/abc',
  'https://coub.com/abc',
  'https://9gag.com/abc',
  'https://tenor.com/abc',
  'https://smotrim.ru/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://ok.ru/', 'https://archive.org/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['main', 'major', 'key', 'central',
  'primary', 'original', 'actual', 'present']) {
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
for (const adj of ['supreme', 'paramount', 'utmost', 'prime',
  'premier', 'preeminent', 'dominant', 'predominant',
  'overriding', 'overarching', 'cardinal', 'concluding',
  'current']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتا مساء'), '20:22', 'الثامنة عشرين واثنتا مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتا مساء'), '20:32', 'الثامنة ثلاثين واثنتا مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنتا مساء'), '20:42', 'الثامنة أربعين واثنتا مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين واثنتا مساء'), '20:52', 'الثامنة خمسين واثنتا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتين مساء'), '20:22', 'الثامنة عشرين ودقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين ودقيقتين مساء'), '20:32', 'الثامنة ثلاثين ودقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقتين مساء'), '20:42', 'الثامنة أربعين ودقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين ودقيقتين مساء'), '20:52', 'الثامنة خمسين ودقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقة مساء'), '20:21', 'الثامنة عشرين ودقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين ودقيقة مساء'), '20:31', 'الثامنة ثلاثين ودقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقة مساء'), '20:41', 'الثامنة أربعين ودقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين ودقيقة مساء'), '20:51', 'الثامنة خمسين ودقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتي مساء'), '20:22', 'الثامنة عشرين واثنتي مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتي مساء'), '20:32', 'الثامنة ثلاثين واثنتي مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثني مساء'), '20:22', 'الثامنة عشرين واثني مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثني مساء'), '20:32', 'الثامنة ثلاثين واثني مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتين وعشرين مساء'), '20:22', 'الثامنة دقيقتين وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتين وثلاثين مساء'), '20:32', 'الثامنة دقيقتين وثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقة وعشرين مساء'), '20:21', 'الثامنة دقيقة وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقة وثلاثين مساء'), '20:31', 'الثامنة دقيقة وثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدٍ مساء'), '20:21', 'الثامنة عشرين وواحدٍ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثٍ مساء'), '20:23', 'الثامنة عشرين وثلاثٍ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثةٍ مساء'), '20:23', 'الثامنة عشرين وثلاثةٍ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمسٍ مساء'), '20:35', 'الثامنة ثلاثين وخمسٍ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتين دقيقتين مساء'), '20:22', 'الثامنة عشرين واثنتين دقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين اثنتا مساء'), '20:22', 'الثامنة عشرين اثنتا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقتين مساء'), '20:22', 'الثامنة عشرين دقيقتين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens minute noun neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتي دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتي دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتا دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتا دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتين مساء'), '20:22', 'الثامنة عشرين واثنتين مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وثلاث مساء'), '20:33', 'الثامنة ثلاثين وثلاث مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(10) + '2', 'Teil' + '➿'.repeat(10) + '2',
  'Part' + '➰'.repeat(10) + '2', 'Teil' + '➰'.repeat(10) + '2',
  'Part' + '➿➰'.repeat(5) + '2', 'Part' + '➰➿'.repeat(5) + '2',
  'Part' + '➿'.repeat(10) + ' 2', 'Part ' + '➿'.repeat(10) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(10) + '2', 'Teil' + '➿'.repeat(10) + '2',
  'Part' + '➰'.repeat(10) + '2', 'Teil' + '➰'.repeat(10) + '2',
  'Part' + '➿➰'.repeat(5) + '2', 'Part' + '➰➿'.repeat(5) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(10))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R106');
const storage: any = await import('../services/storageService');
for (const dev of ['الباب', 'الشباك', 'الحيطة', 'الأرضية',
  'السقف', 'البلكونة', 'المدخل', 'الصالة', 'الأوضة', 'المطبخ',
  'الحمام', 'المنور', 'الطرقة', 'الأسانسير']) {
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
for (const s of ['quenched-wanted', 'doused-wanted',
  'smothered-wanted', 'suffocated-wanted', 'strangled-wanted',
  'hanged-wanted', 'executed-wanted', 'slaughtered-wanted',
  'butchered-wanted', 'massacred-wanted', 'ravaged-wanted',
  'devastated-wanted', 'milled-wanted', 'slashed-wanted',
  'mashed-wanted', 'squashed-wanted',
  'منحل مطلوب', 'منحل مطلوبة', 'منحلة مطلوبة', 'منحلة مطلوب',
  'مهشم مطلوب', 'مهشم مطلوبة', 'مهشمة مطلوبة', 'مهشمة مطلوب',
  'مضغوط مطلوب', 'مضغوط مطلوبة', 'مضغوطة مطلوبة', 'مضغوطة مطلوب',
  'مكبوس مطلوب', 'مكبوس مطلوبة', 'مكبوسة مطلوبة', 'مكبوسة مطلوب',
  'مصهر مطلوب', 'مصهر مطلوبة', 'مصهرة مطلوبة', 'مصهرة مطلوب',
  'vaporised-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['stamping-wanted', 'counted-wanted',
  'counting-wanted', 'weighed-wanted', 'weighing-wanted',
  'measured-wanted', 'measuring-wanted', 'inspected-wanted',
  'inspecting-wanted', 'checked-wanted', 'checking-wanted',
  'verified-wanted', 'verifying-wanted', 'audited-wanted',
  'auditing-wanted', 'reviewed-wanted', 'reviewing-wanted',
  'approved-wanted', 'approving-wanted', 'dated-wanted',
  'dating-wanted', 'numbered-wanted', 'numbering-wanted',
  'coded-wanted', 'coding-wanted', 'barcoded-wanted',
  'barcoding-wanted',
  'مرفف مطلوب', 'مرفف مطلوبة', 'مرففة مطلوبة', 'مرففة مطلوب',
  'مصندق مطلوب', 'مصندق مطلوبة', 'مصندقة مطلوبة', 'مصندقة مطلوب',
  'معدود مطلوب', 'معدود مطلوبة', 'معدودة مطلوبة', 'معدودة مطلوب',
  'موزون مطلوب', 'موزون مطلوبة', 'موزونة مطلوبة', 'موزونة مطلوب',
  'مقاس مطلوب', 'مقاس مطلوبة', 'مقاسة مطلوبة', 'مقاسة مطلوب',
  'مفحوص مطلوب', 'مفحوص مطلوبة', 'مفحوصة مطلوبة', 'مفحوصة مطلوب',
  'sorted-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round106Grain20261221: ${n} checks passed`);
