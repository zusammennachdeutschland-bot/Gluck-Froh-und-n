import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R137 Grain/Zoom/sync/OTA/storage — NEW beyond R135+R136
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * not recounted):
 * (1) What we … each/every trip/visit/tour/party/celebration/
 *     competition/contest/challenge/quest/adventure/journey +
 *     outing..mission kin; اللي … في فصل الدراسي كامل two-word
 *     noun kin (في فصل كامل already worked, neighbour) + dual
 *     في فصلين كاملين kin.
 * (2) <sound> homework -dom/-hood kin (kingdom..princesshood;
 *     seldom/random already-shaped, swapped in as kin).
 * (3) واعد/حيوي/شريف/عفيف/بار/تقي/ورع/زاهد/عابد/مفكر/مخترع/
 *     مكتشف/زعيم/فارس/صنديد/همام/جليل/مهيب/شديد/صلب/متين/
 *     شامخ/سامق/رفيع/منيع (جيد; عظيم already mapped elsewhere,
 *     swapped out).
 * (4) hwDone أول ما وصل/أونلاين/وجه لوجه/حضوري/من بدري أوي/
 *     متأخر شوية/بدري شوية/من غير ما حد يقوله/صح كله/من أوله
 *     لآخره/من الآخر للأول/من غير ترتيب/على طول الخط/في نفس
 *     الصبح/تاني ليلة/تاني صبح/اليوم اللي بعده kin + negations
 *     (partial-quantity نصه/ربعه/ناقص سؤال tails NOT counted:
 *     semantics partial, next marker).
 * (5) 32-word venues (sweep {0,30}), bare 32-word venue,
 *     الدخول إذن/ريثما/طالما/مادام/ضمن/وفقا/طبق/إبان/أدنى/
 *     أقصى/حيثما/كيف/هل/كان/أصبح/ظل/صار/عسى/كاد/أوشك/عن/رب/
 *     وسطه/داخله/خارجه/وراءه/يمينه/يساره/شماله/جنوبه الحلاق
 *     login-label kin leaked Grain+Zoom (+Python).
 * (6) segment/turn *countings/*countingly/*countering(s) +
 *     Count kin survived via the *Count exemption; capital
 *     Count metadata kept (*counting already stripped, swapped).
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .co/.eu/.tv/.cc bare links
 *     unharvestable (luluvid.co/uploadfiles.eu/mixdrop.co
 *     already worked, neighbours; youtube/social +
 *     cloudflarestream/mediadelivery/invideo bare-path excluded).
 * (9) OTA Mark(s)/Score(s)/Result(s)/Assignment(s)/Project(s)/
 *     Task(s)/Note(s)/Comment(s)/Feedback/Review(s)/Rating(s)/
 *     Star(s)/Badge(s)/Point(s)/Coin(s)/Gem(s)/Trophy/Trophies/
 *     Medal(s)/Streak(s)/Goal(s)/Plan(s)/Target(s)/Habit(s)/
 *     Prayer(s)/Azkar/Dhikr/Quran/Surah/Ayah/Verse(s)/
 *     Chapter(s)/Unit(s)/Topic(s)/Theme(s)/Story/Stories/
 *     Song(s)/Game(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/أخماسا/
 *     أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا/أتساعا/أعشارا ثلاثا/
 *     ثلاثة/تلاتة/أربعة/أربعا/اربعة ساعة (وإلا …) — واحدا/اثنين
 *     forms already worked, swapped fresh; أنصافا أربعة (120)
 *     partial: و120 downstream unhandled, not counted.
 * (11) mirror Part/Teil LXI–LXX, Part LXI of LXI, Teil LXI von
 *     LXI, الجزء الثالث..التاسع والخمسون, الجزء الستون/الحادي/
 *     الثاني/الثالث والستون, Part sixty-first..seventieth, Teil
 *     einundsechzigster..siebzigster, جزء تسعة وأربعين..ستين
 *     polluted runner group + Python.
 * (12) quota مساحة/ذاكرة زائدة/فائضة + تخزين/قرص زائد/فائض kin,
 *     مساحة متبقية قليلة/لا تكفي, مساحة خلصت/امتلأت/مشبعة/
 *     مزدحمة/مكتظة/محشورة/مضغوطة (مساحة متبقية alone NOT
 *     quota: semantics, negative pinned).
 * (13) tombstone مسروق/منهوب/مفكك/متفسخ/هابط/منخفض/يابس/جاف/
 *     هامد/مطفأ مطلوب(ة) and مكتمل/منجز/تام/كامل/معدوم/قائم/
 *     ساري/نافذ/معمول/مطبق/منفذ/مفعل/مشغل/شغال/دائر/جار/
 *     مستمر/متواصل/أبدي/سرمدي مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round137Grain20261221.test.ts */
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
for (const w of ['trip', 'visit', 'tour', 'party', 'celebration',
  'competition', 'contest', 'challenge', 'quest', 'adventure',
  'journey', 'outing', 'excursion', 'picnic', 'festival',
  'ceremony', 'tournament', 'match', 'race', 'performance',
  'show', 'concert', 'play', 'movie', 'film', 'book', 'program',
  'programme', 'event', 'team', 'level', 'stage', 'step', 'part',
  'section', 'page', 'training', 'exhibition', 'fair', 'market',
  'walk', 'hike', 'ride', 'drive', 'flight', 'voyage',
  'expedition', 'mission']) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي درسناه مع بعض في فصل الدراسي كامل',
  'اللي درسناه مع بعض في قاعة المحاضرات كاملة',
  'اللي درسناه مع بعض في مجموعة الطلاب كاملة',
  'اللي درسناه مع بعض في فصلين كاملين',
  'اللي درسناه مع بعض في قاعتين كاملتين',
  'اللي درسناه مع بعض في مجموعتين كاملتين',
  'اللي درسناه مع بعض في صفين كاملين',
  'اللي درسناه مع بعض في مستويين كاملين',
  'اللي درسناه مع بعض في مرحلتين كاملتين',
  'اللي درسناه مع بعض في محاضرتين كاملتين',
  'اللي درسناه مع بعض في دورتين كاملتين',
  'اللي درسناه مع بعض في نشاطين كاملين',
  'اللي درسناه مع بعض في رحلتين كاملتين',
  'اللي درسناه مع بعض في فصل كامل']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['kingdom', 'freedom', 'wisdom', 'boredom',
  'stardom', 'fandom', 'martyrdom', 'serfdom', 'chiefdom',
  'earldom', 'dukedom', 'princedom', 'popedom', 'officialdom',
  'christendom', 'heathendom', 'gangsterdom', 'childhood',
  'adulthood', 'motherhood', 'fatherhood', 'brotherhood',
  'sisterhood', 'neighborhood', 'neighbourhood', 'livelihood',
  'priesthood', 'knighthood', 'bachelorhood', 'widowhood',
  'parenthood', 'babyhood', 'boyhood', 'girlhood', 'manhood',
  'womanhood', 'falsehood', 'likelihood', 'hardihood', 'monkhood',
  'sainthood', 'statehood', 'nationhood', 'personhood', 'selfhood',
  'godhood', 'maidenhood', 'spinsterhood', 'toddlerhood',
  'teenhood', 'orphanhood', 'widowerhood', 'cousinhood',
  'aunthood', 'unclehood', 'grandmotherhood', 'grandfatherhood',
  'squirehood', 'pagehood', 'servanthood', 'slavehood',
  'apprenticehood', 'studenthood', 'teacherhood', 'scholarhood',
  'authorhood', 'poethood', 'kinghood', 'queenhood', 'princehood',
  'princesshood']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['واعد', 'واعدة', 'حيوي', 'حيوية',
  'شريف', 'شريفة', 'عفيف', 'عفيفة', 'بار', 'بارة',
  'تقي', 'تقية', 'ورع', 'ورعة', 'زاهد', 'زاهدة',
  'عابد', 'عابدة', 'مفكر', 'مفكرة', 'مخترع', 'مخترعة',
  'مكتشف', 'مكتشفة', 'زعيم', 'زعيمة', 'فارس', 'فارسة',
  'صنديد', 'صنديدة', 'همام', 'همامة', 'جليل', 'جليلة',
  'مهيب', 'مهيبة', 'شديد', 'شديدة', 'صلب', 'صلبة',
  'متين', 'متينة', 'شامخ', 'شامخة', 'سامق', 'سامقة',
  'رفيع', 'رفيعة', 'منيع', 'منيعة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
const hwTails = ['أول ما وصل', 'أونلاين', 'وجه لوجه', 'حضوري',
  'من بدري أوي', 'متأخر شوية', 'بدري شوية', 'من غير ما حد يقوله',
  'صح كله', 'من أوله لآخره', 'من الآخر للأول', 'من غير ترتيب',
  'على طول الخط', 'في نفس الصبح', 'تاني ليلة', 'تاني صبح',
  'اليوم اللي بعده', 'الليلة اللي بعدها', 'الصبح اللي بعده',
  'قبل الحصة بيوم', 'بعد الحصة بيوم', 'قبل الحصة بساعة',
  'بعد الحصة بساعة'];
for (const t of hwTails) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 32),
  venueWords('باسورد', 32),
  ...['إذن', 'ريثما', 'طالما', 'مادام', 'ضمن', 'وفقا', 'طبق',
    'إبان', 'أدنى', 'أقصى', 'حيثما', 'كيف', 'هل', 'كان', 'أصبح',
    'ظل', 'صار', 'عسى', 'كاد', 'أوشك', 'عن', 'رب', 'وسطه',
    'داخله', 'خارجه', 'وراءه', 'يمينه', 'يساره', 'شماله', 'جنوبه']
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 34 /* py bound now {0,84}: stronger than R137 pin, parity with JS */
  && pySrc.includes('حوله|إذن|ريثما|طالما|مادام|ضمن|وفقا|طبق|إبان|أدنى|أقصى|حيثما|كيف|هل|كان|أصبح|ظل|صار|عسى|كاد|أوشك|عن|رب|وسطه|داخله|خارجه|وراءه|يمينه|يساره|شماله|جنوبه')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R137');
