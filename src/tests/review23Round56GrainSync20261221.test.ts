import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R56 Grain/Zoom/sync/OTA/storage — NEW beyond R55:
 * (1) title labels Lernstoff:/Unterrichtsstoff:/Kernthema:/Lehrstoff:
 *     kept as text; محور الحصة:/فكرة الحصة:/عنوان الموضوع:/المحتوى:
 *     dropped whole title.
 * (2) homework Aufgabe für die nächste Stunde:/Homework assignment:/
 *     Hausübung:/Assignment:/واجب الدرس الجاي:/المطلوب للحصة القادمة:/
 *     تمرين منزلي: labels kept as text.
 * (3) feminine/compound levels ausgezeichnete/starke/schwache/gute/
 *     sehr gute/great/needs work/مبهر/متفوق/sicher/motiviert/
 *     konzentriert/aufmerksam/bemüht/engagiert vanished; bare-verb
 *     homework marks خلص/أنهى/أنجز/كتب/حل/سلم/بعت/finished/submitted
 *     and ما خلصش/لم ينه/ما عملش/ما كتبش/ما حلش/not finished/
 *     incomplete/missing/لم يسلم/ما سلمش unmarked.
 * (4) Sitzungskennwort:/Zugangskennwort:/Teilnahmecode:/رمز المشاركة:/
 *     كود المشاركة:/رمز الحضور:/بيانات الاجتماع:/تفاصيل الدخول:/
 *     رابط المضيف:/Host-Link:/Startlink:/Einladungslink:/
 *     رابط الانضمام:/join link:/host link:/start link:/
 *     كلمة سر المضيف:/باسورد الاجتماع:/كلمة مرور الاجتماع:
 *     leaked Grain+Zoom (+Python).
 * (5) speakerText/speakerLines/recognizedText/dictationText survived
 *     privacy sanitize; speaker/word counts stay.
 * (6) Zugangsschlüssel:/Sicherheitsschlüssel:/Geheimtoken:/
 *     Auth token:/Access key:/Secret token:/مفتاح الأمان:/رمز الأمان:/
 *     كود الوصول:/رمز المصادقة: token labels glued (Grain+Zoom);
 *     Zoom Personal Access Token: glued too.
 * (7) twitch/rumble/fb.watch/1drv/photos.app.goo.gl/instagram-reel
 *     recording links unharvestable; homepages skipped.
 * (8) OTA 'about/around/nearly/almost 5 MB'/'5 MB (ca.)'/
 *     '(ca. 5 MB)'/'5 MB or so'/'etwa fünf MB'/'خمسة ميجا'/
 *     'خمس ميجا'/'5 ميغابايت' read null.
 * (9) Zoom 'viertel/dreiviertel acht abends', 'quarter after/ten
 *     past/ten to … evening', 'سبعة وتلت/إلا تلت/وخمسة بالليل',
 *     '19,30 Uhr', 'halb 8 Uhr abends' fell back to 17:00.
 * (10) mirror Sitzung/Session/Lesson/Lektion/Stunde/Video/Clip/
 *     Segment/Abschnitt/الحصة/الدرس/الجلسة/المقطع suffix polluted
 *     group core+runner+Python. '(Part 2)' stays terminal.
 * (11) storage quota messages Speicher voll/Speicherplatz voll/
 *     disk full/out of space/insufficient storage/storage limit
 *     exceeded/الذاكرة ممتلئة/المساحة خلصت unrecognised (no eviction).
 * (12) ممسوح/ممسوحة/entfernt/entfernte/removed status + wahr flag
 *     sync tombstones resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round56GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Lernstoff: Die Berufe lernen',
  'Unterrichtsstoff: Die Zahlen üben', 'Kernthema: Die Farben lernen',
  'Lehrstoff: Die Schule beschreiben', 'محور الحصة: Das Wetter beschreiben',
  'فكرة الحصة: Die Familie beschreiben', 'عنوان الموضوع: Die Berufe beschreiben',
  'المحتوى: Die Zahlen lernen']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Farben lernen|Die Schule beschreiben|Das Wetter beschreiben|Die Familie beschreiben|Die Berufe beschreiben|Die Zahlen lernen',
  'composer title labels R56');
eq(comp.parseLectureHomeworkOptions(['Aufgabe für die nächste Stunde: حل التمرين',
  'Homework assignment: اقرأ النص', 'Hausübung: اقرأ القصة',
  'Assignment: اكتب الكلمات', 'واجب الدرس الجاي: راجع الدرس',
  'المطلوب للحصة القادمة: احفظ الكلمات', 'تمرين منزلي: اكتب الجمل']).join('|'),
  'حل التمرين|اقرأ النص|اقرأ القصة|اكتب الكلمات|راجع الدرس|احفظ الكلمات|اكتب الجمل',
  'composer homework labels R56');
