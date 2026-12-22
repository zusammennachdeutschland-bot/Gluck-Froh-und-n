import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R53 Grain/Zoom/sync/OTA/storage — NEW beyond R52:
 * (1) composer compound title labels Thema der Stunde:/Inhalt der
 *     Stunde:/Fokus:/Hauptthema:/Lesson topic: kept as title text;
 *     موضوع الحصة:/درس اليوم:/محور الدرس: dropped whole title.
 * (2) homework labels واجب بكرة:/المطلوب منك:/Für zu Hause: kept.
 * (3) evaluation جيدة جدا/stark/durchschnittlich/toll/super/أحسنت/
 *     مبهرة/متفوقة/needs improvement/improving/في تحسن levels vanished;
 *     أنجزها/أنهاها/كملها/سلمها/بعتها and نسيها/ماعملهاش/لم يكمله/
 *     ناقصة/unfertig homework marks unmarked.
 * (4) redaction كود الدخول:/PIN:/Geheimzahl:/رمز الاجتماع:/
 *     secret key:/كلمة سر الاجتماع: leaked Grain+Zoom (+Python).
 * (5) privacy transcribedText/dialogue/conversation (transcript
 *     equivalents) survived sanitize; vocab words/hasDialogue stay.
 * (6) token paste «x»/“x”/**x** (Grain+Zoom); رمز الوصول:/Grain PAT:
 *     labels glued to credential.
 * (7) recording link geo.dailymotion.com/player.html?video=…
 *     unharvestable (mirror provider embed shape).
 * (8) OTA size '٥٫٢ ميجا'/'حوالي ٥ ميجا'/'٥ ميجا تقريبا'/
 *     '5 MB (approx)'/'0,005 GB' read null.
 * (9) Zoom times '19h'/'19h30'/'19 Uhr 30'/'٧ ونص مساء'/
 *     '7 وربع مساء'/'8 إلا ربع بالليل'/'halb 8 abends' fell back
 *     to 17:00, moving the lesson.
 * (10) mirror '- Teil 1/2'/'- Part 2/2'/'- Pt. 2'/'- Part Two'/
 *     '- Teil zwei'/'- Teil 2 von 2' suffix polluted group/playlist
 *     core+runner+Python. '(Part 2)' stays terminal (unchanged).
 * (11) storage dl_sync_unknown_collections (unbounded verbatim
 *     peer collections) mirror-eligible into full localStorage.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round53GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Thema der Stunde: Die Berufe lernen',
  'Inhalt der Stunde: Die Zahlen üben', 'Fokus: Die Familie vorstellen',
  'Hauptthema: Die Schule beschreiben', 'Lesson topic: Das Wetter beschreiben',
  'موضوع الحصة: Die Berufe üben', 'درس اليوم: Die Zahlen lernen',
  'محور الدرس: Die Familie beschreiben']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Familie vorstellen|Die Schule beschreiben|Das Wetter beschreiben|Die Berufe üben|Die Zahlen lernen|Die Familie beschreiben',
  'composer title labels R53');

// (2) composer homework labels
eq(comp.parseLectureHomeworkOptions(['واجب بكرة: حل التمرين',
  'المطلوب منك: اقرأ النص', 'Für zu Hause: اكتب الكلمات']).join('|'),
  'حل التمرين|اقرأ النص|اكتب الكلمات', 'composer homework labels R53');

// (3) composer evaluation shapes
for (const [level, ar] of [['جيدة جدا', 'جيد جدًا'], ['stark', 'جيد'],
  ['durchschnittlich', 'في تطور'], ['toll', 'ممتاز'], ['super', 'ممتاز'],
  ['أحسنت', 'ممتاز'], ['مبهرة', 'ممتاز'], ['متفوقة', 'ممتاز'],
  ['needs improvement', 'يحتاج دعم'], ['improving', 'في تطور'],
  ['في تحسن', 'في تطور']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أنجزها', 'أنهاها', 'كملها', 'سلمها', 'بعتها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'),
    `composer hwDone yes ${h}`);
}
for (const h of ['نسيها', 'ماعملهاش', 'لم يكمله', 'ناقصة', 'unfertig']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'),
    `composer hwDone no ${h}`);
}

// (4) redaction
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['كود الدخول: ', 'PIN: ', 'Geheimzahl: ', 'رمز الاجتماع: ',
  'secret key: ', 'كلمة سر الاجتماع: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('geheimzahl') && pySrc.includes('كود الدخول'),
  'py geheimzahl/Arabic sanitize pin');

// (5) transcript-equivalent privacy keys (vocab words is legit data)
const clean = grain.sanitizeEntityForGrainPrivacy({ transcribedText: 'T',
  dialogue: 'T', conversation: 'T', words: ['der Hund'], hasDialogue: true, keep: 1 });
for (const k of ['transcribedText', 'dialogue', 'conversation']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.words?.[0], 'der Hund', 'privacy vocab words kept');
eq(clean.hasDialogue, true, 'privacy hasDialogue metadata kept');
eq(clean.keep, 1, 'privacy keep kept');

// (6) token quote/label paste
eq(grain.normalizeGrainPersonalTokenInput('«abc123»'), 'abc123', 'grain token guillemets');
eq(grain.normalizeGrainPersonalTokenInput('“abc123”'), 'abc123', 'grain token curly quotes');
eq(grain.normalizeGrainPersonalTokenInput('**abc123**'), 'abc123', 'grain token markdown bold');
eq(grain.normalizeGrainPersonalTokenInput('رمز الوصول: abc123'), 'abc123', 'grain token Arabic access label');
eq(grain.normalizeGrainPersonalTokenInput('Grain PAT: abc123'), 'abc123', 'grain token Grain PAT label');
eq(zoom.normalizeZoomCredentialInput('«abc123»'), 'abc123', 'zoom credential guillemets');
eq(zoom.normalizeZoomCredentialInput('**abc123**'), 'abc123', 'zoom credential markdown bold');
eq(zoom.normalizeZoomCredentialInput('رمز الوصول: abc123'), 'abc123', 'zoom credential Arabic access label');

// (7) recording link dailymotion player shape
const link: any = await import('../utils/recordingLinkUtils');
eq(link.pickRecordingLinkFromMessageText('التسجيل https://geo.dailymotion.com/player.html?video=x8abc هنا'),
  'https://geo.dailymotion.com/player.html?video=x8abc', 'dailymotion player recording harvested');
eq(link.pickRecordingLinkFromMessageText('https://geo.dailymotion.com/player.html'),
  undefined, 'dailymotion player without video skipped');

// (8) OTA size shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('٥٫٢ ميجا'), 5200000, 'ota size Arabic decimal separator');
eq(ota.otaManifestSizeBytes('حوالي ٥ ميجا'), 5000000, 'ota size Arabic approx prefix');
eq(ota.otaManifestSizeBytes('٥ ميجا تقريبا'), 5000000, 'ota size Arabic approx suffix');
eq(ota.otaManifestSizeBytes('5 MB (approx)'), 5000000, 'ota size parenthesised approx');
eq(ota.otaManifestSizeBytes('0,005 GB'), 5000000, 'ota size decimal-comma GB');

// (9) Zoom h / Egyptian-fraction / German halb times
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('19h'), '19:00', 'zoom time 19h');
eq(zstd.normalize24HourTime('19h30'), '19:30', 'zoom time 19h30');
eq(zstd.normalize24HourTime('19 Uhr 30'), '19:30', 'zoom time 19 Uhr 30');
eq(zstd.normalize24HourTime('٧ ونص مساء'), '19:30', 'zoom time 7 ونص مساء');
eq(zstd.normalize24HourTime('7 وربع مساء'), '19:15', 'zoom time 7 وربع مساء');
eq(zstd.normalize24HourTime('8 إلا ربع بالليل'), '19:45', 'zoom time 8 إلا ربع بالليل');
eq(zstd.normalize24HourTime('halb 8 abends'), '19:30', 'zoom time halb 8 abends');
eq(zstd.normalize24HourTime('7'), '17:00', 'zoom bare small hour stays fallback');

// (10) mirror standardized-title parity
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['Friday - 19:00 - Gruppe A - Teil 1/2', 'Friday - 19:00 - Gruppe A - Part 2/2',
  'Friday - 19:00 - Gruppe A - Pt. 2', 'Friday - 19:00 - Gruppe A - Part Two',
  'Friday - 19:00 - Gruppe A - Teil zwei', 'Friday - 19:00 - Gruppe A - Teil 2 von 2']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner part suffix: ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core part suffix: ${t}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false,
  'mirror (Part 2) stays terminal');
ok(pySrc.includes('Pt') && pySrc.includes('von'), 'py mirror pt/von part suffix pin');

// (11) storage heavy key
const storage: any = await import('../services/storageService');
eq(storage.isHeavyStorageKey('dl_sync_unknown_collections'), true,
  'storage unknown sync collections heavy');

console.log(`review23Round53GrainSync20261221: ${n} checks passed`);
