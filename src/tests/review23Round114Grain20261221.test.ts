import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R114 Grain/Zoom/sync/OTA/storage — NEW beyond R113
 * (probe: shook/اللي مسكناه/Buzz/أندى/قلقان/unmarked/
 * مسك الواجب/كلمة سر ضريح الأونلاين/armourer Segment/
 * bunnycdn bare/central build/عشرين واثنتينٌ/Part➿×17/
 * مساحة الساعة/luminous+jobless-wanted pass as
 * neighbours; kin below failed):
 * (1) held/grabbed/gripped/clutched/squeezed/pressed/
 *     pinched/poked/nudged/waved/pointed + اللي زقيناه/
 *     هزيناه/ضغطناه/قرصناه/وكزناه/لوحناه مع بعض.
 * (2) Sizzle/Fizz/Bubble/Gurgle/Splash/Drip/Plop labels.
 * (3) أروى/أحلى/أمر/أقسى/أصعب/أسهل/أبعد/أقرب/أسرع/
 *     أبطأ/أقوى/أضعف, خايف/مضغوط/مخنوق/تعبان, absolutely
 *     uncreased/unwrinkled/uncrumpled/unfaded/undimmed/
 *     unclouded/unshadowed/uneclipsed levels vanished.
 * (4) زق/هز/ضغط/قرص/وكز/لوح الواجب + negations.
 * (5) كلمة سر مقام/مزار/محراب/منبر/هيكل/مذبح/لحد/قنطرة
 *     الأونلاين leaked Grain+Zoom (+Python).
 * (6) armorer/shieldmaker/helmetmaker/arrowmaker/
 *     spearmaker/axemaker/spearman/swordsman/bowman/
 *     archer/lancer/pikeman/musketeer/grenadier/
 *     cuirassier/hussar/dragoon/cavalier/knight/squire/
 *     herald/minstrel/jester Segment/Turn survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) cdn77/gcore/limelight/medianova/azion/section/
 *     quantil/chinacache/cdnetworks/leaseweb bare links
 *     unharvestable (youtube/facebook/cloudflarestream
 *     bare-path intentionally excluded, not loosened).
 * (9) OTA utter/sheer/mere/very/own/same/other/another/
 *     each/every/any/top-level/first-class/world-class/
 *     high-quality/well-known/so-called/above-mentioned
 *     build null.
 * (10) Zoom damma-tanwin units أربعٌ/ستٌ/سبعٌ/ثمانيٌ/
 *     تسعٌ/عشرٌ fell back to 17:00 (اثنتينٌ + عشرين
 *     دقيقة=20:20 neighbours).
 * (11) mirror Part➿×18/Teil➿×18/➰×18/mixed ×18 polluted
 *     runner group + Python; '(Part-2)' terminal.
 * (12) quota تماما مساحة الخاتم/السوار/العقد/الحلق/
 *     الدبلة/الميدالية/المفاتيح/المشط/الفرشاة.
 * (13) tombstone aglow/ablaze/aflame/afire/alight/
 *     splendent/resplendent/coruscating-wanted, متأجج/
 *     مستعر/مشرق/متشعشع/مستنير مطلوب(ة) and contracted/
 *     outsourced/offshored/insourced/freelancing/parttime/
 *     fulltime/seasonal/temporary/permanent-wanted, موسمي/
 *     مؤقت/دائم/جزئي/مستقل/خارجي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round114Grain20261221.test.ts */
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
for (const v of ['held', 'grabbed', 'gripped', 'clutched', 'squeezed',
  'pressed', 'pinched', 'poked', 'nudged', 'waved',
  'pointed', 'shook', 'turned']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي زقيناه مع بعض النهاردة',
  'اللي هزيناه مع بعض النهاردة',
  'اللي ضغطناه مع بعض النهاردة',
  'اللي قرصناه مع بعض النهاردة',
  'اللي وكزناه مع بعض النهاردة',
  'اللي لوحناه مع بعض النهاردة',
  'اللي زقيناه النهاردة في الحصة',
  'اللي هزيناه النهاردة في الحصة',
  'اللي ضغطناه النهاردة في الحصة',
  'اللي مسكناه مع بعض النهاردة',
  'اللي دورناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Sizzle exercises for home: اكتب الكلمات',
  'Sizzle exercise for home: راجع الدرس',
  'Exercise for sizzle at home: حل التمرين',
  'Home sizzle exercise: ذاكر الكلمات',
  'Sizzle homework for home: اكتب الجمل',
  'Sizzled exercise for home: راجع الكلمات',
  'Sizzle task for home: اكتب الحروف',
  'Sizzle assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R114');
