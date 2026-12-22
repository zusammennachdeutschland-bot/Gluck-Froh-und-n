import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R115 Grain/Zoom/sync/OTA/storage — NEW beyond R114
 * (probe: spun/اللي زقيناه/Squeak/أطيب/متوتر/unblemished/
 * زق الواجب/كلمة سر مقام الأونلاين/armorer Segment/
 * cdn77 bare/former build/عشرين واثنتينٌ/Part➿×18/
 * مساحة النظارة/sparkling+hired-wanted pass as
 * neighbours; kin below failed):
 * (1) beckoned/gestured/shrugged/nodded/blinked/winked/
 *     grinned/smiled/laughed/giggled/chuckled + اللي رفسناه/
 *     عضيناه/خربشناه/حكيناه/هرشناه/دغدغناه/زغزغناه/
 *     نكشناه مع بعض.
 * (2) Creak/Jangle/Thump/Sputter/Rumble/Grumble/Mumble/
 *     Stammer/Babble labels.
 * (3) أحن/أخشن/أثقل/أخف/أوسع/أضيق/أطول/أقصر/أعرض/
 *     أسمك/أعمق/أدنى, عصبي/غضبان/زعلان/مهموم/مكروب/
 *     مغموم/مكدر/ضايع, absolutely unsmirched/unblotted/
 *     unblotched/unprofaned/unviolated/untouched/unmoved/
 *     unshaken levels vanished.
 * (4) رفس/عض/خربش/حك/هرش/دغدغ/زغزغ/نكش الواجب
 *     + negations.
 * (5) كلمة سر خانقاه/تكية/بيعة/كنيس/حسينية/مرقد/مشهد/
 *     حرم الأونلاين leaked Grain+Zoom (+Python).
 * (6) halberdier/billman/crossbowman/longbowman/
 *     standardbearer/trumpeter/drummer/bugler/fifer/piper/
 *     banneret/esquire/groom/page/footman Segment/Turn
 *     survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) cloudfront/akamaihd/azureedge/msecnd/bitgravity/
 *     edgecastcdn/llnwd/hwcdn/cachefly/edgesuite bare links
 *     unharvestable (youtube/social bare-path and
 *     cloudflarestream/mediadelivery/invideo intentionally
 *     excluded, not loosened).
 * (9) OTA latter/erstwhile/would-be/identical/respective/
 *     stated/named/listed/shown/displayed/indicated/
 *     mentioned/described/noted/cited build null.
 * (10) Zoom fatha units واحدَ/اثنتينَ/ثلاثَ/أربعَ/خمسَ/
 *     ستَ/سبعَ/ثمانيَ/تسعَ/عشرَ fell back to 17:00
 *     (اثنتينٌ/اثنتينِ + عشرين دقيقة=20:20 neighbours).
 * (11) mirror Part➿×19/Teil➿×19/➰×19/mixed ×19 polluted
 *     runner group + Python; '(Part-2)' terminal.
 * (12) quota تماما مساحة النضارة/البرنيطة/البوت/المنديل/
 *     البالطو/العكاز/المظلة/الشمسية/البيجاما.
 * (13) tombstone scintillating/fiery/scintillant/fulgid/
 *     nitid/splendiferous/lustrous/lambent-wanted, نير/
 *     زاهر/أخاذ/خلاب/فاتن مطلوب(ة) and deputized/acting/
 *     interim/probationary/tenured/salaried/waged/hourly/
 *     engaged-wanted, متدرب/محال/مثبت/عامل/أجير/مياوم/
 *     متفرغ/منقطع مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round115Grain20261221.test.ts */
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
for (const v of ['beckoned', 'gestured', 'shrugged', 'nodded', 'blinked',
  'winked', 'grinned', 'smiled', 'laughed', 'giggled',
  'chuckled', 'spun', 'held']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي رفسناه مع بعض النهاردة',
  'اللي عضيناه مع بعض النهاردة',
  'اللي خربشناه مع بعض النهاردة',
  'اللي حكيناه مع بعض النهاردة',
  'اللي هرشناه مع بعض النهاردة',
  'اللي دغدغناه مع بعض النهاردة',
  'اللي زغزغناه مع بعض النهاردة',
  'اللي نكشناه مع بعض النهاردة',
  'اللي رفسناه النهاردة في الحصة',
  'اللي عضيناه النهاردة في الحصة',
  'اللي خربشناه النهاردة في الحصة',
  'اللي زقيناه مع بعض النهاردة',
  'اللي مسكناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Creak exercises for home: اكتب الكلمات',
  'Creak exercise for home: راجع الدرس',
  'Exercise for creak at home: حل التمرين',
  'Home creak exercise: ذاكر الكلمات',
  'Creak homework for home: اكتب الجمل',
  'Creaked exercise for home: راجع الكلمات',
  'Creak task for home: اكتب الحروف',
  'Creak assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R115');
