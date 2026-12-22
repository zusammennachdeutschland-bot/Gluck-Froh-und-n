import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R138 Grain/Zoom/sync/OTA/storage — NEW beyond R136+R137
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * أنصافا أربعة و120 + أثلاثا/أنصافا خمسا و100/و150 downstream
 * partials, مساحة متبقية alone not quota — not recounted):
 * (1) What we … each/every birthday/wedding/graduation/audition/
 *     interview/appointment/deadline/milestone/episode/volume/
 *     edition/issue/article/paragraph/sentence/question/answer/
 *     example/dialogue/conversation/debate/argument/speech/
 *     anniversary/reunion/funeral/word/letter/number/sound/voice/
 *     picture/image/photo/drawing/painting/poem/rhyme/joke/
 *     riddle/puzzle/card/board/screen/window/door/room/hall/
 *     garden/park/street/city/village kin; اللي … في <two words>
 *     كاملين/كاملتين/كاملا/بالكامل/بأكمله/بأكملها/كله/تماما +
 *     في <three words> كامل kin (في فصل الدراسي كامل already
 *     worked, neighbour).
 * (2) <sound> homework -ment/-ance kin (movement..torment,
 *     importance..vigilance; management/assignment/dance/finance/
 *     science already-shaped, swapped out).
 * (3) لوذعي/مطمئن/مبتهج/مسرور/راض/قنوع/نقي/صافي/واضح/جلي/
 *     ظاهر/بارز/زاه/جذاب/مقرب/غال/راق/سام/عال/منيف/باسق/
 *     شاهق/مستقر/دائم/باق/خالد (جيد).
 * (4) hwDone بين الحصص/بسرعة جدا/واحدة واحدة/خطوة خطوة/سؤال
 *     سؤال/صفحة صفحة/من فوق لتحت/من تحت لفوق/يمين لشمال/شمال
 *     ليمين/وهو راجع/وهو رايح/أول ما صحي/وهو مبسوط/وهو تعبان/
 *     وهو نعسان/في الويك إند/ليلة الامتحان/من غير ما ينسى/من
 *     غير ما يغلط/بتركيز عالي/وهو مركز/بالقلم الرصاص/بالقلم
 *     الجاف/مرتين/تلات مرات/مرة واحدة/مرتين ورا بعض/كل يوم/
 *     كل أسبوع/كل مرة/دايما/بعد معاده بشوية/في أوضة النوم/وهو
 *     بياكل/وهو بيشرب/وهو بيلعب/وهو بيتفرج/أول الليل kin +
 *     negations.
 * (5) 34-word venues (sweep {0,32}), bare 34-word venue,
 *     الدخول حين/قبلما/أمسى/أضحى/مازال/هو/هي/هم/هن/أنا/نحن/
 *     أنت/أنتم/أنتن/إياه/إياها/إياهم/تجاهه/جانبه/قربه/ذو/
 *     ذات/أولو/أولات/أي/أية/هكذا/هناك/هنا/ثمة/أين/كل/جميع/
 *     عامة/كافة/قاطبة/أجمع/أكتع/أبصع/أبتع/نفس/عين/كلا/كلتا/
 *     أيها/أيتها/يا/أيا/هيا/وا/آه/أف/وي/ويل/ويح/ويس/ويب/مه/
 *     صه/إيه/هيهات/شتان/سرعان/وشكان/رويد/عليك/إليك/دونك/
 *     عندك/مكانك/أمامك/وراءك/خلفك/يمينك/شمالك/فوقك/تحتك/
 *     حولك/تجاهك/نحوك/جانبك/قربك/قبلك/معك/فيك/منك/عنك الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countinger/*countingest kin survived via
 *     the *Count exemption; capital Count metadata kept
 *     (*countings/*countingly/*countering already stripped).
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .online/.site/.website/.space bare
 *     links unharvestable (filelions.online already worked,
 *     neighbour; youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA School(s)/Course(s)/Session(s)/Lecture(s)/
 *     Paragraph(s)/Text(s)/Book(s)/Listening/Speaking/Reading/
 *     Writing/Pronunciation/Dictation/Translation/Folder(s)/
 *     Update(s)/Version(s)/Release(s)/Build(s)/Library/
 *     Libraries/Collection(s)/Playlist(s)/Channel(s)/Account(s)/
 *     Profile(s)/Member(s)/Guardian(s)/Tutor(s)/Mentor(s)/
 *     Coach(es)/Trainer(s)/Instructor(s)/Principal(s)/
 *     Director(s)/Manager(s)/Admin(s)/Staff/Team(s)/
 *     Department(s)/Subject(s)/Section(s)/Part(s)/Segment(s)/
 *     Module(s)/Block(s)/Cycle(s)/Round(s)/Season(s)/Period(s)/
 *     Term(s)/Semester(s)/Quarter(s)/Year(s)/Month(s)/Week(s)/
 *     Day(s)/Hour(s)/Minute(s)/Second(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/أخماسا/
 *     أسداسا/أرباعا/أثمانا/أتساعا/أعشارا خمسا/خمسة/خمس/خمسه
 *     ساعة (وإلا …) — ثلاثا/أربعة forms already worked, swapped
 *     fresh; أثلاثا خمسا (100) + أنصافا خمسا (150) partial:
 *     و100/و150 downstream unhandled, not counted.
 * (11) mirror Part/Teil LXXI–LXXX, Part LXXI of LXXI, Teil LXXI
 *     von LXXI, الجزء الرابع..التاسع والستون, الجزء السبعون/
 *     الحادي/الثاني/الثالث والسبعون, Part seventy-first..
 *     eightieth, Teil einundsiebzigster..achtzigster, جزء واحد..
 *     تسعة وستين/سبعين/واحد وسبعين polluted runner group +
 *     Python.
 * (12) quota مساحة/ذاكرة متبقية ضعيفة/بسيطة/محدودة/ناقصة/
 *     شحيحة/ضئيلة/هزيلة/تافهة/معدومة/صفر/منعدمة/غير كافية/
 *     مش كفاية/ما تكفيش/على القد/يدوب/بالعافية/بالكاد/بصعوبة/
 *     قربت تخلص/هتخلص/على وشك النفاد/مهددة + تخزين/قرص متبقي
 *     ضعيف/محدود kin (مساحة متبقية alone NOT quota: semantics,
 *     negative pinned).
 * (13) tombstone ناشف/متيبس/باهت/شاحب/ذاهب/هارب/فار/غائب/
 *     متغيب/مشلول/منقض/منته/نافد/مبعد/مضيع/مهدور/منثر/مذرو
 *     مطلوب(ة) and راسخ/مستديم/متصل/مرتبط/ملتحق/ظاهر/بارز/
 *     واضح/بين/جلي/نزيل/ضيف مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round138Grain20261221.test.ts */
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
for (const w of ['birthday', 'wedding', 'graduation', 'audition',
  'interview', 'appointment', 'deadline', 'milestone', 'episode',
  'volume', 'edition', 'issue', 'article', 'paragraph',
  'sentence', 'question', 'answer', 'example', 'dialogue',
  'conversation', 'debate', 'argument', 'speech', 'anniversary',
  'reunion', 'funeral', 'word', 'letter', 'number', 'sound',
  'voice', 'picture', 'image', 'photo', 'drawing', 'painting',
  'poem', 'rhyme', 'joke', 'riddle', 'puzzle', 'card', 'board',
  'screen', 'window', 'door', 'room', 'hall', 'garden', 'park',
  'street', 'city', 'village']) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي درسناه مع بعض في فصل الدراسي كاملين',
  'اللي درسناه مع بعض في قاعة المحاضرات كاملتين',
  'اللي درسناه مع بعض في مجموعة الطلاب كاملين',
  'اللي درسناه مع بعض في صف الطلاب كاملين',
  'اللي درسناه مع بعض في الفصل الدراسي كاملين',
  'اللي درسناه مع بعض في فصل الدراسة الأول كامل',
  'اللي درسناه مع بعض في فصل الدراسي الأول كامل',
  'اللي درسناه مع بعض في أول فصل دراسي كامل',
  'اللي درسناه مع بعض في فصل الدراسي كاملا',
  'اللي درسناه مع بعض في فصلين دراسيين كاملين',
  'اللي درسناه مع بعض في قاعتين كبيرتين كاملتين',
  'اللي درسناه مع بعض في فصل دراسي واحد كامل',
  'اللي درسناه مع بعض في فصل الدراسي كله',
  'اللي درسناه مع بعض في فصل الدراسي بأكمله',
  'اللي درسناه مع بعض في قاعة المحاضرات بأكملها',
  'اللي درسناه مع بعض في مجموعة الطلاب بأكملها',
  'اللي درسناه مع بعض في فصل الدراسي تماما',
  'اللي درسناه مع بعض في فصل الدراسي بالكامل',
  'اللي درسناه مع بعض في قاعة المحاضرات بالكامل',
  'اللي درسناه مع بعض في فصل الدراسي كامل']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['movement', 'moment', 'comment', 'document',
  'element', 'instrument', 'experiment', 'government',
  'environment', 'development', 'achievement', 'improvement',
  'excitement', 'agreement', 'argument', 'payment', 'treatment',
  'department', 'apartment', 'equipment', 'entertainment',
  'advertisement', 'announcement', 'appointment',
  'disappointment', 'embarrassment', 'encouragement',
  'engagement', 'enjoyment', 'establishment', 'investment',
  'involvement', 'judgment', 'judgement', 'measurement',
  'parliament', 'punishment', 'replacement', 'requirement',
  'retirement', 'statement', 'tournament', 'assessment',
  'attachment', 'attempt', 'cement', 'compliment', 'component',
  'contentment', 'detachment', 'enrollment', 'enrolment',
  'fulfillment', 'fulfilment', 'harassment', 'implement',
  'imprisonment', 'increment', 'inducement', 'installment',
  'instalment', 'lament', 'monument', 'nourishment', 'ornament',
  'placement', 'predicament', 'procurement', 'recruitment',
  'refinement', 'refreshment', 'regiment', 'reinforcement',
  'resentment', 'sediment', 'segment', 'sentiment',
  'settlement', 'shipment', 'supplement', 'temperament',
  'testament', 'torment', 'importance', 'performance',
  'appearance', 'distance', 'instance', 'substance',
  'resistance', 'assistance', 'attendance', 'insurance',
  'guidance', 'acceptance', 'allowance', 'ambulance',
  'appliance', 'balance', 'chance', 'entrance', 'glance',
  'ignorance', 'maintenance', 'obedience', 'presence',
  'romance', 'significance', 'stance', 'tolerance', 'variance',
  'abundance', 'acquaintance', 'allegiance', 'alliance',
  'annoyance', 'arrogance', 'assurance', 'avoidance',
  'brilliance', 'circumstance', 'clearance', 'compliance',
  'conveyance', 'defiance', 'deliverance', 'dominance',
  'elegance', 'endurance', 'fragrance', 'governance',
  'grievance', 'hindrance', 'inheritance', 'insignificance',
  'observance', 'perseverance', 'radiance', 'reliance',
  'remembrance', 'repentance', 'resemblance', 'resonance',
  'severance', 'surveillance', 'temperance', 'utterance',
  'vengeance', 'vigilance']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['لوذعي', 'لوذعية', 'مطمئن', 'مطمئنة',
  'مبتهج', 'مبتهجة', 'مسرور', 'مسرورة', 'راض', 'راضية',
  'قنوع', 'قنوعة', 'نقي', 'نقية', 'صافي', 'صافية',
  'واضح', 'واضحة', 'جلي', 'جلية', 'ظاهر', 'ظاهرة',
  'بارز', 'بارزة', 'زاه', 'زاهية', 'جذاب', 'جذابة',
  'مقرب', 'مقربة', 'غال', 'غالية', 'راق', 'راقية',
  'سام', 'سامية', 'عال', 'عالية', 'منيف', 'منيفة',
  'باسق', 'باسقة', 'شاهق', 'شاهقة', 'مستقر', 'مستقرة',
  'دائم', 'دائمة', 'باق', 'باقية', 'خالد', 'خالدة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
const hwTails = ['بين الحصص', 'بسرعة جدا', 'واحدة واحدة',
  'خطوة خطوة', 'سؤال سؤال', 'صفحة صفحة', 'من فوق لتحت',
  'من تحت لفوق', 'يمين لشمال', 'شمال ليمين', 'وهو راجع',
  'وهو رايح', 'أول ما صحي', 'وهو مبسوط', 'وهو تعبان',
  'وهو نعسان', 'في الويك إند', 'ليلة الامتحان',
  'من غير ما ينسى', 'من غير ما يغلط', 'بتركيز عالي',
  'وهو مركز', 'بالقلم الرصاص', 'بالقلم الجاف', 'مرتين',
  'تلات مرات', 'مرة واحدة', 'مرتين ورا بعض', 'كل يوم',
  'كل أسبوع', 'كل مرة', 'دايما', 'بعد معاده بشوية',
  'في أوضة النوم', 'وهو بياكل', 'وهو بيشرب', 'وهو بيلعب',
  'وهو بيتفرج', 'أول الليل'];
for (const t of hwTails) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 34),
  venueWords('باسورد', 34),
  ...['حين', 'قبلما', 'أمسى', 'أضحى', 'مازال', 'هو', 'هي',
    'هم', 'هن', 'أنا', 'نحن', 'أنت', 'أنتم', 'أنتن', 'إياه',
    'إياها', 'إياهم', 'تجاهه', 'جانبه', 'قربه', 'ذو', 'ذات',
    'أولو', 'أولات', 'أي', 'أية', 'هكذا', 'هناك', 'هنا',
    'ثمة', 'أين', 'كل', 'جميع', 'عامة', 'كافة', 'قاطبة',
    'أجمع', 'أكتع', 'أبصع', 'أبتع', 'نفس', 'عين', 'كلا',
    'كلتا', 'أيها', 'أيتها', 'يا', 'أيا', 'هيا', 'وا', 'آه',
    'أف', 'وي', 'ويل', 'ويح', 'ويس', 'ويب', 'مه', 'صه',
    'إيه', 'هيهات', 'شتان', 'سرعان', 'وشكان', 'رويد',
    'عليك', 'إليك', 'دونك', 'عندك', 'مكانك', 'أمامك',
    'وراءك', 'خلفك', 'يمينك', 'شمالك', 'فوقك', 'تحتك',
    'حولك', 'تجاهك', 'نحوك', 'جانبك', 'قربك', 'قبلك',
    'معك', 'فيك', 'منك', 'عنك']
    .map((w) => `الدخول ${w} الحلاق الأونلاين`)];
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 38 /* py bound now {0,84}: stronger than R138 pin, parity with JS */
  && pySrc.includes('جنوبه|حين|قبلما|أمسى|أضحى|مازال')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R138');
