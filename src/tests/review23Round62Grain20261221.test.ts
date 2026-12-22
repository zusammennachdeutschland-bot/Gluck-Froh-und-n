import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R62 Grain/Zoom/sync/OTA/storage — NEW beyond R61:
 * (1) title labels Topic of the day/Heutiges Thema/Thema des
 *     Tages/Ziel der Stunde kept as text; موضوعنا النهارده:/
 *     اللي شرحناه النهارده: dropped whole title.
 * (2) homework Assignment due tomorrow:/Homework for the next
 *     class:/Übung für die nächste Stunde:/تدريب لبكرة:/
 *     مهمة للبيت:/واجب للدرس القادم: labels kept.
 * (3) كسول/lazy/distracted/مشتت/منتبه/langsam/بطيء/schnell/
 *     ruhig/strong/قوي/needs practice levels vanished.
 * (4) ذاكرت الدرس/راجعت الدرس/كملت الواجب/أنهيت الواجب marks
 *     unmarked; ما حليتش الواجب/ما ذاكرتش/نسيت أعمل الواجب/
 *     ما كملتش الواجب/لسه ما خلصتش unmarked.
 * (5) Teilnehmerpasswort:/Gastpasswort:/Passwort des Meetings:/
 *     كلمة مرور اللقاء:/رابط المشاركة:/كود الزوم:/رمز زوم:/
 *     باسورد زوم:/كلمة مرور الجلسة:/رابط الحصة:/كود الحصة:
 *     leaked Grain+Zoom (+Python).
 * (6) wordByWord/wordByWordText/verbatimWords/verbatimLines/
 *     verbatimContent survived sync/backup privacy sanitize,
 *     while transcriptLength/captionLength metadata was stripped.
 * (7) رمزك:/سرك:/كلمة المرور هي:/Passwort ist:/Kennwort ist:/
 *     Geheimnis:/Kennwort: (Grain) labels glued.
 * (8) spreaker episode/anchor.fm episodes/podcasters.spotify
 *     episodes/podomatic episodes/blogtalkradio/redcircle
 *     episodes/riverside studio/descript view/tella video/
 *     screenpal watch/screencast t/komododecks recordings
 *     recording links unharvestable; homepages skipped.
 *     Drive material-only.
 * (9) OTA 'Package size:/Bundle size:/Archive size:/
 *     Compressed size:/Bundle-Größe:/حجم الباقة:/حجم الأرشيف:/
 *     5 MB bundle size/5 MB file size/5 MB Paketgröße' null
 *     (package/file size colon never stripped).
 * (10) Zoom 'seven forty-five pm', 'eight forty-five pm',
 *     'سبعة وخمسة وأربعين بالليل', 'sieben Uhr fünfundvierzig
 *     abends', 'سبعة وخمسين بالليل', 'الحادية عشرة مساء'
 *     fell back to 17:00.
 * (11) mirror 'Part 2:'/'Part-2'/'Part_2' suffix polluted
 *     group core+runner+Python. '(Part 2)' stays terminal.
 * (12) storage quota 'no room left'/'space full'/
 *     'Speicherplatz erschöpft'/القرص ممتلئ/'storage capacity
 *     full'/'capacity full'/لا يوجد مكان/المساحة انتهت
 *     unrecognised (no eviction).
 * (13) tombstone deletion-pending/pending-delete/محذوف مؤقتا/
 *     gelöscht-markiert/removed-record/record-removed and
 *     archived-pending/in-the-archives/archive-record/
 *     record-archived/مؤرشف مؤقتا/archiviert-markiert/
 *     moved-to-archives status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round62Grain20261221.test.ts */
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
for (const l of ['Topic of the day', 'Heutiges Thema', 'Thema des Tages',
  'Ziel der Stunde', 'موضوعنا النهارده', 'اللي شرحناه النهارده',
  'شرحنا النهارده']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Assignment due tomorrow: اقرأ النص',
  'Homework for the next class: اكتب الكلمات',
  'Übung für die nächste Stunde: حل التمرين',
  'تدريب لبكرة: راجع الدرس', 'مهمة للبيت: اكتب الجمل',
  'واجب للدرس القادم: احفظ الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|حل التمرين|راجع الدرس|اكتب الجمل|احفظ الكلمات',
  'composer homework labels R62');
