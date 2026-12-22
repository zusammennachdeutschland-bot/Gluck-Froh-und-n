import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R72 Grain/Zoom/sync/OTA/storage — NEW beyond R71:
 * (1) title Class material today/Lesson material covered/Taught in
 *     class today/Heutiger Klassenstoff/Stoff der heutigen Klasse
 *     kept as text; شرحنا إيه في الدرس:/أخدنا إيه في الحصة:/
 *     اللي درسناه في الدرس:/محتوى حصة اليوم:/عنوان الحصة
 *     النهاردة: dropped whole title.
 * (2) homework Homework exercise for home:/Übungsaufgaben für
 *     zuhause:/Tasks assigned for home:/Übung für daheim:/Work for
 *     home:/Aufgaben für zuhause: labels kept.
 * (3) مجتهد أوي/نشيطة أوي/مبهرة أوي/incredibly excellent/
 *     awfully weak levels vanished.
 * (4) حفظت واجبها/قرأت واجبها/جهزت واجبها/بعتت واجبها/
 *     أنجزت واجبها/الواجب اتكتب كله marks unmarked; ما حفظتش
 *     الواجب/لسه ما راجعتش واجبها/ما قرأتش الواجب/لسه واجبها ما
 *     اتكتبش/ما جهزتش واجبها/لسه ما بعتتش واجبها unmarked.
 * (5) Kennwort für die Schulstunde:/Passwort für die
 *     Schulstunde:/Kennwort für den Klassenraum:/Passwort für den
 *     Klassenraum:/كلمة سر الصف:/رمز دخول الصف:/كود دخول الصف:/
 *     كلمة مرور الصف: leaked Grain+Zoom (+Python).
 * (6) classSegment/courseSegment/webinarSegment/groupSegment/
 *     pupilTurn/learnerTurn/tutorTurn/instructorTurn/
 *     presenterTurn/attendeeSegment/moderatorSegment survived
 *     sync/backup privacy sanitize, while classSegmentCount/
 *     courseSegmentCount/webinarSegmentCount/pupilTurnCount
 *     metadata must stay kept.
 * (7) Klassenraumpasswort:/Schulstundenpasswort:/كلمة مرور الصف:/
 *     رمز دخول الصف:/Passwort für den Klassenraum:/كود دخول
 *     الصف: (Grain+Zoom) labels glued.
 * (8) speechify share/play.ht share/wellsaidlabs share/resemble
 *     share/typecast share/voicemaker share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the newest app release:/Newest app package
 *     size:/حجم أحدث نسخة من التطبيق:/حجم إصدار البرنامج
 *     الأحدث:/Größe der neuesten App:/Paketgröße der neuesten
 *     App:/Größe des neuesten App-Pakets:/Latest app release
 *     size:' null.
 * (10) Zoom الثامنة إلا واحد وتلاتين/إلا اتنين وتلاتين مساء (and
 *     إلا ثلاثة وتلاتين, morning أربعة وتلاتين, وستة وتلاتين,
 *     إلا تسعة وتلاتين) fell back to 17:00.
 * (11) mirror 'Part◆2'/'Part◇2'/'Part■2'/'Part□2'/'Part▲2'/
 *     'Part△2'/'Part★2'/'Part☆2'/'Part➤2'/'Part→2'/'Part►2'/
 *     'Teil◆2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota 'drive capacity exhausted'/'memory space
 *     exhausted'/'Festplattenkapazität ist erschöpft'/القرص
 *     مليان/التخزين خلصان/'no drive capacity'/'drive space
 *     exhausted'/'Festplattenplatzkapazität erschöpft'
 *     unrecognised (no eviction).
 * (13) tombstone delete-intended/removal-intended/حذف مقصود/
 *     مقصودة للحذف/löschung-beabsichtigt/حذف مزمع and
 *     archiving-intended/archive-intended/أرشفة مقصودة لها/
 *     مقصودة للأرشفة/archivierung-beabsichtigt/أرشفة مزمعة
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round72Grain20261221.test.ts */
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
for (const l of ['Class material today', 'Lesson material covered',
  'Taught in class today', 'Heutiger Klassenstoff',
  'Stoff der heutigen Klasse', 'شرحنا إيه في الدرس',
  'أخدنا إيه في الحصة', 'اللي درسناه في الدرس', 'محتوى حصة اليوم',
  'عنوان الحصة النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework exercise for home: اكتب الكلمات',
  'Übungsaufgaben für zuhause: راجع الدرس', 'Tasks assigned for home: حل التمرين',
  'Übung für daheim: ذاكر الدرس', 'Work for home: احفظ الكلمات',
  'Aufgaben für zuhause: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R72');
for (const [level, ar] of [['مجتهد أوي', 'جيد'],
  ['نشيطة أوي', 'جيد'], ['مبهرة أوي', 'ممتاز'],
  ['incredibly excellent', 'ممتاز'], ['awfully weak', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['حفظت واجبها', 'قرأت واجبها', 'جهزت واجبها',
  'بعتت واجبها', 'أنجزت واجبها', 'الواجب اتكتب كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما حفظتش الواجب', 'لسه ما راجعتش واجبها',
  'ما قرأتش الواجب', 'لسه واجبها ما اتكتبش', 'ما جهزتش واجبها',
  'لسه ما بعتتش واجبها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für die Schulstunde', 'Passwort für die Schulstunde',
  'Kennwort für den Klassenraum', 'Passwort für den Klassenraum',
  'كلمة سر الصف', 'رمز دخول الصف', 'كود دخول الصف',
  'كلمة مرور الصف']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر الصف') && pySrc.includes('kennwort für die schulstunde'),
  'py sanitize pin R72');
const clean = grain.sanitizeEntityForGrainPrivacy({ classSegment: 'T',
  courseSegment: 'T', webinarSegment: 'T', groupSegment: 'T',
  pupilTurn: 'T', learnerTurn: 'T', tutorTurn: 'T',
  instructorTurn: 'T', presenterTurn: 'T', attendeeSegment: 'T',
  moderatorSegment: 'T', classSegmentCount: 4, courseSegmentCount: 5,
  webinarSegmentCount: 6, pupilTurnCount: 7, keep: 1 });
for (const k of ['classSegment', 'courseSegment', 'webinarSegment',
  'groupSegment', 'pupilTurn', 'learnerTurn', 'tutorTurn',
  'instructorTurn', 'presenterTurn', 'attendeeSegment',
  'moderatorSegment']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.classSegmentCount, 4, 'privacy classSegmentCount kept');
eq(clean.courseSegmentCount, 5, 'privacy courseSegmentCount kept');
eq(clean.webinarSegmentCount, 6, 'privacy webinarSegmentCount kept');
eq(clean.pupilTurnCount, 7, 'privacy pupilTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Klassenraumpasswort: ', 'Schulstundenpasswort: ',
  'كلمة مرور الصف: ', 'رمز دخول الصف: ',
  'Passwort für den Klassenraum: ', 'كود دخول الصف: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://speechify.com/share/abc',
  'https://play.ht/share/abc',
  'https://wellsaidlabs.com/share/abc',
  'https://www.resemble.ai/share/abc', 'https://typecast.ai/share/abc',
  'https://voicemaker.in/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://speechify.com/', 'https://play.ht/',
  'https://wellsaidlabs.com/', 'https://www.resemble.ai/',
  'https://typecast.ai/', 'https://voicemaker.in/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the newest app release: 5 MB',
  'Newest app package size: 5 MB', 'حجم أحدث نسخة من التطبيق: 5 MB',
  'حجم إصدار البرنامج الأحدث: 5 MB',
  'Größe der neuesten App: 5 MB',
  'Paketgröße der neuesten App: 5 MB',
  'Größe des neuesten App-Pakets: 5 MB',
  'Latest app release size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وتلاتين مساء'), '19:29', 'الثامنة إلا واحد وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وتلاتين مساء'), '19:28', 'الثامنة إلا اتنين وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة الا ثلاثة وتلاتين مساء'), '19:27', 'الثامنة الا ثلاثة وتلاتين مساء');
