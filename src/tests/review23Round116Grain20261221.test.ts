import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R116 Grain/Zoom/sync/OTA/storage — NEW beyond R115
 * (probe: beckoned/اللي رفسناه/Creak/أحن/عصبي/
 * absolutely unsmirched/رفس الواجب/كلمة سر خانقاه
 * الأونلاين/halberdier Segment/cloudfront bare/
 * latter build/عشرين واثنتينِ/Part➿×19/مساحة النضارة/
 * sparkling+hired-wanted pass as neighbours; kin below
 * failed, 166 probe fails):
 * (1) sneezed/coughed/yawned/sighed/sniffled/wheezed/
 *     panted/gasped/moaned/groaned/whimpered + اللي
 *     لطشناه/ضربناه/شتمناه/زعقناه/ناديناه/سألناه/
 *     جاوبناه/كلمناه مع بعض.
 * (2) Swish/Patter/Squelch/Squish/Plink/Plonk/Dink/
 *     Tink/Chink/Chirr labels.
 * (3) أجف/أرطب/أيبس/أبرد/أسخن/أدفأ/أحر/أظلم/أبرك/
 *     أبخل/أحرص/أطمع, تعيس/شقي/منكسر/مهزوم/مقهور/
 *     مغلوب/محزون/مكلوم, absolutely unruffled/
 *     unflustered/unperturbed/undisturbed/unalarmed/
 *     unworried/untroubled/unconcerned levels vanished.
 * (4) لطش/ضرب/شتم/زعق/نادى/سأل/جاوب/كلم الواجب
 *     + negations.
 * (5) كلمة سر سبيل/وقف/رباط/خلوة/صحن/شونة/اصطبل/
 *     مرابط الأونلاين leaked Grain+Zoom (+Python).
 * (6) varlet/henchman/retainer/liegeman/vassal/reeve/
 *     bailiff/steward/chamberlain/castellan/constable/
 *     stableman Segment/Turn survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) akamaized/akamaiedge/edgekey/akamaitech/azurefd/
 *     trafficmanager/footprints/panthercdn/highwinds/
 *     internap bare links unharvestable (youtube/social
 *     bare-path and cloudflarestream/mediadelivery/
 *     invideo intentionally excluded, not loosened).
 * (9) OTA quoted/printed/written/typed/entered/
 *     recorded/logged/filed/archived/stored/saved/
 *     provided/supplied/sent/received build null.
 * (10) Zoom damma units واحدُ/اثنتينُ/ثلاثُ/أربعُ/
 *     خمسُ/ستُ/سبعُ/ثمانيُ/تسعُ/عشرُ fell back to
 *     17:00 (اثنتينِ + عشرين دقيقة=20:20 neighbours).
 * (11) mirror Part➿×20/Teil➿×20/➰×20/mixed ×20
 *     polluted runner group + Python; '(Part-2)'
 *     terminal, standardized only.
 * (12) quota تماما مساحة الكرافتة/البروش/الدبوس/
 *     التوكة/الطوق/الخلخال/الحجل/الزنار/الإيشارب.
 * (13) tombstone iridescent/opalescent/pearlescent/
 *     glimmering/nacreous/opaline/prismatic/fulgurant-
 *     wanted, بهي/سني/وضاح/أغر/مزهر مطلوب(ة) and
 *     drafted/conscripted/volunteered/ordained/
 *     installed/inducted/sworn/deputised-wanted, مجند/
 *     متطوع/موفد/مبعوث/مخول/مسؤول مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round116Grain20261221.test.ts */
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
for (const v of ['sneezed', 'coughed', 'yawned', 'sighed', 'sniffled',
  'wheezed', 'panted', 'gasped', 'moaned', 'groaned',
  'whimpered', 'beckoned', 'chuckled']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي لطشناه مع بعض النهاردة',
  'اللي ضربناه مع بعض النهاردة',
  'اللي شتمناه مع بعض النهاردة',
  'اللي زعقناه مع بعض النهاردة',
  'اللي ناديناه مع بعض النهاردة',
  'اللي سألناه مع بعض النهاردة',
  'اللي جاوبناه مع بعض النهاردة',
  'اللي كلمناه مع بعض النهاردة',
  'اللي لطشناه النهاردة في الحصة',
  'اللي ضربناه النهاردة في الحصة',
  'اللي شتمناه النهاردة في الحصة',
  'اللي رفسناه مع بعض النهاردة',
  'اللي زقيناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Swish exercises for home: اكتب الكلمات',
  'Swish exercise for home: راجع الدرس',
  'Exercise for swish at home: حل التمرين',
  'Home swish exercise: ذاكر الكلمات',
  'Swish homework for home: اكتب الجمل',
  'Swished exercise for home: راجع الكلمات',
  'Swish task for home: اكتب الحروف',
  'Swish assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R116');