for (const [level, ar] of [['ausgezeichnete', 'ممتاز'], ['starke', 'جيد'],
  ['schwache', 'يحتاج دعم'], ['gute', 'جيد'], ['sehr gute', 'جيد جدًا'],
  ['great', 'ممتاز'], ['needs work', 'يحتاج دعم'], ['مبهر', 'ممتاز'],
  ['متفوق', 'ممتاز'], ['sicher', 'جيد'], ['motiviert', 'جيد'],
  ['konzentriert', 'جيد'], ['aufmerksam', 'جيد'], ['bemüht', 'جيد'],
  ['engagiert', 'جيد']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['خلص', 'أنهى', 'أنجز', 'كتب', 'حل', 'سلم', 'بعت', 'finished', 'submitted']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما خلصش', 'لم ينه', 'ما عملش', 'ما كتبش', 'ما حلش',
  'not finished', 'incomplete', 'missing', 'لم يسلم', 'ما سلمش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Sitzungskennwort: ', 'Zugangskennwort: ', 'Teilnahmecode: ',
  'رمز المشاركة: ', 'كود المشاركة: ', 'رمز الحضور: ', 'بيانات الاجتماع: ',
  'تفاصيل الدخول: ', 'رابط المضيف: ', 'Host-Link: ', 'Startlink: ',
  'Einladungslink: ', 'رابط الانضمام: ', 'join link: ', 'host link: ',
  'start link: ', 'كلمة سر المضيف: ', 'باسورد الاجتماع: ', 'كلمة مرور الاجتماع: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('sitzungskennwort') && pySrc.includes('رمز المشاركة'), 'py sanitize pin');
const clean = grain.sanitizeEntityForGrainPrivacy({ speakerText: 'T', speakerLines: 'T',
  recognizedText: 'T', dictationText: 'T', speakerCount: 3, wordCount: 120, keep: 1 });
eq(clean.speakerText, undefined, 'privacy speakerText stripped');
eq(clean.speakerLines, undefined, 'privacy speakerLines stripped');
eq(clean.recognizedText, undefined, 'privacy recognizedText stripped');
eq(clean.dictationText, undefined, 'privacy dictationText stripped');
eq(clean.speakerCount, 3, 'privacy speakerCount kept');
eq(clean.wordCount, 120, 'privacy wordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Zugangsschlüssel: ', 'Sicherheitsschlüssel: ', 'Geheimtoken: ',
  'Auth token: ', 'Access key: ', 'Secret token: ', 'مفتاح الأمان: ',
  'رمز الأمان: ', 'كود الوصول: ', 'رمز المصادقة: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
eq(zoom.normalizeZoomCredentialInput('Personal Access Token: abc123'), 'abc123', 'zoom PAT label');
const link: any = await import('../utils/recordingLinkUtils');
const U = (h: string, p: string) => 'https://' + h + p;
for (const [h, p] of [['www.twitch.tv', '/videos/123456'], ['rumble.com', '/vabc123.html'],
  ['fb.watch', '/abc123/'], ['1drv.ms', '/v/s!abc123'],
  ['photos.app.goo.gl', '/abc123'], ['www.instagram.com', '/reel/abc123/']] as const) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + U(h, p) + ' هنا'), U(h, p), `link ${h}`);
  eq(link.pickRecordingLinkFromMessageText(U(h, '/')), undefined, `link homepage ${h}`);
}
const ota: any = await import('../shared/otaUpdate');
for (const s of ['about 5 MB', 'around 5 MB', 'nearly 5 MB', 'almost 5 MB',
  '5 MB (ca.)', '(ca. 5 MB)', '5 MB or so', 'etwa fünf MB',
  'خمسة ميجا', 'خمس ميجا', '5 ميغابايت']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('viertel acht abends'), '19:15', 'viertel acht abends');
eq(zstd.normalize24HourTime('dreiviertel acht abends'), '19:45', 'dreiviertel acht abends');
eq(zstd.normalize24HourTime('viertel neun morgens'), '08:15', 'viertel neun morgens');
eq(zstd.normalize24HourTime('dreiviertel neun morgens'), '08:45', 'dreiviertel neun morgens');
eq(zstd.normalize24HourTime('quarter after seven in the evening'), '19:15', 'quarter after seven');
eq(zstd.normalize24HourTime('ten past seven in the evening'), '19:10', 'ten past seven');
eq(zstd.normalize24HourTime('ten to eight in the evening'), '19:50', 'ten to eight');
eq(zstd.normalize24HourTime('سبعة وتلت بالليل'), '19:20', 'Arabic وتلت');
eq(zstd.normalize24HourTime('سبعة إلا تلت بالليل'), '18:40', 'Arabic إلا تلت');
eq(zstd.normalize24HourTime('سبعة وخمسة بالليل'), '19:05', 'Arabic وخمسة');
eq(zstd.normalize24HourTime('19,30 Uhr'), '19:30', 'comma Uhr time');
eq(zstd.normalize24HourTime('halb 8 Uhr abends'), '19:30', 'halb 8 Uhr abends');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Sitzung 2', 'Session 2', 'Lesson 2', 'Lektion 2', 'Stunde 2',
  'Video 2', 'Clip 2', 'Segment 2', 'Abschnitt 2',
  'الحصة 2', 'الدرس 2', 'الجلسة 2', 'المقطع 2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('Sitzung') && pySrc.includes('المقطع'), 'py mirror suffix pin');
const storage: any = await import('../services/storageService');
for (const m of ['Speicher voll', 'Speicherplatz voll', 'disk full', 'out of space',
  'insufficient storage', 'storage limit exceeded', 'الذاكرة ممتلئة', 'المساحة خلصت']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['ممسوح', 'ممسوحة', 'entfernt', 'entfernte', 'removed']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
eq(merge.isDeletedSyncRecord({ deleted: 'wahr' }), true, 'sync deleted wahr');
eq(merge.isArchivedSyncRecord({ archived: 'wahr' }), true, 'sync archived wahr');
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
console.log(`review23Round56GrainSync20261221: ${n} checks passed`);
