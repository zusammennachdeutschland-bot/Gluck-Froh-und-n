import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R117 Grain/Zoom/sync/OTA/storage — NEW beyond R116
 * (probe: sneezed/اللي لطشناه/Swish/أجف/تعيس/
 * absolutely unruffled/لطش الواجب/كلمة سر سبيل
 * الأونلاين/varlet Segment/akamaized bare/
 * quoted build/عشرين واثنتينٍ/Part➿×20/مساحة الكرافتة/
 * iridescent+pensioned-neighbour pass; kin below failed):
 * (1) hiccupped/burped/belched/snored/shivered/trembled/
 *     blushed/frowned/pouted/sulked/stuttered + اللي
 *     قابلناه/ودعناه/استقبلناه/حضناه/بوسناه/شجعناه/
 *     كافأناه/سامحناه مع بعض.
 * (2) Bonk/Fizzle/Bloop/Boing/Sproing/Twang/Zip/Swoosh
 *     labels.
 * (3) أغلظ/أجعد/أملس/أضخم/أنحف/أبدن/أعجف/أهزل/أسمج/
 *     أشنع/أفظع/أقبح, موجوع/متألم/معذب/مضنى/مسقم/سقيم/
 *     عليل/مدنف, absolutely unbowed/unbent/unyielding/
 *     unflinching/unwavering/undaunted/unfaltering/
 *     unswerving levels vanished.
 * (4) قابل/ودع/استقبل/حضن/باس/شجع/كافأ/سامح الواجب
 *     + negations.
 * (5) كلمة سر صوان/فسقية/شاذروان/مصطبة/دكة/سرداق/
 *     صيوان/فسطاط الأونلاين leaked Grain+Zoom (+Python).
 * (6) pantler/butler/cupbearer/ewerer/launderer/
 *     chamberer/usher/doorkeeper/cellarer/almoner/
 *     chaplain/sewer Segment/Turn survived.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) belugacdn/netdna/maxcdn/cdnsun/arvancloud/imperva/
 *     sucuri/jsdelivr/unpkg/cdnjs bare links
 *     unharvestable (youtube/social bare-path and
 *     cloudflarestream/mediadelivery/invideo intentionally
 *     excluded, not loosened).
 * (9) OTA attached/enclosed/included/packaged/compiled/
 *     produced/distributed/circulated/conveyed/transmitted/
 *     relayed/mailed/emailed/texted/faxed build null.
 * (10) Zoom shadda units واحدّ/اثنتينّ/ثلاثّ/أربعّ/
 *     خمسّ/ستّ/سبعّ/ثمانيّ/تسعّ/عشرّ fell back to
 *     17:00 (اثنتينٍ + عشرين دقيقة=20:20 neighbours;
 *     kasra-tanwin kin mostly pass, swapped out).
 * (11) mirror Part➿×21/Teil➿×21/➰×21/mixed ×21
 *     polluted runner group + Python; '(Part-2)'
 *     terminal, standardized only.
 * (12) quota تماما مساحة الياقة/الزرار/السوستة/البطانة/
 *     الكولة/الأستك/الكباسين/الهدب/الدانتيل.
 * (13) tombstone candent/fulminant/scintillous/
 *     coruscative/nitent/fulgurous/scintillescent/
 *     luculent-wanted, بهيج/زهي/ناضر/ريان مطلوب(ة) and
 *     pensioned/superannuated/emeritus/emerita/honorary/
 *     adjunct/visiting/nonresident-wanted, فخري/شرفي/
 *     زائر/مناوب/احتياطي/بديل مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round117Grain20261221.test.ts */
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
for (const v of ['hiccupped', 'burped', 'belched', 'snored', 'shivered',
  'trembled', 'blushed', 'frowned', 'pouted', 'sulked',
  'stuttered', 'sneezed', 'beckoned']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي قابلناه مع بعض النهاردة',
  'اللي ودعناه مع بعض النهاردة',
  'اللي استقبلناه مع بعض النهاردة',
  'اللي حضناه مع بعض النهاردة',
  'اللي بوسناه مع بعض النهاردة',
  'اللي شجعناه مع بعض النهاردة',
  'اللي كافأناه مع بعض النهاردة',
  'اللي سامحناه مع بعض النهاردة',
  'اللي قابلناه النهاردة في الحصة',
  'اللي ودعناه النهاردة في الحصة',
  'اللي استقبلناه النهاردة في الحصة',
  'اللي لطشناه مع بعض النهاردة',
  'اللي رفسناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Bonk exercises for home: اكتب الكلمات',
  'Bonk exercise for home: راجع الدرس',
  'Exercise for bonk at home: حل التمرين',
  'Home bonk exercise: ذاكر الكلمات',
  'Bonk homework for home: اكتب الجمل',
  'Bonked exercise for home: راجع الكلمات',
  'Bonk task for home: اكتب الحروف',
  'Bonk assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R117');