for (const l of ['Patter exercise for home: ذاكر الدرس',
  'Squelch exercise for home: ذاكر الدرس',
  'Squish exercise for home: ذاكر الدرس',
  'Plink exercise for home: ذاكر الدرس',
  'Plonk exercise for home: ذاكر الدرس',
  'Dink exercise for home: ذاكر الدرس',
  'Tink exercise for home: ذاكر الدرس',
  'Chink exercise for home: ذاكر الدرس',
  'Chirr exercise for home: ذاكر الدرس',
  'Creak exercise for home: ذاكر الدرس',
  'Squeak exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أجف', 'ممتاز'],
  ['أجف تماما', 'ممتاز'],
  ['أجف تماماً', 'ممتاز'],
  ['أرطب', 'ممتاز'],
  ['أيبس', 'ممتاز'],
  ['أبرد', 'ممتاز'],
  ['أسخن', 'ممتاز'],
  ['أدفأ', 'ممتاز'],
  ['أحر', 'ممتاز'],
  ['أظلم', 'ممتاز'],
  ['أبرك', 'ممتاز'],
  ['أبخل', 'ممتاز'],
  ['أحرص', 'ممتاز'],
  ['أطمع', 'ممتاز'],
  ['تعيس', 'يحتاج دعم'],
  ['تعيسة', 'يحتاج دعم'],
  ['شقي', 'يحتاج دعم'],
  ['شقية', 'يحتاج دعم'],
  ['منكسر', 'يحتاج دعم'],
  ['منكسرة', 'يحتاج دعم'],
  ['مهزوم', 'يحتاج دعم'],
  ['مهزومة', 'يحتاج دعم'],
  ['مقهور', 'يحتاج دعم'],
  ['مقهورة', 'يحتاج دعم'],
  ['مغلوب', 'يحتاج دعم'],
  ['مغلوبة', 'يحتاج دعم'],
  ['محزون', 'يحتاج دعم'],
  ['محزونة', 'يحتاج دعم'],
  ['مكلوم', 'يحتاج دعم'],
  ['مكلومة', 'يحتاج دعم'],
  ['absolutely unruffled', 'ممتاز'],
  ['absolutely unflustered', 'ممتاز'],
  ['absolutely unperturbed', 'ممتاز'],
  ['absolutely undisturbed', 'ممتاز'],
  ['absolutely unalarmed', 'ممتاز'],
  ['absolutely unworried', 'ممتاز'],
  ['absolutely untroubled', 'ممتاز'],
  ['absolutely unconcerned', 'ممتاز'],
  ['absolutely unsmirched', 'ممتاز'],
  ['أحن', 'ممتاز'],
  ['عصبي', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['لطش الواجب', 'ضرب الواجب', 'شتم الواجب', 'زعق الواجب',
  'نادى الواجب', 'سأل الواجب', 'جاوب الواجب', 'كلم الواجب',
  'رفس الواجب', 'زق الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما لطشش واجبه', 'لسه ما لطشتش الواجب', 'ما ضربش واجبه',
  'لسه ما ضربتش الواجب', 'ما شتمش واجبه', 'لسه ما شتمتش الواجب',
  'ما زعقش واجبه', 'لسه ما زعقتش الواجب', 'ما ناداش واجبه',
  'لسه ما نادتش الواجب', 'ما سألش واجبه', 'لسه ما سألتش الواجب',
  'ما جاوبش واجبه', 'لسه ما جاوبتش الواجب', 'ما كلمش واجبه',
  'لسه ما كلمتش الواجب', 'ما رفسش واجبه', 'ما زقش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['سبيل', 'وقف', 'رباط', 'خلوة',
  'صحن', 'شونة', 'اصطبل', 'مرابط'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر خانقاه الأونلاين', 'كلمة سر مقام الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر سبيل الأونلاين')
  && pySrc.includes('كلمة سر خانقاه الأونلاين'),
  'py sanitize pin R116');
const stems = ['varlet', 'henchman', 'retainer', 'liegeman',
  'vassal', 'reeve', 'bailiff', 'steward',
  'chamberlain', 'castellan', 'constable', 'stableman',
  'halberdier', 'armorer'];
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
  'كلمة سر السبيل أونلاين: ',
  'كلمة سر خانقاه الأونلاين: ',
  'كلمة سر مقام الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://akamaized.net/abc',
  'https://akamaiedge.net/abc',
  'https://edgekey.net/abc',
  'https://akamaitech.net/abc',
  'https://azurefd.net/abc',
  'https://trafficmanager.net/abc',
  'https://footprints.net/abc',
  'https://panthercdn.com/abc',
  'https://highwinds.com/abc',
  'https://internap.com/abc',
  'https://cloudfront.net/abc',
  'https://cdn77.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://akamaized.net/', 'https://internap.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://facebook.com/abc'),
  undefined, 'link facebook bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://instagram.com/abc'),
  undefined, 'link instagram bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://tiktok.com/abc'),
  undefined, 'link tiktok bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://cloudflarestream.com/abc'),
  undefined, 'link cloudflarestream bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://mediadelivery.net/abc'),
  undefined, 'link mediadelivery bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://invideo.io/abc'),
  undefined, 'link invideo bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['quoted', 'printed', 'written', 'typed', 'entered',
  'recorded', 'logged', 'filed', 'archived', 'stored',
  'saved', 'provided', 'supplied', 'sent', 'received']) {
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
for (const adj of ['latter', 'former']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const D = '\u064f'; // damma
eq(zstd.normalize24HourTime(`الثامنة عشرين وأربع${D} مساء`), '20:24', 'الثامنة عشرين وأربعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة ثلاثين وأربع${D} مساء`), '20:34', 'الثامنة ثلاثين وأربعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة أربعين وأربع${D} مساء`), '20:44', 'الثامنة أربعين وأربعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة خمسين وأربع${D} مساء`), '20:54', 'الثامنة خمسين وأربعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وواحد${D} مساء`), '20:21', 'الثامنة عشرين وواحدُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين واثنتين${D} مساء`), '20:22', 'الثامنة عشرين واثنتينُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثلاث${D} مساء`), '20:23', 'الثامنة عشرين وثلاثُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وخمس${D} مساء`), '20:25', 'الثامنة عشرين وخمسُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وست${D} مساء`), '20:26', 'الثامنة عشرين وستُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وسبع${D} مساء`), '20:27', 'الثامنة عشرين وسبعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثماني${D} مساء`), '20:28', 'الثامنة عشرين وثمانيُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وتسع${D} مساء`), '20:29', 'الثامنة عشرين وتسعُ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وعشر${D} مساء`), '20:30', 'الثامنة عشرين وعشرُ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينِ مساء'), '20:22', 'الثامنة عشرين واثنتينِ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينَ مساء'), '20:22', 'الثامنة عشرين واثنتينَ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(20) + '2', 'Teil' + '➿'.repeat(20) + '2',
  'Part' + '➰'.repeat(20) + '2', 'Teil' + '➰'.repeat(20) + '2',
  'Part' + '➿➰'.repeat(10) + '2', 'Part' + '➰➿'.repeat(10) + '2',
  'Part' + '➿'.repeat(20) + ' 2', 'Part ' + '➿'.repeat(20) + '2',
  'Part' + '➿'.repeat(19) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(20) + '2', 'Teil' + '➿'.repeat(20) + '2',
  'Part' + '➰'.repeat(20) + '2', 'Teil' + '➰'.repeat(20) + '2',
  'Part' + '➿➰'.repeat(10) + '2', 'Part' + '➰➿'.repeat(10) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)') === false, true, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(20))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R116');