for (const l of ['Jangle exercise for home: ذاكر الدرس',
  'Thump exercise for home: ذاكر الدرس',
  'Sputter exercise for home: ذاكر الدرس',
  'Rumble exercise for home: ذاكر الدرس',
  'Grumble exercise for home: ذاكر الدرس',
  'Mumble exercise for home: ذاكر الدرس',
  'Stammer exercise for home: ذاكر الدرس',
  'Babble exercise for home: ذاكر الدرس',
  'Squeak exercise for home: ذاكر الدرس',
  'Sizzle exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أحن', 'ممتاز'],
  ['أحن تماما', 'ممتاز'],
  ['أحن تماماً', 'ممتاز'],
  ['أخشن', 'ممتاز'],
  ['أثقل', 'ممتاز'],
  ['أخف', 'ممتاز'],
  ['أوسع', 'ممتاز'],
  ['أضيق', 'ممتاز'],
  ['أطول', 'ممتاز'],
  ['أقصر', 'ممتاز'],
  ['أعرض', 'ممتاز'],
  ['أسمك', 'ممتاز'],
  ['أعمق', 'ممتاز'],
  ['أدنى', 'ممتاز'],
  ['عصبي', 'يحتاج دعم'],
  ['عصبية', 'يحتاج دعم'],
  ['غضبان', 'يحتاج دعم'],
  ['غضبانة', 'يحتاج دعم'],
  ['زعلان', 'يحتاج دعم'],
  ['زعلانة', 'يحتاج دعم'],
  ['مهموم', 'يحتاج دعم'],
  ['مهمومة', 'يحتاج دعم'],
  ['مكروب', 'يحتاج دعم'],
  ['مكروبة', 'يحتاج دعم'],
  ['مغموم', 'يحتاج دعم'],
  ['مغمومة', 'يحتاج دعم'],
  ['مكدر', 'يحتاج دعم'],
  ['مكدرة', 'يحتاج دعم'],
  ['ضايع', 'يحتاج دعم'],
  ['ضايعة', 'يحتاج دعم'],
  ['absolutely unsmirched', 'ممتاز'],
  ['absolutely unblotted', 'ممتاز'],
  ['absolutely unblotched', 'ممتاز'],
  ['absolutely unprofaned', 'ممتاز'],
  ['absolutely unviolated', 'ممتاز'],
  ['absolutely untouched', 'ممتاز'],
  ['absolutely unmoved', 'ممتاز'],
  ['absolutely unshaken', 'ممتاز'],
  ['absolutely unblemished', 'ممتاز'],
  ['أطيب', 'ممتاز'],
  ['متوتر', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['رفس الواجب', 'عض الواجب', 'خربش الواجب', 'حك الواجب',
  'هرش الواجب', 'دغدغ الواجب', 'زغزغ الواجب', 'نكش الواجب',
  'زق الواجب', 'مسك الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما رفسش واجبه', 'لسه ما رفستش الواجب', 'ما عضش واجبه',
  'لسه ما عضتش الواجب', 'ما خربشش واجبه', 'لسه ما خربشتش الواجب',
  'ما حكش واجبه', 'لسه ما حكتش الواجب', 'ما هرشش واجبه',
  'لسه ما هرشتش الواجب', 'ما دغدغش واجبه', 'لسه ما دغدغتش الواجب',
  'ما زغزغش واجبه', 'لسه ما زغزغتش الواجب', 'ما نكشش واجبه',
  'لسه ما نكشتش الواجب', 'ما زقش واجبه', 'ما مسكش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['خانقاه', 'تكية', 'بيعة', 'كنيس',
  'حسينية', 'مرقد', 'مشهد', 'حرم'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مقام الأونلاين', 'كلمة سر ضريح الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر خانقاه الأونلاين')
  && pySrc.includes('كلمة سر مقام الأونلاين'),
  'py sanitize pin R115');
const stems = ['halberdier', 'billman', 'crossbowman', 'longbowman',
  'standardbearer', 'trumpeter', 'drummer', 'bugler',
  'fifer', 'piper', 'banneret', 'esquire', 'groom', 'page',
  'footman', 'armorer', 'falconer'];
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
  'كلمة سر الخانقاه أونلاين: ',
  'كلمة سر مقام الأونلاين: ',
  'كلمة سر ضريح الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://cloudfront.net/abc',
  'https://akamaihd.net/abc',
  'https://azureedge.net/abc',
  'https://msecnd.net/abc',
  'https://bitgravity.com/abc',
  'https://edgecastcdn.net/abc',
  'https://llnwd.net/abc',
  'https://hwcdn.net/abc',
  'https://cachefly.net/abc',
  'https://edgesuite.net/abc',
  'https://cdn77.com/abc',
  'https://bunny.net/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://cloudfront.net/', 'https://edgesuite.net/']) {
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
for (const adj of ['latter', 'erstwhile', 'would-be', 'identical', 'respective',
  'stated', 'named', 'listed', 'shown', 'displayed',
  'indicated', 'mentioned', 'described', 'noted', 'cited']) {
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
for (const adj of ['former', 'utter']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const F = '\u064e'; // fatha
eq(zstd.normalize24HourTime(`الثامنة عشرين وأربع${F} مساء`), '20:24', 'الثامنة عشرين وأربعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة ثلاثين وأربع${F} مساء`), '20:34', 'الثامنة ثلاثين وأربعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة أربعين وأربع${F} مساء`), '20:44', 'الثامنة أربعين وأربعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة خمسين وأربع${F} مساء`), '20:54', 'الثامنة خمسين وأربعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وواحد${F} مساء`), '20:21', 'الثامنة عشرين وواحدَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين واثنتين${F} مساء`), '20:22', 'الثامنة عشرين واثنتينَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثلاث${F} مساء`), '20:23', 'الثامنة عشرين وثلاثَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وخمس${F} مساء`), '20:25', 'الثامنة عشرين وخمسَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وست${F} مساء`), '20:26', 'الثامنة عشرين وستَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وسبع${F} مساء`), '20:27', 'الثامنة عشرين وسبعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثماني${F} مساء`), '20:28', 'الثامنة عشرين وثمانيَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وتسع${F} مساء`), '20:29', 'الثامنة عشرين وتسعَ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وعشر${F} مساء`), '20:30', 'الثامنة عشرين وعشرَ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٌ مساء'), '20:22', 'الثامنة عشرين واثنتينٌ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينِ مساء'), '20:22', 'الثامنة عشرين واثنتينِ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(19) + '2', 'Teil' + '➿'.repeat(19) + '2',
  'Part' + '➰'.repeat(19) + '2', 'Teil' + '➰'.repeat(19) + '2',
  'Part' + '➿➰'.repeat(9) + '➿2', 'Part' + '➰➿'.repeat(9) + '➰2',
  'Part' + '➿'.repeat(19) + ' 2', 'Part ' + '➿'.repeat(19) + '2',
  'Part' + '➿'.repeat(18) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(19) + '2', 'Teil' + '➿'.repeat(19) + '2',
  'Part' + '➰'.repeat(19) + '2', 'Teil' + '➰'.repeat(19) + '2',
  'Part' + '➿➰'.repeat(9) + '➿2', 'Part' + '➰➿'.repeat(9) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(19))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R115');
