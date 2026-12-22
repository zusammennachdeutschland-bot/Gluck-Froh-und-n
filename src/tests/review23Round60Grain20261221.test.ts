import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R60 Grain/Zoom/sync/OTA/storage — NEW beyond R59:
 * (1) title labels Lehrziel:/Session topic:/Session theme:/
 *     Session subject:/Class theme:/Class focus:/Class subject:/
 *     Teaching topic:/Teaching focus:/Lesson subject:/
 *     Main subject:/Gegenstand der Stunde:/Stoff der Stunde:/
 *     Lehrinhalt: kept as text; ما شرحناه:/موضوع اللقاء:/
 *     اللي هنشرحه:/اللي درسناه النهارده:/شرح النهارده:/
 *     درس النهارده:/حصة النهارده: dropped whole title.
 * (2) homework Hausaufgabe fürs nächste Mal:/Hausaufgabe für
 *     nächste Woche:/Assignment for tomorrow:/Aufgaben für zu
 *     Hause:/تدريب منزلي:/واجب الأسبوع الجاي:/المطلوب لبكرة:/
 *     تدريب للحصة الجاية:/تمرين للحصة الجاية: labels kept.
 * (3) brillant/eifrig/wissbegierig/engaged/curious/hardworking/
 *     behind/lernfreudig/selbstsicher/zurückhaltend/schüchtern/
 *     excellent work/تحتاج دعم/تحتاج متابعة/يحتاج دعم levels vanished.
 * (4) أنجزتها/عملتها/خلصتها/كتبتها/حليتها/سلمتها/أنهيتها/
 *     كملتها/all done/تم إنجازه homework marks unmarked;
 *     ما عملتهاش/لم أكتب/ما حليتش/ما خلصتهاش/didn't finish/
 *     نسيتها/لسه مخلصتش/ما أنجزتش/ما كتبتهاش/ما حليتهاش unmarked.
 * (5) Conference ID:/Conference code:/Conference link:/
 *     Join code:/Zugangslink:/Hostschlüssel:/Host-Schlüssel:/
 *     رابط الزوم:/رابط اللقاء:/رابط الويبينار:/كلمة سر اللقاء:/
 *     باسورد اللقاء: leaked Grain+Zoom (+Python).
 * (6) meetingText/callText/lessonText survived sync/backup
 *     privacy sanitize, while transcriptWordCount,
 *     transcriptionLanguage/Duration, captionAvailable,
 *     subtitleAvailable metadata was stripped.
 * (7) Authorization token:/Access token is:/Dein/Ihr/Mein
 *     API-Schlüssel:/Der Schlüssel lautet:/توكن الوصول:/
 *     الرمز السري: labels glued.
 * (8) archive.org details/bandcamp track/mixcloud/audiomack
 *     song/podbean share/buzzsprout/transistor share/castbox
 *     episode/deezer episode/tidal track/streamyard watch
 *     recording links unharvestable; homepages skipped.
 *     Drive stays material-only.
 * (9) OTA 'Downloadgröße:/Paketgröße:/Updategröße:/
 *     Installergröße:/Bundlegröße:/Archivgröße:/APK-Größe:/
 *     Größe des Downloads:/Download:/package size/update size/
 *     apk size/file size/size of/insgesamt/total 5 MB' and
 *     '5 MB download/update/package/installer/bundle/archive/
 *     zip/apk/file/in size/total/insgesamt/Downloadgröße'
 *     read null.
 * (10) Zoom bare word-hour + period ('واحدة/اتناشر الضهر',
 *     'واحدة..خمسة العصر', 'ستة/سبعة المغرب', 'تمانية..اتناشر
 *     بالليل' wrapping past midnight, 'واحدة/خمسة الفجر',
 *     'ستة..حداشر الصبح', 'eins/zwölf Uhr mittags',
 *     'ein/zwei Uhr nachmittags', 'one pm',
 *     'two in the afternoon', 'six in the evening',
 *     'nine/ten at night', noon/midnight/Mittag/Mitternacht)
 *     fell back to 17:00.
 * (11) mirror ';|,'/'،' separators, quoted «Part 2»/"Part 2"/
 *     'Part 2', '2 von 4'/'2 of 4', 'الجزء 2 من 4', trailing
 *     'Part 2;'/'Part 2,' suffix polluted group core+runner+
 *     Python. '(Part 2)' stays terminal.
 * (12) storage quota 'memory full'/'not enough memory'/
 *     'zu wenig Speicher'/'space is full'/
 *     'Speicherkapazität erschöpft'/مفيش مكان/التخزين امتلأ/
 *     'device storage full'/'no memory left'/'memory is full'
 *     unrecognised (no eviction).
 * (13) tombstone erased/wiped/discarded/verworfen/اتحذف/اتشال/
 *     تم إزالته/في المهملات/مهملات/in-the-trash/to-delete and
 *     archive-box/in-the-archive-box status sync tombstones
 *     resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round60Grain20261221.test.ts */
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
for (const l of ['Lehrziel', 'Session topic', 'Session theme',
  'Session subject', 'Class theme', 'Class focus', 'Class subject',
  'Teaching topic', 'Teaching focus', 'Lesson subject',
  'Main subject', 'Gegenstand der Stunde', 'Stoff der Stunde',
  'Lehrinhalt', 'ما شرحناه', 'موضوع اللقاء', 'اللي هنشرحه',
  'اللي درسناه النهارده', 'شرح النهارده', 'درس النهارده',
  'حصة النهارده']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Hausaufgabe fürs nächste Mal: اقرأ النص',
  'Hausaufgabe für nächste Woche: اكتب الكلمات',
  'Assignment for tomorrow: احفظ الكلمات',
  'Aufgaben für zu Hause: حل التمرين', 'تدريب منزلي: اكتب الجمل',
  'واجب الأسبوع الجاي: راجع الدرس', 'المطلوب لبكرة: ذاكر الكلمات',
  'تدريب للحصة الجاية: اقرأ القصة']).join('|'),
  'اقرأ النص|اكتب الكلمات|احفظ الكلمات|حل التمرين|اكتب الجمل|راجع الدرس|ذاكر الكلمات|اقرأ القصة',
  'composer homework labels R60');
