import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R135 Grain/Zoom/sync/OTA/storage — NEW beyond R133+R134
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين ساعة ambiguous partials, not recounted):
 * (1) What we … each/every practicum/lab/studio/clinic/
 *     masterclass/bootcamp/intensive/immersion/orientation/
 *     induction/briefing/debrief/huddle/standup/check-in/review/
 *     revision/rehearsal/practice/drill; اللي … في خمس/سدس/سبع/
 *     ثمن/تسع/عشر السنة/الترم, في فصل/موسم الصيف/الشتا/الربيع/
 *     الخريف.
 * (2) <sound> homework leadership/mentorship/internship/
 *     scholarship/fellowship/apprenticeship/craftsmanship/
 *     sportsmanship/showmanship/salesmanship/workmanship/
 *     penmanship/statesmanship/seamanship/horsemanship/
 *     marksmanship/brinkmanship/gamesmanship/oneupmanship/
 *     ownership/membership/partnership/relationship/friendship/
 *     championship/citizenship/dictatorship/authorship/
 *     readership/viewership/listenership/followership/
 *     sponsorship/guardianship/trusteeship/custodianship/
 *     stewardship/kingship/lordship/ladyship/worship/courtship/
 *     hardship/township (-ship kin).
 * (3) خلاق/جهبذ/علامة/نابغ/أريب/حصيف/نير/وضاء/بهي/زاهي/ناضر/
 *     بديع/مدهش/عجيب/غريب/طريف/عذب/سلس/سهل/يسير/بسيط (جيد).
 * (4) hwDone أمس/النهاردة/اليوم/حالا/من بدري/أول امبارح/الليلة/
 *     آخر الليل/بره الحصة kin + negations.
 * (5) 28-word venues (sweep {0,26}), bare 28-word venue,
 *     الدخول قصد/إذ/إذا/كي/أن/إن/ما/قد/سوف/ثم/أو/أم/إلا/كأن/
 *     حيث/عندما/حينما/كلما/مهما/أينما/كيفما/أيما/متى/أيان/أنى/
 *     كم/كأين/كذا الحلاق login-label kin leaked Grain+Zoom
 *     (+Python).
 * (6) segment/turn *countdown/*countup/
 *     *miscount/*overcount/*undercount/*countess/*countesses/
 *     *county/*counties + Count kin survived via the *Count
 *     exemption; capital Count metadata kept.
 *     segmentDiscountCount/segmentRecountCount are finance
 *     counts kept per R129 (R129 wins over R135 strip).
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions.online/
 *     mixdrop.to/sx/streamtape.net/dood.stream/doodstream.watch
 *     bare links unharvestable (youtube/social +
 *     cloudflarestream/mediadelivery/invideo bare-path excluded).
 * (9) OTA Folder/Files/Database/Cache/Downloads/Upload(s)/
 *     Course/Lesson(s)/Recording(s)/Homework/Student(s)/Group(s)/
 *     Settings/Profile/Account/User(s)/Teacher(s)/Class(es)/
 *     School/Portal/Report(s)/Grade(s)/Exam(s)/Test(s)/Quiz(zes)
 *     requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/أخماسا/
 *     أسداسا/أرباعا/أثلاثا/أنصافا/أثمانا واحدا ساعة (وإلا …)
 *     — سبعين/تسعين ساعة already worked, swapped fresh;
 *     ثمانين ساعة ambiguous partial not recounted.
 * (11) mirror Part/Teil XLVI–XLIX/LI/LII, Part XLVI of XLVI,
 *     Teil XLVI von XLVI, الجزء الثالث/الرابع/الخامس/السادس
 *     والأربعون, Part forty-sixth..forty-ninth/fifty-first,
 *     Teil sechsundvierzigster..neunundvierzigster/
 *     einundfünfzigster, جزء ثلاثة/أربعة وأربعين polluted
 *     runner group + Python.
 * (12) quota مساحة/ذاكرة مقفولة/محجوزة/مستهلكة/مستنزفة/منهكة/
 *     مرهقة/مجهدة + تخزين/قرص مقفول/محجوز/مستهلك/مستنزف kin.
 * (13) tombstone معطوب/منكوب/مصاب/مجروح/مذبوح/مقتول/مقبور/
 *     مغرق/غريق/شهيد/ضحية/منتحر/مسموم/مخنوق/متحلل/مصدي/
 *     متصدع/متداع/آيل مطلوب(ة) and مستودع/مخبأ/مراقب/مضمون/
 *     مكفول/محقق/مؤكد/مشفر/مرمز/مدمج/مجمع مطلوب(ة)
 *     resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round135Grain20261221.test.ts */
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
for (const w of ['practicum', 'lab', 'studio', 'clinic',
  'masterclass', 'bootcamp', 'intensive', 'immersion',
  'orientation', 'induction', 'briefing', 'debrief', 'huddle',
  'standup', 'check-in', 'review', 'revision', 'rehearsal',
  'practice', 'drill']) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي درسناه مع بعض في خمس السنة',
  'اللي درسناه مع بعض في خمس الترم',
  'اللي درسناه مع بعض في سدس السنة',
  'اللي درسناه مع بعض في سدس الترم',
  'اللي درسناه مع بعض في سبع السنة',
  'اللي درسناه مع بعض في ثمن السنة',
  'اللي درسناه مع بعض في تسع السنة',
  'اللي درسناه مع بعض في عشر السنة',
  'اللي درسناه مع بعض في فصل الصيف',
  'اللي درسناه مع بعض في فصل الشتا',
  'اللي درسناه مع بعض في فصل الربيع',
  'اللي درسناه مع بعض في فصل الخريف',
  'اللي درسناه مع بعض في موسم الصيف',
  'اللي درسناه مع بعض في موسم الشتا',
  'اللي درسناه مع بعض في موسم الربيع',
  'اللي درسناه مع بعض في موسم الخريف']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