eq(zstd.normalize24HourTime('السابعة إلا أربعة وتلاتين صباحا'), '06:26', 'السابعة إلا أربعة وتلاتين صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة وتلاتين مساء'), '20:36', 'الثامنة وستة وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وتلاتين مساء'), '19:21', 'الثامنة إلا تسعة وتلاتين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part◆2', 'Part◇2', 'Part■2', 'Part□2', 'Part▲2',
  'Part△2', 'Part★2', 'Part☆2', 'Part➤2', 'Part→2', 'Part►2',
  'Teil◆2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && [...'•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶➥➦➧➨➩➪➫➬➭➮➯'].every((g) => pySrc.includes(g)) && pySrc.includes(String.raw`(?:\(|\)|\[|\]|{|}|\x22|,|\x27|«|»|‹|›|“|”|‘|’|„|؛|،`)
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R72');
const storage: any = await import('../services/storageService');
for (const m of ['drive capacity exhausted',
  'memory space exhausted', 'Festplattenkapazität ist erschöpft',
  'القرص مليان', 'التخزين خلصان', 'no drive capacity',
  'drive space exhausted', 'Festplattenplatzkapazität erschöpft']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['delete-intended', 'removal-intended', 'حذف مقصود',
  'مقصودة للحذف', 'löschung-beabsichtigt', 'حذف مزمع']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archiving-intended', 'archive-intended',
  'أرشفة مقصودة لها', 'مقصودة للأرشفة', 'archivierung-beabsichtigt',
  'أرشفة مزمعة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round72Grain20261221: ${n} checks passed`);
