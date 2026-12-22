import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R113 Grain/Zoom/sync/OTA/storage — NEW beyond R112
 * (probe: carried/اللي طلعناه/Rattle/أكمل/مرعوب/uninjured/
 * فتح الواجب/كلمة سر سجن الأونلاين/towermaker Segment/
 * streamio bare/timeless build/عشرين واثنتينً/Part➿×16/
 * مساحة الجيبة/radiating+dismissed-wanted pass as
 * neighbours; kin below failed):
 * (1) turned/rotated/flipped/twisted/slid/dropped/caught/
 *     threw/tossed/kicked/hit/struck/touched + اللي دورناه/
 *     خبطناه/لمسناه/كسرناه/نضفناه/لبسناه/قلعناه/زحلقناه/
 *     جررناه مع بعض dropped/kept.
 * (2) Whirr/Whir/Bump/Boom/Crash/Smash/Shuffle/Rustle/
 *     Peal/Knell/Toll/Gong/Blip/Ping/Zing/Whoosh labels.
 * (3) أرغد/أخصب/أثمر/أغنى/أثرى/أيسر/أهون/ألين/أشف/أصح,
 *     مكتئب/محبط/يائس/منهار/منهك/مرهق/متعب/مجهد, absolutely
 *     unscarred/unscratched/undented/unchipped/uncracked/
 *     unsplit/untorn/unripped levels vanished.
 * (4) دور/لف/خبط/لمس/كسر/نضف/لبس/قلع/زحلق/جر الواجب
 *     + negations.
 * (5) كلمة سر تل/قاع/سفح/منحدر/نبع/عين/خندق/قوس/قبة/
 *     مئذنة/قبر الأونلاين leaked Grain+Zoom (+Python).
 * (6) welder/solderer/riveter/fitter/buffer/caster/forger/
 *     hammerer/driller/borer/planer/sander Segment/Turn
 *     survived sanitize.
 * (7) same venues (Grain+Zoom) label glued to token.
 * (8) gumlet/afreeca/peer5/swarmify/cloudimage/sirv/
 *     filestack/uploadcare/keycdn/stackpath/akamai/fastly
 *     bare links unharvestable (youtube bare-path and
 *     facebook/instagram/tiktok/zoom intentionally
 *     excluded, not loosened).
 * (9) OTA global/worldwide/international/national/local/
 *     regional build null.
 * (10) Zoom sukun units اثنتينْ/اثنتانْ/واحدْ/ثلاثْ/أربعْ/
 *     خمسْ/ستْ/سبعْ/ثمانيْ/تسعْ fell back to 17:00
 *     (اثنتينً + عشرين دقيقة=20:20 neighbours).
 * (11) mirror Part➿×17/Teil➿×17/➰×17/mixed ×17 polluted
 *     runner group + Python; '(Part-2)' terminal.
 * (12) quota تماما مساحة البلوفر/الكارديجان/السويتر/
 *     الهودي/المانطو/الشال/البيريه/القفطان/المشلح/البشت/
 *     العباءة/الخمار.
 * (13) tombstone luminous/radiant/incandescent/
 *     phosphorescent/fluorescent/effulgent/refulgent/
 *     lucent/fulgent/coruscant-wanted, مشع/متألق/براق/
 *     ملتهب/متقد/مضطرم مطلوب(ة) and jobless/unemployed/
 *     redundant/furloughed/benched/sidelined/mothballed/
 *     parked/idled/grounded/lent/employed-wanted, مستعار/
 *     مؤجر/عاطل/مسرح/مجمد/مهمش مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round113Grain20261221.test.ts */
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
for (const v of ['turned', 'rotated', 'flipped', 'twisted', 'slid',
  'dropped', 'caught', 'threw', 'tossed', 'kicked',
  'hit', 'struck', 'touched', 'carried']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي دورناه مع بعض النهاردة',
  'اللي خبطناه مع بعض النهاردة',
  'اللي لمسناه مع بعض النهاردة',
  'اللي كسرناه مع بعض النهاردة',
  'اللي نضفناه مع بعض النهاردة',
  'اللي لبسناه مع بعض النهاردة',
  'اللي قلعناه مع بعض النهاردة',
  'اللي زحلقناه مع بعض النهاردة',
  'اللي جررناه مع بعض النهاردة',
  'اللي دورناه النهاردة في الحصة',
  'اللي خبطناه النهاردة في الحصة',
  'اللي كسرناه النهاردة في الحصة',
  'اللي طلعناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Whirr exercises for home: اكتب الكلمات',
  'Whirr exercise for home: راجع الدرس',
  'Exercise for whirr at home: حل التمرين',
  'Home whirr exercise: ذاكر الكلمات',
  'Whirr homework for home: اكتب الجمل',
  'Whirred exercise for home: راجع الكلمات',
  'Whirr task for home: اكتب الحروف',
  'Whirr assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R113');
