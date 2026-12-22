import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R112 Grain/Zoom/sync/OTA/storage — NEW beyond R111
 * (probe: ran/اللي جرينا/Click/أقدس/unmarred/جرى الواجب/
 * كلمة سر مدينة الأونلاين/mapmaker Segment/3q bare/
 * Size of the definite build/عشرين واثنتينِ/Part➿×15/مساحة
 * البلوزة/heating+promoted-wanted pass as neighbours;
 * kin below failed):
 * (1) opened/closed/locked/shut/slammed/sealed/unsealed/
 *     fastened/unfastened/barred/pushed/pulled/dragged/
 *     lifted/carried + اللي سكرناه/غلقناه/أغلقناه/فكيناه/
 *     دفعناه/سحبناه/رفعناه/حملناه/رميناه/شلناه/حطيناه/
 *     طلعناه مع بعض dropped/kept.
 * (2) Rattle/Clatter/Clink/Clank/Ding/Dong/Clang/Clunk/
 *     Thunk/Whack/Smack/Slap/Crackle/Tinkle/Tick/Tock
 *     exercise labels.
 * (3) أكمل/أبر/أوفى/أخلص/أصدق/أزهد/أورع/أتم, مرعوب/مفزوع/
 *     مرتعب/منزعج/مستاء/غاضب/حزين/كئيب, absolutely
 *     unflawed/unscathed/unharmed/undamaged/unbroken/
 *     unhurt/uninjured levels vanished.
 * (4) فتح/سكر/غلق/أغلق/دفع/سحب/رفع/حمل/رمى/شال/حط/طلع/
 *     دخل/خرج/جاب/خد الواجب + negations.
 * (5) كلمة سر سجن/زنزانة/معتقل/ثكنة/معسكر/بناية/منزل/بيت/
 *     دار/ردهة/جادة/معدية/عبارة/مركب/قارب الأونلاين
 *     leaked Grain+Zoom (+Python).
 * (6) deskmaker/lampmaker/ironmaker/steelmaker/
 *     barrelmaker/boatmaker/shipmaker/cartmaker/wagonmaker/
 *     stairmaker/gatemaker/fencemaker/bridgemaker/
 *     tunnelmaker/towermaker Segment/Turn survived sanitize.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) streamio/videodelivery/ecamm/
 *     melonapp/imagekit/cloudinary/hippo.video/
 *     cincopa/dubb/wave.video/xsplit bare links
 *     unharvestable (youtube bare-path intentionally
 *     excluded, not loosened).
 * (9) OTA perfect/typical/given/ideal/flawless/faultless/
 *     impeccable/exemplary/model/classic/timeless build null.
 * (10) Zoom fatha-tanwin units اثنتينً/اثنتانً/واحدًا/
 *     دقيقتينً/ثلاثًا/أربعًا/خمسًا/ستًا/سبعًا/ثمانيًا/تسعًا
 *     fell back to 17:00 (اثنتينِ + عشرين دقيقة=20:20
 *     neighbours).
 * (11) mirror Part➿×16/Teil➿×16/➰×16/mixed ×16 polluted
 *     runner group + Python; '(Part-2)' terminal.
 * (12) quota تماما مساحة الجيبة/الجلباب/القبعة/العمامة/
 *     النقاب/البرقع/القفاز/الجورب/الجزمة/الصندل/الشبشب/
 *     الكوتشي.
 * (13) tombstone radiating/shimmering/glittering/
 *     glistening/dazzling/beaming/gleaming/glinting/
 *     toasting/roasting/baking/frying/grilling-wanted,
 *     حار/مضيء/منير/ساطع/باهر/وهاج مطلوب(ة) and dismissed/
 *     fired/sacked/retired/resigned/suspended/expelled/
 *     ejected/removed/replaced/substituted/exchanged/
 *     swapped/rotated/shifted-wanted, مفصول/مستقيل/متقاعد/
 *     موقوف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round112Grain20261221.test.ts */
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
for (const v of ['opened', 'closed', 'locked', 'shut', 'slammed',
  'sealed', 'unsealed', 'fastened', 'unfastened', 'barred',
  'pushed', 'pulled', 'dragged', 'lifted', 'carried', 'ran']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي سكرناه مع بعض النهاردة',
  'اللي غلقناه مع بعض النهاردة',
  'اللي أغلقناه مع بعض النهاردة',
  'اللي فكيناه مع بعض النهاردة',
  'اللي دفعناه مع بعض النهاردة',
  'اللي سحبناه مع بعض النهاردة',
  'اللي رفعناه مع بعض النهاردة',
  'اللي حملناه مع بعض النهاردة',
  'اللي رميناه مع بعض النهاردة',
  'اللي شلناه مع بعض النهاردة',
  'اللي حطيناه مع بعض النهاردة',
  'اللي طلعناه مع بعض النهاردة',
  'اللي سكرناه النهاردة في الحصة',
  'اللي دفعناه النهاردة في الحصة',
  'اللي رفعناه النهاردة في الحصة',
  'اللي جرينا مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Rattle exercises for home: اكتب الكلمات',
  'Rattle exercise for home: راجع الدرس',
  'Exercise for rattle at home: حل التمرين',
  'Home rattle exercise: ذاكر الكلمات',
  'Rattle homework for home: اكتب الجمل',
  'Rattled exercise for home: راجع الكلمات',
  'Rattle task for home: اكتب الحروف',
  'Rattle assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R112');
