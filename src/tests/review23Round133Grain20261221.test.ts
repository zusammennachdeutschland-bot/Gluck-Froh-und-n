import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R133 Grain/Zoom/sync/OTA/storage — NEW beyond R131+R132
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued stays partial, not recounted):
 * (1) What we … each/every quarter/trimester/school year/
 *     academic year/lecture/tutorial/workshop/meeting, each
 *     school day; اللي … في ربع السنة/الترم, في إجازة
 *     الصيف/الشتا/الربيع/الخريف اللي فاتت.
 * (2) <sound> homework workbook/textbook/notebook/journal/
 *     diary/flashcards/sentences/words/letters/numbers/
 *     dialogue/summary/questions/answers/problems/examples/
 *     notes/preparation/study/training/mission/quest/
 *     adventure/game/puzzle + politics/theatre/theater/
 *     painting/drawing/sculpture/photography/film/cinema/
 *     prose/fiction/nonfiction/mathematics/calculus/
 *     statistics/trigonometry/informatics/medicine/law/
 *     marketing/accounting/finance/management/theology/
 *     linguistics/phonetics/phonology/morphology/syntax/
 *     semantics/pragmatics.
 * (3) حنين/رحيم/مبتسم/سعيد/فرحان/مبسوط/راضي/قانع/شاكر/حامد/
 *     عادل/منصف/فاهم/نظيف/جميل/وسيم/حلو/ظريف/خفيف (جيد).
 * (4) hwDone بكل سهولة/حماس/جدية/اهتمام/تركيز/هدوء/ثقة/فرح/
 *     سعادة/حب/شغف/إتقان/دقة/عناية/حرص/نشاط/طاقة, بمنتهى
 *     السهولة, العصر/المغرب/العشا kin + negations.
 * (5) 24–25-word venues (sweep {0,22}), bare 24-word venue,
 *     الدخول قرب/أمام/خلف/وراء/فوق/تحت/داخل/خارج/حول/إزاء/
 *     حيال/تلقاء/شطر/قبل/أثناء/خلال/عقب/إثر/منذ/حتى/دون/
 *     غير/سوى/عدا/خلا/حاشا الحلاق login-label kin leaked
 *     Grain+Zoom (+Python).
 * (6) segment/turn *countable/*countably/*countability/
 *     *countableness + Count kin (segmentCountableCount/
 *     segmentHeadcountablyCount/turnWordcountableCount/…)
 *     survived via the *Count exemption; capital Count
 *     metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) depfile/filestore/streamhub/vidcloud/vidoza/upstream/
 *     streamhide/filemoon.to/lulustream/streamwish.to/
 *     filelions.com/vidhide.to/streamruby.to/fembed.net/
 *     streamlare.to/sbembed/streamsb/watchsb/sbplay/sbvideo/
 *     dood.watch/li/la/pm/wf/sh/so/cx/re/yt/si/su bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Bundle/Application/Program/Software/Firmware/
 *     System/Device/Phone/Storage/Disk/Memory requires
 *     space, Bundle needs/demands/wants/requires storage,
 *     No space/storage available.
 * (10) Zoom dual نصفان/نصفين ساعة (60), خمسين/خمسون ساعة
 *     (24) vs خمسين دقيقة (50) disambiguation, accusative
 *     نصفا/نصفا واحدا/واحدا أنصافا, واحدا أخماسا/خمسا
 *     واحدا, سدسا واحدا/واحدا أسداسا, ربعا واحدا/واحدا
 *     أرباعا, ثلثا واحدا/واحدا أثلاثا, اتنين أنصاف/أرباع/
 *     أثلاث ساعة.
 * (11) mirror Part/Teil XXVI–XXIX/XXXI–XXXV/XL, Part XXXI
 *     of XXXI, Teil XXXI von XXXI, الجزء السادس/السابع/
 *     الثامن/التاسع والعشرون, الجزء الحادي/الثاني/الثالث/
 *     الواحد والثلاثون, Part twenty-sixth..twenty-ninth/
 *     thirty-first/second, Teil sechsundzwanzigster/
 *     siebenundzwanzigster/einunddreißigster/
 *     zweiunddreißigster, جزء واحد وثلاثين, جزء الحادي
 *     والثلاثين من الحادي والثلاثين, Part thirty-first of
 *     thirty-first polluted runner group + Python.
 * (12) quota مساحة كاملة/ضيقة/محدودة/قليلة/ناقصة + تخزين/
 *     قرص كامل/ضيق/محدود/قليل/ناقص + ذاكرة كاملة/ضيقة/
 *     محدودة/قليلة/ناقصة, خلص/انتهى/نفد القرص kin.
 * (13) tombstone منمحي/منطفي/منطفئ/خامد/منخمد/منكسر/منهدم/
 *     مبعثر/مشتت/منضغط/متقلص/منحسر/متراجع/منسحب/منصرف/
 *     راحل/مغادر/مسافر/مهاجر/نازح/لاجئ/مشرد/منسي/مهمل/
 *     متروك/مهجور/خالي/فارغ/خاو/أجوف مطلوب(ة) and مختبئ/
 *     متستر/متنكر/متقنع/ملثم/محجب/منقب/مكسو/مطوي/مثني/
 *     منحني/مائل/منحرف/منغلق/انطوائي/خجول/خجلان/مستحي/
 *     حيي/وجل/خائف/قلق/متوتر/مضطرب/مرتبك/محتار/متحير
 *     مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round133Grain20261221.test.ts */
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
for (const l of ['What we learned together each quarter',
  'What we learned together every quarter',
  'What we learned together each trimester',
  'What we learned together every trimester',
  'What we learned together each school year',
  'What we learned together every school year',
  'What we learned together each academic year',
  'What we learned together every academic year',
  'What we learned together each school day',
  'What we learned together each lecture',
  'What we learned together every lecture',
  'What we learned together each tutorial',
  'What we learned together every tutorial',
  'What we learned together each workshop',
  'What we learned together every workshop',
  'What we learned together each meeting',
  'What we learned together every meeting',
  'اللي درسناه مع بعض في ربع السنة',
  'اللي درسناه مع بعض في ربع الترم',
  'اللي درسناه مع بعض في إجازة الصيف اللي فاتت',
  'اللي درسناه مع بعض في إجازة الشتا اللي فاتت',
  'اللي درسناه مع بعض في إجازة الربيع اللي فاتت',
  'اللي درسناه مع بعض في إجازة الخريف اللي فاتت']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['workbook', 'textbook', 'notebook', 'journal',
  'diary', 'flashcards', 'sentences', 'words', 'letters',
  'numbers', 'dialogue', 'summary', 'questions', 'answers',
  'problems', 'examples', 'notes', 'preparation', 'study',
  'training', 'mission', 'quest', 'adventure', 'game',
  'puzzle', 'politics', 'theatre', 'theater', 'painting',
  'drawing', 'sculpture', 'photography', 'film', 'cinema',
  'prose', 'fiction', 'nonfiction', 'mathematics', 'calculus',
  'statistics', 'trigonometry', 'informatics', 'medicine',
  'law', 'marketing', 'accounting', 'finance', 'management',
  'theology', 'linguistics', 'phonetics', 'phonology',
  'morphology', 'syntax', 'semantics', 'pragmatics']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['حنين', 'حنينة', 'رحيم', 'رحيمة',
  'مبتسم', 'مبتسمة', 'سعيد', 'سعيدة', 'فرحان', 'فرحانة',
  'مبسوط', 'مبسوطة', 'راضي', 'راضية', 'قانع', 'قانعة',
  'شاكر', 'شاكرة', 'حامد', 'حامدة', 'عادل', 'عادلة',
  'منصف', 'منصفة', 'فاهم', 'فاهمة', 'نظيف', 'نظيفة',
  'جميل', 'جميلة', 'وسيم', 'وسيمة', 'حلو', 'حلوة',
  'ظريف', 'ظريفة', 'خفيف', 'خفيفة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب بكل سهولة',
  'عمل الواجب بمنتهى السهولة',
  'عمل الواجب بكل حماس', 'عمل الواجب بكل جدية',
  'عمل الواجب بكل اهتمام', 'عمل الواجب بكل تركيز',
  'عمل الواجب بكل هدوء', 'عمل الواجب بكل ثقة',
  'عمل الواجب بكل فرح', 'عمل الواجب بكل سعادة',
  'عمل الواجب بكل حب', 'عمل الواجب بكل شغف',
  'عمل الواجب بكل إتقان', 'عمل الواجب بكل دقة',
  'عمل الواجب بكل عناية', 'عمل الواجب بكل حرص',
  'عمل الواجب بكل نشاط', 'عمل الواجب بكل طاقة',
  'عمل الواجب العصر', 'عمل الواجب المغرب',
  'عمل الواجب العشا']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب بكل سهولة',
  'ما عملش الواجب بكل حماس',
  'ما عملش الواجب العصر',
  'ما عملش الواجب المغرب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 24), venueWords('كلمة سر', 25),
  venueWords('باسورد', 24),
  'الدخول قرب الحلاق الأونلاين',
  'الدخول أمام الحلاق الأونلاين',
  'الدخول خلف الحلاق الأونلاين',
  'الدخول وراء الحلاق الأونلاين',
  'الدخول فوق الحلاق الأونلاين',
  'الدخول تحت الحلاق الأونلاين',
  'الدخول داخل الحلاق الأونلاين',
  'الدخول خارج الحلاق الأونلاين',
  'الدخول حول الحلاق الأونلاين',
  'الدخول إزاء الحلاق الأونلاين',
  'الدخول حيال الحلاق الأونلاين',
  'الدخول تلقاء الحلاق الأونلاين',
  'الدخول شطر الحلاق الأونلاين',
  'الدخول قبل الحلاق الأونلاين',
  'الدخول أثناء الحلاق الأونلاين',
  'الدخول خلال الحلاق الأونلاين',
  'الدخول عقب الحلاق الأونلاين',
  'الدخول إثر الحلاق الأونلاين',
  'الدخول منذ الحلاق الأونلاين',
  'الدخول حتى الحلاق الأونلاين',
  'الدخول دون الحلاق الأونلاين',
  'الدخول غير الحلاق الأونلاين',
  'الدخول سوى الحلاق الأونلاين',
  'الدخول عدا الحلاق الأونلاين',
  'الدخول خلا الحلاق الأونلاين',
  'الدخول حاشا الحلاق الأونلاين'];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 26 /* py bound now {0,84}: stronger than R133 pin, parity with JS */
  && pySrc.includes('قرب|أمام|خلف|وراء|فوق|تحت|داخل|خارج|حول|إزاء|حيال|تلقاء|شطر|قبل|أثناء|خلال|عقب|إثر|منذ|حتى|دون|غير|سوى|عدا|خلا|حاشا')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R133');