for (const l of ['Whir exercise for home: ذاكر الدرس',
  'Bump exercise for home: ذاكر الدرس',
  'Boom exercise for home: ذاكر الدرس',
  'Crash exercise for home: ذاكر الدرس',
  'Smash exercise for home: ذاكر الدرس',
  'Shuffle exercise for home: ذاكر الدرس',
  'Rustle exercise for home: ذاكر الدرس',
  'Peal exercise for home: ذاكر الدرس',
  'Knell exercise for home: ذاكر الدرس',
  'Toll exercise for home: ذاكر الدرس',
  'Gong exercise for home: ذاكر الدرس',
  'Blip exercise for home: ذاكر الدرس',
  'Ping exercise for home: ذاكر الدرس',
  'Zing exercise for home: ذاكر الدرس',
  'Whoosh exercise for home: ذاكر الدرس',
  'Rattle exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أرغد', 'ممتاز'],
  ['أرغد تماما', 'ممتاز'],
  ['أرغد تماماً', 'ممتاز'],
  ['أخصب', 'ممتاز'],
  ['أثمر', 'ممتاز'],
  ['أغنى', 'ممتاز'],
  ['أثرى', 'ممتاز'],
  ['أيسر', 'ممتاز'],
  ['أهون', 'ممتاز'],
  ['ألين', 'ممتاز'],
  ['أشف', 'ممتاز'],
  ['أصح', 'ممتاز'],
  ['مكتئب', 'يحتاج دعم'],
  ['مكتئبة', 'يحتاج دعم'],
  ['محبط', 'يحتاج دعم'],
  ['محبطة', 'يحتاج دعم'],
  ['يائس', 'يحتاج دعم'],
  ['يائسة', 'يحتاج دعم'],
  ['منهار', 'يحتاج دعم'],
  ['منهارة', 'يحتاج دعم'],
  ['منهك', 'يحتاج دعم'],
  ['منهكة', 'يحتاج دعم'],
  ['مرهق', 'يحتاج دعم'],
  ['مرهقة', 'يحتاج دعم'],
  ['متعب', 'يحتاج دعم'],
  ['متعبة', 'يحتاج دعم'],
  ['مجهد', 'يحتاج دعم'],
  ['مجهدة', 'يحتاج دعم'],
  ['absolutely unscarred', 'ممتاز'],
  ['absolutely unscratched', 'ممتاز'],
  ['absolutely undented', 'ممتاز'],
  ['absolutely unchipped', 'ممتاز'],
  ['absolutely uncracked', 'ممتاز'],
  ['absolutely unsplit', 'ممتاز'],
  ['absolutely untorn', 'ممتاز'],
  ['absolutely unripped', 'ممتاز'],
  ['absolutely uninjured', 'ممتاز'],
  ['أكمل', 'ممتاز'],
  ['مرعوب', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['دور الواجب', 'لف الواجب', 'خبط الواجب', 'لمس الواجب',
  'كسر الواجب', 'نضف الواجب', 'لبس الواجب', 'قلع الواجب',
  'زحلق الواجب', 'جر الواجب', 'فتح الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما دورش واجبه', 'لسه ما دورتش الواجب', 'ما لفش واجبه',
  'لسه ما لفتش الواجب', 'ما خبطش واجبه', 'لسه ما خبطتش الواجب',
  'ما لمسش واجبه', 'لسه ما لمستش الواجب', 'ما كسرش واجبه',
  'لسه ما كسرتش الواجب', 'ما نضفش واجبه', 'لسه ما نضفتش الواجب',
  'ما لبسش واجبه', 'لسه ما لبستش الواجب', 'ما قلعش واجبه',
  'لسه ما قلعتش الواجب', 'ما زحلقش واجبه', 'ما جرش واجبه',
  'ما فتحش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venues = ['تل', 'قاع', 'سفح', 'منحدر', 'نبع',
  'عين', 'خندق', 'قوس', 'قبة', 'مئذنة', 'قبر'];
for (const noun of venues) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر سجن الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر تل الأونلاين')
  && pySrc.includes('كلمة سر سجن الأونلاين'),
  'py sanitize pin R113');
const stems = ['welder', 'solderer', 'riveter', 'fitter',
  'buffer', 'caster', 'forger', 'hammerer',
  'driller', 'borer', 'planer', 'sander', 'towermaker'];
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
  'كلمة سر التل أونلاين: ',
  'كلمة سر سجن الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://gumlet.io/abc',
  'https://afreeca.com/abc',
  'https://peer5.com/abc',
  'https://swarmify.com/abc',
  'https://cloudimage.io/abc',
  'https://sirv.com/abc',
  'https://filestack.com/abc',
  'https://uploadcare.com/abc',
  'https://keycdn.com/abc',
  'https://stackpath.com/abc',
  'https://akamai.com/abc',
  'https://fastly.com/abc',
  'https://streamio.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://gumlet.io/', 'https://fastly.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
eq(link.pickRecordingLinkFromMessageText('https://youtube.com/abc'),
  undefined, 'link youtube bare-path stays excluded');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['global', 'worldwide', 'international',
  'national', 'local', 'regional']) {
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
for (const adj of ['timeless', 'perfect']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينْ مساء'), '20:22', 'الثامنة عشرين واثنتينْ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتينْ مساء'), '20:32', 'الثامنة ثلاثين واثنتينْ مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنتينْ مساء'), '20:42', 'الثامنة أربعين واثنتينْ مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين واثنتينْ مساء'), '20:52', 'الثامنة خمسين واثنتينْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانْ مساء'), '20:22', 'الثامنة عشرين واثنتانْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدْ مساء'), '20:21', 'الثامنة عشرين وواحدْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثْ مساء'), '20:23', 'الثامنة عشرين وثلاثْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعْ مساء'), '20:24', 'الثامنة عشرين وأربعْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وخمسْ مساء'), '20:25', 'الثامنة عشرين وخمسْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وستْ مساء'), '20:26', 'الثامنة عشرين وستْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وسبعْ مساء'), '20:27', 'الثامنة عشرين وسبعْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثمانيْ مساء'), '20:28', 'الثامنة عشرين وثمانيْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وتسعْ مساء'), '20:29', 'الثامنة عشرين وتسعْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينً مساء'), '20:22', 'الثامنة عشرين واثنتينً مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(17) + '2', 'Teil' + '➿'.repeat(17) + '2',
  'Part' + '➰'.repeat(17) + '2', 'Teil' + '➰'.repeat(17) + '2',
  'Part' + '➿➰'.repeat(8) + '➿2', 'Part' + '➰➿'.repeat(8) + '➰2',
  'Part' + '➿'.repeat(17) + ' 2', 'Part ' + '➿'.repeat(17) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(17) + '2', 'Teil' + '➿'.repeat(17) + '2',
  'Part' + '➰'.repeat(17) + '2', 'Teil' + '➰'.repeat(17) + '2',
  'Part' + '➿➰'.repeat(8) + '➿2', 'Part' + '➰➿'.repeat(8) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(17))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R113');
const storage: any = await import('../services/storageService');
for (const dev of ['البلوفر', 'الكارديجان', 'السويتر', 'الهودي',
  'المانطو', 'الشال', 'البيريه', 'القفطان', 'المشلح',
  'البشت', 'العباءة', 'الخمار']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الجيبة')), true, 'quota جيبة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['luminous-wanted', 'radiant-wanted',
  'incandescent-wanted', 'phosphorescent-wanted',
  'fluorescent-wanted', 'effulgent-wanted', 'refulgent-wanted',
  'lucent-wanted', 'fulgent-wanted', 'coruscant-wanted',
  'مشع مطلوب', 'مشع مطلوبة', 'مشعة مطلوبة', 'مشعة مطلوب',
  'متألق مطلوب', 'متألق مطلوبة', 'متألقة مطلوبة', 'متألقة مطلوب',
  'براق مطلوب', 'براق مطلوبة', 'براقة مطلوبة', 'براقة مطلوب',
  'ملتهب مطلوب', 'ملتهب مطلوبة', 'ملتهبة مطلوبة', 'ملتهبة مطلوب',
  'متقد مطلوب', 'متقد مطلوبة', 'متقدة مطلوبة', 'متقدة مطلوب',
  'مضطرم مطلوب', 'مضطرم مطلوبة', 'مضطرمة مطلوبة', 'مضطرمة مطلوب',
  'radiating-wanted', 'حار مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['jobless-wanted', 'unemployed-wanted',
  'redundant-wanted', 'furloughed-wanted', 'benched-wanted',
  'sidelined-wanted', 'mothballed-wanted', 'parked-wanted',
  'idled-wanted', 'grounded-wanted', 'lent-wanted',
  'employed-wanted',
  'مستعار مطلوب', 'مستعار مطلوبة', 'مستعارة مطلوبة', 'مستعارة مطلوب',
  'مؤجر مطلوب', 'مؤجر مطلوبة', 'مؤجرة مطلوبة', 'مؤجرة مطلوب',
  'عاطل مطلوب', 'عاطل مطلوبة', 'عاطلة مطلوبة', 'عاطلة مطلوب',
  'مسرح مطلوب', 'مسرح مطلوبة', 'مسرحة مطلوبة', 'مسرحة مطلوب',
  'مجمد مطلوب', 'مجمد مطلوبة', 'مجمدة مطلوبة', 'مجمدة مطلوب',
  'مهمش مطلوب', 'مهمش مطلوبة', 'مهمشة مطلوبة', 'مهمشة مطلوب',
  'dismissed-wanted', 'مفصول مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round113Grain20261221: ${n} checks passed`);