for (const l of ['Fizzle exercise for home: ذاكر الدرس',
  'Bloop exercise for home: ذاكر الدرس',
  'Boing exercise for home: ذاكر الدرس',
  'Sproing exercise for home: ذاكر الدرس',
  'Twang exercise for home: ذاكر الدرس',
  'Zip exercise for home: ذاكر الدرس',
  'Swoosh exercise for home: ذاكر الدرس',
  'Swish exercise for home: ذاكر الدرس',
  'Patter exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أغلظ', 'ممتاز'],
  ['أغلظ تماما', 'ممتاز'],
  ['أغلظ تماماً', 'ممتاز'],
  ['أجعد', 'ممتاز'],
  ['أملس', 'ممتاز'],
  ['أضخم', 'ممتاز'],
  ['أنحف', 'ممتاز'],
  ['أبدن', 'ممتاز'],
  ['أعجف', 'ممتاز'],
  ['أهزل', 'ممتاز'],
  ['أسمج', 'ممتاز'],
  ['أشنع', 'ممتاز'],
  ['أفظع', 'ممتاز'],
  ['أقبح', 'ممتاز'],
  ['موجوع', 'يحتاج دعم'],
  ['موجوعة', 'يحتاج دعم'],
  ['متألم', 'يحتاج دعم'],
  ['متألمة', 'يحتاج دعم'],
  ['معذب', 'يحتاج دعم'],
  ['معذبة', 'يحتاج دعم'],
  ['مضنى', 'يحتاج دعم'],
  ['مضناة', 'يحتاج دعم'],
  ['مسقم', 'يحتاج دعم'],
  ['مسقمة', 'يحتاج دعم'],
  ['سقيم', 'يحتاج دعم'],
  ['سقيمة', 'يحتاج دعم'],
  ['عليل', 'يحتاج دعم'],
  ['عليلة', 'يحتاج دعم'],
  ['مدنف', 'يحتاج دعم'],
  ['مدنفة', 'يحتاج دعم'],
  ['absolutely unbowed', 'ممتاز'],
  ['absolutely unbent', 'ممتاز'],
  ['absolutely unyielding', 'ممتاز'],
  ['absolutely unflinching', 'ممتاز'],
  ['absolutely unwavering', 'ممتاز'],
  ['absolutely undaunted', 'ممتاز'],
  ['absolutely unfaltering', 'ممتاز'],
  ['absolutely unswerving', 'ممتاز'],
  ['absolutely unruffled', 'ممتاز'],
  ['أجف', 'ممتاز'],
  ['تعيس', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['قابل الواجب', 'ودع الواجب', 'استقبل الواجب', 'حضن الواجب',
  'باس الواجب', 'شجع الواجب', 'كافأ الواجب', 'سامح الواجب',
  'لطش الواجب', 'رفس الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما قابلش واجبه', 'لسه ما قابلتش الواجب', 'ما ودعش واجبه',
  'لسه ما ودعتش الواجب', 'ما استقبلش واجبه', 'لسه ما استقبلتش الواجب',
  'ما حضنش واجبه', 'لسه ما حضنتش الواجب', 'ما باسش واجبه',
  'لسه ما بوستش الواجب', 'ما شجعش واجبه', 'لسه ما شجعتش الواجب',
  'ما كافأش واجبه', 'لسه ما كافأتش الواجب', 'ما سامحش واجبه',
  'لسه ما سامحتش الواجب', 'ما لطشش واجبه', 'ما رفسش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['صوان', 'فسقية', 'شاذروان', 'مصطبة',
  'دكة', 'سرداق', 'صيوان', 'فسطاط'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر سبيل الأونلاين', 'كلمة سر خانقاه الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر صوان الأونلاين')
  && pySrc.includes('كلمة سر سبيل الأونلاين'),
  'py sanitize pin R117');
const stems = ['pantler', 'butler', 'cupbearer', 'ewerer',
  'launderer', 'chamberer', 'usher', 'doorkeeper',
  'cellarer', 'almoner', 'chaplain', 'sewer',
  'varlet', 'halberdier'];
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
  'كلمة سر الصوان أونلاين: ',
  'كلمة سر سبيل الأونلاين: ',
  'كلمة سر خانقاه الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://belugacdn.com/abc',
  'https://netdna.com/abc',
  'https://maxcdn.com/abc',
  'https://cdnsun.com/abc',
  'https://arvancloud.com/abc',
  'https://imperva.com/abc',
  'https://sucuri.net/abc',
  'https://jsdelivr.net/abc',
  'https://unpkg.com/abc',
  'https://cdnjs.com/abc',
  'https://akamaized.net/abc',
  'https://cloudfront.net/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://belugacdn.com/', 'https://cdnjs.com/']) {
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
for (const adj of ['attached', 'enclosed', 'included', 'packaged', 'compiled',
  'produced', 'distributed', 'circulated', 'conveyed', 'transmitted',
  'relayed', 'mailed', 'emailed', 'texted', 'faxed']) {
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
for (const adj of ['quoted', 'latter']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const K = '\u0651'; // shadda
eq(zstd.normalize24HourTime(`الثامنة عشرين وأربع${K} مساء`), '20:24', 'الثامنة عشرين وأربعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة ثلاثين وأربع${K} مساء`), '20:34', 'الثامنة ثلاثين وأربعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة أربعين وأربع${K} مساء`), '20:44', 'الثامنة أربعين وأربعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة خمسين وأربع${K} مساء`), '20:54', 'الثامنة خمسين وأربعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وواحد${K} مساء`), '20:21', 'الثامنة عشرين وواحدّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين واثنتين${K} مساء`), '20:22', 'الثامنة عشرين واثنتينّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثلاث${K} مساء`), '20:23', 'الثامنة عشرين وثلاثّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وخمس${K} مساء`), '20:25', 'الثامنة عشرين وخمسّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وست${K} مساء`), '20:26', 'الثامنة عشرين وستّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وسبع${K} مساء`), '20:27', 'الثامنة عشرين وسبعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وثماني${K} مساء`), '20:28', 'الثامنة عشرين وثمانيّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وتسع${K} مساء`), '20:29', 'الثامنة عشرين وتسعّ مساء');
eq(zstd.normalize24HourTime(`الثامنة عشرين وعشر${K} مساء`), '20:30', 'الثامنة عشرين وعشرّ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٍ مساء'), '20:22', 'الثامنة عشرين واثنتينٍ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينَ مساء'), '20:22', 'الثامنة عشرين واثنتينَ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(21) + '2', 'Teil' + '➿'.repeat(21) + '2',
  'Part' + '➰'.repeat(21) + '2', 'Teil' + '➰'.repeat(21) + '2',
  'Part' + '➿➰'.repeat(10) + '➿2', 'Part' + '➰➿'.repeat(10) + '➰2',
  'Part' + '➿'.repeat(21) + ' 2', 'Part ' + '➿'.repeat(21) + '2',
  'Part' + '➿'.repeat(20) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(21) + '2', 'Teil' + '➿'.repeat(21) + '2',
  'Part' + '➰'.repeat(21) + '2', 'Teil' + '➰'.repeat(21) + '2',
  'Part' + '➿➰'.repeat(10) + '➿2', 'Part' + '➰➿'.repeat(10) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)') === false, true, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(21))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R117');
const storage: any = await import('../services/storageService');
for (const dev of ['الياقة', 'الزرار', 'السوستة', 'البطانة',
  'الكولة', 'الأستك', 'الكباسين', 'الهدب', 'الدانتيل']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الكرافتة')), true, 'quota كرافتة neighbour');
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة النضارة')), true, 'quota نضارة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['candent-wanted', 'fulminant-wanted', 'scintillous-wanted',
  'coruscative-wanted', 'nitent-wanted', 'fulgurous-wanted',
  'scintillescent-wanted', 'luculent-wanted',
  'بهيج مطلوب', 'بهيج مطلوبة', 'بهيجة مطلوبة', 'بهيجة مطلوب',
  'زهي مطلوب', 'زهي مطلوبة', 'زهية مطلوبة', 'زهية مطلوب',
  'ناضر مطلوب', 'ناضر مطلوبة', 'ناضرة مطلوبة', 'ناضرة مطلوب',
  'ريان مطلوب', 'ريان مطلوبة', 'ريانة مطلوبة', 'ريانة مطلوب',
  'iridescent-wanted', 'بهي مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['pensioned-wanted', 'superannuated-wanted', 'emeritus-wanted',
  'emerita-wanted', 'honorary-wanted', 'adjunct-wanted',
  'visiting-wanted', 'nonresident-wanted',
  'فخري مطلوب', 'فخري مطلوبة', 'فخرية مطلوبة', 'فخرية مطلوب',
  'شرفي مطلوب', 'شرفي مطلوبة', 'شرفية مطلوبة', 'شرفية مطلوب',
  'زائر مطلوب', 'زائر مطلوبة', 'زائرة مطلوبة', 'زائرة مطلوب',
  'مناوب مطلوب', 'مناوب مطلوبة', 'مناوبة مطلوبة', 'مناوبة مطلوب',
  'احتياطي مطلوب', 'احتياطي مطلوبة', 'احتياطية مطلوبة', 'احتياطية مطلوب',
  'بديل مطلوب', 'بديل مطلوبة', 'بديلة مطلوبة', 'بديلة مطلوب',
  'drafted-wanted', 'مجند مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round117Grain20261221: ${n} checks passed`);