const keys = ['segmentCountableCount', 'segmentCountablyCount',
  'turnCountableCount', 'turnCountablyCount',
  'segmentHeadcountableCount', 'segmentHeadcountablyCount',
  'turnWordcountableCount', 'turnWordcountablyCount',
  'segmentCharcountableCount', 'segmentAcountableCount',
  'segmentBcountablyCount', 'turnXcountableCount',
  'segmentCountabilityCount', 'turnCountabilityCount',
  'segmentCountablenessCount', 'segmentUncountableCount',
  'turnUncountableCount', 'segmentNoncountableCount',
  'segmentRecountableCount', 'segmentDiscountableCount'];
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
for (const h of [['depfile', 'com'], ['filestore', 'me'],
['streamhub', 'to'], ['vidcloud', 'co'], ['vidoza', 'net'],
['upstream', 'to'], ['streamhide', 'to'], ['filemoon', 'to'],
['lulustream', 'com'], ['streamwish', 'to'],
['filelions', 'com'], ['vidhide', 'to'], ['streamruby', 'to'],
['fembed', 'net'], ['streamlare', 'to'], ['sbembed', 'com'],
['streamsb', 'net'], ['watchsb', 'com'], ['sbplay', 'org'],
['sbvideo', 'net'], ['dood', 'watch'], ['dood', 'li'],
['dood', 'la'], ['dood', 'pm'], ['dood', 'wf'], ['dood', 'sh'],
['dood', 'so'], ['dood', 'cx'], ['dood', 're'], ['dood', 'yt'],
['dood', 'si'], ['dood', 'su']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['depfile', 'com'], ['streamhub', 'to'],
  ['dood', 'watch']]) {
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
for (const s of ['Bundle requires space: 5 MB',
  'Application requires space: 5 MB',
  'Program requires space: 5 MB',
  'Software requires space: 5 MB',
  'Firmware requires space: 5 MB',
  'System requires space: 5 MB',
  'Device requires space: 5 MB',
  'Phone requires space: 5 MB',
  'Storage requires space: 5 MB',
  'Disk requires space: 5 MB',
  'Memory requires space: 5 MB',
  'Bundle needs space: 5 MB',
  'Bundle demands space: 5 MB',
  'Bundle wants space: 5 MB',
  'Bundle requires storage: 5 MB',
  'No space available: 5 MB',
  'No storage available: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة ونصفان ساعة مساء'), '21:00', 'dual ونصفان ساعة');
eq(zstd.normalize24HourTime('الثامنة ونصفين ساعة مساء'), '21:00', 'dual ونصفين ساعة');
eq(zstd.normalize24HourTime('الثامنة نصفان ساعة مساء'), '21:00', 'bare نصفان ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا نصفان ساعة مساء'), '19:00', 'إلا نصفان ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسين ساعة مساء'), '20:24', 'dual وخمسين ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسون ساعة مساء'), '20:24', 'dual وخمسون ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسين ساعة مساء'), '20:24', 'bare خمسين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا خمسين ساعة مساء'), '19:36', 'إلا خمسين ساعة');
eq(zstd.normalize24HourTime('الثامنة وخمسين دقيقة مساء'), '20:50', 'خمسين دقيقة neighbour');
eq(zstd.normalize24HourTime('الثامنة إلا خمسين دقيقة مساء'), '19:10', 'إلا خمسين دقيقة neighbour');
eq(zstd.normalize24HourTime('الثامنة ونصفا ساعة مساء'), '20:30', 'acc ونصفا ساعة');
eq(zstd.normalize24HourTime('الثامنة نصفا واحدا ساعة مساء'), '20:30', 'acc نصفا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أنصافا ساعة مساء'), '20:30', 'acc واحدا أنصافا ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أنصاف ساعة مساء'), '21:00', 'واتنين أنصاف ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أخماسا ساعة مساء'), '20:12', 'acc واحدا أخماسا ساعة');
eq(zstd.normalize24HourTime('الثامنة خمسا واحدا ساعة مساء'), '20:12', 'acc خمسا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة سدسا واحدا ساعة مساء'), '20:10', 'acc سدسا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أسداسا ساعة مساء'), '20:10', 'acc واحدا أسداسا ساعة');
eq(zstd.normalize24HourTime('الثامنة ربعا واحدا ساعة مساء'), '20:15', 'acc ربعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أرباعا ساعة مساء'), '20:15', 'acc واحدا أرباعا ساعة');
eq(zstd.normalize24HourTime('الثامنة ثلثا واحدا ساعة مساء'), '20:20', 'acc ثلثا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة واحدا أثلاثا ساعة مساء'), '20:20', 'acc واحدا أثلاثا ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أرباع ساعة مساء'), '20:30', 'واتنين أرباع ساعة');
eq(zstd.normalize24HourTime('الثامنة واتنين أثلاث ساعة مساء'), '20:40', 'واتنين أثلاث ساعة');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'عشرين دقيقة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part XXVI', 'Part XXVII', 'Part XXVIII',
  'Part XXIX', 'Part XXXI', 'Part XXXII', 'Part XXXIII',
  'Part XXXIV', 'Part XXXV', 'Part XL', 'Teil XXVI',
  'Teil XXVII', 'Teil XXVIII', 'Teil XXIX', 'Teil XXXI',
  'Teil XXXII', 'Teil XXXIII', 'Part XXXI of XXXI',
  'Teil XXXI von XXXI',
  'الجزء السادس والعشرون', 'الجزء السابع والعشرون',
  'الجزء الثامن والعشرون', 'الجزء التاسع والعشرون',
  'الجزء الحادي والثلاثون', 'الجزء الثاني والثلاثون',
  'الجزء الثالث والثلاثون', 'الجزء الواحد والثلاثين',
  'Part twenty-sixth', 'Part twenty-seventh',
  'Part twenty-eighth', 'Part twenty-ninth',
  'Part thirty-first', 'Part thirty-second',
  'Teil sechsundzwanzigster', 'Teil siebenundzwanzigster',
  'Teil einunddreißigster', 'Teil zweiunddreißigster',
  'جزء واحد وثلاثين',
  'جزء الحادي والثلاثين من الحادي والثلاثين',
  'Part thirty-first of thirty-first']) {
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
ok(pySrc.includes('Part XXXI')
  && pySrc.includes('الجزء الحادي والثلاثون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R133');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة كاملة', 'تخزين كامل', 'قرص كامل',
  'ذاكرة كاملة', 'مساحة ضيقة', 'تخزين ضيق', 'قرص ضيق',
  'ذاكرة ضيقة', 'مساحة محدودة', 'تخزين محدود', 'قرص محدود',
  'ذاكرة محدودة', 'مساحة قليلة', 'تخزين قليل', 'قرص قليل',
  'ذاكرة قليلة', 'مساحة ناقصة', 'تخزين ناقص', 'قرص ناقص',
  'ذاكرة ناقصة', 'خلص القرص', 'انتهى القرص', 'نفد القرص']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['منمحي', 'منمحية'], ['منطفي', 'منطفية'], ['منطفئ', 'منطفئة'],
  ['خامد', 'خامدة'], ['منخمد', 'منخمدة'], ['منكسر', 'منكسرة'],
  ['منهدم', 'منهدمة'], ['مبعثر', 'مبعثرة'], ['مشتت', 'مشتتة'],
  ['منضغط', 'منضغطة'], ['متقلص', 'متقلصة'], ['منحسر', 'منحسرة'],
  ['متراجع', 'متراجعة'], ['منسحب', 'منسحبة'], ['منصرف', 'منصرفة'],
  ['راحل', 'راحلة'], ['مغادر', 'مغادرة'], ['مسافر', 'مسافرة'],
  ['مهاجر', 'مهاجرة'], ['نازح', 'نازحة'], ['لاجئ', 'لاجئة'],
  ['مشرد', 'مشردة'], ['منسي', 'منسية'], ['مهمل', 'مهملة'],
  ['متروك', 'متروكة'], ['مهجور', 'مهجورة'], ['خالي', 'خالية'],
  ['فارغ', 'فارغة'], ['خاو', 'خاوية'], ['أجوف', 'جوفاء']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['مختبئ', 'مختبئة'], ['متستر', 'متسترة'], ['متنكر', 'متنكرة'],
  ['متقنع', 'متقنعة'], ['ملثم', 'ملثمة'], ['محجب', 'محجبة'],
  ['منقب', 'منقبة'], ['مكسو', 'مكسوة'], ['مطوي', 'مطوية'],
  ['مثني', 'مثنية'], ['منحني', 'منحنية'], ['مائل', 'مائلة'],
  ['منحرف', 'منحرفة'], ['منغلق', 'منغلقة'], ['انطوائي', 'انطوائية'],
  ['خجول', 'خجولة'], ['خجلان', 'خجلانة'], ['مستحي', 'مستحية'],
  ['حيي', 'حيية'], ['وجل', 'وجلة'], ['خائف', 'خائفة'],
  ['قلق', 'قلقة'], ['متوتر', 'متوترة'], ['مضطرب', 'مضطربة'],
  ['مرتبك', 'مرتبكة'], ['محتار', 'محتارة'], ['متحير', 'متحيرة']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round133Grain20261221: ${n} checks passed`);