for (const t of ['leadership', 'mentorship', 'internship',
  'scholarship', 'fellowship', 'apprenticeship', 'craftsmanship',
  'sportsmanship', 'showmanship', 'salesmanship', 'workmanship',
  'penmanship', 'statesmanship', 'seamanship', 'horsemanship',
  'marksmanship', 'brinkmanship', 'gamesmanship', 'oneupmanship',
  'ownership', 'membership', 'partnership', 'relationship',
  'friendship', 'championship', 'citizenship', 'dictatorship',
  'authorship', 'readership', 'viewership', 'listenership',
  'followership', 'sponsorship', 'guardianship', 'trusteeship',
  'custodianship', 'stewardship', 'kingship', 'lordship',
  'ladyship', 'worship', 'courtship', 'hardship', 'township']) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ['خلاق', 'خلاقة', 'جهبذ', 'علامة',
  'نابغ', 'نابغة', 'أريب', 'أريبة', 'حصيف', 'حصيفة',
  'نير', 'نيرة', 'وضاء', 'وضاءة', 'بهي', 'بهية',
  'زاهي', 'زاهية', 'ناضر', 'ناضرة', 'بديع', 'بديعة',
  'مدهش', 'مدهشة', 'عجيب', 'عجيبة', 'غريب', 'غريبة',
  'طريف', 'طريفة', 'عذب', 'عذبة', 'سلس', 'سلسة',
  'سهل', 'سهلة', 'يسير', 'يسيرة', 'بسيط', 'بسيطة']) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const l of ['عمل الواجب أمس', 'عمل الواجب النهاردة',
  'عمل الواجب اليوم', 'عمل الواجب حالا', 'عمل الواجب من بدري',
  'عمل الواجب أول امبارح', 'عمل الواجب الليلة',
  'عمل الواجب آخر الليل', 'عمل الواجب بره الحصة']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما عملش الواجب أمس', 'ما عملش الواجب النهاردة',
  'ما عملش الواجب اليوم', 'ما عملش الواجب حالا',
  'ما عملش الواجب من بدري', 'ما عملش الواجب أول امبارح',
  'ما عملش الواجب الليلة', 'ما عملش الواجب آخر الليل',
  'ما عملش الواجب بره الحصة']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 28),
  venueWords('باسورد', 28),
  ...['قصد', 'إذ', 'إذا', 'كي', 'أن', 'إن', 'ما', 'قد',
    'سوف', 'ثم', 'أو', 'أم', 'إلا', 'كأن', 'حيث', 'عندما',
    'حينما', 'كلما', 'مهما', 'أينما', 'كيفما', 'أيما', 'متى',
    'أيان', 'أنى', 'كم', 'كأين', 'كذا']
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
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 30 /* py bound now {0,84}: stronger than R135 pin, parity with JS */
  && pySrc.includes('طبقا|حساب|قصد|إذ|إذا|كي|أن|إن|ما|قد|سوف|ثم|أو|أم|إلا|كأن|حيث|عندما|حينما|كلما|مهما|أينما|كيفما|أيما|متى|أيان|أنى|كم|كأين|كذا')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R135');