for (const l of ['Clatter exercise for home: ذاكر الدرس',
  'Clink exercise for home: ذاكر الدرس',
  'Clank exercise for home: ذاكر الدرس',
  'Ding exercise for home: ذاكر الدرس',
  'Dong exercise for home: ذاكر الدرس',
  'Clang exercise for home: ذاكر الدرس',
  'Clunk exercise for home: ذاكر الدرس',
  'Thunk exercise for home: ذاكر الدرس',
  'Whack exercise for home: ذاكر الدرس',
  'Smack exercise for home: ذاكر الدرس',
  'Slap exercise for home: ذاكر الدرس',
  'Crackle exercise for home: ذاكر الدرس',
  'Tinkle exercise for home: ذاكر الدرس',
  'Tick exercise for home: ذاكر الدرس',
  'Tock exercise for home: ذاكر الدرس',
  'Click exercise for home: ذاكر الدرس',
  'Jingle exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أكمل', 'ممتاز'],
  ['أكمل تماما', 'ممتاز'],
  ['أكمل تماماً', 'ممتاز'],
  ['أبر', 'ممتاز'],
  ['أوفى', 'ممتاز'],
  ['أخلص', 'ممتاز'],
  ['أصدق', 'ممتاز'],
  ['أزهد', 'ممتاز'],
  ['أورع', 'ممتاز'],
  ['أتم', 'ممتاز'],
  ['مرعوب', 'يحتاج دعم'],
  ['مرعوبة', 'يحتاج دعم'],
  ['مفزوع', 'يحتاج دعم'],
  ['مفزوعة', 'يحتاج دعم'],
  ['مرتعب', 'يحتاج دعم'],
  ['مرتعبة', 'يحتاج دعم'],
  ['منزعج', 'يحتاج دعم'],
  ['منزعجة', 'يحتاج دعم'],
  ['مستاء', 'يحتاج دعم'],
  ['مستاءة', 'يحتاج دعم'],
  ['غاضب', 'يحتاج دعم'],
  ['غاضبة', 'يحتاج دعم'],
  ['حزين', 'يحتاج دعم'],
  ['كئيب', 'يحتاج دعم'],
  ['absolutely unflawed', 'ممتاز'],
  ['absolutely unscathed', 'ممتاز'],
  ['absolutely unharmed', 'ممتاز'],
  ['absolutely undamaged', 'ممتاز'],
  ['absolutely unbroken', 'ممتاز'],
  ['absolutely unhurt', 'ممتاز'],
  ['absolutely uninjured', 'ممتاز'],
  ['absolutely unmarred', 'ممتاز'],
  ['أقدس', 'ممتاز'],
  ['تائه', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['فتح الواجب', 'سكر الواجب', 'غلق الواجب', 'أغلق الواجب',
  'دفع الواجب', 'سحب الواجب', 'رفع الواجب', 'حمل الواجب',
  'رمى الواجب', 'شال الواجب', 'حط الواجب', 'طلع الواجب',
  'دخل الواجب', 'خرج الواجب', 'جاب الواجب', 'خد الواجب',
  'جرى الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما فتحش واجبه', 'لسه ما فتحتش الواجب', 'ما سكرش واجبه',
  'لسه ما سكرتش الواجب', 'ما غلقش واجبه', 'لسه ما غلقتش الواجب',
  'ما دفعش واجبه', 'لسه ما دفعتش الواجب', 'ما سحبش واجبه',
  'لسه ما سحبتش الواجب', 'ما رفعش واجبه', 'لسه ما رفعتش الواجب',
  'ما حملش واجبه', 'لسه ما حملتش الواجب', 'ما رماش واجبه',
  'لسه ما رميتش الواجب', 'ما شالش واجبه', 'ما حطش واجبه',
  'ما جراش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['سجن', 'زنزانة', 'معتقل', 'ثكنة', 'معسكر', 'بناية',
  'منزل', 'بيت', 'دار', 'ردهة', 'جادة', 'معدية',
  'عبارة', 'مركب', 'قارب'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مدينة الأونلاين', 'كلمة سر درج الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر سجن الأونلاين')
  && pySrc.includes('كلمة سر مدينة الأونلاين'),
  'py sanitize pin R112');
const stems = ['deskmaker', 'lampmaker', 'ironmaker', 'steelmaker',
  'barrelmaker', 'boatmaker', 'shipmaker', 'cartmaker',
  'wagonmaker', 'stairmaker', 'gatemaker', 'fencemaker',
  'bridgemaker', 'tunnelmaker', 'towermaker', 'mapmaker'];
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
for (const tpl of [...venues.map(v => `كلمة سر ${v} الأونلاين: `),
  'كلمة سر السجن أونلاين: ',
  'كلمة سر مدينة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://streamio.com/abc',
  'https://videodelivery.net/abc',
  'https://ecamm.com/abc',
  'https://melonapp.com/abc',
  'https://imagekit.io/abc',
  'https://cloudinary.com/abc',
  'https://hippo.video/abc',
  'https://cincopa.com/abc',
  'https://dubb.com/abc',
  'https://wave.video/abc',
  'https://xsplit.com/abc',
  'https://ooyala.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://streamio.com/', 'https://xsplit.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['perfect', 'typical', 'given', 'ideal',
  'flawless', 'faultless', 'impeccable', 'exemplary', 'model', 'classic',
  'timeless']) {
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
for (const adj of ['definite', 'greatest']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينً مساء'), '20:22', 'الثامنة عشرين واثنتينً مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتينً مساء'), '20:32', 'الثامنة ثلاثين واثنتينً مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنتينً مساء'), '20:42', 'الثامنة أربعين واثنتينً مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين واثنتينً مساء'), '20:52', 'الثامنة خمسين واثنتينً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانً مساء'), '20:22', 'الثامنة عشرين واثنتانً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدًا مساء'), '20:21', 'الثامنة عشرين وواحدًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينً مساء'), '20:22', 'الثامنة عشرين ودقيقتينً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثًا مساء'), '20:23', 'الثامنة عشرين وثلاثًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعًا مساء'), '20:24', 'الثامنة عشرين وأربعًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وخمسًا مساء'), '20:25', 'الثامنة عشرين وخمسًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وستًا مساء'), '20:26', 'الثامنة عشرين وستًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وسبعًا مساء'), '20:27', 'الثامنة عشرين وسبعًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثمانيًا مساء'), '20:28', 'الثامنة عشرين وثمانيًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وتسعًا مساء'), '20:29', 'الثامنة عشرين وتسعًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينِ مساء'), '20:22', 'الثامنة عشرين واثنتينِ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(16) + '2', 'Teil' + '➿'.repeat(16) + '2',
  'Part' + '➰'.repeat(16) + '2', 'Teil' + '➰'.repeat(16) + '2',
  'Part' + '➿➰'.repeat(8) + '2', 'Part' + '➰➿'.repeat(8) + '2',
  'Part' + '➿'.repeat(16) + ' 2', 'Part ' + '➿'.repeat(16) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(16) + '2', 'Teil' + '➿'.repeat(16) + '2',
  'Part' + '➰'.repeat(16) + '2', 'Teil' + '➰'.repeat(16) + '2',
  'Part' + '➿➰'.repeat(8) + '2', 'Part' + '➰➿'.repeat(8) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(16))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R112');
const storage: any = await import('../services/storageService');
for (const dev of ['الجيبة', 'الجلباب', 'القبعة', 'العمامة',
  'النقاب', 'البرقع', 'القفاز', 'الجورب', 'الجزمة',
  'الصندل', 'الشبشب', 'الكوتشي']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة البلوزة')), true, 'quota بلوزة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['radiating-wanted', 'shimmering-wanted',
  'glittering-wanted', 'glistening-wanted', 'dazzling-wanted',
  'beaming-wanted', 'gleaming-wanted', 'glinting-wanted',
  'toasting-wanted', 'roasting-wanted', 'baking-wanted',
  'frying-wanted', 'grilling-wanted',
  'حار مطلوب', 'حار مطلوبة', 'حارة مطلوبة', 'حارة مطلوب',
  'مضيء مطلوب', 'مضيء مطلوبة', 'مضيئة مطلوبة', 'مضيئة مطلوب',
  'منير مطلوب', 'منير مطلوبة', 'منيرة مطلوبة', 'منيرة مطلوب',
  'ساطع مطلوب', 'ساطع مطلوبة', 'ساطعة مطلوبة', 'ساطعة مطلوب',
  'باهر مطلوب', 'باهر مطلوبة', 'باهرة مطلوبة', 'باهرة مطلوب',
  'وهاج مطلوب', 'وهاج مطلوبة', 'وهاجة مطلوبة', 'وهاجة مطلوب',
  'heating-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['dismissed-wanted', 'fired-wanted',
  'sacked-wanted', 'retired-wanted', 'resigned-wanted',
  'suspended-wanted', 'expelled-wanted', 'ejected-wanted',
  'removed-wanted', 'replaced-wanted', 'substituted-wanted',
  'exchanged-wanted', 'swapped-wanted', 'rotated-wanted',
  'shifted-wanted',
  'مفصول مطلوب', 'مفصول مطلوبة', 'مفصولة مطلوبة', 'مفصولة مطلوب',
  'مستقيل مطلوب', 'مستقيل مطلوبة', 'مستقيلة مطلوبة', 'مستقيلة مطلوب',
  'متقاعد مطلوب', 'متقاعد مطلوبة', 'متقاعدة مطلوبة', 'متقاعدة مطلوب',
  'موقوف مطلوب', 'موقوف مطلوبة', 'موقوفة مطلوبة', 'موقوفة مطلوب',
  'مطرود مطلوب', 'مطرود مطلوبة', 'مطرودة مطلوبة', 'مطرودة مطلوب',
  'مستبدل مطلوب', 'مستبدل مطلوبة', 'مستبدلة مطلوبة', 'مستبدلة مطلوب',
  'مبدل مطلوب', 'مبدل مطلوبة', 'مبدلة مطلوبة', 'مبدلة مطلوب',
  'محول مطلوب', 'محول مطلوبة', 'محولة مطلوبة', 'محولة مطلوب',
  'مرحل مطلوب', 'مرحل مطلوبة', 'مرحلة مطلوبة', 'مرحلة مطلوب',
  'promoted-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round112Grain20261221: ${n} checks passed`);
