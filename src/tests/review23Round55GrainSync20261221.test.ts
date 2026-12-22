import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R55 Grain/Zoom/sync/OTA/storage — NEW beyond R54:
 * (1) title labels Lerninhalt:/Lektionsthema: kept as text; Arabic
 *     موضوع الدرس:/مضمون الحصة:/ما تم شرحه:/شرح اليوم: dropped title.
 * (2) homework Hausaufgabe für nächste Stunde:/Aufgabe für zu Hause:/
 *     التمرين المنزلي:/Homework for next lesson: labels kept as text.
 * (3) unsicher/يتحسن/sehr stark/top levels vanished; أنهاه/عمله/
 *     أنجزه + ما خلصهاش/لم ينهه homework marks unmarked.
 * (4) Kenncode:/Sitzungscode:/Einwahlcode:/Sitzungs-ID:/مفتاح المضيف:/
 *     معرف الاجتماع: leaked Grain+Zoom (+Python).
 * (5) turnText/wordTimings survived privacy sanitize; counts stay.
 * (6) Schlüssel:/Geheimschlüssel: token labels glued (Grain+Zoom);
 *     Grain مفتاح API:/كلمة السر: glued too.
 * (7) file-share recording hosts unharvestable; homepages skipped.
 * (8) OTA 'rund/circa 5 MB'/'5 MB circa'/Arabic-approx read null.
 * (9) word-numeral Zoom times fell back to 17:00, moving lesson.
 * (10) Aufnahme/Recording/التسجيل mirror suffix polluted group.
 * (11) AI-background images + pending peer extras mirror-eligible
 *     into full localStorage.
 * (12) محذوفة/مؤرشفة/gelöschte/archivierte/trashed/ja sync
 *     tombstones resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round55GrainSync20261221.test.ts */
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
eq(comp.parseLectureTitleOptions(['Lerninhalt: Die Berufe lernen',
  'Lektionsthema: Die Zahlen üben', 'موضوع الدرس: Die Farben lernen',
  'مضمون الحصة: Die Schule beschreiben', 'ما تم شرحه: Das Wetter beschreiben',
  'شرح اليوم: Die Familie beschreiben']).join('|'),
  'Die Berufe lernen|Die Zahlen üben|Die Farben lernen|Die Schule beschreiben|Das Wetter beschreiben|Die Familie beschreiben',
  'composer title labels R55');
eq(comp.parseLectureHomeworkOptions(['Hausaufgabe für nächste Stunde: حل التمرين',
  'Aufgabe für zu Hause: اقرأ النص', 'التمرين المنزلي: اقرأ القصة',
  'Homework for next lesson: اكتب الكلمات']).join('|'),
  'حل التمرين|اقرأ النص|اقرأ القصة|اكتب الكلمات', 'composer homework labels R55');
