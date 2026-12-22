import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R118 Grain/Zoom/sync/OTA/storage — NEW beyond R117
 * (probe: hiccupped/اللي قابلناه/Bonk/أغلظ/موجوع/
 * absolutely unbowed/قابل الواجب/كلمة سر صوان
 * الأونلاين/pantler Segment/belugacdn bare/
 * attached build/عشرين وأربعّ/Part➿×21/مساحة الياقة/
 * candent+pensioned-wanted pass as neighbours; kin below
 * failed):
 * (1) clapped/stared/glanced/gazed/peered/squinted/
 *     twitched/jerked/flinched/winced/cringed + اللي
 *     زرناه/شفناه/سمعناه/عرفناه/فهمناه/قريناه مع بعض.
 * (2) Wham/Pow/Thwack/Toot/Drone/Slurp/Chomp/Munch/
 *     Crunch labels.
 * (3) أسفل/أملح/أفوح/أعبق/أنتن/أقذر/أنظف/أسخى/أقنع/
 *     أرضى/أشقى/أتعس, مريض/عيان/واهن/قانط/فزع/هلع/
 *     جزع/حذر, absolutely unswayed/unrelenting/
 *     unflagging/untiring/unstartled/undeviating
 *     levels vanished.
 * (4) زار/شاف/سمع/عرف/فهم/قرا الواجب + negations.
 * (5) كلمة سر حلاق/خياط/نجار/حداد/سباك/كهربائي/
 *     ميكانيكي/مرصد الأونلاين leaked Grain+Zoom
 *     (+Python).
 * (6) valet/gardener/housekeeper/maid/nursemaid/
 *     governess/troubadour/bard/skald/scop/gleeman/
 *     harper Segment/Turn survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) stackpathcdn/b-cdn/fastly/gcdn.co/leasewebcdn/
 *     cdnvideo/gcdn.net/cdn77.org/digitaloceanspaces/
 *     linodeobjects bare links unharvestable (youtube/
 *     social bare-path and cloudflarestream/
 *     mediadelivery/invideo intentionally excluded,
 *     not loosened).
 * (9) OTA forwarded/dispatched/shipped/delivered/
 *     uploaded/downloaded/transferred/moved/copied/
 *     duplicated build null.
 * (10) Zoom shadda+fatha units واحدَّ/اثنتينَّ/ثلاثَّ/
 *     أربعَّ/خمسَّ/ستَّ/سبعَّ/ثمانيَّ/تسعَّ/عشرَّ fell
 *     back to 17:00 (أربعّ + عشرين دقيقة=20:20
 *     neighbours).
 * (11) mirror Part➿×22/Teil➿×22/➰×22/mixed ×22
 *     polluted runner group + Python; '(Part-2)'
 *     terminal, standardized only.
 * (12) quota تماما مساحة الجيب/الكم/الصدر/الظهر/
 *     الجنب/الحاشية/الثنية/الكسرات/البنسة.
 * (13) tombstone pellucid/diaphanous/translucent/
 *     transparent/limpid/crystalline/vitreous/hyaline-
 *     wanted, نضر/مخضر/مثمر/يانع/متدفق/فياض/وافر/
 *     مكتمل مطلوب(ة) and former/outgoing/erstwhile/
 *     quondam/past/previous/one-time-wanted, سابق/
 *     أسبق/راحل/مرحوم/منتهي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round118Grain20261221.test.ts */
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
for (const v of ['clapped', 'stared', 'glanced', 'gazed', 'peered',
  'squinted', 'twitched', 'jerked', 'flinched', 'winced',
  'cringed', 'hiccupped', 'sneezed']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي زرناه مع بعض النهاردة',
  'اللي شفناه مع بعض النهاردة',
  'اللي سمعناه مع بعض النهاردة',
  'اللي عرفناه مع بعض النهاردة',
  'اللي فهمناه مع بعض النهاردة',
  'اللي قريناه مع بعض النهاردة',
  'اللي زرناه النهاردة في الحصة',
  'اللي شفناه النهاردة في الحصة',
  'اللي سمعناه النهاردة في الحصة',
  'اللي قابلناه مع بعض النهاردة',
  'اللي لطشناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Wham exercises for home: اكتب الكلمات',
  'Wham exercise for home: راجع الدرس',
  'Exercise for wham at home: حل التمرين',
  'Home wham exercise: ذاكر الكلمات',
  'Wham homework for home: اكتب الجمل',
  'Whammed exercise for home: راجع الكلمات',
  'Wham task for home: اكتب الحروف',
  'Wham assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R118');
