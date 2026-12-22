import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R54 Grain/Zoom/sync/OTA/storage — NEW beyond R53:
 * (1) composer title labels Unterrichtsthema:/Stundeninhalt:/
 *     Stundenthema:/Thema heute:/Today's topic: kept as title text;
 *     محتوى الدرس:/عنوان الحصة:/فكرة الدرس: dropped whole title.
 * (2) homework labels واجب الحصة القادمة:/المطلوب للحصة الجاية:/
 *     واجب للبيت:/To do at home:/Übung zu Hause: kept as text.
 * (3) evaluation erstklassig/brilliant/wonderful/متألقة, solide/
 *     ordentlich/decent/fleißig/مجتهدة, متقدمة/شاطرة, struggling/
 *     يحتاج متابعة levels vanished; أتمها/أكملها/كتبها/حل الواجب and
 *     ما كتبهاش/ما حلهاش/غير مكتمل/مش جاهز/لم يكتبها/نسي الواجب
 *     homework marks unmarked.
 * (4) redaction كود الاجتماع:/رقم الاجتماع:/Meeting ID:/
 *     Zugangsdaten:/Einwahldaten:/بيانات الدخول:/رابط الدخول:/
 *     moderator code:/رمز المضيف:/كود المضيف: leaked Grain+Zoom
 *     (+Python).
 * (5) privacy speakerTurns/dialogueTurns/conversationLines/
 *     spokenLines (transcript equivalents) survived sanitize;
 *     speakerCount metadata stays.
 * (6) token paste التوكن:/مفتاح الوصول:/API-Schlüssel:/
 *     Zugangstoken: labels glued to credential (Grain+Zoom).
 * (7) recording link streamable.com/… unharvestable.
 * (8) OTA size 'ca. 5 MB'/'etwa 5 MB'/'ungefähr 5 MB'/
 *     '5 MB ungefähr'/'نحو ٥ ميجا'/'قرابة ٥ ميجا' read null.
 * (9) Zoom times 'viertel nach 7 abends'/'viertel vor 8 abends'/
 *     'viertel nach 9 morgens'/'12 ونص الظهر' fell back to 17:00,
 *     moving the lesson.
 * (10) mirror '- Episode 2'/'- Folge 2'/'- 2nd part'/
 *     '- zweiter Teil'/'- الحلقة 2' suffix polluted group/playlist
 *     core+runner+Python. '(Part 2)' stays terminal (unchanged).
 * (11) storage dl_recently_deleted (trash of full deleted records
 *     + purgedRecords) mirror-eligible into full localStorage.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round54GrainSync20261221.test.ts */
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

// (1) composer title labels
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureTitleOptions(['Unterrichtsthema: Die Berufe lernen',
  'Stundeninhalt: Die Zahlen üben', 'Stundenthema: Die Farben lernen',
  'Thema heute: Die Schule beschreiben', "Today's topic: Das Wetter beschreiben",
  'محتوى الدرس: Die Berufe üben', 'عنوان الحصة: Die Zahlen lernen',
  'فكرة الدرس: Die Familie beschreiben']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Farben lernen|Die Schule beschreiben|Das Wetter beschreiben|Die Berufe üben|Die Zahlen lernen|Die Familie beschreiben',
  'composer title labels R54');

// (2) composer homework labels
eq(comp.parseLectureHomeworkOptions(['واجب الحصة القادمة: حل التمرين',
  'المطلوب للحصة الجاية: اقرأ النص', 'واجب للبيت: اقرأ القصة',
  'To do at home: اكتب الكلمات', 'Übung zu Hause: كرر الكلمات']).join('|'),
  'حل التمرين|اقرأ النص|اقرأ القصة|اكتب الكلمات|كرر الكلمات',
  'composer homework labels R54');

