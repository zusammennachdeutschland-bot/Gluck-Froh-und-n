import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R111 Grain/Zoom/sync/OTA/storage — NEW beyond R110
 * (probe: flew/اللي طيرناه/Pant/أغرد/unstained/طار الواجب/
 * كلمة سر درج الأونلاين/clogmaker Segment/livepeer bare/
 * Size of the distinct build/دقيقتينٌ/Part➿×14/مساحة
 * البنطلون/boiling+selected-wanted pass as neighbours;
 * kin below failed):
 * (1) ran/raced/chased/sprinted/dashed/rushed/hurried/
 *     walked/strolled/wandered/marched/strode/crept/
 *     crawled/stumbled + اللي جرينا/جريناه/سابقناه/طاردناه/
 *     ركضناه/مشيناه/زحفناه/هرولناه/أسرعناه/تسللناه/
 *     تجولناه/تمشيناه مع بعض dropped/kept.
 * (2) Click/Baa/Clap/Stomp/Tap/Knock/Ring/Beep/Thud/Bang/
 *     Pop/Snap/Crack/Whistle/Chime/Jingle exercise labels.
 * (3) أقدس/أفخر/أشجع/أجرأ/أصبر/أحلم/أعدل/أقوم, تائه/ضائع/
 *     مرتبك/محتار/خائف/وجل/متخوف/مذعور, absolutely
 *     unmarred/unspoiled levels vanished.
 * (4) جرى/ركض/سابق/طارد/مشى/زحف/هرول/أسرع/تسلل/تجول/
 *     تنزه/تمشى/سار/خطا/انطلق/اندفع الواجب + negations.
 * (5) كلمة سر مدينة/مبنى/دور/طابق/جامع/قارة/دولة/محافظة/
 *     إقليم/ولاية/مقاطعة/بلدة/إمارة/مملكة/جمهورية
 *     الأونلاين leaked Grain+Zoom (+Python).
 * (6) mapmaker/cardmaker/boxmaker/bagmaker/knifesmith/
 *     toolmaker/instrumentmaker/furnituremaker/tablemaker/
 *     bedmaker/doormaker/windowmaker/roofmaker/wallmaker/
 *     floormaker Segment/Turn survived sanitize.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) 3q/vzaar/wowza/nanocosmos/millicast/justin/blip/
 *     stage6/revver/ooyala bare links unharvestable
 *     (youtube/facebook/instagram/tiktok/snapchat bare-path
 *     intentionally excluded, not loosened).
 * (9) OTA definite/absolute/pure/plain/simple/usual/
 *     advanced/premium/best/finest/greatest build null.
 * (10) Zoom kasra units اثنتينِ/اثنتانِ/واحدةِ/دقيقةِ/ثلاثِ/
 *     خمسِ fell back to 17:00 (دقيقتينٌ + عشرين دقيقة=20:20
 *     neighbours).
 * (11) mirror Part➿×15/Teil➿×15/➰×15/mixed ×15 polluted
 *     runner group + Python; '(Part-2)' terminal.
 * (12) quota تماما مساحة البلوزة/التنورة/الشورت/الطاقية/
 *     الصديري/الفيست/الكرافات/الحزام/النظارة/الشنطة/المحفظة.
 * (13) tombstone heating/cooling/warming/chilling/smoking/
 *     shining/sparkling/twinkling/flickering/flashing/
 *     blinking/pulsing-wanted, ساخن/بارد/دافئ/لامع مطلوب(ة)
 *     and promoted/demoted/transferred/relocated/
 *     reassigned/seconded/detached/loaned/borrowed/rented/
 *     leased/hired/recruited/enlisted-wanted, منتدب/معار/
 *     منقول/مترقي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round111Grain20261221.test.ts */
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
for (const v of ['ran', 'raced', 'chased', 'sprinted', 'dashed',
  'rushed', 'hurried', 'walked', 'strolled', 'wandered',
  'marched', 'strode', 'crept', 'crawled', 'stumbled', 'flew']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي جرينا مع بعض النهاردة',
  'اللي جريناه مع بعض النهاردة',
  'اللي سابقناه مع بعض النهاردة',
  'اللي طاردناه مع بعض النهاردة',
  'اللي ركضناه مع بعض النهاردة',
  'اللي مشيناه مع بعض النهاردة',
  'اللي زحفناه مع بعض النهاردة',
  'اللي هرولناه مع بعض النهاردة',
  'اللي أسرعناه مع بعض النهاردة',
  'اللي تسللناه مع بعض النهاردة',
  'اللي تجولناه مع بعض النهاردة',
  'اللي تمشيناه مع بعض النهاردة',
  'اللي جرينا النهاردة في الحصة',
  'اللي سابقناه النهاردة في الحصة',
  'اللي مشيناه النهاردة في الحصة',
  'اللي طيرناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Click exercises for home: اكتب الكلمات',
  'Click exercise for home: راجع الدرس',
  'Exercise for click at home: حل التمرين',
  'Home click exercise: ذاكر الكلمات',
  'Click homework for home: اكتب الجمل',
  'Clicked exercise for home: راجع الكلمات',
  'Click task for home: اكتب الحروف',
  'Click assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R111');