eq(comp.parseLectureHomeworkOptions(['تمرين للحصة الجاية: حل الأسئلة']).join('|'),
  'حل الأسئلة', 'composer homework label R60b');
for (const [level, ar] of [['brillant', 'ممتاز'], ['eifrig', 'جيد'],
  ['wissbegierig', 'جيد'], ['engaged', 'جيد'], ['curious', 'جيد'],
  ['hardworking', 'جيد'], ['behind', 'يحتاج دعم'],
  ['lernfreudig', 'جيد'], ['selbstsicher', 'جيد'],
  ['zurückhaltend', 'في تطور'], ['schüchtern', 'في تطور'],
  ['excellent work', 'ممتاز'], ['تحتاج دعم', 'يحتاج دعم'],
  ['تحتاج متابعة', 'يحتاج دعم'], ['يحتاج دعم', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أنجزتها', 'عملتها', 'خلصتها', 'كتبتها', 'حليتها',
  'سلمتها', 'أنهيتها', 'كملتها', 'all done', 'تم إنجازه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما عملتهاش', 'لم أكتب', 'ما حليتش', 'ما خلصتهاش',
  "didn't finish", 'نسيتها', 'لسه مخلصتش', 'ما أنجزتش',
  'ما كتبتهاش', 'ما حليتهاش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Conference ID: ', 'Conference code: ',
  'Conference link: ', 'Join code: ', 'Zugangslink: ',
  'Hostschlüssel: ', 'Host-Schlüssel: ', 'رابط الزوم: ',
  'رابط اللقاء: ', 'رابط الويبينار: ', 'كلمة سر اللقاء: ',
  'باسورد اللقاء: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('conference[\\s-]?id') && pySrc.includes('zugangslink')
  && pySrc.includes('رابط الزوم'), 'py sanitize pin R60');
const clean = grain.sanitizeEntityForGrainPrivacy({ meetingText: 'T',
  callText: 'T', lessonText: 'T', transcriptWordCount: 42,
  transcriptionLanguage: 'de', transcriptionDuration: 60,
  captionAvailable: true, subtitleAvailable: true, keep: 1 });
for (const k of ['meetingText', 'callText', 'lessonText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptWordCount, 42, 'privacy transcriptWordCount kept');
eq(clean.transcriptionLanguage, 'de', 'privacy transcriptionLanguage kept');
eq(clean.transcriptionDuration, 60, 'privacy transcriptionDuration kept');
eq(clean.captionAvailable, true, 'privacy captionAvailable kept');
eq(clean.subtitleAvailable, true, 'privacy subtitleAvailable kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Authorization token: ', 'Access token is: ',
  'Dein API-Schlüssel: ', 'Ihr API-Schlüssel: ',
  'Mein API-Schlüssel: ', 'Der Schlüssel lautet: ',
  'توكن الوصول: ', 'الرمز السري: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://archive.org/details/item123',
  'https://user.bandcamp.com/track/song',
  'https://www.mixcloud.com/user/show/',
  'https://audiomack.com/user/song/name',
  'https://www.podbean.com/media/share/pb-abc',
  'https://www.buzzsprout.com/123/456-episode',
  'https://share.transistor.fm/s/abc',
  'https://castbox.fm/episode/id123',
  'https://www.deezer.com/en/episode/123',
  'https://tidal.com/browse/track/123',
  'https://streamyard.com/watch/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://archive.org/', 'https://bandcamp.com/',
  'https://www.mixcloud.com/', 'https://audiomack.com/',
  'https://www.podbean.com/', 'https://www.buzzsprout.com/',
  'https://transistor.fm/', 'https://castbox.fm/',
  'https://www.deezer.com/', 'https://tidal.com/',
  'https://streamyard.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Downloadgröße: 5 MB', 'Paketgröße: 5 MB',
  'Updategröße: 5 MB', 'Installergröße: 5 MB', 'Bundlegröße: 5 MB',
  'Archivgröße: 5 MB', 'APK-Größe: 5 MB',
  'Größe des Downloads: 5 MB', 'Download: 5 MB', 'package size 5 MB',
  'update size 5 MB', 'apk size 5 MB', 'file size 5 MB',
  'size of 5 MB', 'insgesamt 5 MB', 'total 5 MB', '5 MB download',
  '5 MB update', '5 MB package', '5 MB installer', '5 MB bundle',
  '5 MB archive', '5 MB zip', '5 MB apk', '5 MB file',
  '5 MB in size', '5 MB total', '5 MB insgesamt',
  '5 MB Downloadgröße']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('واحدة الضهر'), '13:00', 'واحدة الضهر');
eq(zstd.normalize24HourTime('اتناشر الضهر'), '12:00', 'اتناشر الضهر');
eq(zstd.normalize24HourTime('واحدة العصر'), '13:00', 'واحدة العصر');
eq(zstd.normalize24HourTime('اتنين العصر'), '14:00', 'اتنين العصر');
eq(zstd.normalize24HourTime('تلاتة العصر'), '15:00', 'تلاتة العصر');
eq(zstd.normalize24HourTime('أربعة العصر'), '16:00', 'أربعة العصر');
eq(zstd.normalize24HourTime('خمسة العصر'), '17:00', 'خمسة العصر');
eq(zstd.normalize24HourTime('ستة المغرب'), '18:00', 'ستة المغرب');
eq(zstd.normalize24HourTime('سبعة المغرب'), '19:00', 'سبعة المغرب');
eq(zstd.normalize24HourTime('تمانية بالليل'), '20:00', 'تمانية بالليل');
eq(zstd.normalize24HourTime('تسعة بالليل'), '21:00', 'تسعة بالليل');
eq(zstd.normalize24HourTime('عشرة بالليل'), '22:00', 'عشرة بالليل');
eq(zstd.normalize24HourTime('حداشر بالليل'), '23:00', 'حداشر بالليل');
eq(zstd.normalize24HourTime('اتناشر بالليل'), '00:00', 'اتناشر بالليل');
eq(zstd.normalize24HourTime('واحدة بالليل'), '01:00', 'واحدة بالليل');
eq(zstd.normalize24HourTime('واحدة الفجر'), '01:00', 'واحدة الفجر');
eq(zstd.normalize24HourTime('خمسة الفجر'), '05:00', 'خمسة الفجر');
eq(zstd.normalize24HourTime('ستة الصبح'), '06:00', 'ستة الصبح');
eq(zstd.normalize24HourTime('سبعة الصبح'), '07:00', 'سبعة الصبح');
eq(zstd.normalize24HourTime('تمانية الصبح'), '08:00', 'تمانية الصبح');
eq(zstd.normalize24HourTime('تسعة الصبح'), '09:00', 'تسعة الصبح');
eq(zstd.normalize24HourTime('عشرة الصبح'), '10:00', 'عشرة الصبح');
eq(zstd.normalize24HourTime('حداشر الصبح'), '11:00', 'حداشر الصبح');
eq(zstd.normalize24HourTime('eins Uhr mittags'), '13:00', 'eins Uhr mittags');
eq(zstd.normalize24HourTime('zwölf Uhr mittags'), '12:00', 'zwölf Uhr mittags');
eq(zstd.normalize24HourTime('ein Uhr nachmittags'), '13:00', 'ein Uhr nachmittags');
eq(zstd.normalize24HourTime('zwei Uhr nachmittags'), '14:00', 'zwei Uhr nachmittags');
eq(zstd.normalize24HourTime('one pm'), '13:00', 'one pm');
eq(zstd.normalize24HourTime('two in the afternoon'), '14:00', 'two afternoon');
eq(zstd.normalize24HourTime('six in the evening'), '18:00', 'six evening');
eq(zstd.normalize24HourTime('nine at night'), '21:00', 'nine at night');
eq(zstd.normalize24HourTime('ten at night'), '22:00', 'ten at night');
eq(zstd.normalize24HourTime('noon'), '12:00', 'noon');
eq(zstd.normalize24HourTime('midnight'), '00:00', 'midnight');
eq(zstd.normalize24HourTime('Mittag'), '12:00', 'Mittag');
eq(zstd.normalize24HourTime('Mitternacht'), '00:00', 'Mitternacht');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['; Part 2', ', Part 2', '; Teil 2', ', Teil 2',
  '; جزء 2', '، جزء 2', '«Part 2»', '"Part 2"', "'Part 2'",
  '2 von 4', '2 of 4', 'الجزء 2 من 4', 'Part 2;', 'Part 2,']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('\\x22') && pySrc.includes('من'), 'py mirror suffix pin R60');
const storage: any = await import('../services/storageService');
for (const m of ['memory full', 'not enough memory',
  'zu wenig Speicher', 'space is full',
  'Speicherkapazität erschöpft', 'مفيش مكان', 'التخزين امتلأ',
  'device storage full', 'no memory left', 'memory is full']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['erased', 'wiped', 'discarded', 'verworfen',
  'اتحذف', 'اتشال', 'تم إزالته', 'في المهملات', 'مهملات',
  'in-the-trash', 'to-delete']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archive-box', 'in-the-archive-box']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round60Grain20261221: ${n} checks passed`);
