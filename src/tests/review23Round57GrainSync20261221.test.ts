import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R57 Grain/Zoom/sync/OTA/storage — NEW beyond R56:
 * (1) title labels Grammatikthema:/Vokabelthema:/Unterrichtseinheit:/
 *     Lernbereich:/Redemittel:/Schwerpunkt der Stunde: kept as text;
 *     نقطة الدرس:/هدف الحصة:/المهارة:/القاعدة: dropped whole title.
 * (2) homework Übung für zu Hause:/Aufgabe bis morgen:/
 *     واجب المرة الجاية:/المطلوب من الطالب:/شغل البيت:/تمرين للبيت:/
 *     Homework for tomorrow:/Practice at home: labels kept as text.
 * (3) souverän/selbstständig/zuverlässig/kreativ/outstanding/
 *     impressive/promising/above average/below average/needs focus/
 *     sehr schwach/recht gut/متمكن/واثق/مجتهد/يحتاج تركيز levels
 *     vanished; راجع/ذاكر/حفظ/قرأ/جهز/reviewed/practiced/studied/
 *     prepared and ما راجعش/لم يراجع/ما ذاكرش/ما حفظش/not reviewed/
 *     not prepared/unprepared/لم يجهز homework marks unmarked.
 * (4) Sitzungspasswort:/Teilnahmepasswort:/Einladungscode:/
 *     Freigabecode:/Beitrittscode:/Sitzungslink:/Teilnahmelink:/
 *     Beitrittslink:/كود الحضور:/رمز الانضمام:/كلمة سر الجلسة:/
 *     باسورد الجلسة:/رابط الجلسة:/رابط الحضور:/meeting link:/
 *     joining link:/participant code:/access code:/entry code:
 *     leaked Grain+Zoom (+Python).
 * (5) recognizedSpeech/dictatedText/audioWords/asrOutput/
 *     speechOutput/voiceOutput/transcribedSpeech/recognizedWords/
 *     speechWords/speechContent/voiceContent survived privacy
 *     sanitize; speech/word counts stay.
 * (6) Privater Schlüssel:/Geheimer Schlüssel:/Persönliches Token:/
 *     Sicherheitstoken:/مفتاح الدخول:/كود الأمان:/رمز التحقق:/
 *     Private key:/Bearer Token: labels glued (Grain+Zoom).
 * (7) tiktok/vm.tiktok/facebook-watch/x/twitter/odysee/bitchute
 *     recording links unharvestable; homepages skipped.
 * (8) OTA 'roughly/approximately 5 MB' (approx ate approximately)/
 *     '5 MB roughly'/'5 MB (ungefähr)'/'5 MB (etwa)'/'5 MB ~'/
 *     'fünf komma zwei MB'/'roughly five MB' read null.
 * (9) Zoom 'zwanzig/zehn/fünf/fünfzehn nach|vor … abends',
 *     'twenty(-five) past/to … evening', 'سبعة إلا عشرة/وعشرين/
 *     إلا عشرين/وخمسة وعشرين/إلا خمسة وعشرين بالليل',
 *     'تمنية إلا خمسة بالليل' fell back to 17:00.
 * (10) mirror Aufzeichnung/Mitschnitt/القسم/الفيديو/Chapter/
 *     Kapitel/Unit/Einheit/Modul/Module/No./Nr./Nummer/رقم/(2)/[2]/
 *     2/2 suffix polluted group core+runner+Python.
 *     '(Part 2)' stays terminal.
 * (11) storage quota 'not enough space'/'Speicher ist voll'/
 *     'Kein Speicherplatz'/الذاكرة مليانة/المساحة ممتلئة/
 *     المساحة غير كافية unrecognised (no eviction).
 * (12) gelöschten/entfernten/محذوفات/ممسوحات/tombstoned/purged/
 *     trash/deleted-items + archivierten/مؤرشفات/archived-items
 *     status and صحيح/صح/اه/stimmt/richtig flag sync tombstones
 *     resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round57GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Grammatikthema: Den Akkusativ üben',
  'Vokabelthema: Die Berufe lernen', 'Unterrichtseinheit: Die Zahlen üben',
  'Lernbereich: Die Farben lernen', 'Redemittel: Sich vorstellen üben',
  'Schwerpunkt der Stunde: Das Wetter beschreiben']).join('|'),
  'Den Akkusativ üben|Die Berufe lernen|Die Zahlen üben|Die Farben lernen|Sich vorstellen üben|Das Wetter beschreiben',
  'composer title labels R57');