for (const l of ['Fizz exercise for home: ذاكر الدرس',
  'Bubble exercise for home: ذاكر الدرس',
  'Gurgle exercise for home: ذاكر الدرس',
  'Splash exercise for home: ذاكر الدرس',
  'Drip exercise for home: ذاكر الدرس',
  'Plop exercise for home: ذاكر الدرس',
  'Buzz exercise for home: ذاكر الدرس',
  'Whirr exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أروى', 'ممتاز'],
  ['أروى تماما', 'ممتاز'],
  ['أروى تماماً', 'ممتاز'],
  ['أحلى', 'ممتاز'],
  ['أمر', 'ممتاز'],
  ['أقسى', 'ممتاز'],
  ['أصعب', 'ممتاز'],
  ['أسهل', 'ممتاز'],
  ['أبعد', 'ممتاز'],
  ['أقرب', 'ممتاز'],
  ['أسرع', 'ممتاز'],
  ['أبطأ', 'ممتاز'],
  ['أقوى', 'ممتاز'],
  ['أضعف', 'ممتاز'],
  ['خايف', 'يحتاج دعم'],
  ['خايفة', 'يحتاج دعم'],
  ['مضغوط', 'يحتاج دعم'],
  ['مضغوطة', 'يحتاج دعم'],
  ['مخنوق', 'يحتاج دعم'],
  ['مخنوقة', 'يحتاج دعم'],
  ['تعبان', 'يحتاج دعم'],
  ['تعبانة', 'يحتاج دعم'],
  ['absolutely uncreased', 'ممتاز'],
  ['absolutely unwrinkled', 'ممتاز'],
  ['absolutely uncrumpled', 'ممتاز'],
  ['absolutely unfaded', 'ممتاز'],
  ['absolutely undimmed', 'ممتاز'],
  ['absolutely unclouded', 'ممتاز'],
  ['absolutely unshadowed', 'ممتاز'],
  ['absolutely uneclipsed', 'ممتاز'],
  ['absolutely unmarked', 'ممتاز'],
  ['أندى', 'ممتاز'],
  ['أرغد', 'ممتاز'],
  ['مكتئب', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['زق الواجب', 'هز الواجب', 'ضغط الواجب', 'قرص الواجب',
  'وكز الواجب', 'لوح الواجب', 'مسك الواجب', 'دور الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما زقش واجبه', 'لسه ما زقتش الواجب', 'ما هزش واجبه',
  'لسه ما هزتش الواجب', 'ما ضغطش واجبه', 'لسه ما ضغطتش الواجب',
  'ما قرصش واجبه', 'لسه ما قرصتش الواجب', 'ما وكزش واجبه',
  'لسه ما وكزتش الواجب', 'ما لوحش واجبه', 'لسه ما لوحتش الواجب',
  'ما مسكش واجبه', 'ما دورش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['مقام', 'مزار', 'محراب', 'منبر',
  'هيكل', 'مذبح', 'لحد', 'قنطرة'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر ضريح الأونلاين', 'كلمة سر تل الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مقام الأونلاين')
  && pySrc.includes('كلمة سر تل الأونلاين'),
  'py sanitize pin R114');
const stems = ['armorer', 'shieldmaker', 'helmetmaker', 'arrowmaker',
  'spearmaker', 'axemaker', 'spearman', 'swordsman',
  'bowman', 'archer', 'lancer', 'pikeman', 'musketeer',
  'grenadier', 'cuirassier', 'hussar', 'dragoon', 'cavalier',
  'knight', 'squire', 'herald', 'minstrel', 'jester',
  'armourer', 'welder'];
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
  'كلمة سر المقام أونلاين: ',
  'كلمة سر ضريح الأونلاين: ',
  'كلمة سر تل الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://cdn77.com/abc',
  'https://gcore.com/abc',
  'https://limelight.com/abc',
  'https://medianova.com/abc',
  'https://azion.com/abc',
  'https://section.io/abc',
  'https://quantil.com/abc',
  'https://chinacache.com/abc',
  'https://cdnetworks.com/abc',
  'https://leaseweb.com/abc',
  'https://bunnycdn.com/abc',
  'https://gumlet.io/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://cdn77.com/', 'https://leaseweb.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://facebook.com/abc'),
  undefined, 'link facebook bare-path stays excluded');