for (const [level, ar] of [['كسول', 'يحتاج دعم'], ['lazy', 'يحتاج دعم'],
  ['distracted', 'يحتاج دعم'], ['مشتت', 'يحتاج دعم'],
  ['منتبه', 'جيد'], ['langsam', 'في تطور'], ['بطيء', 'في تطور'],
  ['schnell', 'جيد'], ['ruhig', 'في تطور'], ['strong', 'جيد'],
  ['قوي', 'جيد'], ['needs practice', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['ذاكرت الدرس', 'راجعت الدرس', 'كملت الواجب', 'أنهيت الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما حليتش الواجب', 'ما ذاكرتش', 'نسيت أعمل الواجب',
  'ما كملتش الواجب', 'لسه ما خلصتش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Teilnehmerpasswort: ', 'Gastpasswort: ',
  'Passwort des Meetings: ', 'كلمة مرور اللقاء: ', 'رابط المشاركة: ',
  'كود الزوم: ', 'رمز زوم: ', 'باسورد زوم: ', 'كلمة مرور الجلسة: ',
  'رابط الحصة: ', 'كود الحصة: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('teilnehmerpasswort') && pySrc.includes('gastpasswort')
  && pySrc.includes('كلمة مرور اللقاء') && pySrc.includes('كود الزوم'),
  'py sanitize pin R62');
const clean = grain.sanitizeEntityForGrainPrivacy({ wordByWord: 'T',
  wordByWordText: 'T', verbatimWords: 'T', verbatimLines: 'T',
  verbatimContent: 'T', transcriptLength: 9, captionLength: 8,
  subtitleLength: 7, keep: 1 });
for (const k of ['wordByWord', 'wordByWordText', 'verbatimWords',
  'verbatimLines', 'verbatimContent']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptLength, 9, 'privacy transcriptLength kept');
eq(clean.captionLength, 8, 'privacy captionLength kept');
eq(clean.subtitleLength, 7, 'privacy subtitleLength kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['رمزك: ', 'سرك: ', 'كلمة المرور هي: ',
  'Passwort ist: ', 'Kennwort ist: ', 'Geheimnis: ', 'Kennwort: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://www.spreaker.com/episode/123',
  'https://anchor.fm/show/episodes/abc',
  'https://podcasters.spotify.com/pod/show/x/episodes/y',
  'https://www.podomatic.com/podcasts/x/episodes/123',
  'https://www.blogtalkradio.com/show/123',
  'https://redcircle.com/shows/abc/episodes/123',
  'https://riverside.fm/studio/abc', 'https://descript.com/view/abc',
  'https://www.tella.tv/video/abc', 'https://screenpal.com/watch/abc',
  'https://www.screencast.com/t/abc',
  'https://www.komododecks.com/recordings/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://www.spreaker.com/', 'https://anchor.fm/',
  'https://podcasters.spotify.com/', 'https://www.podomatic.com/',
  'https://www.blogtalkradio.com/', 'https://redcircle.com/',
  'https://riverside.fm/', 'https://descript.com/',
  'https://www.tella.tv/', 'https://screenpal.com/',
  'https://www.screencast.com/', 'https://www.komododecks.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Package size: 5 MB', 'Bundle size: 5 MB',
  'Archive size: 5 MB', 'Compressed size: 5 MB', 'File size: 5 MB',
  'Bundle-Größe: 5 MB', 'حجم الباقة: 5 MB', 'حجم الأرشيف: 5 MB',
  '5 MB bundle size', '5 MB file size', '5 MB Paketgröße']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('seven forty-five pm'), '19:45', 'seven forty-five pm');
eq(zstd.normalize24HourTime('eight forty-five pm'), '20:45', 'eight forty-five pm');
eq(zstd.normalize24HourTime('سبعة وخمسة وأربعين بالليل'), '19:45', 'سبعة وخمسة وأربعين بالليل');
eq(zstd.normalize24HourTime('sieben Uhr fünfundvierzig abends'), '19:45', 'sieben Uhr fünfundvierzig abends');
eq(zstd.normalize24HourTime('سبعة وخمسين بالليل'), '19:50', 'سبعة وخمسين بالليل');
eq(zstd.normalize24HourTime('الحادية عشرة مساء'), '23:00', 'الحادية عشرة مساء');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part 2:', 'Part-2', 'Part_2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('Module)\\s*(?:[-_~|/+:@%&;?<>')
  && pySrc.includes('[;,.!?…:]*$'), 'py mirror suffix pin R62');
const storage: any = await import('../services/storageService');
for (const m of ['no room left', 'space full', 'Speicherplatz erschöpft',
  'القرص ممتلئ', 'storage capacity full', 'capacity full',
  'لا يوجد مكان', 'المساحة انتهت']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['deletion-pending', 'pending-delete', 'محذوف مؤقتا',
  'gelöscht-markiert', 'removed-record', 'record-removed']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archived-pending', 'in-the-archives', 'archive-record',
  'record-archived', 'مؤرشف مؤقتا', 'archiviert-markiert',
  'moved-to-archives']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round62Grain20261221: ${n} checks passed`);
