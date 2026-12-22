import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R61 Grain/Zoom/sync/OTA/storage — NEW beyond R60:
 * (1) title labels Session/Lesson/Class goal, Learning
 *     objective/goal kept as text; اللي اتعلمناه:/اللي أخدناه
 *     النهارده: dropped whole title.
 * (2) homework Next lesson homework:/Homework due tomorrow:/
 *     تدريب للبيت:/واجب لبكرة: labels kept.
 * (3) ängstlich/shy/independent/متميز/خجول/يحتاج تحسين/متحمس/
 *     هادئ levels vanished.
 * (4) عملت/خلصت/أنجزت/كتبت الواجب homework marks unmarked;
 *     ما عملتش الواجب/نسيت الواجب/لسه ما عملتش unmarked.
 * (5) Zoom link:/Join URL:/Teilnehmercode:/كلمة مرور الزوم:
 *     leaked Grain+Zoom (+Python).
 * (6) rawText/fullText/verbatimText survived sync/backup
 *     privacy sanitize, while captionWordCount/
 *     subtitleWordCount metadata was stripped.
 * (7) API key is:/كلمة السر هي:/مفتاحك: labels glued.
 * (8) player.fm series/rss.com podcasts/captivate episode/
 *     simplecast episodes/acast episodes/iheart podcast/
 *     overcast +/pca.st/tunein podcasts recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Download-Größe:/Dateigröße:/Gesamtgröße:/
 *     حجم التحميل:/حجم الملف:/الحجم الكلي:/حجم التحديث:/
 *     حجم الحزمة:/Download size:/5 MB download size/
 *     5 MB Dateigröße/5 ميجا حجم' read null.
 * (10) Zoom 'seven fifteen pm', 'سبع ونص بالليل',
 *     'الساعة سبعة بالليل', 'um sieben Uhr abends',
 *     "seven o'clock pm", 'seven evening' fell back to 17:00.
 * (11) mirror 'Part 2.'/'Part 2!'/'Part 2?'/'Part 2…'/
 *     'Part 2)'/'(Part 2'/'Part 2]'/'Part2' suffix polluted
 *     group core+runner+Python. '(Part 2)' stays terminal.
 * (12) storage quota 'space exhausted'/'capacity exceeded'/
 *     'storage limit reached'/'Speicherlimit erreicht'/
 *     تجاوزت المساحة/الحد الأقصى للتخزين/'memory exhausted'/
 *     لا مساحة متبقية/'Speicher erschöpft'/'storage exhausted'/
 *     'memory limit reached' unrecognised (no eviction).
 * (13) tombstone removed-from-list/deleted-record/in-deleted/
 *     في سلة المهملات and archived-record/archive-pending/
 *     moved-to-archive status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round61Grain20261221.test.ts */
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
for (const l of ['Session goal', 'Lesson goal', 'Class goal',
  'Learning objective', 'Learning goal', 'اللي اتعلمناه',
  'اللي أخدناه النهارده']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Next lesson homework: اقرأ النص',
  'Homework due tomorrow: اكتب الكلمات', 'تدريب للبيت: حل التمرين',
  'واجب لبكرة: راجع الدرس']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس',
  'composer homework labels R61');
for (const [level, ar] of [['ängstlich', 'في تطور'], ['shy', 'في تطور'],
  ['independent', 'جيد'], ['متميز', 'ممتاز'], ['خجول', 'في تطور'],
  ['يحتاج تحسين', 'يحتاج دعم'], ['متحمس', 'جيد'],
  ['هادئ', 'في تطور']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['عملت الواجب', 'خلصت الواجب', 'أنجزت الواجب',
  'كتبت الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما عملتش الواجب', 'نسيت الواجب', 'لسه ما عملتش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Zoom link: ', 'Join URL: ', 'Teilnehmercode: ',
  'كلمة مرور الزوم: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('zoom[\\s-]?link') && pySrc.includes('teilnehmercode')
  && pySrc.includes('كلمة مرور الزوم'), 'py sanitize pin R61');
const clean = grain.sanitizeEntityForGrainPrivacy({ rawText: 'T',
  fullText: 'T', verbatimText: 'T', captionWordCount: 5,
  subtitleWordCount: 6, keep: 1 });
for (const k of ['rawText', 'fullText', 'verbatimText']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.captionWordCount, 5, 'privacy captionWordCount kept');
eq(clean.subtitleWordCount, 6, 'privacy subtitleWordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['API key is: ', 'كلمة السر هي: ', 'مفتاحك: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://player.fm/series/123',
  'https://rss.com/podcasts/show/123/',
  'https://shows.captivate.fm/episode/abc',
  'https://show.simplecast.com/episodes/abc',
  'https://shows.acast.com/show/episodes/abc',
  'https://www.iheart.com/podcast/123-episode-456/',
  'https://overcast.fm/+abc123', 'https://pca.st/episode/abc',
  'https://tunein.com/podcasts/123/']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://player.fm/', 'https://rss.com/',
  'https://www.captivate.fm/', 'https://simplecast.com/',
  'https://acast.com/', 'https://www.iheart.com/',
  'https://overcast.fm/', 'https://pca.st/', 'https://tunein.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Download-Größe: 5 MB', 'Dateigröße: 5 MB',
  'Gesamtgröße: 5 MB', 'حجم التحميل: 5 MB', 'حجم الملف: 5 MB',
  'الحجم الكلي: 5 MB', 'حجم التحديث: 5 MB', 'حجم الحزمة: 5 MB',
  'Download size: 5 MB', '5 MB download size', '5 MB Dateigröße',
  '5 ميجا حجم']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('seven fifteen pm'), '19:15', 'seven fifteen pm');
eq(zstd.normalize24HourTime('سبع ونص بالليل'), '19:30', 'سبع ونص بالليل');
eq(zstd.normalize24HourTime('الساعة سبعة بالليل'), '19:00', 'الساعة سبعة بالليل');
eq(zstd.normalize24HourTime('um sieben Uhr abends'), '19:00', 'um sieben Uhr abends');
eq(zstd.normalize24HourTime("seven o'clock pm"), '19:00', "seven o'clock pm");
eq(zstd.normalize24HourTime('seven evening'), '19:00', 'seven evening');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part 2.', 'Part 2!', 'Part 2?', 'Part 2…',
  'Part 2)', '(Part 2', 'Part 2]', 'Part2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('Part)\\s*\\d+\\s*[\\)\\]]'), 'py mirror suffix pin R61');
const storage: any = await import('../services/storageService');
for (const m of ['space exhausted', 'capacity exceeded',
  'storage limit reached', 'Speicherlimit erreicht',
  'تجاوزت المساحة', 'الحد الأقصى للتخزين', 'memory exhausted',
  'لا مساحة متبقية', 'Speicher erschöpft', 'storage exhausted',
  'memory limit reached']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['removed-from-list', 'deleted-record', 'in-deleted',
  'في سلة المهملات']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archived-record', 'archive-pending',
  'moved-to-archive']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round61Grain20261221: ${n} checks passed`);