eq(comp.parseLectureTitleOptions(['نقطة الدرس: Die Berufe lernen',
  'هدف الحصة: Die Zahlen üben', 'المهارة: Die Farben lernen',
  'القاعدة: Das Wetter beschreiben']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Farben lernen|Das Wetter beschreiben',
  'composer Arabic title labels R57');
eq(comp.parseLectureHomeworkOptions(['Übung für zu Hause: اقرأ النص',
  'Aufgabe bis morgen: اكتب الكلمات', 'واجب المرة الجاية: احفظ الكلمات',
  'المطلوب من الطالب: اكتب الجمل', 'شغل البيت: حل التمرين',
  'تمرين للبيت: اقرأ القصة', 'Homework for tomorrow: راجع الدرس',
  'Practice at home: ذاكر الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|احفظ الكلمات|اكتب الجمل|حل التمرين|اقرأ القصة|راجع الدرس|ذاكر الكلمات',
  'composer homework labels R57');
for (const [level, ar] of [['souverän', 'جيد'], ['selbstständig', 'جيد'],
  ['zuverlässig', 'جيد'], ['kreativ', 'جيد'], ['outstanding', 'ممتاز'],
  ['impressive', 'ممتاز'], ['promising', 'جيد'], ['above average', 'جيد'],
  ['below average', 'يحتاج دعم'], ['needs focus', 'يحتاج دعم'],
  ['sehr schwach', 'يحتاج دعم'], ['recht gut', 'جيد'],
  ['متمكن', 'جيد'], ['واثق', 'جيد'], ['مجتهد', 'جيد'],
  ['يحتاج تركيز', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['راجع', 'ذاكر', 'حفظ', 'قرأ', 'جهز', 'راجعها', 'ذاكرها',
  'حفظها', 'reviewed', 'practiced', 'studied', 'prepared']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما راجعش', 'لم يراجع', 'ما ذاكرش', 'ما حفظش',
  'not reviewed', 'not prepared', 'unprepared', 'لم يجهز']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Sitzungspasswort: ', 'Teilnahmepasswort: ', 'Einladungscode: ',
  'Freigabecode: ', 'Beitrittscode: ', 'Sitzungslink: ', 'Teilnahmelink: ',
  'Beitrittslink: ', 'كود الحضور: ', 'رمز الانضمام: ', 'كلمة سر الجلسة: ',
  'باسورد الجلسة: ', 'رابط الجلسة: ', 'رابط الحضور: ', 'meeting link: ',
  'joining link: ', 'participant code: ', 'access code: ', 'entry code: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('sitzungspasswort') && pySrc.includes('كود الحضور'), 'py sanitize pin');
const clean = grain.sanitizeEntityForGrainPrivacy({ recognizedSpeech: 'T', dictatedText: 'T',
  audioWords: 'T', asrOutput: 'T', speechOutput: 'T', voiceOutput: 'T',
  transcribedSpeech: 'T', recognizedWords: 'T', speechWords: 'T',
  speechContent: 'T', voiceContent: 'T', speechCount: 2, wordCount: 120, keep: 1 });
for (const k of ['recognizedSpeech', 'dictatedText', 'audioWords', 'asrOutput',
  'speechOutput', 'voiceOutput', 'transcribedSpeech', 'recognizedWords',
  'speechWords', 'speechContent', 'voiceContent']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.speechCount, 2, 'privacy speechCount kept');
eq(clean.wordCount, 120, 'privacy wordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Privater Schlüssel: ', 'Geheimer Schlüssel: ',
  'Persönliches Token: ', 'Sicherheitstoken: ', 'مفتاح الدخول: ',
  'كود الأمان: ', 'رمز التحقق: ', 'Private key: ', 'Bearer Token: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
const U = (h: string, p: string) => 'https://' + h + p;
for (const [h, p] of [['www.tiktok.com', '/@user/video/123456'], ['vm.tiktok.com', '/abc123/'],
  ['www.facebook.com', '/watch/?v=123456'], ['x.com', '/user/status/123456'],
  ['twitter.com', '/user/status/123456'], ['odysee.com', '/@channel:1/video:2'],
  ['www.bitchute.com', '/video/abc123/']] as const) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + U(h, p) + ' هنا'), U(h, p), `link ${h}`);
  eq(link.pickRecordingLinkFromMessageText(U(h, '/')), undefined, `link homepage ${h}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['roughly 5 MB', 'approximately 5 MB', '5 MB roughly',
  '5 MB (ungefähr)', '5 MB (etwa)', '5 MB ~', 'roughly five MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
eq(ota.otaManifestSizeBytes('fünf komma zwei MB'), 5200000, 'ota size fünf komma zwei MB');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('zwanzig nach sieben abends'), '19:20', 'zwanzig nach sieben');
eq(zstd.normalize24HourTime('zwanzig vor acht abends'), '19:40', 'zwanzig vor acht');
eq(zstd.normalize24HourTime('zehn nach sieben abends'), '19:10', 'zehn nach sieben');
eq(zstd.normalize24HourTime('zehn vor acht abends'), '19:50', 'zehn vor acht');
eq(zstd.normalize24HourTime('fünf nach sieben abends'), '19:05', 'fünf nach sieben');
eq(zstd.normalize24HourTime('fünf vor acht abends'), '19:55', 'fünf vor acht');
eq(zstd.normalize24HourTime('fünfzehn nach sieben abends'), '19:15', 'fünfzehn nach sieben');
eq(zstd.normalize24HourTime('fünfzehn vor acht abends'), '19:45', 'fünfzehn vor acht');
eq(zstd.normalize24HourTime('twenty past seven in the evening'), '19:20', 'twenty past seven');
eq(zstd.normalize24HourTime('twenty to eight in the evening'), '19:40', 'twenty to eight');
eq(zstd.normalize24HourTime('twenty-five past seven in the evening'), '19:25', 'twenty-five past seven');
eq(zstd.normalize24HourTime('twenty five to eight in the evening'), '19:35', 'twenty five to eight');
eq(zstd.normalize24HourTime('سبعة إلا عشرة بالليل'), '18:50', 'Arabic إلا عشرة');
eq(zstd.normalize24HourTime('سبعة وعشرين بالليل'), '19:20', 'Arabic وعشرين');
eq(zstd.normalize24HourTime('سبعة إلا عشرين بالليل'), '18:40', 'Arabic إلا عشرين');
eq(zstd.normalize24HourTime('سبعة وخمسة وعشرين بالليل'), '19:25', 'Arabic وخمسة وعشرين');
eq(zstd.normalize24HourTime('سبعة إلا خمسة وعشرين بالليل'), '18:35', 'Arabic إلا خمسة وعشرين');
eq(zstd.normalize24HourTime('تمنية إلا خمسة بالليل'), '19:55', 'Arabic تمنية إلا خمسة');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Aufzeichnung 2', 'Mitschnitt 2', 'القسم 2', 'الفيديو 2',
  'Chapter 2', 'Kapitel 2', 'Unit 2', 'Einheit 2', 'Modul 2', 'Module 2',
  'No. 2', 'Nr. 2', 'Nummer 2', 'رقم 2', '(2)', '[2]', '2/2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('Aufzeichnung') && pySrc.includes('القسم'), 'py mirror suffix pin');
const storage: any = await import('../services/storageService');
for (const m of ['not enough space', 'Speicher ist voll', 'Kein Speicherplatz',
  'الذاكرة مليانة', 'المساحة ممتلئة', 'المساحة غير كافية']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['gelöschten', 'entfernten', 'محذوفات', 'ممسوحات',
  'tombstoned', 'purged', 'trash', 'deleted-items']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archivierten', 'مؤرشفات', 'archived-items']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
for (const v of ['صحيح', 'صح', 'اه', 'stimmt', 'richtig']) {
  eq(merge.isDeletedSyncRecord({ deleted: v }), true, `sync deleted flag ${v}`);
  eq(merge.isArchivedSyncRecord({ archived: v }), true, `sync archived flag ${v}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
console.log(`review23Round57GrainSync20261221: ${n} checks passed`);