for (const l of ['Pow exercise for home: ذاكر الدرس',
  'Thwack exercise for home: ذاكر الدرس',
  'Toot exercise for home: ذاكر الدرس',
  'Drone exercise for home: ذاكر الدرس',
  'Slurp exercise for home: ذاكر الدرس',
  'Chomp exercise for home: ذاكر الدرس',
  'Munch exercise for home: ذاكر الدرس',
  'Crunch exercise for home: ذاكر الدرس',
  'Bonk exercise for home: ذاكر الدرس',
  'Swish exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أسفل', 'ممتاز'],
  ['أسفل تماما', 'ممتاز'],
  ['أسفل تماماً', 'ممتاز'],
  ['أملح', 'ممتاز'],
  ['أفوح', 'ممتاز'],
  ['أعبق', 'ممتاز'],
  ['أنتن', 'ممتاز'],
  ['أقذر', 'ممتاز'],
  ['أنظف', 'ممتاز'],
  ['أسخى', 'ممتاز'],
  ['أقنع', 'ممتاز'],
  ['أرضى', 'ممتاز'],
  ['أشقى', 'ممتاز'],
  ['أتعس', 'ممتاز'],
  ['مريض', 'يحتاج دعم'],
  ['مريضة', 'يحتاج دعم'],
  ['عيان', 'يحتاج دعم'],
  ['عيانة', 'يحتاج دعم'],
  ['واهن', 'يحتاج دعم'],
  ['واهنة', 'يحتاج دعم'],
  ['قانط', 'يحتاج دعم'],
  ['قانطة', 'يحتاج دعم'],
  ['فزع', 'يحتاج دعم'],
  ['فزعة', 'يحتاج دعم'],
  ['هلع', 'يحتاج دعم'],
  ['هلعة', 'يحتاج دعم'],
  ['جزع', 'يحتاج دعم'],
  ['جزعة', 'يحتاج دعم'],
  ['حذر', 'يحتاج دعم'],
  ['حذرة', 'يحتاج دعم'],
  ['absolutely unswayed', 'ممتاز'],
  ['absolutely unrelenting', 'ممتاز'],
  ['absolutely unflagging', 'ممتاز'],
  ['absolutely untiring', 'ممتاز'],
  ['absolutely unstartled', 'ممتاز'],
  ['absolutely undeviating', 'ممتاز'],
  ['absolutely unbowed', 'ممتاز'],
  ['absolutely unruffled', 'ممتاز'],
  ['أغلظ', 'ممتاز'],
  ['موجوع', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['زار الواجب', 'شاف الواجب', 'سمع الواجب', 'عرف الواجب',
  'فهم الواجب', 'قرا الواجب', 'قابل الواجب', 'لطش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما زارش واجبه', 'لسه ما زرتش الواجب', 'ما شافش واجبه',
  'لسه ما شفتش الواجب', 'ما سمعش واجبه', 'لسه ما سمعتش الواجب',
  'ما عرفش واجبه', 'لسه ما عرفتش الواجب', 'ما فهمش واجبه',
  'لسه ما فهمتش الواجب', 'ما قراش واجبه', 'لسه ما قريتش الواجب',
  'ما قابلش واجبه', 'ما لطشش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['حلاق', 'خياط', 'نجار', 'حداد',
  'سباك', 'كهربائي', 'ميكانيكي', 'مرصد'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر صوان الأونلاين', 'كلمة سر سبيل الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر (?:ال)?[^\\s:]+ (?:الأونلاين|أونلاين)')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R118');
const stems = ['valet', 'gardener', 'housekeeper', 'maid',
  'nursemaid', 'governess', 'troubadour', 'bard',
  'skald', 'scop', 'gleeman', 'harper',
  'pantler', 'varlet'];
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
  'كلمة سر الحلاق أونلاين: ',
  'كلمة سر صوان الأونلاين: ',
  'كلمة سر سبيل الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://stackpathcdn.com/abc',
  'https://b-cdn.net/abc',
  'https://fastly.net/abc',
  'https://gcdn.co/abc',
  'https://leasewebcdn.com/abc',
  'https://cdnvideo.ru/abc',
  'https://gcdn.net/abc',
  'https://cdn77.org/abc',
  'https://digitaloceanspaces.com/abc',
  'https://linodeobjects.com/abc',
  'https://belugacdn.com/abc',
  'https://akamaized.net/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://stackpathcdn.com/', 'https://b-cdn.net/']) {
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
for (const adj of ['forwarded', 'dispatched', 'shipped', 'delivered', 'uploaded',
  'downloaded', 'transferred', 'moved', 'copied', 'duplicated']) {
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
for (const adj of ['attached', 'quoted']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const SF = '\u0651\u064e'; // shadda + fatha
eq(zstd.normalize24HourTime(`الثامنة عشرين وأربع${SF} مساء`), '20:24', 'الثامنة عشرين وأربعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة ثلاثين وأربع${SF} مساء`), '20:34', 'الثامنة ثلاثين وأربعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة أربعين وأربع${SF} مساء`), '20:44', 'الثامنة أربعين وأربعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة خمسين وأربع${SF} مساء`), '20:54', 'الثامنة خمسين وأربعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وواحد${SF} مساء`), '20:21', 'الثامنة عشرين وواحدَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين واثنتين${SF} مساء`), '20:22', 'الثامنة عشرين واثنتينَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثلاث${SF} مساء`), '20:23', 'الثامنة عشرين وثلاثَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وخمس${SF} مساء`), '20:25', 'الثامنة عشرين وخمسَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وست${SF} مساء`), '20:26', 'الثامنة عشرين وستَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وسبع${SF} مساء`), '20:27', 'الثامنة عشرين وسبعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثماني${SF} مساء`), '20:28', 'الثامنة عشرين وثمانيَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وتسع${SF} مساء`), '20:29', 'الثامنة عشرين وتسعَّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وعشر${SF} مساء`), '20:30', 'الثامنة عشرين وعشرَّ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربع\u0651 مساء'), '20:24', 'الثامنة عشرين وأربعّ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٍ مساء'), '20:22', 'الثامنة عشرين واثنتينٍ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(22) + '2', 'Teil' + '➿'.repeat(22) + '2',
  'Part' + '➰'.repeat(22) + '2', 'Teil' + '➰'.repeat(22) + '2',
  'Part' + '➿➰'.repeat(11) + '2', 'Part' + '➰➿'.repeat(11) + '2',
  'Part' + '➿'.repeat(22) + ' 2', 'Part ' + '➿'.repeat(22) + '2',
  'Part' + '➿'.repeat(21) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(22) + '2', 'Teil' + '➿'.repeat(22) + '2',
  'Part' + '➰'.repeat(22) + '2', 'Teil' + '➰'.repeat(22) + '2',
  'Part' + '➿➰'.repeat(11) + '2', 'Part' + '➰➿'.repeat(11) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)') === false, true, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*[➿➰]+')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R118');