const storage: any = await import('../services/storageService');
for (const dev of ['النضارة', 'البرنيطة', 'البوت', 'المنديل',
  'البالطو', 'العكاز', 'المظلة', 'الشمسية', 'البيجاما']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة النظارة')), true, 'quota نظارة neighbour');
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الخاتم')), true, 'quota خاتم neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['scintillating-wanted', 'fiery-wanted', 'scintillant-wanted',
  'fulgid-wanted', 'nitid-wanted', 'splendiferous-wanted',
  'lustrous-wanted', 'lambent-wanted',
  'نير مطلوب', 'نير مطلوبة', 'نيرة مطلوبة', 'نيرة مطلوب',
  'زاهر مطلوب', 'زاهر مطلوبة', 'زاهرة مطلوبة', 'زاهرة مطلوب',
  'أخاذ مطلوب', 'أخاذ مطلوبة', 'أخاذة مطلوبة', 'أخاذة مطلوب',
  'خلاب مطلوب', 'خلاب مطلوبة', 'خلابة مطلوبة', 'خلابة مطلوب',
  'فاتن مطلوب', 'فاتن مطلوبة', 'فاتنة مطلوبة', 'فاتنة مطلوب',
  'sparkling-wanted', 'متوهج مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['deputized-wanted', 'acting-wanted', 'interim-wanted',
  'probationary-wanted', 'tenured-wanted', 'salaried-wanted',
  'waged-wanted', 'hourly-wanted', 'engaged-wanted',
  'متدرب مطلوب', 'متدرب مطلوبة', 'متدربة مطلوبة', 'متدربة مطلوب',
  'محال مطلوب', 'محال مطلوبة', 'محالة مطلوبة', 'محالة مطلوب',
  'مثبت مطلوب', 'مثبت مطلوبة', 'مثبتة مطلوبة', 'مثبتة مطلوب',
  'عامل مطلوب', 'عامل مطلوبة', 'عاملة مطلوبة', 'عاملة مطلوب',
  'أجير مطلوب', 'أجير مطلوبة', 'أجيرة مطلوبة', 'أجيرة مطلوب',
  'مياوم مطلوب', 'مياوم مطلوبة', 'مياومة مطلوبة', 'مياومة مطلوب',
  'متفرغ مطلوب', 'متفرغ مطلوبة', 'متفرغة مطلوبة', 'متفرغة مطلوب',
  'منقطع مطلوب', 'منقطع مطلوبة', 'منقطعة مطلوبة', 'منقطعة مطلوب',
  'hired-wanted', 'موسمي مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round115Grain20261221: ${n} checks passed`);