const keys = ['segmentCountdownCount', 'turnCountdownCount',
  'segmentCountupCount', 'turnCountupCount',
  'segmentMiscountCount', 'segmentOvercountCount',
  'segmentUndercountCount', 'segmentCountessCount',
  'turnCountessCount', 'segmentCountessesCount',
  'segmentCountyCount', 'segmentCountiesCount',
  'segmentHeadcountdownCount', 'turnWordcountdownCount',
  'segmentAcountdownCount', 'segmentXcountupCount'];
const entity: any = { keep: 1, currentTurn: 'T', segmentCount: 3,
  segmentHeadcountCount: 9, segment_head_count: 7, return: 'T',
  segmentDiscountCount: 4, segmentRecountCount: 5 };
for (const k of keys) entity[k] = 'T';
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const k of keys) eq(clean[k], undefined, `privacy ${k} stripped`);
eq(clean.keep, 1, 'privacy keep kept');
eq(clean.currentTurn, 'T', 'privacy currentTurn kept');
eq(clean.segmentCount, 3, 'privacy segmentCount kept');
eq(clean.segmentHeadcountCount, 9, 'privacy segmentHeadcountCount kept');
eq(clean.segment_head_count, 7, 'privacy segment_head_count kept');
eq(clean.segmentDiscountCount, 4, 'privacy segmentDiscountCount kept (finance count, R129 wins)');
eq(clean.segmentRecountCount, 5, 'privacy segmentRecountCount kept (finance count, R129 wins)');
eq(clean.return, 'T', 'privacy return kept');
const link: any = await import('../utils/recordingLinkUtils');
const SCH = 'https:' + '//';
for (const h of [['luluvid', 'com'], ['luluvid', 'co'],
['luluvid', 'net'], ['vidmoly', 'net'], ['vidmoly', 'me'],
['vidmoly', 'biz'], ['vidtube', 'com'], ['vidtube', 'net'],
['vidtube', 'io'], ['filed', 'com'], ['filed', 'to'],
['filed', 'io'], ['fastupload', 'io'], ['fastupload', 'net'],
['fastupload', 'com'], ['uploadfiles', 'eu'],
['uploadfiles', 'com'], ['uploadfiles', 'net'],
['modsfire', 'com'], ['modsfire', 'net'], ['up4ever', 'net'],
['up4ever', 'com'], ['up-4ever', 'net'], ['up-4ever', 'com'],
['vidhidepro', 'com'], ['filelions', 'online'],
['mixdrop', 'to'], ['mixdrop', 'sx'], ['streamtape', 'net'],
['dood', 'stream'], ['doodstream', 'watch']]) {
  const u = SCH + h.join('.') + '/abc';
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const h of [['luluvid', 'com'], ['vidmoly', 'net'],
  ['up4ever', 'net']]) {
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
for (const s of ['Folder', 'Files', 'Database', 'Cache',
  'Downloads', 'Upload', 'Uploads', 'Course', 'Lesson',
  'Lessons', 'Recording', 'Recordings', 'Homework', 'Student',
  'Students', 'Group', 'Groups', 'Settings', 'Profile',
  'Account', 'User', 'Users', 'Teacher', 'Teachers', 'Class',
  'Classes', 'School', 'Portal', 'Report', 'Reports', 'Grade',
  'Grades', 'Exam', 'Exams', 'Test', 'Tests', 'Quiz',
  'Quizzes']) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة أسباعا واحدا ساعة مساء'), '20:09', 'reversed أسباعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أخماسا واحدا ساعة مساء'), '20:12', 'reversed أخماسا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أسداسا واحدا ساعة مساء'), '20:10', 'reversed أسداسا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أرباعا واحدا ساعة مساء'), '20:15', 'reversed أرباعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أثلاثا واحدا ساعة مساء'), '20:20', 'reversed أثلاثا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أنصافا واحدا ساعة مساء'), '20:30', 'reversed أنصافا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة أثمانا واحدا ساعة مساء'), '20:08', 'reversed أثمانا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا واحدا ساعة مساء'), '19:51', 'إلا أسباعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا واحدا ساعة مساء'), '19:48', 'إلا أخماسا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أرباعا واحدا ساعة مساء'), '19:45', 'إلا أرباعا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أنصافا واحدا ساعة مساء'), '19:30', 'إلا أنصافا واحدا ساعة');
eq(zstd.normalize24HourTime('الثامنة وسبعين ساعة مساء'), '20:17', 'وسبعين ساعة neighbour');
eq(zstd.normalize24HourTime('الثامنة وتسعين ساعة مساء'), '20:13', 'وتسعين ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part XLVI', 'Part XLVII', 'Part XLVIII',
  'Part XLIX', 'Part LI', 'Part LII', 'Teil XLVI',
  'Teil XLVII', 'Teil XLVIII', 'Teil XLIX', 'Teil LI',
  'Teil LII', 'Part XLVI of XLVI', 'Teil XLVI von XLVI',
  'الجزء الثالث والأربعون', 'الجزء الرابع والأربعون',
  'الجزء الخامس والأربعون', 'الجزء السادس والأربعون',
  'Part forty-sixth', 'Part forty-seventh',
  'Part forty-eighth', 'Part forty-ninth',
  'Part fifty-first', 'Part fifty-second',
  'Teil sechsundvierzigster', 'Teil siebenundvierzigster',
  'Teil achtundvierzigster', 'Teil neunundvierzigster',
  'Teil einundfünfzigster', 'Teil zweiundfünfzigster',
  'جزء ثلاثة وأربعين', 'جزء أربعة وأربعين',
  'جزء الثالث والأربعين من الثالث والأربعين',
  'Part forty-sixth of forty-sixth']) {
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
ok(pySrc.includes('Part XLVI')
  && pySrc.includes('الجزء الثالث والأربعون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R135');
const storage: any = await import('../services/storageService');
for (const m of ['مساحة مقفولة', 'تخزين مقفول', 'قرص مقفول',
  'ذاكرة مقفولة', 'مساحة محجوزة', 'تخزين محجوز', 'قرص محجوز',
  'ذاكرة محجوزة', 'مساحة مستهلكة', 'تخزين مستهلك',
  'قرص مستهلك', 'ذاكرة مستهلكة', 'مساحة مستنزفة',
  'تخزين مستنزف', 'قرص مستنزف', 'ذاكرة مستنزفة',
  'مساحة منهكة', 'مساحة مرهقة', 'مساحة مجهدة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [
  ['معطوب', 'معطوبة'], ['منكوب', 'منكوبة'], ['مصاب', 'مصابة'],
  ['مجروح', 'مجروحة'], ['مذبوح', 'مذبوحة'], ['مقتول', 'مقتولة'],
  ['مقبور', 'مقبرة'], ['مغرق', 'مغرقة'], ['غريق', 'غريقة'],
  ['شهيد', 'شهيدة'], ['ضحية', 'ضحية'], ['منتحر', 'منتحرة'],
  ['مسموم', 'مسمومة'], ['مخنوق', 'مخنوقة'], ['متحلل', 'متحللة'],
  ['مصدي', 'مصدية'], ['متصدع', 'متصدعة'], ['متداع', 'متداعية'],
  ['آيل', 'آيلة']];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [
  ['مستودع', 'مستودعة'], ['مخبأ', 'مخبأة'], ['مراقب', 'مراقبة'],
  ['مضمون', 'مضمونة'], ['مكفول', 'مكفولة'], ['محقق', 'محققة'],
  ['مؤكد', 'مؤكدة'], ['مشفر', 'مشفرة'], ['مرمز', 'مرمزة'],
  ['مدمج', 'مدمجة'], ['مجمع', 'مجمعة']];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round135Grain20261221: ${n} checks passed`);
