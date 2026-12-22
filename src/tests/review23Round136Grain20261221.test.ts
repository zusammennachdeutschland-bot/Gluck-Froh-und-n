import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R136 Grain/Zoom/sync/OTA/storage — NEW beyond R134+R135
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين ساعة ambiguous partials, not recounted):
 * (1) What we … each/every discussion/presentation/demonstration/
 *     experiment/activity/exercise/quiz/exam/test/assessment/
 *     group/club/circle/topic/theme/project/task/assignment/
 *     homework/reading/writing/listening/speaking/game/story/
 *     song/video; اللي … في شهر/أسبوع/يوم/ليلة/صباح/وقت/بعد/قبل
 *     <word>, في <word> كامل/كاملة.
 * (2) <sound> homework -ness/-ity kin (kindness..sleepiness,
 *     creativity..sustainability; activity/hospitality/honesty
 *     already worked, swapped out).
 * (3) لبيب/موفق/مسدد/عليم/خبير/بصير/فهيم/نجيب/أديب/خطيب/بليغ/
 *     فصيح/رصين/صائب/مصيب/فائق/نادر/فريد/مميز/منير/مضيء/مغوار
 *     (جيد).
 * (4) hwDone صباحا/مساء/ظهرا/عصرا/فجرا/مغربا/عشاء/ليلا/نهارا/
 *     آخر/أول/نص النهار/يومها/وقتها/ساعتها/توا/دلوقتي/
 *     النهاردة بدري/بدري أوي/متأخر أوي kin + negations.
 * (5) 30-word venues (sweep {0,28}), bare 30-word venue,
 *     الدخول كأنما/إنما/أنما/هلا/ألا/أما/إما/ولو/مذ/جنوب/شرق/
 *     غرب/ضد/عنده/قبله/دونه/غيره/معه/نحوه/أمامه/خلفه/فوقه/
 *     تحته/حوله الحلاق login-label kin leaked Grain+Zoom
 *     (+Python).
 * (6) segment/turn *counterpart(s)/*countenance(s)/
 *     *counterfeit/*counters + Count kin survived via the *Count
 *     exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid.io/to/me, vidmoly.com/io, vidtube.me/to/biz,
 *     filed.net/me/biz, fastupload.to/me/biz, uploadfiles.to/me,
 *     modsfire.io/to/me, up4ever.io/to/me, up-4ever.io/to,
 *     vidhidepro.net/io/to, filelions.net/io, mixdrop.com/net/io,
 *     streamtape.io, doodstream.net/io bare links unharvestable
 *     (youtube/social + cloudflarestream/mediadelivery/invideo
 *     bare-path excluded).
 * (9) OTA Videos/Photo/Picture(s)/Message(s)/Notification(s)/
 *     Reminder(s)/Payment(s)/Invoice(s)/Receipt(s)/
 *     Certificate(s)/Vocabulary/Grammar/Word(s)/Sentence(s)/
 *     Question(s)/Answer(s)/Exercise(s)/Activity/Activities/
 *     Schedule/Calendar/Attendance/Progress/Level(s)/Skill(s)/
 *     Parent(s)/Family/Families/Child/Children/Admin/Backups/
 *     Archives/History/Space/Devices/Computer/Apps/Programs/
 *     Network/Internet/Server/Cloud/Website/Page(s)/Link(s)/
 *     Token(s)/Key(s)/Password(s)/Code(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/أخماسا/
 *     أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا/أتساعا/أعشارا اثنين/
 *     اتنين ساعة (وإلا …) — واحدا forms already worked, swapped
 *     fresh; ثمانين ساعة ambiguous partial not recounted.
 * (11) mirror Part/Teil LIII–LX, Part LIII of LIII,
 *     Teil LIII von LIII, الجزء السابع/الثامن/التاسع والأربعون,
 *     الجزء الخمسون/الحادي والخمسون/الثاني والخمسون,
 *     Part fifty-third..sixtieth, Teil dreiundfünfzigster..
 *     sechzigster, جزء سبعة/تمانية وأربعين polluted runner
 *     group + Python.
 * (12) quota مساحة/ذاكرة محجوبة/ممنوعة/مرفوضة/معطلة/متوقفة/
 *     مجمدة/مقتطعة/مخصومة/محسوبة/مقدرة/مرصودة/مخصصة/موزعة/
 *     مقسمة/مجزأة/مفتتة + تخزين/قرص محجوب/ممنوع/… kin,
 *     مساحة منهوبة/مسلوبة.
 * (13) tombstone خربان/غارق/واقع/مطفي/فان/متناثر/مبدد/مستهلك/
 *     بالي/رث/صدئ/عفن/عطلان/بايظ مطلوب(ة) and مرصود/متابع/
 *     مدقق/مراجع/مصون/مكنون/محشو/مركوم/مهيأ/معد/جاهز/حاضر/
 *     موجود/متوفر/متاح مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round136Grain20261221.test.ts */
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
for (const w of ['discussion', 'presentation', 'demonstration',
  'experiment', 'activity', 'exercise', 'quiz', 'exam', 'test',
  'assessment', 'group', 'club', 'circle', 'topic', 'theme',
  'project', 'task', 'assignment', 'homework', 'reading',
  'writing', 'listening', 'speaking', 'game', 'story', 'song',
  'video']) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي درسناه مع بعض في شهر يناير',
  'اللي درسناه مع بعض في شهر فبراير',
  'اللي درسناه مع بعض في أسبوع الامتحانات',
  'اللي درسناه مع بعض في يوم الامتحان',
  'اللي درسناه مع بعض في ليلة الامتحان',
  'اللي درسناه مع بعض في صباح الامتحان',
  'اللي درسناه مع بعض في وقت الحصة',
  'اللي درسناه مع بعض في بعد الحصة',
  'اللي درسناه مع بعض في قبل الحصة',
  'اللي درسناه مع بعض في ساعة كاملة',
  'اللي درسناه مع بعض في يوم كامل',
  'اللي درسناه مع بعض في أسبوع كامل',
  'اللي درسناه مع بعض في شهر كامل',
  'اللي درسناه مع بعض في سنة كاملة',
  'اللي درسناه مع بعض في ترم كامل',
  'اللي درسناه مع بعض في حصة كاملة',
  'اللي درسناه مع بعض في درس كامل',
  'اللي درسناه مع بعض في وحدة كاملة',
  'اللي درسناه مع بعض في باب كامل',
  'اللي درسناه مع بعض في كتاب كامل',
  'اللي درسناه مع بعض في منهج كامل']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['kindness', 'darkness', 'brightness', 'happiness',
  'sadness', 'readiness', 'weakness', 'greatness', 'goodness',
  'softness', 'hardness', 'roughness', 'smoothness', 'sharpness',
  'cleverness', 'politeness', 'rudeness', 'laziness', 'tidiness',
  'neatness', 'cleanliness', 'dirtiness', 'emptiness', 'fullness',
  'thickness', 'thinness', 'wideness', 'narrowness', 'deepness',
  'shallowness', 'heaviness', 'lightness', 'wetness', 'dryness',
  'warmness', 'coolness', 'freshness', 'sweetness', 'bitterness',
  'sourness', 'saltiness', 'spiciness', 'richness', 'poorness',
  'fairness', 'justness', 'truthfulness', 'usefulness',
  'carefulness', 'helpfulness', 'thankfulness', 'hopefulness',
  'fearfulness', 'shyness', 'boldness', 'calmness', 'quietness',
  'loudness', 'sickness', 'fitness', 'illness', 'tiredness',
  'sleepiness', 'creativity', 'productivity', 'sensitivity',
  'responsibility', 'possibility', 'ability', 'quality',
  'quantity', 'community', 'opportunity', 'university',
  'curiosity', 'generosity', 'personality', 'nationality',
  'mentality', 'reality', 'formality', 'informality',
  'normality', 'originality', 'finality', 'totality', 'locality',
  'centrality', 'morality', 'legality', 'equality', 'inequality',
  'diversity', 'security', 'purity', 'maturity', 'obscurity',
  'clarity', 'popularity', 'similarity', 'familiarity',
  'regularity', 'singularity', 'plurality', 'duality', 'vitality',
  'fatality', 'brutality', 'electricity', 'publicity',
  'simplicity', 'complexity', 'flexibility', 'visibility',
  'stability', 'capability', 'reliability', 'availability',
  'sustainability']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['لبيب', 'لبيبة', 'موفق', 'موفقة',
  'مسدد', 'مسددة', 'عليم', 'عليمة', 'خبير', 'خبيرة',
  'بصير', 'بصيرة', 'فهيم', 'فهيمة', 'نجيب', 'نجيبة',
  'أديب', 'أديبة', 'خطيب', 'خطيبة', 'بليغ', 'بليغة',
  'فصيح', 'فصيحة', 'رصين', 'رصينة', 'صائب', 'صائبة',
  'مصيب', 'فائق', 'فائقة', 'نادر', 'نادرة', 'فريد', 'فريدة',
  'مميز', 'مميزة', 'منير', 'منيرة', 'مضيء', 'مضيئة',
  'مغوار', 'مغوارة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب صباحا', 'عمل الواجب مساء',
  'عمل الواجب ظهرا', 'عمل الواجب عصرا', 'عمل الواجب فجرا',
  'عمل الواجب مغربا', 'عمل الواجب عشاء', 'عمل الواجب ليلا',
  'عمل الواجب نهارا', 'عمل الواجب آخر النهار',
  'عمل الواجب أول النهار', 'عمل الواجب نص النهار',
  'عمل الواجب يومها', 'عمل الواجب وقتها', 'عمل الواجب ساعتها',
  'عمل الواجب توا', 'عمل الواجب دلوقتي',
  'عمل الواجب النهاردة بدري', 'عمل الواجب بدري أوي',
  'عمل الواجب متأخر أوي']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب صباحا', 'ما عملش الواجب مساء',
  'ما عملش الواجب ظهرا', 'ما عملش الواجب عصرا',
  'ما عملش الواجب فجرا', 'ما عملش الواجب مغربا',
  'ما عملش الواجب عشاء', 'ما عملش الواجب ليلا',
  'ما عملش الواجب نهارا', 'ما عملش الواجب آخر النهار',
  'ما عملش الواجب أول النهار', 'ما عملش الواجب نص النهار',
  'ما عملش الواجب يومها', 'ما عملش الواجب وقتها',
  'ما عملش الواجب ساعتها', 'ما عملش الواجب توا',
  'ما عملش الواجب دلوقتي', 'ما عملش الواجب النهاردة بدري',
  'ما عملش الواجب بدري أوي', 'ما عملش الواجب متأخر أوي']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 30),
  venueWords('باسورد', 30),
  ...['كأنما', 'إنما', 'أنما', 'هلا', 'ألا', 'أما', 'إما',
    'ولو', 'مذ', 'جنوب', 'شرق', 'غرب', 'ضد', 'عنده', 'قبله',
    'دونه', 'غيره', 'معه', 'نحوه', 'أمامه', 'خلفه', 'فوقه',
    'تحته', 'حوله']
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 34 /* py bound now {0,84}: stronger than R136 pin, parity with JS */
  && pySrc.includes('كذا|كأنما|إنما|أنما|هلا|ألا|أما|إما|ولو|مذ|جنوب|شرق|غرب|ضد|عنده|قبله|دونه|غيره|معه|نحوه|أمامه|خلفه|فوقه|تحته|حوله')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R136');
