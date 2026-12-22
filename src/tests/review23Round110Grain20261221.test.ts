import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R110 Grain/Zoom/sync/OTA/storage — NEW beyond R109
 * (probe: What we sailed together today, اللي أبحرناه مع
 * بعض النهاردة, Gasp/Grunt exercise home, أبهج, absolutely
 * perfect/flawless, أبحر الواجب, كلمة سر جراج الأونلاين,
 * coachmaker Segment/Turn, owncast bare, Size of the
 * combined/actual software build, الثامنة عشرين ودقيقتينًا
 * مساء + عشرين دقيقة=20:20, Part➿×13, امتلأت تماما مساحة
 * البشكير, charring/scheduled-wanted pass as neighbours;
 * kin below failed):
 * (1) title flew/soared/glided/hovered/flapped/fluttered/
 *     drifted/climbed/ascended/descended/landed/jumped/
 *     leaped/hopped/skipped together/in class + اللي طيرناه/
 *     طيّرناه/حلقناه/حلّقناه/رفرفناه/حوّمناه/تسلقناه/
 *     صعدناه/نزلناه/هبطناه/قفزناه مع بعض + طيرناه/حلقناه/
 *     رفرفناه/صعدناه النهاردة في الحصة dropped/kept.
 * (2) homework Pant exercise for home variants labels kept;
 *     Wheeze/Snore/Yawn/Hiccup/Burp/Belch/Cough/Sneeze/
 *     Laugh/Giggle/Chuckle exercise labels kept.
 * (3) أغرد (+تماما), أمجد, أزكى, أوجز, أدق, أضبط, أتقن,
 *     أحذق, ذاهل/ذاهلة, سارح/سارحة, هائم/هائمة, حائر/حائرة,
 *     متذبذب, مضطرب, قلق, متوتر, absolutely unstained
 *     levels vanished (أبهج/perfect kin).
 * (4) طار/حلّق/حلق/رفرف/حوّم/حوم/تسلق/صعد/نزل/هبط/قفز
 *     الواجب kin unmarked (done); ما طارش/لسه ما طرتش/
 *     ما حلقش/لسه ما حلقتش/ما رفرفش/ما صعدش/لسه ما صعدتش/
 *     ما نزلش/لسه ما نزلتش/ما هبطش/ما قفزش/لسه ما قفزتش
 *     kin unmarked (not done).
 * (5) كلمة سر درج/طرقة/جنينة/مصلى/مينا/عزبة/قرية/منطقة/
 *     ضاحية/نجع/كفر/عاصمة/بلد/وطن الأونلاين (+ال/أونلاين
 *     kin): leaked Grain+Zoom (+Python).
 * (6) clogmaker/bucklemaker/pattenmaker/lastmaker/spurrier/
 *     lorimer/thongmaker/collarmaker/flagmaker/signmaker/
 *     gunmaker/swordmaker/knifemaker/lockmaker/keymaker/
 *     screwmaker/wiremaker Segment/Turn survived sync/
 *     backup privacy sanitize, counts kept.
 * (7) كلمة سر درج/طرقة/جنينة/مصلى/مينا/عزبة/قرية/منطقة/
 *     ضاحية/نجع/كفر/عاصمة/بلد/وطن الأونلاين kin:
 *     (Grain+Zoom) label glued; جراج neighbour passes.
 * (8) livepeer/bunny/echo360/screencast/clipchamp/veed/
 *     gfycat/imgur/clapper bare recording links
 *     unharvestable; owncast neighbour passes, homepages
 *     skipped. Drive material.
 * (9) OTA distinct/separate/individual/personal/private/
 *     public/formal/informal/real/true/genuine/authentic/
 *     valid/proper/correct/exact/precise software/program/
 *     application build/installer/bundle/archive/
 *     distribution/version/release/package null.
 * (10) Zoom tens + دقيقتينٌ/دقيقتانٌ/اثنتينٌ/اثنتانٌ/
 *     دقيقتينْ/دقيقتانْ damma-tanwin/sukun units, unit-
 *     first, tail and و-less forms fell back to 17:00
 *     (دقيقتينًا neighbour, عشرين دقيقة stays 20:20).
 * (11) mirror 'Gruppe A Part➿×14'/'Teil➿×14' (tetradeca
 *     glyph kin of R109 ×13) + Part➰×14/Teil➰×14 + mixed
 *     alternating ×14 suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة البنطلون/التيشيرت/الفستان/
 *     البدلة/الجاكيت/المعطف/الكوفية/الجوانتي/الشراب/
 *     الحذاء/الكاب permutations unrecognised.
 * (13) tombstone boiling/evaporating/condensing/
 *     solidifying/liquefying/sublimating/steaming/
 *     simmering/bubbling/frothing/foaming/sizzling-wanted,
 *     مغلي/متكثف/متصلب/مسال/سائل/جامد/غازي مطلوب(ة) and
 *     selected/selecting/chosen/choosing/picked/picking/
 *     elected/electing/shortlisted/earmarked/delegated/
 *     commissioned/authorized/empowered-wanted, مختار/
 *     منتخب/مفوض/مكلف مطلوب(ة) status sync tombstones
 *     resurrected (charring/scheduled neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round110Grain20261221.test.ts */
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
for (const v of ['flew', 'soared', 'glided', 'hovered',
  'flapped', 'fluttered', 'drifted', 'climbed', 'ascended',
  'descended', 'landed', 'jumped', 'leaped', 'hopped',
  'skipped', 'sailed']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي طيرناه مع بعض النهاردة',
  'اللي طيّرناه مع بعض النهاردة',
  'اللي حلقناه مع بعض النهاردة',
  'اللي حلّقناه مع بعض النهاردة',
  'اللي رفرفناه مع بعض النهاردة',
  'اللي حوّمناه مع بعض النهاردة',
  'اللي تسلقناه مع بعض النهاردة',
  'اللي صعدناه مع بعض النهاردة',
  'اللي نزلناه مع بعض النهاردة',
  'اللي هبطناه مع بعض النهاردة',
  'اللي قفزناه مع بعض النهاردة',
  'اللي طيرناه النهاردة في الحصة',
  'اللي حلقناه النهاردة في الحصة',
  'اللي رفرفناه النهاردة في الحصة',
  'اللي صعدناه النهاردة في الحصة',
  'اللي أبحرناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Pant exercises for home: اكتب الكلمات',
  'Pant exercise for home: راجع الدرس',
  'Exercise for pant at home: حل التمرين',
  'Home pant exercise: ذاكر الكلمات',
  'Pant homework for home: اكتب الجمل',
  'Panted exercise for home: راجع الكلمات',
  'Pant task for home: اكتب الحروف',
  'Pant assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R110');
for (const l of ['Wheeze exercise for home: ذاكر الدرس',
  'Snore exercise for home: ذاكر الدرس',
  'Yawn exercise for home: ذاكر الدرس',
  'Hiccup exercise for home: ذاكر الدرس',
  'Burp exercise for home: ذاكر الدرس',
  'Belch exercise for home: ذاكر الدرس',
  'Cough exercise for home: ذاكر الدرس',
  'Sneeze exercise for home: ذاكر الدرس',
  'Laugh exercise for home: ذاكر الدرس',
  'Giggle exercise for home: ذاكر الدرس',
  'Chuckle exercise for home: ذاكر الدرس',
  'Gasp exercise for home: ذاكر الدرس',
  'Grunt exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أغرد', 'ممتاز'],
  ['أغرد تماما', 'ممتاز'],
  ['أغرد تماماً', 'ممتاز'],
  ['أمجد', 'ممتاز'],
  ['أزكى', 'ممتاز'],
  ['أوجز', 'ممتاز'],
  ['أدق', 'ممتاز'],
  ['أضبط', 'ممتاز'],
  ['أتقن', 'ممتاز'],
  ['أحذق', 'ممتاز'],
  ['ذاهل', 'يحتاج دعم'],
  ['ذاهلة', 'يحتاج دعم'],
  ['سارح', 'يحتاج دعم'],
  ['سارحة', 'يحتاج دعم'],
  ['هائم', 'يحتاج دعم'],
  ['هائمة', 'يحتاج دعم'],
  ['حائر', 'يحتاج دعم'],
  ['حائرة', 'يحتاج دعم'],
  ['متذبذب', 'يحتاج دعم'],
  ['مضطرب', 'يحتاج دعم'],
  ['قلق', 'يحتاج دعم'],
  ['متوتر', 'يحتاج دعم'],
  ['absolutely unstained', 'ممتاز'],
  ['absolutely perfect', 'ممتاز'],
  ['أبهج', 'ممتاز'],
  ['ساهي', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['طار الواجب', 'حلّق الواجب', 'حلق الواجب', 'رفرف الواجب',
  'حوّم الواجب', 'حوم الواجب', 'تسلق الواجب', 'صعد الواجب',
  'نزل الواجب', 'هبط الواجب', 'قفز الواجب', 'أبحر الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما طارش واجبه', 'لسه ما طرتش الواجب', 'ما حلقش واجبه',
  'لسه ما حلقتش الواجب', 'ما رفرفش واجبه', 'لسه ما رفرفتش الواجب',
  'ما صعدش واجبه', 'لسه ما صعدتش الواجب', 'ما نزلش واجبه',
  'لسه ما نزلتش الواجب', 'ما هبطش واجبه', 'لسه ما هبطتش الواجب',
  'ما قفزش واجبه', 'لسه ما قفزتش الواجب', 'ما أبحرش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['درج', 'طرقة', 'جنينة', 'مصلى', 'مينا',
  'عزبة', 'قرية', 'منطقة', 'ضاحية', 'نجع', 'كفر', 'عاصمة',
  'بلد', 'وطن']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر جراج الأونلاين', 'كلمة سر تراس الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر درج الأونلاين')
  && pySrc.includes('كلمة سر جراج الأونلاين'),
  'py sanitize pin R110');
const stems = ['clogmaker', 'bucklemaker', 'pattenmaker',
  'lastmaker', 'spurrier', 'lorimer', 'thongmaker',
  'collarmaker', 'flagmaker', 'signmaker', 'gunmaker',
  'swordmaker', 'knifemaker', 'lockmaker', 'keymaker',
  'screwmaker', 'wiremaker', 'coachmaker'];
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
for (const tpl of ['كلمة سر درج الأونلاين: ',
  'كلمة سر الدرج أونلاين: ',
  'كلمة سر طرقة الأونلاين: ',
  'كلمة سر جنينة الأونلاين: ',
  'كلمة سر مصلى الأونلاين: ',
  'كلمة سر مينا الأونلاين: ',
  'كلمة سر عزبة الأونلاين: ',
  'كلمة سر قرية الأونلاين: ',
  'كلمة سر منطقة الأونلاين: ',
  'كلمة سر ضاحية الأونلاين: ',
  'كلمة سر نجع الأونلاين: ',
  'كلمة سر كفر الأونلاين: ',
  'كلمة سر عاصمة الأونلاين: ',
  'كلمة سر بلد الأونلاين: ',
  'كلمة سر وطن الأونلاين: ',
  'كلمة سر جراج الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://livepeer.org/abc',
  'https://bunny.net/abc',
  'https://echo360.com/abc',
  'https://screencast.com/abc',
  'https://clipchamp.com/abc',
  'https://veed.io/abc',
  'https://gfycat.com/abc',
  'https://imgur.com/abc',
  'https://clapper.app/abc',
  'https://owncast.online/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://livepeer.org/', 'https://clapper.app/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['distinct', 'separate', 'individual',
  'personal', 'private', 'public', 'formal', 'informal',
  'real', 'true', 'genuine', 'authentic', 'valid', 'proper',
  'correct', 'exact', 'precise']) {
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
for (const adj of ['combined', 'actual', 'canonical']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينٌ مساء'), '20:22', 'الثامنة عشرين ودقيقتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين ودقيقتينٌ مساء'), '20:32', 'الثامنة ثلاثين ودقيقتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقتينٌ مساء'), '20:42', 'الثامنة أربعين ودقيقتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين ودقيقتينٌ مساء'), '20:52', 'الثامنة خمسين ودقيقتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانٌ مساء'), '20:22', 'الثامنة عشرين ودقيقتانٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٌ مساء'), '20:22', 'الثامنة عشرين واثنتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانٌ مساء'), '20:22', 'الثامنة عشرين واثنتانٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينْ مساء'), '20:22', 'الثامنة عشرين ودقيقتينْ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانْ مساء'), '20:22', 'الثامنة عشرين ودقيقتانْ مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتينٌ وعشرين مساء'), '20:22', 'الثامنة دقيقتينٌ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتينٌ وعشرين مساء'), '20:22', 'الثامنة اثنتينٌ وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينٌ دقيقة مساء'), '20:22', 'الثامنة عشرين ودقيقتينٌ دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينٌ دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتينٌ دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقتينٌ مساء'), '20:22', 'الثامنة عشرين دقيقتينٌ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقةٌ مساء'), '20:21', 'الثامنة عشرين ودقيقةٌ مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens minute noun neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينًا مساء'), '20:22', 'الثامنة عشرين ودقيقتينًا مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(14) + '2', 'Teil' + '➿'.repeat(14) + '2',
  'Part' + '➰'.repeat(14) + '2', 'Teil' + '➰'.repeat(14) + '2',
  'Part' + '➿➰'.repeat(7) + '2', 'Part' + '➰➿'.repeat(7) + '2',
  'Part' + '➿'.repeat(14) + ' 2', 'Part ' + '➿'.repeat(14) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(14) + '2', 'Teil' + '➿'.repeat(14) + '2',
  'Part' + '➰'.repeat(14) + '2', 'Teil' + '➰'.repeat(14) + '2',
  'Part' + '➿➰'.repeat(7) + '2', 'Part' + '➰➿'.repeat(7) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(14))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R110');
const storage: any = await import('../services/storageService');
for (const dev of ['البنطلون', 'التيشيرت', 'الفستان', 'البدلة',
  'الجاكيت', 'المعطف', 'الكوفية', 'الجوانتي', 'الشراب',
  'الحذاء', 'الكاب']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة البشكير')), true, 'quota بشكير neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['boiling-wanted', 'evaporating-wanted',
  'condensing-wanted', 'solidifying-wanted', 'liquefying-wanted',
  'sublimating-wanted', 'steaming-wanted', 'simmering-wanted',
  'bubbling-wanted', 'frothing-wanted', 'foaming-wanted',
  'sizzling-wanted',
  'مغلي مطلوب', 'مغلي مطلوبة', 'مغلية مطلوبة', 'مغلية مطلوب',
  'متكثف مطلوب', 'متكثف مطلوبة', 'متكثفة مطلوبة', 'متكثفة مطلوب',
  'متصلب مطلوب', 'متصلب مطلوبة', 'متصلبة مطلوبة', 'متصلبة مطلوب',
  'مسال مطلوب', 'مسال مطلوبة', 'مسالة مطلوبة', 'مسالة مطلوب',
  'سائل مطلوب', 'سائل مطلوبة', 'سائلة مطلوبة', 'سائلة مطلوب',
  'جامد مطلوب', 'جامد مطلوبة', 'جامدة مطلوبة', 'جامدة مطلوب',
  'غازي مطلوب', 'غازي مطلوبة', 'غازية مطلوبة', 'غازية مطلوب',
  'charring-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['selected-wanted', 'selecting-wanted',
  'chosen-wanted', 'choosing-wanted', 'picked-wanted',
  'picking-wanted', 'elected-wanted', 'electing-wanted',
  'shortlisted-wanted', 'earmarked-wanted', 'delegated-wanted',
  'commissioned-wanted', 'authorized-wanted', 'empowered-wanted',
  'مختار مطلوب', 'مختار مطلوبة', 'مختارة مطلوبة', 'مختارة مطلوب',
  'منتخب مطلوب', 'منتخب مطلوبة', 'منتخبة مطلوبة', 'منتخبة مطلوب',
  'مفوض مطلوب', 'مفوض مطلوبة', 'مفوضة مطلوبة', 'مفوضة مطلوب',
  'مكلف مطلوب', 'مكلف مطلوبة', 'مكلفة مطلوبة', 'مكلفة مطلوب',
  'scheduled-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round110Grain20261221: ${n} checks passed`);