const storage: any = await import('../services/storageService');
for (const dev of ['الكرافتة', 'البروش', 'الدبوس', 'التوكة',
  'الطوق', 'الخلخال', 'الحجل', 'الزنار', 'الإيشارب']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة النضارة')), true, 'quota نضارة neighbour');
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة النظارة')), true, 'quota نظارة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['iridescent-wanted', 'opalescent-wanted', 'pearlescent-wanted',
  'glimmering-wanted', 'nacreous-wanted', 'opaline-wanted',
  'prismatic-wanted', 'fulgurant-wanted',
  'بهي مطلوب', 'بهي مطلوبة', 'بهية مطلوبة', 'بهية مطلوب',
  'سني مطلوب', 'سني مطلوبة', 'سنية مطلوبة', 'سنية مطلوب',
  'وضاح مطلوب', 'وضاح مطلوبة', 'وضاحة مطلوبة', 'وضاحة مطلوب',
  'أغر مطلوب', 'أغر مطلوبة', 'غراء مطلوبة', 'غراء مطلوب',
  'مزهر مطلوب', 'مزهر مطلوبة', 'مزهرة مطلوبة', 'مزهرة مطلوب',
  'sparkling-wanted', 'متوهج مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['drafted-wanted', 'conscripted-wanted', 'volunteered-wanted',
  'ordained-wanted', 'installed-wanted', 'inducted-wanted',
  'sworn-wanted', 'deputised-wanted',
  'مجند مطلوب', 'مجند مطلوبة', 'مجندة مطلوبة', 'مجندة مطلوب',
  'متطوع مطلوب', 'متطوع مطلوبة', 'متطوعة مطلوبة', 'متطوعة مطلوب',
  'موفد مطلوب', 'موفد مطلوبة', 'موفدة مطلوبة', 'موفدة مطلوب',
  'مبعوث مطلوب', 'مبعوث مطلوبة', 'مبعوثة مطلوبة', 'مبعوثة مطلوب',
  'مخول مطلوب', 'مخول مطلوبة', 'مخولة مطلوبة', 'مخولة مطلوب',
  'مسؤول مطلوب', 'مسؤول مطلوبة', 'مسؤولة مطلوبة', 'مسؤولة مطلوب',
  'hired-wanted', 'موسمي مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round116Grain20261221: ${n} checks passed`);