eq(link.pickRecordingLinkFromMessageText('https://cloudflarestream.com/abc'),
  undefined, 'link cloudflarestream bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['utter', 'sheer', 'mere', 'very', 'own', 'same',
  'other', 'another', 'each', 'every', 'any', 'top-level',
  'first-class', 'world-class', 'high-quality', 'well-known',
  'so-called', 'above-mentioned']) {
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
for (const adj of ['central', 'global']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعٌ مساء'), '20:24', 'الثامنة عشرين وأربعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وأربعٌ مساء'), '20:34', 'الثامنة ثلاثين وأربعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين وأربعٌ مساء'), '20:44', 'الثامنة أربعين وأربعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين وأربعٌ مساء'), '20:54', 'الثامنة خمسين وأربعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وستٌ مساء'), '20:26', 'الثامنة عشرين وستٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وسبعٌ مساء'), '20:27', 'الثامنة عشرين وسبعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثمانيٌ مساء'), '20:28', 'الثامنة عشرين وثمانيٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وتسعٌ مساء'), '20:29', 'الثامنة عشرين وتسعٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وعشرٌ مساء'), '20:30', 'الثامنة عشرين وعشرٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٌ مساء'), '20:22', 'الثامنة عشرين واثنتينٌ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينْ مساء'), '20:22', 'الثامنة عشرين واثنتينْ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(18) + '2', 'Teil' + '➿'.repeat(18) + '2',
  'Part' + '➰'.repeat(18) + '2', 'Teil' + '➰'.repeat(18) + '2',
  'Part' + '➿➰'.repeat(9) + '2', 'Part' + '➰➿'.repeat(9) + '2',
  'Part' + '➿'.repeat(18) + ' 2', 'Part ' + '➿'.repeat(18) + '2',
  'Part' + '➿'.repeat(17) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(18) + '2', 'Teil' + '➿'.repeat(18) + '2',
  'Part' + '➰'.repeat(18) + '2', 'Teil' + '➰'.repeat(18) + '2',
  'Part' + '➿➰'.repeat(9) + '2', 'Part' + '➰➿'.repeat(9) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(18))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R114');
const storage: any = await import('../services/storageService');
for (const dev of ['الخاتم', 'السوار', 'العقد', 'الحلق',
  'الدبلة', 'الميدالية', 'المفاتيح', 'المشط', 'الفرشاة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الساعة')), true, 'quota ساعة neighbour');
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة البلوفر')), true, 'quota بلوفر neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['aglow-wanted', 'ablaze-wanted', 'aflame-wanted',
  'afire-wanted', 'alight-wanted', 'splendent-wanted',
  'resplendent-wanted', 'coruscating-wanted',
  'متأجج مطلوب', 'متأجج مطلوبة', 'متأججة مطلوبة', 'متأججة مطلوب',
  'مستعر مطلوب', 'مستعر مطلوبة', 'مستعرة مطلوبة', 'مستعرة مطلوب',
  'مشرق مطلوب', 'مشرق مطلوبة', 'مشرقة مطلوبة', 'مشرقة مطلوب',
  'متشعشع مطلوب', 'متشعشع مطلوبة', 'متشعشعة مطلوبة', 'متشعشعة مطلوب',
  'مستنير مطلوب', 'مستنير مطلوبة', 'مستنيرة مطلوبة', 'مستنيرة مطلوب',
  'luminous-wanted', 'مشع مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['contracted-wanted', 'outsourced-wanted',
  'offshored-wanted', 'insourced-wanted', 'freelancing-wanted',
  'parttime-wanted', 'fulltime-wanted', 'seasonal-wanted',
  'temporary-wanted', 'permanent-wanted',
  'موسمي مطلوب', 'موسمي مطلوبة', 'موسمية مطلوبة', 'موسمية مطلوب',
  'مؤقت مطلوب', 'مؤقت مطلوبة', 'مؤقتة مطلوبة', 'مؤقتة مطلوب',
  'دائم مطلوب', 'دائم مطلوبة', 'دائمة مطلوبة', 'دائمة مطلوب',
  'جزئي مطلوب', 'جزئي مطلوبة', 'جزئية مطلوبة', 'جزئية مطلوب',
  'مستقل مطلوب', 'مستقل مطلوبة', 'مستقلة مطلوبة', 'مستقلة مطلوب',
  'خارجي مطلوب', 'خارجي مطلوبة', 'خارجية مطلوبة', 'خارجية مطلوب',
  'jobless-wanted', 'مستعار مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round114Grain20261221: ${n} checks passed`);