const keys = ['segmentCounterpartCount', 'turnCounterpartCount',
  'segmentCountenanceCount', 'turnCountenanceCount',
  'segmentCounterfeitCount', 'turnCounterfeitCount',
  'segmentCountersCount', 'turnCountersCount',
  'segmentCounterpartsCount', 'segmentCountenancesCount',
  'segmentAcountenanceCount', 'segmentXcounterpartCount',
  'segmentHeadcounterpartCount', 'turnWordcountenanceCount'];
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
for (const h of [['luluvid', 'io'], ['luluvid', 'to'],
['luluvid', 'me'], ['vidmoly', 'com'], ['vidmoly', 'io'],
['vidtube', 'me'], ['vidtube', 'to'], ['vidtube', 'biz'],
['filed', 'net'], ['filed', 'me'], ['filed', 'biz'],
['fastupload', 'to'], ['fastupload', 'me'], ['fastupload', 'biz'],
['uploadfiles', 'to'], ['uploadfiles', 'me'], ['modsfire', 'io'],
['modsfire', 'to'], ['modsfire', 'me'], ['up4ever', 'io'],
['up4ever', 'to'], ['up4ever', 'me'], ['up-4ever', 'io'],
['up-4ever', 'to'], ['vidhidepro', 'net'], ['vidhidepro', 'io'],
['vidhidepro', 'to'], ['filelions', 'net'], ['filelions', 'io'],
['mixdrop', 'com'], ['mixdrop', 'net'], ['mixdrop', 'io'],
['streamtape', 'io'], ['doodstream', 'net'],
['doodstream', 'io']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['luluvid', 'io'], ['vidmoly', 'com'],
  ['up4ever', 'io']]) {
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
for (const s of ['Videos', 'Photo', 'Picture', 'Pictures',
  'Message', 'Messages', 'Notification', 'Notifications',
  'Reminder', 'Reminders', 'Payment', 'Payments', 'Invoice',
  'Invoices', 'Receipt', 'Receipts', 'Certificate',
  'Certificates', 'Vocabulary', 'Grammar', 'Word', 'Words',
  'Sentence', 'Sentences', 'Question', 'Questions', 'Answer',
  'Answers', 'Exercise', 'Exercises', 'Activity', 'Activities',
  'Schedule', 'Calendar', 'Attendance', 'Progress', 'Level',
  'Levels', 'Skill', 'Skills', 'Parent', 'Parents', 'Family',
  'Families', 'Child', 'Children', 'Admin', 'Backups',
  'Archives', 'History', 'Space', 'Devices', 'Computer', 'Apps',
  'Programs', 'Network', 'Internet', 'Server', 'Cloud',
  'Website', 'Page', 'Pages', 'Link', 'Links', 'Token',
  'Tokens', 'Key', 'Keys', 'Password', 'Passwords', 'Code',
  'Codes']) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة أسباعا اثنين ساعة مساء'), '20:17', 'reversed أسباعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أخماسا اثنين ساعة مساء'), '20:24', 'reversed أخماسا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أسداسا اثنين ساعة مساء'), '20:20', 'reversed أسداسا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أرباعا اثنين ساعة مساء'), '20:30', 'reversed أرباعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أثلاثا اثنين ساعة مساء'), '20:40', 'reversed أثلاثا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أنصافا اثنين ساعة مساء'), '21:00', 'reversed أنصافا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أثمانا اثنين ساعة مساء'), '20:15', 'reversed أثمانا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أتساعا اثنين ساعة مساء'), '20:13', 'reversed أتساعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا اثنين ساعة مساء'), '20:12', 'reversed أعشارا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا اتنين ساعة مساء'), '20:17', 'reversed أسباعا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أخماسا اتنين ساعة مساء'), '20:24', 'reversed أخماسا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أسداسا اتنين ساعة مساء'), '20:20', 'reversed أسداسا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أرباعا اتنين ساعة مساء'), '20:30', 'reversed أرباعا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أثلاثا اتنين ساعة مساء'), '20:40', 'reversed أثلاثا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أنصافا اتنين ساعة مساء'), '21:00', 'reversed أنصافا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أثمانا اتنين ساعة مساء'), '20:15', 'reversed أثمانا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أتساعا اتنين ساعة مساء'), '20:13', 'reversed أتساعا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أعشارا اتنين ساعة مساء'), '20:12', 'reversed أعشارا اتنين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا اثنين ساعة مساء'), '19:43', 'إلا أسباعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا اثنين ساعة مساء'), '19:36', 'إلا أخماسا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أرباعا اثنين ساعة مساء'), '19:30', 'إلا أرباعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أنصافا اثنين ساعة مساء'), '19:00', 'إلا أنصافا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا اثنين ساعة مساء'), '20:17', 'و أسباعا اثنين ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا واحدا ساعة مساء'), '20:09', 'أسباعا واحدا ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part LIII', 'Part LIV', 'Part LV',
  'Part LVI', 'Part LVII', 'Part LVIII', 'Part LIX', 'Part LX',
  'Teil LIII', 'Teil LIV', 'Teil LV', 'Teil LVI', 'Teil LVII',
  'Teil LVIII', 'Teil LIX', 'Teil LX', 'Part LIII of LIII',
  'Teil LIII von LIII', 'الجزء السابع والأربعون',
  'الجزء الثامن والأربعون', 'الجزء التاسع والأربعون',
  'الجزء الخمسون', 'الجزء الحادي والخمسون',
  'الجزء الثاني والخمسون', 'Part fifty-third',
  'Part fifty-fourth', 'Part fifty-fifth', 'Part fifty-sixth',
  'Part fifty-seventh', 'Part fifty-eighth', 'Part fifty-ninth',
  'Part sixtieth', 'Teil dreiundfünfzigster',
  'Teil vierundfünfzigster', 'Teil fünfundfünfzigster',
  'Teil sechsundfünfzigster', 'Teil siebenundfünfzigster',
  'Teil achtundfünfzigster', 'Teil neunundfünfzigster',
  'Teil sechzigster', 'جزء سبعة وأربعين', 'جزء تمانية وأربعين',
  'جزء السابع والأربعين من السابع والأربعين',
  'Part fifty-third of fifty-third']) {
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
ok(pySrc.includes('Part LIII')
  && pySrc.includes('الجزء السابع والأربعون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R136');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة محجوبة', 'تخزين محجوب', 'قرص محجوب',
  'ذاكرة محجوبة', 'مساحة ممنوعة', 'تخزين ممنوع', 'قرص ممنوع',
  'ذاكرة ممنوعة', 'مساحة مرفوضة', 'تخزين مرفوض',
  'مساحة معطلة', 'تخزين معطل', 'مساحة متوقفة', 'تخزين متوقف',
  'مساحة مجمدة', 'تخزين مجمد', 'مساحة مقتطعة', 'تخزين مقتطع',
  'مساحة مخصومة', 'تخزين مخصوم', 'مساحة محسوبة', 'تخزين محسوب',
  'مساحة مقدرة', 'تخزين مقدر', 'مساحة مرصودة', 'تخزين مرصود',
  'مساحة مخصصة', 'تخزين مخصص', 'مساحة موزعة', 'تخزين موزع',
  'مساحة مقسمة', 'تخزين مقسم', 'مساحة مجزأة', 'تخزين مجزأ',
  'مساحة مفتتة', 'تخزين مفتت', 'مساحة منهوبة', 'مساحة مسلوبة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['خربان', 'خربانة'], ['غارق', 'غارقة'], ['واقع', 'واقعة'],
  ['مطفي', 'مطفية'], ['فان', 'فانية'], ['متناثر', 'متناثرة'],
  ['مبدد', 'مبددة'], ['مستهلك', 'مستهلكة'], ['بالي', 'بالية'],
  ['رث', 'رثة'], ['صدئ', 'صدئة'], ['عفن', 'عفنة'],
  ['عطلان', 'عطلانة'], ['بايظ', 'بايظة']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['مرصود', 'مرصودة'], ['متابع', 'متابعة'], ['مدقق', 'مدققة'],
  ['مراجع', 'مراجعة'], ['مصون', 'مصونة'], ['مكنون', 'مكنونة'],
  ['محشو', 'محشوة'], ['مركوم', 'مركومة'], ['مهيأ', 'مهيأة'],
  ['معد', 'معدة'], ['جاهز', 'جاهزة'], ['حاضر', 'حاضرة'],
  ['موجود', 'موجودة'], ['متوفر', 'متوفرة'], ['متاح', 'متاحة']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round136Grain20261221: ${n} checks passed`);