const keys = ['segmentCountingsCount', 'turnCountingsCount',
  'segmentRecountingsCount', 'segmentDiscountingsCount',
  'segmentAccountingsCount', 'segmentMiscountingsCount',
  'segmentOvercountingsCount', 'segmentUndercountingsCount',
  'segmentHeadcountingsCount', 'segmentWordcountingsCount',
  'segmentAcountingsCount', 'segmentXcountingsCount',
  'turnWordcountingsCount', 'segmentCountinglyCount',
  'segmentAccountinglyCount', 'segmentCounteringCount',
  'turnCounteringCount', 'segmentCounteringsCount'];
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
  for (const tld of ['co', 'eu', 'tv', 'cc']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'co'], ['vidmoly', 'eu'],
  ['up4ever', 'tv']]) {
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
for (const s of ['Mark', 'Marks', 'Score', 'Scores', 'Result',
  'Results', 'Assignment', 'Assignments', 'Project', 'Projects',
  'Task', 'Tasks', 'Note', 'Notes', 'Comment', 'Comments',
  'Feedback', 'Review', 'Reviews', 'Rating', 'Ratings', 'Star',
  'Stars', 'Badge', 'Badges', 'Point', 'Points', 'Coin', 'Coins',
  'Gem', 'Gems', 'Trophy', 'Trophies', 'Medal', 'Medals',
  'Streak', 'Streaks', 'Goal', 'Goals', 'Plan', 'Plans', 'Target',
  'Targets', 'Habit', 'Habits', 'Prayer', 'Prayers', 'Azkar',
  'Dhikr', 'Quran', 'Surah', 'Ayah', 'Verse', 'Verses', 'Chapter',
  'Chapters', 'Unit', 'Units', 'Topic', 'Topics', 'Theme',
  'Themes', 'Story', 'Stories', 'Song', 'Songs', 'Game',
  'Games']) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
// numerator 3 (ثلاثا/ثلاثة/تلاتة) then 4 (أربعة/أربعا/اربعة);
// أنصافا أربعة (120) excluded partial, see header.
const frac137: Array<[string, string, string]> = [
  ['أسباعا', '20:26', '20:34'], ['أخماسا', '20:36', '20:48'],
  ['أسداسا', '20:30', '20:40'], ['أرباعا', '20:45', '21:00'],
  ['أثلاثا', '21:00', '21:20'], ['أنصافا', '21:30', ''],
  ['أثمانا', '20:23', '20:30'], ['أتساعا', '20:20', '20:27'],
  ['أعشارا', '20:18', '20:24']];
for (const [f, t3, t4] of frac137) {
  for (const num of ['ثلاثا', 'ثلاثة', 'تلاتة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t3, `${f} ${num} ساعة`);
  }
  if (t4) for (const num of ['أربعة', 'أربعا', 'اربعة']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t4, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا ثلاثا ساعة مساء'), '19:34', 'إلا أسباعا ثلاثا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا أربعة ساعة مساء'), '19:12', 'إلا أخماسا أربعة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أرباعا ثلاثا ساعة مساء'), '19:15', 'إلا أرباعا ثلاثا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أنصافا ثلاثا ساعة مساء'), '18:30', 'إلا أنصافا ثلاثا ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا ثلاثا ساعة مساء'), '20:26', 'و أسباعا ثلاثا ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا اثنين ساعة مساء'), '20:17', 'أسباعا اثنين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part LXI', 'Part LXII', 'Part LXIII',
  'Part LXIV', 'Part LXV', 'Part LXVI', 'Part LXVII', 'Part LXVIII',
  'Part LXIX', 'Part LXX', 'Teil LXI', 'Teil LXII', 'Teil LXIII',
  'Teil LXIV', 'Teil LXV', 'Teil LXVI', 'Teil LXVII', 'Teil LXVIII',
  'Teil LXIX', 'Teil LXX', 'Part LXI of LXI', 'Teil LXI von LXI',
  'الجزء الثالث والخمسون', 'الجزء الرابع والخمسون',
  'الجزء الخامس والخمسون', 'الجزء السادس والخمسون',
  'الجزء السابع والخمسون', 'الجزء الثامن والخمسون',
  'الجزء التاسع والخمسون', 'الجزء الستون',
  'الجزء الحادي والستون', 'الجزء الثاني والستون',
  'الجزء الثالث والستون', 'Part sixty-first', 'Part sixty-second',
  'Part sixty-third', 'Part sixty-fourth', 'Part sixty-fifth',
  'Part sixty-sixth', 'Part sixty-seventh', 'Part sixty-eighth',
  'Part sixty-ninth', 'Part seventieth', 'Teil einundsechzigster',
  'Teil zweiundsechzigster', 'Teil dreiundsechzigster',
  'Teil vierundsechzigster', 'Teil fünfundsechzigster',
  'Teil sechsundsechzigster', 'Teil siebenundsechzigster',
  'Teil achtundsechzigster', 'Teil neunundsechzigster',
  'Teil siebzigster', 'جزء تسعة وأربعين', 'جزء عشرة وأربعين',
  'جزء خمسين', 'جزء واحد وخمسين', 'جزء اتنين وخمسين',
  'جزء تلاتة وخمسين', 'جزء أربعة وخمسين', 'جزء خمسة وخمسين',
  'جزء ستة وخمسين', 'جزء سبعة وخمسين', 'جزء تمانية وخمسين',
  'جزء تسعة وخمسين', 'جزء ستين',
  'جزء الثالث والخمسين من الثالث والخمسين',
  'جزء الرابع والخمسين من الرابع والخمسين',
  'Part sixty-first of sixty-first']) {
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
ok(pySrc.includes('Part LXI')
  && pySrc.includes('الجزء الثالث والخمسون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R137');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة زائدة', 'ذاكرة زائدة', 'تخزين زائد',
  'قرص زائد', 'مساحة فائضة', 'ذاكرة فائضة', 'تخزين فائض',
  'قرص فائض', 'مساحة زائدة عن الحد', 'مساحة فائضة عن الحد',
  'مساحة متبقية قليلة', 'مساحة متبقية لا تكفي',
  'ذاكرة متبقية قليلة', 'مساحة لا تكفي', 'مساحة خلصت',
  'مساحة امتلأت', 'مساحة مشبعة', 'تخزين مشبع', 'مساحة مزدحمة',
  'تخزين مزدحم', 'مساحة مكتظة', 'تخزين مكتظ', 'مساحة محشورة',
  'تخزين محشور', 'مساحة مضغوطة', 'تخزين مضغوط']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['مسروق', 'مسروقة'], ['منهوب', 'منهوبة'], ['مفكك', 'مفككة'],
  ['متفسخ', 'متفسخة'], ['هابط', 'هابطة'], ['منخفض', 'منخفضة'],
  ['يابس', 'يابسة'], ['جاف', 'جافة'], ['هامد', 'هامدة'],
  ['مطفأ', 'مطفأة']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['مكتمل', 'مكتملة'], ['منجز', 'منجزة'], ['تام', 'تامة'],
  ['كامل', 'كاملة'], ['معدوم', 'معدومة'], ['قائم', 'قائمة'],
  ['ساري', 'سارية'], ['نافذ', 'نافذة'], ['معمول', 'معمولة'],
  ['مطبق', 'مطبقة'], ['منفذ', 'منفذة'], ['مفعل', 'مفعلة'],
  ['مشغل', 'مشغلة'], ['شغال', 'شغالة'], ['دائر', 'دائرة'],
  ['جار', 'جارية'], ['مستمر', 'مستمرة'], ['متواصل', 'متواصلة'],
  ['أبدي', 'أبدية'], ['سرمدي', 'سرمدية']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round137Grain20261221: ${n} checks passed`);
