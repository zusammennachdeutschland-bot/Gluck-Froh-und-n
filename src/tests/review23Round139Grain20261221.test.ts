import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R139 Grain/Zoom/sync/OTA/storage — NEW beyond R137+R138
 * (probe-first; already-working kin swapped fresh within family;
 * social/cloudflarestream/mediadelivery/invideo bare-path not
 * loosened, mirror standardized only, [جزء+2]/{جزء=2} terminal;
 * Latin-venue glued + ثمانين/وتلاتين ساعة ambiguous partials,
 * أثلاثا/أنصافا ستا و120/و180 downstream partials, مساحة
 * متبقية alone not quota — not recounted):
 * (1) What we … each/every occasion/moment/hour/minute/second/
 *     time/place/school/home/work/dance/meal/breakfast/lunch/
 *     dinner kin (morning..song already worked, swapped out).
 * (2) <sound> homework -ence kin (silence..inference;
 *     presence/science already-shaped, swapped out).
 * (3) حسيب/نسيب/طاهر/نزيه/مستقيم/معتدل/ساكن/ثابتة/راسخة/
 *     متوازن/منضبط/صارم/محايد/موضوعي kin (جيد).
 * (4) hwDone وهو صاحي/في الصبح بدري/وهو قاعد..وهو زعلان
 *     fresh tails + negations.
 * (5) 36-word venues (sweep {0,34}), bare 36-word venue,
 *     الدخول عندها/عندهم/معها..مكاننا الحلاق login-label kin
 *     leaked Grain+Zoom (+Python).
 * (6) segment/turn *countingester kin survived via the *Count
 *     exemption; capital Count metadata kept.
 * (7) same venues + bare Arabic venue label glued to token.
 * (8) luluvid/vidmoly/vidtube/filed/fastupload/uploadfiles/
 *     modsfire/up4ever/up-4ever/vidhidepro/filelions/mixdrop/
 *     streamtape/doodstream .tech/.store/.fun/.live bare links
 *     unharvestable (youtube/social + cloudflarestream/
 *     mediadelivery/invideo bare-path excluded).
 * (9) OTA Presentation(s)/Slide(s)/Example(s)/Dialogue(s)/
 *     Conversation(s)/Reward(s)/Prize(s)/Gift(s)/
 *     Announcement(s)/News/Event(s)/Meeting(s)/Appointment(s)/
 *     Schedules/Calendars/Todo(s)/List(s)/Item(s)/Record(s)/
 *     Information/Detail(s)/Setting/Option(s)/Preference(s)/
 *     Language(s)/Color(s)/Colour(s)/Font(s)/Size(s)/Drive/
 *     Exports/Imports/Print(s)/Share(s) requires space.
 * (10) Zoom reversed accusative plural fractions أسباعا/أخماسا/
 *     أسداسا/أرباعا/أثمانا/أتساعا/أعشارا ستا/ستة/ست/سته
 *     ساعة (وإلا …); أثلاثا/أنصافا ستا (120/180) partial:
 *     و120/و180 downstream unhandled, not counted.
 * (11) mirror Part/Teil LXXXI–XC, Part LXXXI of LXXXI, Teil
 *     LXXXI von LXXXI, الجزء الرابع..التاسع والسبعون, الجزء
 *     الثمانون/الحادي/الثاني/الثالث والثمانون, Part
 *     eighty-first..ninetieth, Teil einundachtzigster..
 *     neunzigster, جزء اتنين..تسعة وسبعين/ثمانين/واحد وثمانين
 *     polluted runner group + Python.
 * (12) quota مساحة/ذاكرة متبقية منخفضة/متدنية..مرهقة +
 *     تخزين/قرص متبقي منخفض..ذابل kin (مساحة متبقية alone
 *     NOT quota: semantics, negative pinned).
 * (13) tombstone ذاو/خامل/راكد..مستضعف مطلوب(ة) and قاطن/
 *     متجذر/متأصل..ملتصق مطلوب(ة) resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round139Grain20261221.test.ts */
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
for (const w of ["occasion", "moment", "hour", "minute", "second", "time", "place", "school", "home", "work", "dance", "meal", "breakfast", "lunch", "dinner"]) {
  for (const l of [`What we learned together each ${w}`,
    `What we learned together every ${w}`]) {
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const t of ["silence", "patience", "confidence", "evidence", "audience", "preference", "reference", "difference", "existence", "independence", "intelligence", "violence", "offence", "defence", "pretence", "consequence", "convenience", "correspondence", "excellence", "innocence", "negligence", "sequence", "absence", "sentence", "licence", "essence", "experience", "influence", "conference", "residence", "competence", "diligence", "eloquence", "emergence", "indulgence", "insistence", "persistence", "resilience", "sentience", "subsequence", "transference", "vehemence", "abstinence", "acquiescence", "adherence", "affluence", "ambivalence", "benevolence", "coherence", "confluence", "conscience", "consistence", "contingence", "decadence", "deference", "dependence", "despondence", "diffidence", "divergence", "effluence", "eminence", "equivalence", "exuberance", "immanence", "imminence", "impatience", "impertinence", "imprudence", "incidence", "incoherence", "incompetence", "inconvenience", "indifference", "indigence", "inference"]) {
  eq(comp.parseLectureHomeworkOptions([`Wham homework ${t}: ذاكر الدرس`])[0],
    'ذاكر الدرس', `composer homework label ${t}`);
}
for (const level of ["حسيب", "حسيبة", "نسيب", "نسيبة", "طاهر", "طاهرة", "نزيه", "نزيهة", "مستقيم", "مستقيمة", "معتدل", "معتدلة", "ساكن", "ساكنة", "ثابتة", "راسخة", "متوازن", "متوازنة", "منضبط", "منضبطة", "صارم", "صارمة", "محايد", "محايدة", "موضوعي", "موضوعية"]) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes('جيد'), `composer level ${level}`);
}
for (const t of ["وهو صاحي", "في الصبح بدري", "وهو قاعد", "وهو واقف", "وهو ماشي", "وهو بيذاكر", "وهو بيكتب", "وهو بيقرا", "وهو بيسمع", "بتركيز شديد", "من غير غلطة", "من غير ما يبص", "وهو ساكت", "وهو هادي", "في أوضة المعيشة", "وهو جعان", "وهو عطشان", "وهو فرحان", "وهو زعلان"]) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'عمل الواجب ' + t)?.includes('الواجب السابق: تم'), `hwDone yes ${t}`);
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'ما عملش الواجب ' + t)?.includes('الواجب السابق: لم يتم'), `hwDone no ${t}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
const venueWords = (label: string, total: number) =>
  label + ' ' + 'الرائع '.repeat(total - label.split(' ').length - 1) + 'الأونلاين';
const venues = [venueWords('كلمة سر', 36),
  venueWords('باسورد', 36),
  ...["عندها", "عندهم", "معها", "معهم", "فيه", "فيها", "فيهم", "منه", "منها", "منهم", "عنه", "عنها", "عنهم", "عليه", "عليها", "عليهم", "إليه", "إليها", "إليهم", "دونها", "دونهم", "قبلها", "حولها", "تجاهها", "نحوها", "جانبها", "قربها", "أمامها", "وراءها", "خلفها", "يمينها", "شمالها", "فوقها", "تحتها", "مكانها", "مكانه", "عندي", "عندنا", "معي", "معنا", "فينا", "مني", "منا", "عني", "عنا", "علي", "علينا", "إلي", "إلينا", "دوني", "دوننا", "قبلي", "قبلنا", "حولي", "حولنا", "تجاهي", "نحوي", "جانبي", "قربي", "أمامي", "ورائي", "خلفي", "يميني", "شمالي", "فوقي", "تحتي", "مكاني", "مكاننا"]
    .map((w: string) => `الدخول ${w} الحلاق الأونلاين`)];
for (const l of venues) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
  ok(!grain.redactGrainSecrets(l + ' ' + SECRET).includes(SECRET), `grain space redact ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + ': abc123'), 'abc123', `grain token ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + ': abc123'), 'abc123', `zoom credential ${l}`);
  eq(grain.normalizeGrainPersonalTokenInput(l + 'abc123'), 'abc123', `grain glued ${l}`);
  eq(zoom.normalizeZoomCredentialInput(l + 'abc123'), 'abc123', `zoom glued ${l}`);
  ok(!grain.redactGrainSecrets(l + SECRET).includes(SECRET), `grain glued redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + SECRET).includes(SECRET), `zoom glued redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(Math.max(...[...pySrc.matchAll(/\{0,(\d+)\}/g)].map((m) => Number(m[1]))) >= 38 /* py bound now {0,84}: stronger than R139 pin, parity with JS */
  && pySrc.includes('عنك|عندها|عندهم|معها')
  && pySrc.includes('كلمة سر صوان الأونلاين'),
  'py sanitize pin R139');
const keys = ["segmentCountingesterCount", "turnCountingesterCount", "segmentRecountingesterCount", "segmentDiscountingesterCount", "segmentAccountingesterCount", "segmentMiscountingesterCount", "segmentOvercountingesterCount", "segmentUndercountingesterCount", "segmentHeadcountingesterCount", "segmentWordcountingesterCount", "segmentAcountingesterCount", "segmentXcountingesterCount", "turnWordcountingesterCount", "segmentCounteringesterCount", "segmentCountingestersCount", "segmentCountingesterlyCount"];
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
for (const stem of ["luluvid", "vidmoly", "vidtube", "filed", "fastupload", "uploadfiles", "modsfire", "up4ever", "up-4ever", "vidhidepro", "filelions", "mixdrop", "streamtape", "doodstream"]) {
  for (const tld of ['tech', 'store', 'fun', 'live']) {
    const u = SCH + stem + '.' + tld + '/abc';
    eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
  }
}
for (const h of [['luluvid', 'tech'], ['vidmoly', 'store'],
  ['up4ever', 'live']]) {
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
for (const s of ["Presentation", "Presentations", "Slide", "Slides", "Example", "Examples", "Dialogue", "Dialogues", "Conversation", "Conversations", "Reward", "Rewards", "Prize", "Prizes", "Gift", "Gifts", "Announcement", "Announcements", "News", "Event", "Events", "Meeting", "Meetings", "Appointment", "Appointments", "Schedules", "Calendars", "Todo", "Todos", "List", "Lists", "Item", "Items", "Record", "Records", "Information", "Detail", "Details", "Setting", "Option", "Options", "Preference", "Preferences", "Language", "Languages", "Color", "Colors", "Colour", "Colours", "Font", "Fonts", "Size", "Sizes", "Drive", "Exports", "Imports", "Print", "Prints", "Share", "Shares"]) {
  eq(ota.otaManifestSizeBytes(`${s} requires space: 5 MB`), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
const frac139: Array<[string, string]> = [
  ['أسباعا', '20:51'], ['أخماسا', '21:12'], ['أسداسا', '21:00'],
  ['أرباعا', '21:30'], ['أثمانا', '20:45'], ['أتساعا', '20:40'],
  ['أعشارا', '20:36']];
for (const [f, t6] of frac139) {
  for (const num of ['ستا', 'ستة', 'ست', 'سته']) {
    eq(zstd.normalize24HourTime(`الثامنة ${f} ${num} ساعة مساء`), t6, `${f} ${num} ساعة`);
  }
}
eq(zstd.normalize24HourTime('الثامنة إلا أسباعا ستا ساعة مساء'), '19:09', 'إلا أسباعا ستا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أخماسا ستة ساعة مساء'), '18:48', 'إلا أخماسا ستة ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أرباعا ستا ساعة مساء'), '18:30', 'إلا أرباعا ستا ساعة');
eq(zstd.normalize24HourTime('الثامنة إلا أعشارا ستة ساعة مساء'), '19:24', 'إلا أعشارا ستة ساعة');
eq(zstd.normalize24HourTime('الثامنة و أسباعا ستا ساعة مساء'), '20:51', 'و أسباعا ستا ساعة');
eq(zstd.normalize24HourTime('الثامنة أسباعا خمسا ساعة مساء'), '20:43', 'أسباعا خمسا ساعة neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ["Part LXXXI", "Part LXXXII", "Part LXXXIII", "Part LXXXIV", "Part LXXXV", "Part LXXXVI", "Part LXXXVII", "Part LXXXVIII", "Part LXXXIX", "Part XC", "Teil LXXXI", "Teil LXXXII", "Teil LXXXIII", "Teil LXXXIV", "Teil LXXXV", "Teil LXXXVI", "Teil LXXXVII", "Teil LXXXVIII", "Teil LXXXIX", "Teil XC", "Part LXXXI of LXXXI", "Teil LXXXI von LXXXI", "الجزء الرابع والسبعون", "الجزء الخامس والسبعون", "الجزء السادس والسبعون", "الجزء السابع والسبعون", "الجزء الثامن والسبعون", "الجزء التاسع والسبعون", "الجزء الثمانون", "الجزء الحادي والثمانون", "الجزء الثاني والثمانون", "الجزء الثالث والثمانون", "Part eighty-first", "Part eighty-second", "Part eighty-third", "Part eighty-fourth", "Part eighty-fifth", "Part eighty-sixth", "Part eighty-seventh", "Part eighty-eighth", "Part eighty-ninth", "Part ninetieth", "Teil einundachtzigster", "Teil zweiundachtzigster", "Teil dreiundachtzigster", "Teil vierundachtzigster", "Teil fünfundachtzigster", "Teil sechsundachtzigster", "Teil siebenundachtzigster", "Teil achtundachtzigster", "Teil neunundachtzigster", "Teil neunzigster", "جزء اتنين وسبعين", "جزء تلاتة وسبعين", "جزء أربعة وسبعين", "جزء خمسة وسبعين", "جزء ستة وسبعين", "جزء سبعة وسبعين", "جزء تمانية وسبعين", "جزء تسعة وسبعين", "جزء ثمانين", "جزء واحد وثمانين", "جزء الرابع والسبعين من الرابع والسبعين", "جزء الخامس والسبعين من الخامس والسبعين", "Part eighty-first of eighty-first", "Part eighty-second of eighty-second"]) {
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
ok(pySrc.includes('Part LXXXI')
  && pySrc.includes('الجزء الرابع والسبعون')
  && pySrc.includes('[جزء+2] terminal'), 'py mirror suffix pin R139');
const storage: any = await import('../services/storageService');
for (const m of ["مساحة متبقية منخفضة", "مساحة متبقية متدنية", "مساحة متبقية يسيرة", "مساحة متبقية زهيدة", "مساحة متبقية بخسة", "مساحة متبقية واهية", "مساحة متبقية واهنة", "مساحة متبقية خفيفة", "مساحة متبقية رقيقة", "مساحة متبقية نحيفة", "مساحة متبقية قصيرة", "مساحة متبقية ضيقة", "مساحة متبقية محصورة", "مساحة متبقية مقيدة", "مساحة متبقية محددة", "مساحة متبقية متناقصة", "مساحة متبقية متضائلة", "مساحة متبقية منكمشة", "مساحة متبقية ذابلة", "مساحة متبقية على آخرها", "مساحة متبقية في آخرها", "مساحة متبقية قربت تنفد", "مساحة متبقية خلاص هتخلص", "مساحة متبقية ما عادش فيها", "مساحة متبقية ما بقاش فيها", "مساحة متبقية أوشكت على النفاد", "مساحة متبقية تكاد تنفد", "مساحة متبقية تكاد تخلص", "مساحة متبقية قاربت على النفاد", "مساحة متبقية شارفت على النفاد", "مساحة متبقية أشرفت على النفاد", "مساحة متبقية دنت من النفاد", "مساحة متبقية اقتربت من النفاد", "مساحة متبقية على حافة النفاد", "مساحة متبقية على شفا النفاد", "مساحة متبقية في خطر", "مساحة متبقية معرضة للنفاد", "مساحة متبقية قابلة للنفاد", "مساحة متبقية سريعة النفاد", "مساحة متبقية وشيكة النفاد", "مساحة متبقية قريبة من النفاد", "مساحة متبقية بعيدة عن الكفاية", "مساحة متبقية دون الكفاية", "مساحة متبقية أقل من الكافي", "مساحة متبقية أقل من المطلوب", "مساحة متبقية لا تفي", "مساحة متبقية لا تسع", "مساحة متبقية ضاقت", "مساحة متبقية ضيقة جدا", "مساحة متبقية محشورة", "مساحة متبقية مزدحمة", "مساحة متبقية مكتظة", "مساحة متبقية مشبعة", "مساحة متبقية مستنفدة", "مساحة متبقية مستهلكة", "مساحة متبقية منهكة", "مساحة متبقية متعبة", "مساحة متبقية مرهقة", "ذاكرة متبقية منخفضة", "ذاكرة متبقية متدنية", "ذاكرة متبقية يسيرة", "ذاكرة متبقية زهيدة", "ذاكرة متبقية بخسة", "ذاكرة متبقية واهية", "ذاكرة متبقية واهنة", "ذاكرة متبقية خفيفة", "ذاكرة متبقية رقيقة", "ذاكرة متبقية نحيفة", "ذاكرة متبقية قصيرة", "ذاكرة متبقية ضيقة", "ذاكرة متبقية محصورة", "ذاكرة متبقية مقيدة", "ذاكرة متبقية محددة", "ذاكرة متبقية متناقصة", "ذاكرة متبقية متضائلة", "ذاكرة متبقية منكمشة", "ذاكرة متبقية ذابلة", "تخزين متبقي منخفض", "تخزين متبقي متدن", "تخزين متبقي يسير", "تخزين متبقي زهيد", "تخزين متبقي بخس", "تخزين متبقي واه", "تخزين متبقي واهن", "تخزين متبقي خفيف", "تخزين متبقي رقيق", "تخزين متبقي نحيف", "تخزين متبقي قصير", "تخزين متبقي ضيق", "تخزين متبقي محصور", "تخزين متبقي مقيد", "تخزين متبقي محدد", "تخزين متبقي متناقص", "تخزين متبقي متضائل", "تخزين متبقي منكمش", "تخزين متبقي ذابل", "قرص متبقي منخفض", "قرص متبقي متدن", "قرص متبقي يسير", "قرص متبقي زهيد", "قرص متبقي بخس", "قرص متبقي واه", "قرص متبقي واهن", "قرص متبقي خفيف", "قرص متبقي رقيق", "قرص متبقي نحيف", "قرص متبقي قصير", "قرص متبقي ضيق", "قرص متبقي محصور", "قرص متبقي مقيد", "قرص متبقي محدد", "قرص متبقي متناقص", "قرص متبقي متضائل", "قرص متبقي منكمش", "قرص متبقي ذابل"]) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('مساحة متبقية')), false, 'quota remaining alone not exceeded');
eq(storage.isQuotaExceededError(new Error('مساحة متبقية كبيرة')), false, 'quota remaining large not exceeded');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
const delPairs: Array<[string, string]> = [["ذاو", "ذاوية"], ["خامل", "خاملة"], ["راكد", "راكدة"], ["صامت", "صامتة"], ["مقعد", "مقعدة"], ["عاجز", "عاجزة"], ["هش", "هشة"], ["واه", "واهية"], ["مظلم", "مظلمة"], ["معتم", "معتمة"], ["قاتم", "قاتمة"], ["كئيب", "كئيبة"], ["بائس", "بائسة"], ["يائس", "يائسة"], ["قانط", "قانطة"], ["محبط", "محبطة"], ["مخذول", "مخذولة"], ["مهزوم", "مهزومة"], ["مغلوب", "مغلوبة"], ["مستسلم", "مستسلمة"], ["خاضع", "خاضعة"], ["ذليل", "ذليلة"], ["مهان", "مهانة"], ["مقصي", "مقصية"], ["مهمش", "مهمشة"], ["مجهول", "مجهولة"], ["مغمور", "مغمورة"], ["شارد", "شاردة"], ["هائم", "هائمة"], ["متشرد", "متشردة"], ["مرحل", "مرحلة"], ["مجتث", "مجتثة"], ["مسلوب", "مسلوبة"], ["مغتصب", "مغتصبة"], ["محتل", "محتلة"], ["مستعمر", "مستعمرة"], ["أسير", "أسيرة"], ["سجين", "سجينة"], ["محبوس", "محبوسة"], ["معتقل", "معتقلة"], ["محتجز", "محتجزة"], ["مكبل", "مكبلة"], ["مصفد", "مصفدة"], ["مغلول", "مغلولة"], ["مربوط", "مربوطة"], ["موثق", "موثقة"], ["مشدود", "مشدودة"], ["محصور", "محصورة"], ["محاصر", "محاصرة"], ["مطوق", "مطوقة"], ["مكتوم", "مكتومة"], ["مكبوت", "مكبوتة"], ["مقموع", "مقموعة"], ["مضطهد", "مضطهدة"], ["مظلوم", "مظلومة"], ["مقهور", "مقهورة"], ["مستضعف", "مستضعفة"]];
for (const [m, f] of delPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
  }
}
const archPairs: Array<[string, string]> = [["قاطن", "قاطنة"], ["متجذر", "متجذرة"], ["متأصل", "متأصلة"], ["متتابع", "متتابعة"], ["متعاقب", "متعاقبة"], ["متناوب", "متناوبة"], ["متكرر", "متكررة"], ["معتاد", "معتادة"], ["مألوف", "مألوفة"], ["معروف", "معروفة"], ["مشهور", "مشهورة"], ["ذائع", "ذائعة"], ["شائع", "شائعة"], ["منتشر", "منتشرة"], ["شامل", "شاملة"], ["واسع", "واسعة"], ["عام", "عامة"], ["كلي", "كلية"], ["متبع", "متبعة"], ["ملتزم", "ملتزمة"], ["منضبط", "منضبطة"], ["منتظم", "منتظمة"], ["منسق", "منسقة"], ["متناسق", "متناسقة"], ["متوافق", "متوافقة"], ["متطابق", "متطابقة"], ["متماثل", "متماثلة"], ["متشابه", "متشابهة"], ["متقارب", "متقاربة"], ["متكامل", "متكاملة"], ["متناغم", "متناغمة"], ["منسجم", "منسجمة"], ["متآلف", "متآلفة"], ["متحد", "متحدة"], ["مجتمع", "مجتمعة"], ["ملتئم", "ملتئمة"], ["منضم", "منضمة"], ["منتسب", "منتسبة"], ["منتم", "منتمية"], ["تابع", "تابعة"], ["مطيع", "مطيعة"], ["منقاد", "منقادة"], ["مذعن", "مذعنة"], ["مستجيب", "مستجيبة"], ["متجاوب", "متجاوبة"], ["متفاعل", "متفاعلة"], ["مشارك", "مشاركة"], ["مساهم", "مساهمة"], ["معاون", "معاونة"], ["مساعد", "مساعدة"], ["داعم", "داعمة"], ["مساند", "مساندة"], ["مؤيد", "مؤيدة"], ["مناصر", "مناصرة"], ["مدافع", "مدافعة"], ["حام", "حامية"], ["راع", "راعية"], ["كافل", "كافلة"], ["ضامن", "ضامنة"], ["كفيل", "كفيلة"], ["وكيل", "وكيلة"], ["نائب", "نائبة"], ["منتصب", "منتصبة"], ["جالس", "جالسة"], ["قاعد", "قاعدة"], ["مستلق", "مستلقية"], ["مضطجع", "مضطجعة"], ["يقظ", "يقظة"], ["منتبه", "منتبهة"], ["متيقظ", "متيقظة"], ["حذر", "حذرة"], ["محترس", "محترسة"], ["متحفظ", "متحفظة"], ["مترقب", "مترقبة"], ["منتظر", "منتظرة"], ["متوقع", "متوقعة"], ["مرتقب", "مرتقبة"], ["قادم", "قادمة"], ["آت", "آتية"], ["مقبل", "مقبلة"], ["وشيك", "وشيكة"], ["قريب", "قريبة"], ["دان", "دانية"], ["مجاور", "مجاورة"], ["ملاصق", "ملاصقة"], ["ملتصق", "ملتصقة"]];
for (const [m, f] of archPairs) {
  for (const s of [`${m} مطلوب`, `${m} مطلوبة`, `${f} مطلوبة`, `${f} مطلوب`]) {
    eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
  }
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round139Grain20261221: ${n} checks passed`);