const storage: any = await import('../services/storageService');
for (const dev of ['الجيب', 'الكم', 'الصدر', 'الظهر',
  'الجنب', 'الحاشية', 'الثنية', 'الكسرات', 'البنسة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الياقة')), true, 'quota ياقة neighbour');
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الكرافتة')), true, 'quota كرافتة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['pellucid-wanted', 'diaphanous-wanted', 'translucent-wanted',
  'transparent-wanted', 'limpid-wanted', 'crystalline-wanted',
  'vitreous-wanted', 'hyaline-wanted',
  'نضر مطلوب', 'نضر مطلوبة', 'نضرة مطلوبة', 'نضرة مطلوب',
  'مخضر مطلوب', 'مخضر مطلوبة', 'مخضرة مطلوبة', 'مخضرة مطلوب',
  'مثمر مطلوب', 'مثمر مطلوبة', 'مثمرة مطلوبة', 'مثمرة مطلوب',
  'يانع مطلوب', 'يانع مطلوبة', 'يانعة مطلوبة', 'يانعة مطلوب',
  'متدفق مطلوب', 'متدفق مطلوبة', 'متدفقة مطلوبة', 'متدفقة مطلوب',
  'فياض مطلوب', 'فياض مطلوبة', 'فياضة مطلوبة', 'فياضة مطلوب',
  'وافر مطلوب', 'وافر مطلوبة', 'وافرة مطلوبة', 'وافرة مطلوب',
  'مكتمل مطلوب', 'مكتمل مطلوبة', 'مكتملة مطلوبة', 'مكتملة مطلوب',
  'candent-wanted', 'بهيج مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['former-wanted', 'outgoing-wanted', 'erstwhile-wanted',
  'quondam-wanted', 'past-wanted', 'previous-wanted', 'one-time-wanted',
  'سابق مطلوب', 'سابق مطلوبة', 'سابقة مطلوبة', 'سابقة مطلوب',
  'أسبق مطلوب', 'أسبق مطلوبة', 'أسبقة مطلوبة', 'أسبقة مطلوب',
  'راحل مطلوب', 'راحل مطلوبة', 'راحلة مطلوبة', 'راحلة مطلوب',
  'مرحوم مطلوب', 'مرحوم مطلوبة', 'مرحومة مطلوبة', 'مرحومة مطلوب',
  'منتهي مطلوب', 'منتهي مطلوبة', 'منتهية مطلوبة', 'منتهية مطلوب',
  'pensioned-wanted', 'retired-wanted', 'فخري مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round118Grain20261221: ${n} checks passed`);