for (const l of ['Baa exercise for home: ذاكر الدرس',
  'Clap exercise for home: ذاكر الدرس',
  'Stomp exercise for home: ذاكر الدرس',
  'Tap exercise for home: ذاكر الدرس',
  'Knock exercise for home: ذاكر الدرس',
  'Ring exercise for home: ذاكر الدرس',
  'Beep exercise for home: ذاكر الدرس',
  'Thud exercise for home: ذاكر الدرس',
  'Bang exercise for home: ذاكر الدرس',
  'Pop exercise for home: ذاكر الدرس',
  'Snap exercise for home: ذاكر الدرس',
  'Crack exercise for home: ذاكر الدرس',
  'Whistle exercise for home: ذاكر الدرس',
  'Chime exercise for home: ذاكر الدرس',
  'Jingle exercise for home: ذاكر الدرس',
  'Pant exercise for home: ذاكر الدرس',
  'Chuckle exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أقدس', 'ممتاز'],
  ['أقدس تماما', 'ممتاز'],
  ['أقدس تماماً', 'ممتاز'],
  ['أفخر', 'ممتاز'],
  ['أشجع', 'ممتاز'],
  ['أجرأ', 'ممتاز'],
  ['أصبر', 'ممتاز'],
  ['أحلم', 'ممتاز'],
  ['أعدل', 'ممتاز'],
  ['أقوم', 'ممتاز'],
  ['تائه', 'يحتاج دعم'],
  ['تائهة', 'يحتاج دعم'],
  ['ضائع', 'يحتاج دعم'],
  ['ضائعة', 'يحتاج دعم'],
  ['مرتبك', 'يحتاج دعم'],
  ['مرتبكة', 'يحتاج دعم'],
  ['محتار', 'يحتاج دعم'],
  ['محتارة', 'يحتاج دعم'],
  ['خائف', 'يحتاج دعم'],
  ['خائفة', 'يحتاج دعم'],
  ['وجل', 'يحتاج دعم'],
  ['متخوف', 'يحتاج دعم'],
  ['مذعور', 'يحتاج دعم'],
  ['absolutely unmarred', 'ممتاز'],
  ['absolutely unspoiled', 'ممتاز'],
  ['absolutely unstained', 'ممتاز'],
  ['أغرد', 'ممتاز'],
  ['ذاهل', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['جرى الواجب', 'ركض الواجب', 'سابق الواجب', 'طارد الواجب',
  'مشى الواجب', 'زحف الواجب', 'هرول الواجب', 'أسرع الواجب',
  'تسلل الواجب', 'تجول الواجب', 'تنزه الواجب', 'تمشى الواجب',
  'سار الواجب', 'خطا الواجب', 'انطلق الواجب', 'اندفع الواجب',
  'طار الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما جراش واجبه', 'لسه ما جريتش الواجب', 'ما ركضش واجبه',
  'لسه ما ركضتش الواجب', 'ما سابقش واجبه', 'لسه ما سابقتش الواجب',
  'ما طاردش واجبه', 'لسه ما طاردتش الواجب', 'ما مشاش واجبه',
  'لسه ما مشيتش الواجب', 'ما زحفش واجبه', 'لسه ما زحفتش الواجب',
  'ما هرولش واجبه', 'لسه ما هرولتش الواجب', 'ما تسللش واجبه',
  'ما تجولش واجبه', 'ما سارش واجبه', 'لسه ما سرتش الواجب',
  'ما طارش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['مدينة', 'مبنى', 'دور', 'طابق', 'جامع', 'قارة',
  'دولة', 'محافظة', 'إقليم', 'ولاية', 'مقاطعة', 'بلدة',
  'إمارة', 'مملكة', 'جمهورية'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر درج الأونلاين', 'كلمة سر جراج الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مدينة الأونلاين')
  && pySrc.includes('كلمة سر درج الأونلاين'),
  'py sanitize pin R111');
const stems = ['mapmaker', 'cardmaker', 'boxmaker', 'bagmaker',
  'knifesmith', 'toolmaker', 'instrumentmaker', 'furnituremaker',
  'tablemaker', 'bedmaker', 'doormaker', 'windowmaker',
  'roofmaker', 'wallmaker', 'floormaker', 'clogmaker'];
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
  'كلمة سر المدينة أونلاين: ',
  'كلمة سر درج الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://3q.video/abc',
  'https://vzaar.com/abc',
  'https://wowza.com/abc',
  'https://nanocosmos.de/abc',
  'https://millicast.com/abc',
  'https://justin.tv/abc',
  'https://blip.tv/abc',
  'https://stage6.com/abc',
  'https://revver.com/abc',
  'https://ooyala.com/abc',
  'https://livepeer.org/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://3q.video/', 'https://ooyala.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['definite', 'absolute', 'pure', 'plain',
  'simple', 'usual', 'advanced', 'premium', 'best', 'finest',
  'greatest']) {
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
for (const adj of ['distinct', 'combined']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينِ مساء'), '20:22', 'الثامنة عشرين واثنتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتينِ مساء'), '20:32', 'الثامنة ثلاثين واثنتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنتينِ مساء'), '20:42', 'الثامنة أربعين واثنتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين واثنتينِ مساء'), '20:52', 'الثامنة خمسين واثنتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانِ مساء'), '20:22', 'الثامنة عشرين واثنتانِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدةِ مساء'), '20:21', 'الثامنة عشرين وواحدةِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقةِ مساء'), '20:21', 'الثامنة عشرين ودقيقةِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثِ مساء'), '20:23', 'الثامنة عشرين وثلاثِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثةِ مساء'), '20:23', 'الثامنة عشرين وثلاثةِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وخمسِ مساء'), '20:25', 'الثامنة عشرين وخمسِ مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتينِ وعشرين مساء'), '20:22', 'الثامنة اثنتينِ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينِ دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتينِ دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين اثنتينِ مساء'), '20:22', 'الثامنة عشرين اثنتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينٌ مساء'), '20:22', 'الثامنة عشرين ودقيقتينٌ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(15) + '2', 'Teil' + '➿'.repeat(15) + '2',
  'Part' + '➰'.repeat(15) + '2', 'Teil' + '➰'.repeat(15) + '2',
  'Part' + '➿➰'.repeat(7) + '➿2', 'Part' + '➰➿'.repeat(7) + '➰2',
  'Part' + '➿'.repeat(15) + ' 2', 'Part ' + '➿'.repeat(15) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(15) + '2', 'Teil' + '➿'.repeat(15) + '2',
  'Part' + '➰'.repeat(15) + '2', 'Teil' + '➰'.repeat(15) + '2',
  'Part' + '➿➰'.repeat(7) + '➿2', 'Part' + '➰➿'.repeat(7) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(15))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R111');
const storage: any = await import('../services/storageService');
for (const dev of ['البلوزة', 'التنورة', 'الشورت', 'الطاقية',
  'الصديري', 'الفيست', 'الكرافات', 'الحزام', 'النظارة',
  'الشنطة', 'المحفظة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة البنطلون')), true, 'quota بنطلون neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['heating-wanted', 'cooling-wanted',
  'warming-wanted', 'chilling-wanted', 'smoking-wanted',
  'shining-wanted', 'sparkling-wanted', 'twinkling-wanted',
  'flickering-wanted', 'flashing-wanted', 'blinking-wanted',
  'pulsing-wanted',
  'ساخن مطلوب', 'ساخن مطلوبة', 'ساخنة مطلوبة', 'ساخنة مطلوب',
  'بارد مطلوب', 'بارد مطلوبة', 'باردة مطلوبة', 'باردة مطلوب',
  'دافئ مطلوب', 'دافئ مطلوبة', 'دافئة مطلوبة', 'دافئة مطلوب',
  'لامع مطلوب', 'لامع مطلوبة', 'لامعة مطلوبة', 'لامعة مطلوب',
  'متلألئ مطلوب', 'متلألئ مطلوبة', 'متلألئة مطلوبة', 'متلألئة مطلوب',
  'مرتعش مطلوب', 'مرتعش مطلوبة', 'مرتعشة مطلوبة', 'مرتعشة مطلوب',
  'مهتز مطلوب', 'مهتز مطلوبة', 'مهتزة مطلوبة', 'مهتزة مطلوب',
  'boiling-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['promoted-wanted', 'demoted-wanted',
  'transferred-wanted', 'relocated-wanted', 'reassigned-wanted',
  'seconded-wanted', 'detached-wanted', 'loaned-wanted',
  'borrowed-wanted', 'rented-wanted', 'leased-wanted',
  'hired-wanted', 'recruited-wanted', 'enlisted-wanted',
  'منتدب مطلوب', 'منتدب مطلوبة', 'منتدبة مطلوبة', 'منتدبة مطلوب',
  'معار مطلوب', 'معار مطلوبة', 'معارة مطلوبة', 'معارة مطلوب',
  'منقول مطلوب', 'منقول مطلوبة', 'منقولة مطلوبة', 'منقولة مطلوب',
  'مترقي مطلوب', 'مترقي مطلوبة', 'مترقية مطلوبة', 'مترقية مطلوب',
  'موظف مطلوب', 'موظف مطلوبة', 'موظفة مطلوبة', 'موظفة مطلوب',
  'متعاقد مطلوب', 'متعاقد مطلوبة', 'متعاقدة مطلوبة', 'متعاقدة مطلوب',
  'مستأجر مطلوب', 'مستأجر مطلوبة', 'مستأجرة مطلوبة', 'مستأجرة مطلوب',
  'مقترض مطلوب', 'مقترض مطلوبة', 'مقترضة مطلوبة', 'مقترضة مطلوب',
  'selected-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round111Grain20261221: ${n} checks passed`);
