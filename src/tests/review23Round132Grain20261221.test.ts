import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R132 Grain/Zoom/sync/OTA/storage — NEW beyond R130+R131
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … each weekday/fortnight, every semester/unit/
 *     course; اللي … في بداية/نهاية/منتصف الأسبوع/الترم/السنة,
 *     في إجازة نص/آخر السنة اللي فاتت.
 * (2) <sound> homework homework/homeworks/schoolwork/seatwork/
 *     busywork/fieldwork/labwork/groupwork/pairwork/teamwork/
 *     artwork/paperwork/pottery/calligraphy/typing/coding/
 *     programming/robotics/astronomy/geology/ecology/botany/
 *     zoology.
 * (3) مبدع/مبتكر/جريء/واثق/متفائل/حساس/أصيل/لماح/حاضر/
 *     متشجع/سباق/طليعي/متقدم/متفوق/متميز/لامع/بارع/ماهر/
 *     حاذق/موهوب/عبقري/نابغة/فذ/استثنائي/رائع/مذهل/مبهر/
 *     خارق/أسطوري/بطل/نجم/متألق/مشرق/ساطع (جيد).
 * (4) hwDone كله صح/مظبوط, بدون/من غير أخطاء/غلطات, فورا,
 *     في نفس اليوم/الليلة, تاني يوم, الليلة اللي فاتت,
 *     مظبوط/صح, زي ما طلبت/قلت, أحسن حاجة, ولا غلطة,
 *     صفر أخطاء + negations.
 * (5) 22–23-word venues (sweep {0,20}), bare 22-word venue,
 *     الدخول/دخول تحت إشراف/رعاية/مسؤولية, عن يد, صوب/نحو/
 *     تجاه/قبالة الحلاق login-label kin leaked Grain+Zoom
 *     (+Python).
 * (6) segment/turn *counting/*counter + Count kin
 *     (segmentCountingCount/segmentHeadcounterCount/
 *     turnWordcountingCount/…) survived via the *Count
 *     exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) uploaded.to/streamwish/filelions/vidhide/streamruby/
 *     luluvdo/fembed/streamlare/vup.to/share-online bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Archive/Installer/Binary/Payload/Artifact/Asset/
 *     Resource/Module/Component/Image/Snapshot requires/needs
 *     space/storage, Update/Version/Archive demands/wants.
 * (10) Zoom dual سبعين/سبعان/ثمنين/ثمنان/تسعين/تسعان/عشران/
 *     سدسين/سدسان/خمسان/ربعان/ثلثان ساعة, accusative واحدا
 *     أسباعا/سبعا واحدا/ثمنا واحدا/واحدًا أسباعًا kin,
 *     اتنين أسباع/أثمان/أتساع/أعشار/أسداس/أخماس ساعة.
 * (11) mirror Part/Teil XXI–XXV/XXX, Part XXI of XXI,
 *     Teil XXI von XXI, الجزء الحادي/الثاني/الثالث والعشرون,
 *     الجزء الواحد والعشرين, Part twenty-first/second,
 *     Teil einundzwanzigster/zweiundzwanzigster, جزء واحد
 *     وعشرين, جزء الحادي والعشرين من الحادي والعشرين,
 *     Part twenty-first of twenty-first polluted runner
 *     group + Python.
 * (12) quota لا يوجد مساحة/تخزين, تخزين/قرص منعدم, ذاكرة
 *     منعدمة, بدون/لا تخزين/ذاكرة, تخزين/ذاكرة خلص(ت),
 *     مساحة/التخزين صفر, مساحة منتهية/نافدة kin,
 *     القرص انتهى.
 * (13) tombstone متلاشي/مضمحل/منطمس/مندرس/منسحق/منسوخ/
 *     مبطل/زاهق/هالك/تالف/غابر/آفل/ساقط مطلوب(ة) and
 *     مختفي/محتجب/متواري/غافي/شارد/تائه/حائر/متردد/
 *     متخاذل/متراخي/متقاعس/متهاون مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round132Grain20261221.test.ts */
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
for (const l of ['What we learned together each weekday',
  'What we learned together each fortnight',
  'What we learned together every semester',
  'What we learned together every unit',
  'What we learned together every course',
  'اللي درسناه مع بعض في بداية الأسبوع',
  'اللي درسناه مع بعض في نهاية الأسبوع',
  'اللي درسناه مع بعض في بداية الترم',
  'اللي درسناه مع بعض في نهاية الترم',
  'اللي درسناه مع بعض في بداية السنة',
  'اللي درسناه مع بعض في نهاية السنة',
  'اللي درسناه مع بعض في منتصف الأسبوع',
  'اللي درسناه مع بعض في منتصف الترم',
  'اللي درسناه مع بعض في منتصف السنة',
  'اللي درسناه مع بعض في إجازة نص السنة اللي فاتت',
  'اللي درسناه مع بعض في إجازة آخر السنة اللي فاتت']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['homework', 'homeworks', 'schoolwork',
  'seatwork', 'busywork', 'fieldwork', 'labwork', 'groupwork',
  'pairwork', 'teamwork', 'artwork', 'paperwork', 'pottery',
  'calligraphy', 'typing', 'coding', 'programming', 'robotics',
  'astronomy', 'geology', 'ecology', 'botany', 'zoology']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['مبدع', 'مبدعة', 'مبتكر', 'مبتكرة',
  'جريء', 'جريئة', 'واثق', 'واثقة', 'متفائل', 'متفائلة',
  'حساس', 'حساسة', 'أصيل', 'أصيلة', 'لماح', 'لماحة',
  'حاضر', 'حاضرة', 'متشجع', 'متشجعة', 'سباق', 'سباقة',
  'طليعي', 'طليعية', 'متقدم', 'متفوق', 'متفوقة', 'متميز',
  'متميزة', 'لامع', 'لامعة', 'بارع', 'بارعة', 'ماهر',
  'ماهرة', 'حاذق', 'حاذقة', 'موهوب', 'موهوبة', 'عبقري',
  'عبقرية', 'نابغة', 'فذ', 'فذة', 'استثنائي', 'استثنائية',
  'رائع', 'رائعة', 'مذهل', 'مذهلة', 'مبهر', 'مبهرة',
  'خارق', 'خارقة', 'أسطوري', 'أسطورية', 'بطل', 'بطلة',
  'نجم', 'نجمة', 'متألق', 'متألقة', 'مشرق', 'مشرقة',
  'ساطع', 'ساطعة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب كله صح',
  'عمل الواجب بدون أخطاء', 'عمل الواجب من غير أخطاء',
  'عمل الواجب فورا', 'عمل الواجب فورًا',
  'عمل الواجب في نفس اليوم', 'عمل الواجب تاني يوم',
  'عمل الواجب مظبوط', 'عمل الواجب صح',
  'عمل الواجب في نفس الليلة', 'عمل الواجب الليلة اللي فاتت',
  'عمل الواجب من غير غلطات', 'عمل الواجب بدون غلطات',
  'عمل الواجب كله مظبوط', 'عمل الواجب زي ما طلبت',
  'عمل الواجب زي ما قلت', 'عمل الواجب أحسن حاجة',
  'عمل الواجب ولا غلطة', 'عمل الواجب صفر أخطاء']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب كله صح',
  'ما عملش الواجب فورا',
  'ما عملش الواجب في نفس اليوم',
  'ما عملش الواجب ولا غلطة']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 22), venueWords('كلمة سر', 23),
  venueWords('باسورد', 22),
  'الدخول تحت إشراف الحلاق الأونلاين',
  'دخول تحت إشراف الحلاق الأونلاين',
  'الدخول تحت رعاية الحلاق الأونلاين',
  'الدخول تحت مسؤولية الحلاق الأونلاين',
  'الدخول عن يد الحلاق الأونلاين',
  'دخول عن يد الحلاق الأونلاين',
  'الدخول صوب الحلاق الأونلاين',
  'الدخول نحو الحلاق الأونلاين',
  'الدخول تجاه الحلاق الأونلاين',
  'الدخول قبالة الحلاق الأونلاين'];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  // (7) glued: no colon/space between label and token. Bare
  // Arabic-script venue is safe: venue letters end where the
  // Latin/digit token begins.
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 24 /* py bound now {0,84}: stronger than R132 pin, parity with JS */
  && pySrc.includes('تحت إشراف|تحت رعاية|تحت مسؤولية|عن يد|صوب|نحو|تجاه|قبالة')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R132');