// (3) composer evaluation shapes
for (const [level, ar] of [['erstklassig', 'ممتاز'], ['brilliant', 'ممتاز'],
  ['wonderful', 'ممتاز'], ['متألقة', 'ممتاز'], ['solide', 'جيد'],
  ['ordentlich', 'جيد'], ['decent', 'جيد'], ['fleißig', 'جيد'],
  ['مجتهدة', 'جيد'], ['متقدمة', 'جيد جدًا'], ['شاطرة', 'جيد جدًا'],
  ['struggling', 'يحتاج دعم'], ['يحتاج متابعة', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أتمها', 'أكملها', 'كتبها', 'حل الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['ما كتبهاش', 'ما حلهاش', 'غير مكتمل', 'مش جاهز', 'لم يكتبها', 'نسي الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}

// (4) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['كود الاجتماع: ', 'رقم الاجتماع: ', 'Meeting ID: ',
  'Zugangsdaten: ', 'Einwahldaten: ', 'بيانات الدخول: ', 'رابط الدخول: ',
  'moderator code: ', 'رمز المضيف: ', 'كود المضيف: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('zugangsdaten') && pySrc.includes('كود الاجتماع'),
  'py zugangsdaten/Arabic sanitize pin');

// (5) transcript-equivalent privacy keys (speakerCount is metadata)
const clean = grain.sanitizeEntityForGrainPrivacy({ speakerTurns: 'T',
  dialogueTurns: 'T', conversationLines: 'T', spokenLines: 'T',
  speakerCount: 2, keep: 1 });
for (const k of ['speakerTurns', 'dialogueTurns', 'conversationLines', 'spokenLines']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.speakerCount, 2, 'privacy speakerCount metadata kept');
eq(clean.keep, 1, 'privacy keep kept');

// (6) token label paste
eq(grain.normalizeGrainPersonalTokenInput('التوكن: abc123'), 'abc123', 'grain token Arabic token label');
eq(grain.normalizeGrainPersonalTokenInput('مفتاح الوصول: abc123'), 'abc123', 'grain token Arabic access-key label');
eq(grain.normalizeGrainPersonalTokenInput('API-Schlüssel: abc123'), 'abc123', 'grain token API-Schlüssel label');
eq(grain.normalizeGrainPersonalTokenInput('Zugangstoken: abc123'), 'abc123', 'grain token Zugangstoken label');
eq(zoom.normalizeZoomCredentialInput('التوكن: abc123'), 'abc123', 'zoom credential Arabic token label');
eq(zoom.normalizeZoomCredentialInput('مفتاح الوصول: abc123'), 'abc123', 'zoom credential Arabic access-key label');
eq(zoom.normalizeZoomCredentialInput('API-Schlüssel: abc123'), 'abc123', 'zoom credential API-Schlüssel label');
eq(zoom.normalizeZoomCredentialInput('Zugangstoken: abc123'), 'abc123', 'zoom credential Zugangstoken label');

// (7) recording link streamable shape
const link: any = await import('../utils/recordingLinkUtils');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://streamable.com/abc12 هنا'),
  'https://streamable.com/abc12', 'streamable recording harvested');
eq(link.pickRecordingLinkFromMessageText('https://streamable.com/'),
  undefined, 'streamable homepage skipped');

// (8) OTA size shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('ca. 5 MB'), 5000000, 'ota size ca. prefix');
eq(ota.otaManifestSizeBytes('etwa 5 MB'), 5000000, 'ota size etwa prefix');
eq(ota.otaManifestSizeBytes('ungefähr 5 MB'), 5000000, 'ota size ungefähr prefix');
eq(ota.otaManifestSizeBytes('5 MB ungefähr'), 5000000, 'ota size ungefähr suffix');
eq(ota.otaManifestSizeBytes('نحو ٥ ميجا'), 5000000, 'ota size نحو prefix');
eq(ota.otaManifestSizeBytes('قرابة ٥ ميجا'), 5000000, 'ota size قرابة prefix');

// (9) Zoom viertel / noon-fraction times
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('viertel nach 7 abends'), '19:15', 'zoom time viertel nach 7 abends');
eq(zstd.normalize24HourTime('viertel vor 8 abends'), '19:45', 'zoom time viertel vor 8 abends');
eq(zstd.normalize24HourTime('viertel nach 9 morgens'), '09:15', 'zoom time viertel nach 9 morgens');
eq(zstd.normalize24HourTime('12 ونص الظهر'), '12:30', 'zoom time 12 ونص الظهر');
eq(zstd.normalize24HourTime('7'), '17:00', 'zoom bare small hour stays fallback');

// (10) mirror standardized-title parity
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['Friday - 19:00 - Gruppe A - Episode 2', 'Friday - 19:00 - Gruppe A - Folge 2',
  'Friday - 19:00 - Gruppe A - 2nd part', 'Friday - 19:00 - Gruppe A - zweiter Teil',
  'Friday - 19:00 - Gruppe A - الحلقة 2']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner episode suffix: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core episode suffix: ${t}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false,
  'mirror (Part 2) stays terminal');
ok(pySrc.includes('Episode') && pySrc.includes('الحلقة'), 'py mirror episode suffix pin');

// (11) storage heavy key
const storage: any = await import('../services/storageService');
eq(storage.isHeavyStorageKey('dl_recently_deleted'), true,
  'storage recently-deleted trash heavy');

console.log(`review23Round54GrainSync20261221: ${n} checks passed`);