const keys = ['segmentCountingerCount', 'turnCountingerCount',
  'segmentCountingestCount', 'turnCountingestCount',
  'segmentRecountingerCount', 'segmentDiscountingerCount',
  'segmentAccountingerCount', 'segmentMiscountingerCount',
  'segmentOvercountingerCount', 'segmentUndercountingerCount',
  'segmentHeadcountingerCount', 'segmentWordcountingerCount',
  'segmentAcountingerCount', 'segmentXcountingerCount',
  'turnWordcountingestCount', 'segmentRecountingestCount',
  'segmentDiscountingestCount', 'segmentAccountingestCount',
  'segmentMiscountingestCount', 'segmentOvercountingestCount',
  'segmentUndercountingestCount', 'segmentHeadcountingestCount',
  'segmentWordcountingestCount', 'segmentAcountingestCount',
  'segmentXcountingestCount', 'segmentCounteringerCount',
  'segmentCounteringestCount', 'segmentCountingersCount',
  'segmentCountingestsCount', 'segmentCountingerlyCount',
  'segmentCountingestlyCount'];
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
for (const stem of ['luluvid', 'vidmoly', 'vidtube', 'filed',
  'fastupload', 'uploadfiles', 'modsfire', 'up4ever', 'up-4ever',
  'vidhidepro', 'filelions', 'mixdrop', 'streamtape',
  'doodstream']) {
  for (const tld of ['online', 'site', 'website', 'space']) {
    if (stem === 'filelions' && tld === 'online') continue;
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'online'], ['vidmoly', 'site'],
  ['up4ever', 'website']]) {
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
for (const s of ['Schools', 'Courses', 'Session', 'Sessions',
  'Lecture', 'Lectures', 'Paragraph', 'Paragraphs', 'Text',
  'Texts', 'Book', 'Books', 'Listening', 'Speaking', 'Reading',
  'Writing', 'Pronunciation', 'Dictation', 'Translation',
  'Folders', 'Updates', 'Versions', 'Releases', 'Builds',
  'Libraries', 'Collection', 'Collections', 'Playlist',
  'Playlists', 'Channel', 'Channels', 'Accounts', 'Profiles',
  'Member', 'Members', 'Guardian', 'Guardians', 'Tutor',
  'Tutors', 'Mentor', 'Mentors', 'Coach', 'Coaches', 'Trainer',
  'Trainers', 'Instructor', 'Instructors', 'Principal',
  'Principals', 'Director', 'Directors', 'Manager', 'Managers',
  'Admins', 'Staff', 'Team', 'Teams', 'Department',
  'Departments', 'Subject', 'Subjects', 'Section', 'Sections',
  'Part', 'Parts', 'Segment', 'Segments', 'Modules', 'Block',
  'Blocks', 'Cycle', 'Cycles', 'Round', 'Rounds', 'Season',
  'Seasons', 'Period', 'Periods', 'Term', 'Terms', 'Semester',
  'Semesters', 'Quarter', 'Quarters', 'Year', 'Years', 'Month',
  'Months', 'Week', 'Weeks', 'Day', 'Days', 'Hour', 'Hours',
  'Minute', 'Minutes', 'Second', 'Seconds']) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
// numerator 5 (خمسا/خمسة/خمس/خمسه); أثلاثا/أنصافا خمسا
// (100/150) excluded partial, see header.
const frac138: Array<[string, string]> = [
  ['أسباعا', '20:43'], ['أخماسا', '21:00'], ['أسداسا', '20:50'],
  ['أرباعا', '21:15'], ['أثمانا', '20:38'], ['أتساعا', '20:33'],
  ['أعشارا', '20:30']];
for (const [f, t5] of frac138) {
  for (const num of ['خمسا', 'خمسة', 'خمس', 'خمسه']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t5, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا خمسا ساعة مساء'), '19:17', 'إلا أسباعا خمسا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا خمسة ساعة مساء'), '19:00', 'إلا أخماسا خمسة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أرباعا خمسا ساعة مساء'), '18:45', 'إلا أرباعا خمسا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا خمسة ساعة مساء'), '19:30', 'إلا أعشارا خمسة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا خمسا ساعة مساء'), '20:43', 'و أسباعا خمسا ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا أربعة ساعة مساء'), '20:34', 'أسباعا أربعة ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part LXXI', 'Part LXXII', 'Part LXXIII',
  'Part LXXIV', 'Part LXXV', 'Part LXXVI', 'Part LXXVII',
  'Part LXXVIII', 'Part LXXIX', 'Part LXXX', 'Teil LXXI',
  'Teil LXXII', 'Teil LXXIII', 'Teil LXXIV', 'Teil LXXV',
  'Teil LXXVI', 'Teil LXXVII', 'Teil LXXVIII', 'Teil LXXIX',
  'Teil LXXX', 'Part LXXI of LXXI', 'Teil LXXI von LXXI',
  'الجزء الرابع والستون', 'الجزء الخامس والستون',
  'الجزء السادس والستون', 'الجزء السابع والستون',
  'الجزء الثامن والستون', 'الجزء التاسع والستون',
  'الجزء السبعون', 'الجزء الحادي والسبعون',
  'الجزء الثاني والسبعون', 'الجزء الثالث والسبعون',
  'Part seventy-first', 'Part seventy-second',
  'Part seventy-third', 'Part seventy-fourth',
  'Part seventy-fifth', 'Part seventy-sixth',
  'Part seventy-seventh', 'Part seventy-eighth',
  'Part seventy-ninth', 'Part eightieth',
  'Teil einundsiebzigster', 'Teil zweiundsiebzigster',
  'Teil dreiundsiebzigster', 'Teil vierundsiebzigster',
  'Teil fünfundsiebzigster', 'Teil sechsundsiebzigster',
  'Teil siebenundsiebzigster', 'Teil achtundsiebzigster',
  'Teil neunundsiebzigster', 'Teil achtzigster',
  'جزء واحد وستين', 'جزء اتنين وستين', 'جزء تلاتة وستين',
  'جزء أربعة وستين', 'جزء خمسة وستين', 'جزء ستة وستين',
  'جزء سبعة وستين', 'جزء تمانية وستين', 'جزء تسعة وستين',
  'جزء سبعين', 'جزء واحد وسبعين',
  'جزء الرابع والستين من الرابع والستين',
  'جزء الخامس والستين من الخامس والستين',
  'Part seventy-first of seventy-first']) {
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
ok(pySrc.includes('Part LXXI')
  && pySrc.includes('الجزء الرابع والستون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R138');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة متبقية ضعيفة', 'مساحة متبقية بسيطة',
  'مساحة متبقية محدودة', 'مساحة متبقية ناقصة',
  'مساحة متبقية شحيحة', 'مساحة متبقية ضئيلة',
  'مساحة متبقية هزيلة', 'مساحة متبقية تافهة',
  'مساحة متبقية معدومة', 'مساحة متبقية صفر',
  'مساحة متبقية منعدمة', 'مساحة متبقية غير كافية',
  'مساحة متبقية مش كفاية', 'مساحة متبقية ما تكفيش',
  'مساحة متبقية على القد', 'مساحة متبقية يدوب',
  'مساحة متبقية بالعافية', 'مساحة متبقية بالكاد',
  'مساحة متبقية بصعوبة', 'مساحة متبقية قربت تخلص',
  'مساحة متبقية هتخلص', 'مساحة متبقية على وشك النفاد',
  'مساحة متبقية مهددة', 'ذاكرة متبقية ضعيفة',
  'ذاكرة متبقية محدودة', 'ذاكرة متبقية غير كافية',
  'تخزين متبقي ضعيف', 'تخزين متبقي محدود',
  'تخزين متبقي غير كاف', 'قرص متبقي ضعيف',
  'قرص متبقي محدود', 'قرص متبقي غير كاف']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['ناشف', 'ناشفة'], ['متيبس', 'متيبسة'], ['باهت', 'باهتة'],
  ['شاحب', 'شاحبة'], ['ذاهب', 'ذاهبة'], ['هارب', 'هاربة'],
  ['فار', 'فارة'], ['غائب', 'غائبة'], ['متغيب', 'متغيبة'],
  ['مشلول', 'مشلولة'], ['منقض', 'منقضية'], ['منته', 'منتهية'],
  ['نافد', 'نافدة'], ['مبعد', 'مبعدة'], ['مضيع', 'مضيعة'],
  ['مهدور', 'مهدورة'], ['منثر', 'منثرة'], ['مذرو', 'مذروة']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['راسخ', 'راسخة'], ['مستديم', 'مستديمة'], ['متصل', 'متصلة'],
  ['مرتبط', 'مرتبطة'], ['ملتحق', 'ملتحقة'], ['ظاهر', 'ظاهرة'],
  ['بارز', 'بارزة'], ['واضح', 'واضحة'], ['بين', 'بينة'],
  ['جلي', 'جلية'], ['نزيل', 'نزيلة'], ['ضيف', 'ضيفة']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round138Grain20261221: ${n} checks passed`);
