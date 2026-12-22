import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R58 Grain/Zoom/sync/OTA/storage — NEW beyond R57:
 * (1) title labels Schwerpunkt der Lektion:/Kern der Stunde:/
 *     Lernschwerpunkt:/Main topic:/Focus of the lesson:/Lesson focus:/
 *     Grammar focus:/Topic of the lesson: kept as text; التركيز على:/
 *     محتوى الحصة:/شرح الحصة:/اللي اتشرح:/ما درسناه: dropped whole title.
 * (2) homework Übung bis zur nächsten Stunde:/Hausaufgabe bis morgen:/
 *     Aufgabe bis zur nächsten Stunde:/Übungsaufgabe:/Arbeitsauftrag:/
 *     تمرين البيت:/المطلوب من الطالبة:/مهمة البيت:/تكليف منزلي:/
 *     Assignment for home:/Homework task:/Home assignment:/Task for home:
 *     labels kept as text.
 * (3) exzellent/beeindruckend/vielversprechend/überdurchschnittlich/
 *     unterdurchschnittlich/förderbedürftig/ausbaufähig/exceptional/
 *     remarkable/competent/diligent/falling behind/شاطر/نشيط/متعثر/
 *     متأخر/محتاج دعم/محتاج متابعة levels vanished.
 * (4) أكمل/عمل/done it homework marks unmarked; ما أنجزش/لم يكمل/
 *     not completed/not submitted unmarked.
 * (5) Host ID:/Meeting key:/Sitzungskenncode:/Besprechungskennwort:/
 *     Besprechungscode:/Gastgebercode:/Hostcode:/Besprechungslink:/
 *     Gastgeberlink:/Moderatorpasswort: leaked Grain+Zoom (+Python).
 * (6) sttOutput/sttResult/asrResult/speechRecognition(+Text)/
 *     voiceRecognition/audioRecognition/recognitionOutput/Text/
 *     whisperOutput/dictationOutput/transcribedAudio/voiceToText/
 *     audioToText survived sync/backup privacy sanitize, while
 *     captionCount/transcriptCount/subtitleCount metadata was stripped.
 * (7) Meeting/API/Zoom/Grain/Access token:/Zugriffstoken:/
 *     Authentifizierungstoken:/توكن الدخول:/رمز الدخول:/الباسورد:/
 *     Token is:/Your token:/Token lautet:/الرمز هو: labels glued.
 * (8) clips.twitch/snapchat spotlight/pinterest pin/kick/trovo/
 *     bilibili/nicovideo/vk/ok.ru/rutube recording links
 *     unharvestable; homepages skipped. Drive stays material-only.
 * (9) OTA 'knapp fünf MB'/'five point two MB'/'5 MB (about)'/
 *     'just under/over 5 MB' read null.
 * (10) Zoom 'fünfundzwanzig nach|vor … abends', 'sieben Uhr
 *     zwanzig/fünfundzwanzig abends', 'سبعة وخمسة وعشرين دقيقة بالليل',
 *     'سبعة إلا عشرة دقايق بالليل', 'ستة ونص المغرب' fell back to 17:00.
 * (11) mirror '- [Part 2]'/'- (Teil 2)' left a trailing dash in the
 *     group; '| Part 2'/': Part 2'/'· Part 2'/'Video|Recording|Session
 *     Part 2'/'first|second|third part'/تسجيل/مقطع/قسم/فيديو/حلقة/جلسة 2
 *     suffix polluted group core+runner+Python. '(Part 2)' stays terminal.
 * (12) storage quota 'disk is full'/'Speicherplatz reicht nicht'/
 *     'Festplatte ist voll'/'Kein Platz mehr'/المساحة لا تكفي/
 *     امتلأت المساحة/نفدت المساحة unrecognised (no eviction).
 * (13) tombstone/in-trash/im-papierkorb/papierkorb/سلة المهملات/
 *     في السلة/soft-deleted/marked-deleted/deletion/löschung/حذف/
 *     تم الحذف/أزيل + in-archive/im-archiv/في الأرشيف/أرشيف status and
 *     تمام/✓/✔/x/[x]/enabled flag sync tombstones resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round58Grain20261221.test.ts */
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
for (const [inp, want] of [
  ['Schwerpunkt der Lektion: Die Berufe lernen', 'Die Berufe lernen'],
  ['Kern der Stunde: Die Berufe lernen', 'Die Berufe lernen'],
  ['Lernschwerpunkt: Die Berufe lernen', 'Die Berufe lernen'],
  ['Main topic: Die Berufe lernen', 'Die Berufe lernen'],
  ['Focus of the lesson: Die Berufe lernen', 'Die Berufe lernen'],
  ['Lesson focus: Die Berufe lernen', 'Die Berufe lernen'],
  ['Grammar focus: Den Akkusativ üben', 'Den Akkusativ üben'],
  ['Topic of the lesson: Die Berufe lernen', 'Die Berufe lernen'],
  ['التركيز على: Die Berufe lernen', 'Die Berufe lernen'],
  ['محتوى الحصة: Die Berufe lernen', 'Die Berufe lernen'],
  ['شرح الحصة: Die Berufe lernen', 'Die Berufe lernen'],
  ['اللي اتشرح: Die Berufe lernen', 'Die Berufe lernen'],
  ['ما درسناه: Die Berufe lernen', 'Die Berufe lernen'],
] as const) eq(comp.parseLectureTitleOptions([inp, ...pad])[0], want, `title label ${inp}`);
eq(comp.parseLectureHomeworkOptions(['Übung bis zur nächsten Stunde: اقرأ النص',
  'Hausaufgabe bis morgen: اكتب الكلمات', 'Aufgabe bis zur nächsten Stunde: احفظ الكلمات',
  'Übungsaufgabe: اكتب الجمل', 'Arbeitsauftrag: حل التمرين', 'تمرين البيت: اقرأ القصة',
  'المطلوب من الطالبة: راجع الدرس', 'مهمة البيت: ذاكر الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|احفظ الكلمات|اكتب الجمل|حل التمرين|اقرأ القصة|راجع الدرس|ذاكر الكلمات',
  'composer homework labels R58');
eq(comp.parseLectureHomeworkOptions(['تكليف منزلي: اكتب الجمل',
  'Assignment for home: اقرأ النص', 'Homework task: اكتب الكلمات',
  'Home assignment: احفظ الكلمات', 'Task for home: حل التمرين']).join('|'),
  'اكتب الجمل|اقرأ النص|اكتب الكلمات|احفظ الكلمات|حل التمرين',
  'composer homework labels R58b');
for (const [level, ar] of [['exzellent', 'ممتاز'], ['beeindruckend', 'ممتاز'],
  ['vielversprechend', 'جيد'], ['überdurchschnittlich', 'جيد'],
  ['unterdurchschnittlich', 'يحتاج دعم'], ['förderbedürftig', 'يحتاج دعم'],
  ['ausbaufähig', 'يحتاج دعم'], ['exceptional', 'ممتاز'],
  ['remarkable', 'ممتاز'], ['competent', 'جيد'], ['diligent', 'جيد'],
  ['falling behind', 'يحتاج دعم'], ['شاطر', 'جيد'], ['نشيط', 'جيد'],
  ['متعثر', 'يحتاج دعم'], ['متأخر', 'يحتاج دعم'], ['محتاج دعم', 'يحتاج دعم'],
  ['محتاج متابعة', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أكمل', 'عمل', 'done it']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما أنجزش', 'لم يكمل', 'not completed', 'not submitted']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Host ID: ', 'Meeting key: ', 'Sitzungskenncode: ',
  'Besprechungskennwort: ', 'Besprechungscode: ', 'Gastgebercode: ',
  'Hostcode: ', 'Besprechungslink: ', 'Gastgeberlink: ', 'Moderatorpasswort: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('sitzungskenncode') && pySrc.includes('besprechungskennwort'), 'py sanitize pin R58');
const clean = grain.sanitizeEntityForGrainPrivacy({ sttOutput: 'T', sttResult: 'T',
  asrResult: 'T', speechRecognition: 'T', speechRecognitionText: 'T',
  voiceRecognition: 'T', audioRecognition: 'T', recognitionOutput: 'T',
  recognitionText: 'T', whisperOutput: 'T', dictationOutput: 'T',
  transcribedAudio: 'T', voiceToText: 'T', audioToText: 'T',
  captionCount: 3, transcriptCount: 2, subtitleCount: 1, keep: 1 });
for (const k of ['sttOutput', 'sttResult', 'asrResult', 'speechRecognition',
  'speechRecognitionText', 'voiceRecognition', 'audioRecognition',
  'recognitionOutput', 'recognitionText', 'whisperOutput', 'dictationOutput',
  'transcribedAudio', 'voiceToText', 'audioToText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.captionCount, 3, 'privacy captionCount kept');
eq(clean.transcriptCount, 2, 'privacy transcriptCount kept');
eq(clean.subtitleCount, 1, 'privacy subtitleCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Meeting token: ', 'API token: ', 'Zoom token: ',
  'Grain token: ', 'Access token: ', 'Zugriffstoken: ',
  'Authentifizierungstoken: ', 'توكن الدخول: ', 'رمز الدخول: ',
  'الباسورد: ', 'Token is: ', 'Your token: ', 'Token lautet: ', 'الرمز هو: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
const U = (h: string, p: string) => 'https://' + h + p;
for (const [h, p] of [['clips.twitch.tv', '/abc123'],
  ['www.snapchat.com', '/spotlight/abc123'], ['www.pinterest.com', '/pin/123456/'],
  ['www.kick.com', '/video/abc123'], ['kick.com', '/abc123/videos/123'],
  ['www.trovo.live', '/s/abc/123'], ['www.bilibili.com', '/video/BV123'],
  ['www.nicovideo.jp', '/watch/sm123'], ['vk.com', '/video123_456'],
  ['www.ok.ru', '/video/123456'], ['rutube.ru', '/video/abc123/']] as const) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + U(h, p) + ' هنا'), U(h, p), `link ${h}`);
  eq(link.pickRecordingLinkFromMessageText(U(h, '/')), undefined, `link homepage ${h}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['knapp fünf MB', '5 MB (about)', 'just under 5 MB', 'just over 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
eq(ota.otaManifestSizeBytes('five point two MB'), 5200000, 'ota size five point two MB');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('fünfundzwanzig nach sieben abends'), '19:25', 'fünfundzwanzig nach');
eq(zstd.normalize24HourTime('fünfundzwanzig vor acht abends'), '19:35', 'fünfundzwanzig vor');
eq(zstd.normalize24HourTime('sieben Uhr zwanzig abends'), '19:20', 'sieben Uhr zwanzig');
eq(zstd.normalize24HourTime('sieben Uhr fünfundzwanzig abends'), '19:25', 'sieben Uhr fünfundzwanzig');
eq(zstd.normalize24HourTime('سبعة وخمسة وعشرين دقيقة بالليل'), '19:25', 'Arabic دقيقة');
eq(zstd.normalize24HourTime('سبعة إلا عشرة دقايق بالليل'), '18:50', 'Arabic دقايق');
eq(zstd.normalize24HourTime('ستة ونص المغرب'), '18:30', 'Arabic المغرب');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['[Part 2]', '(Teil 2)', '| Part 2', ': Part 2', '· Part 2',
  'Video Part 2', 'Recording Part 2', 'Session Part 2', 'first part',
  'second part', 'third part', 'تسجيل 2', 'مقطع 2', 'قسم 2', 'فيديو 2',
  'حلقة 2', 'جلسة 2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('second') && pySrc.includes('تسجيل'), 'py mirror suffix pin R58');
const storage: any = await import('../services/storageService');
for (const m of ['disk is full', 'Speicherplatz reicht nicht',
  'Festplatte ist voll', 'Kein Platz mehr', 'المساحة لا تكفي',
  'امتلأت المساحة', 'نفدت المساحة']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['tombstone', 'in-trash', 'im-papierkorb', 'papierkorb',
  'سلة المهملات', 'في السلة', 'soft-deleted', 'marked-deleted',
  'deletion', 'löschung', 'حذف', 'تم الحذف', 'أزيل']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['in-archive', 'im-archiv', 'في الأرشيف', 'أرشيف',
  'تمت أرشفته', 'soft-archived']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
for (const v of ['تمام', '✓', '✔', 'x', '[x]', 'enabled']) {
  eq(merge.isDeletedSyncRecord({ deleted: v }), true, `sync deleted flag ${v}`);
  eq(merge.isArchivedSyncRecord({ archived: v }), true, `sync archived flag ${v}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round58Grain20261221: ${n} checks passed`);