const keys = ['segmentCountingCount', 'segmentCounterCount',
  'turnCountingCount', 'turnCounterCount',
  'segmentHeadcountingCount', 'segmentHeadcounterCount',
  'turnWordcountingCount', 'turnWordcounterCount',
  'segmentCharcountingCount', 'segmentAcountingCount',
  'segmentBcounterCount', 'turnXcountingCount'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentHeadcountCount: 9, segment_head_count: 7, return: 'T' };
for (const k of keys) entity[k] = 'T';
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) eq(clean[k], undefined, `privacy ${k} stripped`);
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentHeadcountCount, 9, 'privacy segmentHeadcountCount kept');
eq(clean.segment_head_count, 7, 'privacy segment_head_count kept');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['uploaded', 'to'], ['streamwish', 'com'],
['filelions', 'to'], ['vidhide', 'com'], ['streamruby', 'com'],
['luluvdo', 'com'], ['fembed', 'com'], ['streamlare', 'com'],
['vup', 'to'], ['share-online', 'biz']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['uploaded', 'to'], ['streamwish', 'com'],
  ['share-online', 'biz']]) {
  const u = SCH + h.join('.') + '/';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText(SCH + 'drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
for (const h of [['youtube', 'com'], ['facebook', 'com'],
  ['instagram', 'com'], ['tiktok', 'com'],
  ['cloudflarestream', 'com'], ['mediadelivery', 'net'],
  ['invideo', 'io'], ['x', 'com'], ['mega', 'nz'],
  ['dropbox', 'com']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link bare-path stays excluded ${u}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Archive requires space: 5 MB',
  'Installer requires space: 5 MB',
  'Binary requires space: 5 MB',
  'Payload requires space: 5 MB',
  'Artifact requires space: 5 MB',
  'Asset requires space: 5 MB',
  'Resource requires space: 5 MB',
  'Module requires space: 5 MB',
  'Component requires space: 5 MB',
  'Image requires space: 5 MB',
  'Snapshot requires space: 5 MB',
  'Archive needs storage: 5 MB',
  'Installer needs space: 5 MB',
  'Update demands space: 5 MB',
  'Version demands space: 5 MB',
  'Archive demands storage: 5 MB',
  'Update wants space: 5 MB',
  'Version wants storage: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وسبعين ساعة مساء'), '20:17', 'dual وسبعين ساعة');
eq(zstd.normalize24HourTime('الثامنة وسبعان ساعة مساء'), '20:17', 'dual وسبعان ساعة');
eq(zstd.normalize24HourTime('الثامنة وثمنين ساعة مساء'), '20:15', 'dual وثمنين ساعة');
eq(zstd.normalize24HourTime('الثامنة وثمنان ساعة مساء'), '20:15', 'dual وثمنان ساعة');
eq(zstd.normalize24HourTime('الثامنة وتسعين ساعة مساء'), '20:13', 'dual وتسعين ساعة');
eq(zstd.normalize24HourTime('الثامنة وتسعان ساعة مساء'), '20:13', 'dual وتسعان ساعة');
eq(zstd.normalize24HourTime('الثامنة وعشران ساعة مساء'), '20:12', 'dual وعشران ساعة');
eq(zstd.normalize24HourTime('الثامنة وسدسين ساعة مساء'), '20:20', 'dual وسدسين ساعة');
eq(zstd.normalize24HourTime('الثامنة وسدسان ساعة مساء'), '20:20', 'dual وسدسان ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسان ساعة مساء'), '20:24', 'dual وخمسان ساعة');
eq(zstd.normalize24HourTime('الثامنة وربعان ساعة مساء'), '20:30', 'dual وربعان ساعة');
eq(zstd.normalize24HourTime('الثامنة وثلثان ساعة مساء'), '20:40', 'dual وثلثان ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا سبعين ساعة مساء'), '19:43', 'إلا سبعين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا ثمنين ساعة مساء'), '19:45', 'إلا ثمنين ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعين ساعة مساء'), '20:17', 'bare سبعين ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أسباعا ساعة مساء'), '20:09', 'acc واحدا أسباعا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أثمانا ساعة مساء'), '20:08', 'acc واحدا أثمانا ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعا واحدا ساعة مساء'), '20:09', 'acc سبعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمنا واحدا ساعة مساء'), '20:08', 'acc ثمنا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة تسعا واحدا ساعة مساء'), '20:07', 'acc تسعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرا واحدا ساعة مساء'), '20:06', 'acc عشرا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدًا أسباعًا ساعة مساء'), '20:09', 'acc واحدًا أسباعًا ساعة');
eq(zstd.normalize24HourTime('الثامنة سبعًا واحدًا ساعة مساء'), '20:09', 'acc سبعًا واحدًا ساعة');
eq(zstd.normalize24HourTime('الثامنة ثمنًا واحدًا ساعة مساء'), '20:08', 'acc ثمنًا واحدًا ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أسباع ساعة مساء'), '20:17', 'واتنين أسباع ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أثمان ساعة مساء'), '20:15', 'واتنين أثمان ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أتساع ساعة مساء'), '20:13', 'واتنين أتساع ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أعشار ساعة مساء'), '20:12', 'واتنين أعشار ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أسداس ساعة مساء'), '20:20', 'واتنين أسداس ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أخماس ساعة مساء'), '20:24', 'واتنين أخماس ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part XXI', 'Part XXII', 'Part XXIII',
  'Part XXIV', 'Part XXV', 'Part XXX', 'Teil XXI', 'Teil XXII',
  'Teil XXIII', 'Part XXI of XXI', 'Teil XXI von XXI',
  'الجزء الحادي والعشرون', 'الجزء الثاني والعشرون',
  'الجزء الثالث والعشرون', 'الجزء الواحد والعشرين',
  'Part twenty-first', 'Part twenty-second',
  'Teil einundzwanzigster', 'Teil zweiundzwanzigster',
  'جزء واحد وعشرين',
  'جزء الحادي والعشرين من الحادي والعشرين',
  'Part twenty-first of twenty-first']) {
  const t = 'Friday - 20:20 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
  const t2 = 'Friday - 20:20 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t2)?.groupName, 'Gruppe A', `mirror runner dash suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t2), true, `mirror core dash suffix ${suf}`);
}
for (const t of ['Friday - 20:20 - Gruppe A [جزء+2]',
  'Friday - 20:20 - Gruppe A {جزء=2}',
  'Gruppe A الجزء الثاني']) {
  eq(core.isStandardizedMirrorTitle(t), false, `mirror terminal core ${t}`);
  eq(common.parseStandardizedMirrorTitle(t), null, `mirror terminal runner ${t}`);
}
ok(pySrc.includes('Part XXI')
  && pySrc.includes('الجزء الحادي والعشرون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R132');
const storage: any = await import('../services/storageService');
for (const m of ['لا يوجد مساحة', 'لا يوجد تخزين',
  'تخزين منعدم', 'قرص منعدم', 'ذاكرة منعدمة',
  'بدون تخزين', 'لا تخزين', 'بدون ذاكرة', 'لا ذاكرة',
  'لا توجد ذاكرة', 'تخزين خلص', 'ذاكرة خلصت',
  'مساحة صفر', 'التخزين صفر', 'مساحة منتهية',
  'تخزين منتهي', 'قرص منتهي', 'ذاكرة منتهية',
  'القرص انتهى', 'مساحة نافدة', 'تخزين نافد']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['متلاشي مطلوب', 'متلاشي مطلوبة', 'متلاشية مطلوبة', 'متلاشية مطلوب',
  'مضمحل مطلوب', 'مضمحل مطلوبة', 'مضمحلة مطلوبة', 'مضمحلة مطلوب',
  'منطمس مطلوب', 'منطمس مطلوبة', 'منطمسة مطلوبة', 'منطمسة مطلوب',
  'مندرس مطلوب', 'مندرس مطلوبة', 'مندرسة مطلوبة', 'مندرسة مطلوب',
  'منسحق مطلوب', 'منسحق مطلوبة', 'منسحقة مطلوبة', 'منسحقة مطلوب',
  'منسوخ مطلوب', 'منسوخ مطلوبة', 'منسوخة مطلوبة', 'منسوخة مطلوب',
  'مبطل مطلوب', 'مبطل مطلوبة', 'مبطلة مطلوبة', 'مبطلة مطلوب',
  'زاهق مطلوب', 'زاهق مطلوبة', 'زاهقة مطلوبة', 'زاهقة مطلوب',
  'هالك مطلوب', 'هالك مطلوبة', 'هالكة مطلوبة', 'هالكة مطلوب',
  'تالف مطلوب', 'تالف مطلوبة', 'تالفة مطلوبة', 'تالفة مطلوب',
  'غابر مطلوب', 'غابر مطلوبة', 'غابرة مطلوبة', 'غابرة مطلوب',
  'آفل مطلوب', 'آفل مطلوبة', 'آفلة مطلوبة', 'آفلة مطلوب',
  'ساقط مطلوب', 'ساقط مطلوبة', 'ساقطة مطلوبة', 'ساقطة مطلوب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['مختفي مطلوب', 'مختفي مطلوبة', 'مختفية مطلوبة', 'مختفية مطلوب',
  'محتجب مطلوب', 'محتجب مطلوبة', 'محتجبة مطلوبة', 'محتجبة مطلوب',
  'متواري مطلوب', 'متواري مطلوبة', 'متوارية مطلوبة', 'متوارية مطلوب',
  'غافي مطلوب', 'غافي مطلوبة', 'غافية مطلوبة', 'غافية مطلوب',
  'شارد مطلوب', 'شارد مطلوبة', 'شاردة مطلوبة', 'شاردة مطلوب',
  'تائه مطلوب', 'تائه مطلوبة', 'تائهة مطلوبة', 'تائهة مطلوب',
  'حائر مطلوب', 'حائر مطلوبة', 'حائرة مطلوبة', 'حائرة مطلوب',
  'متردد مطلوب', 'متردد مطلوبة', 'مترددة مطلوبة', 'مترددة مطلوب',
  'متخاذل مطلوب', 'متخاذل مطلوبة', 'متخاذلة مطلوبة', 'متخاذلة مطلوب',
  'متراخي مطلوب', 'متراخي مطلوبة', 'متراخية مطلوبة', 'متراخية مطلوب',
  'متقاعس مطلوب', 'متقاعس مطلوبة', 'متقاعسة مطلوبة', 'متقاعسة مطلوب',
  'متهاون مطلوب', 'متهاون مطلوبة', 'متهاونة مطلوبة', 'متهاونة مطلوب']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round132Grain20261221: ${n} checks passed`);