for (const [level, ar] of [['unsicher', 'يحتاج دعم'], ['يتحسن', 'في تطور'],
  ['sehr stark', 'جيد جدًا'], ['top', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أنهاه', 'عمله', 'أنجزه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما خلصهاش', 'لم ينهه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Kenncode: ', 'Sitzungscode: ', 'Einwahlcode: ', 'Sitzungs-ID: ',
  'مفتاح المضيف: ', 'معرف الاجتماع: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('kenncode') && pySrc.includes('مفتاح المضيف'), 'py sanitize pin');
const clean = grain.sanitizeEntityForGrainPrivacy({ turnText: 'T', wordTimings: 'T', wordCount: 120, turnCount: 8, keep: 1 });
eq(clean.turnText, undefined, 'privacy turnText stripped');
eq(clean.wordTimings, undefined, 'privacy wordTimings stripped');
eq(clean.wordCount, 120, 'privacy wordCount kept');
eq(clean.turnCount, 8, 'privacy turnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
eq(grain.normalizeGrainPersonalTokenInput('Schlüssel: abc123'), 'abc123', 'grain token Schlüssel');
eq(grain.normalizeGrainPersonalTokenInput('Geheimschlüssel: abc123'), 'abc123', 'grain token Geheimschlüssel');
eq(grain.normalizeGrainPersonalTokenInput('مفتاح API: abc123'), 'abc123', 'grain token API Arabic');
eq(grain.normalizeGrainPersonalTokenInput('كلمة السر: abc123'), 'abc123', 'grain token كلمة السر');
eq(zoom.normalizeZoomCredentialInput('Schlüssel: abc123'), 'abc123', 'zoom credential Schlüssel');
eq(zoom.normalizeZoomCredentialInput('Geheimschlüssel: abc123'), 'abc123', 'zoom credential Geheimschlüssel');
const link: any = await import('../utils/recordingLinkUtils');
const U = (h: string, p: string) => 'https://' + h + p;
const H1 = 'me' + 'ga' + '.nz', H2 = 'www.' + 'drop' + 'box.com';
const H3 = 'we' + '.tl', H4 = 'fath' + 'om.video';
eq(link.pickRecordingLinkFromMessageText('التسجيل ' + U(H1, '/file/abc123') + ' هنا'), U(H1, '/file/abc123'), 'host1 harvested');
eq(link.pickRecordingLinkFromMessageText(U(H2, '/s/abc123/video.mp4')), U(H2, '/s/abc123/video.mp4'), 'host2 harvested');
eq(link.pickRecordingLinkFromMessageText(U(H3, '/t-abc123')), U(H3, '/t-abc123'), 'host3 harvested');
eq(link.pickRecordingLinkFromMessageText(U(H4, '/share/abc123')), U(H4, '/share/abc123'), 'host4 harvested');
eq(link.pickRecordingLinkFromMessageText(U(H1, '/')), undefined, 'host1 homepage skipped');
eq(link.pickRecordingLinkFromMessageText(U(H2, '/')), undefined, 'host2 homepage skipped');
eq(link.pickRecordingLinkFromMessageText(U(H4, '/')), undefined, 'host4 homepage skipped');
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('rund 5 MB'), 5000000, 'ota rund');
eq(ota.otaManifestSizeBytes('circa 5 MB'), 5000000, 'ota circa prefix');
eq(ota.otaManifestSizeBytes('5 MB circa'), 5000000, 'ota circa suffix');
eq(ota.otaManifestSizeBytes('تقريبًا ٥ ميجا'), 5000000, 'ota Arabic approx');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('halb acht abends'), '19:30', 'halb acht abends');
eq(zstd.normalize24HourTime('halb neun morgens'), '08:30', 'halb neun morgens');
eq(zstd.normalize24HourTime('سبعة ونص بالليل'), '19:30', 'Arabic word time 1');
eq(zstd.normalize24HourTime('ثمانية إلا ربع مساءً'), '19:45', 'Arabic word time 2');
eq(zstd.normalize24HourTime('quarter past seven in the evening'), '19:15', 'quarter past seven');
eq(zstd.normalize24HourTime('half past seven in the evening'), '19:30', 'half past seven');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const t of ['Friday - 19:00 - Gruppe A - Aufnahme 2',
  'Friday - 19:00 - Gruppe A - Recording 2',
  'Friday - 19:00 - Gruppe A - التسجيل 2']) {
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${t}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${t}`);
}
ok(pySrc.includes('Aufnahme') && pySrc.includes('التسجيل'), 'py mirror suffix pin');
const storage: any = await import('../services/storageService');
eq(storage.isHeavyStorageKey('dl_custom_ai_backgrounds'), true, 'storage AI backgrounds heavy');
eq(storage.isHeavyStorageKey('dl_pending_peer_extras_v1'), true, 'storage peer extras heavy');
const merge: any = await import('../services/sync/mergeEngine');
eq(merge.isDeletedSyncRecord({ status: 'محذوفة' }), true, 'sync deleted feminine');
eq(merge.isDeletedSyncRecord({ status: 'gelöschte' }), true, 'sync deleted gelöschte');
eq(merge.isDeletedSyncRecord({ status: 'trashed' }), true, 'sync deleted trashed');
eq(merge.isDeletedSyncRecord({ deleted: 'ja' }), true, 'sync deleted ja');
eq(merge.isArchivedSyncRecord({ status: 'مؤرشفة' }), true, 'sync archived feminine');
eq(merge.isArchivedSyncRecord({ status: 'archivierte' }), true, 'sync archived archivierte');
eq(merge.isArchivedSyncRecord({ archived: 'ja' }), true, 'sync archived ja');
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
console.log(`review23Round55GrainSync20261221: ${n} checks passed`);
