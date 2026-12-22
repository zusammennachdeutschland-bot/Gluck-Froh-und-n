import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R71 Grain/Zoom/sync/OTA/storage — NEW beyond R70:
 * (1) title Today's class covered/Material taught today/What we
 *     learned in class/Heutiger Lektionsstoff/Stoff der heutigen
 *     Lektion kept as text; شرحنا إيه في الحصة:/أخدنا إيه في
 *     الدرس:/اللي درسناه في الحصة:/محتوى درس اليوم:/عنوان حصة
 *     النهاردة: dropped whole title.
 * (2) homework Homework tasks for home:/Übungen für zuhause:/
 *     Hausaufgaben für daheim:/Work assigned for home:/Übungsaufgabe
 *     für daheim:/Exercises assigned for home: labels kept.
 * (3) شاطرة أوي/مجتهدة أوي/رائعة أوي/extremely excellent/
 *     terribly weak levels vanished.
 * (4) حليت واجبها/كملت واجبها/أنهت واجبها/راجعت واجبها/
 *     ذاكرت واجبها/الواجب اتعمل كله marks unmarked; ما ذاكرتش
 *     الواجب/لسه ما كتبتش الواجب/ما كملتش واجبها/لسه واجبها ما
 *     خلصش/ما راجعتش الواجب/لسه ما سلمتش واجبها unmarked.
 * (5) Kennwort für die Klasse:/Passwort für die Klasse:/
 *     Kennwort für die Schulklasse:/Passwort für die
 *     Schulklasse:/كلمة سر الفصل:/رمز دخول الفصل:/كود دخول
 *     الفصل:/كلمة مرور الفصل: leaked Grain+Zoom (+Python).
 * (6) callSegment/lessonSegment/teacherSegment/studentSegment/
 *     meetingSegment/participantTurn/participantSegment/hostTurn/
 *     guestTurn/moderatorTurn/speakerTurn survived sync/backup
 *     privacy sanitize, while callSegmentCount/
 *     meetingSegmentCount/lessonSegmentCount/speakerTurnCount
 *     metadata must stay kept.
 * (7) Klassenpasswort:/Schulklassenpasswort:/كلمة مرور الفصل:/
 *     رمز دخول الفصل:/Passwort für die Klasse:/كود دخول الفصل:
 *     (Grain+Zoom) labels glued.
 * (8) castmagic share/podsqueeze share/auphonic share/
 *     elevenlabs share/murf share/lovo share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the latest app release:/Newest version
 *     package size:/حجم أحدث إصدار:/حجم إصدار التطبيق الأحدث:/
 *     Größe der neuesten App-Version:/Paketgröße der neuesten
 *     App-Version:/Größe des aktuellsten Pakets:/Latest release
 *     package size:' null.
 * (10) Zoom الثامنة إلا واحد وعشرين/إلا اتنين وعشرين مساء (and
 *     إلا ثلاثة وعشرين, morning أربعة وعشرين, وستة وعشرين, إلا
 *     تسعة وعشرين) fell back to 17:00.
 * (11) mirror 'Part•2'/'Part·2'/'Part◦2'/'Part●2'/'Part○2'/
 *     'Part▪2'/'Part▫2'/'Part‣2'/'Part⁃2'/'Part–2'/'Part—2'/
 *     'Teil•2' suffix polluted group core+runner+Python.
 *     '(Part-2)' stays terminal.
 * (12) storage quota 'disk capacity is exhausted'/'storage
 *     space exhausted'/'Festplattenplatz ist erschöpft'/
 *     القرص خلصان/الذاكرة خلصان/'no capacity left'/'disk space
 *     exhausted'/'Speicherplatzkapazität erschöpft'
 *     unrecognised (no eviction).
 * (13) tombstone delete-planned/removal-planned/حذف مخطط/
 *     مخططة للحذف/löschung-vorgesehen/حذف مرتقب and
 *     archiving-planned/archive-planned/أرشفة مخططة لها/
 *     مخططة للأرشفة/archivierung-vorgesehen/أرشفة مرتقبة
 *     status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round71Grain20261221.test.ts */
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
for (const l of ["Today's class covered", 'Material taught today',
  'What we learned in class', 'Heutiger Lektionsstoff',
  'Stoff der heutigen Lektion', 'شرحنا إيه في الحصة',
  'أخدنا إيه في الدرس', 'اللي درسناه في الحصة', 'محتوى درس اليوم',
  'عنوان حصة النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Homework tasks for home: اكتب الكلمات',
  'Übungen für zuhause: راجع الدرس', 'Hausaufgaben für daheim: حل التمرين',
  'Work assigned for home: ذاكر الدرس', 'Übungsaufgabe für daheim: احفظ الكلمات',
  'Exercises assigned for home: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R71');
for (const [level, ar] of [['شاطرة أوي', 'جيد جدًا'],
  ['مجتهدة أوي', 'جيد'], ['رائعة أوي', 'ممتاز'],
  ['extremely excellent', 'ممتاز'], ['terribly weak', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['حليت واجبها', 'كملت واجبها', 'أنهت واجبها',
  'راجعت واجبها', 'ذاكرت واجبها', 'الواجب اتعمل كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما ذاكرتش الواجب', 'لسه ما كتبتش الواجب',
  'ما كملتش واجبها', 'لسه واجبها ما خلصش', 'ما راجعتش الواجب',
  'لسه ما سلمتش واجبها']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für die Klasse', 'Passwort für die Klasse',
  'Kennwort für die Schulklasse', 'Passwort für die Schulklasse',
  'كلمة سر الفصل', 'رمز دخول الفصل', 'كود دخول الفصل',
  'كلمة مرور الفصل']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر الفصل') && pySrc.includes('kennwort für die klasse'),
  'py sanitize pin R71');
const clean = grain.sanitizeEntityForGrainPrivacy({ callSegment: 'T',
  lessonSegment: 'T', teacherSegment: 'T', studentSegment: 'T',
  meetingSegment: 'T', participantTurn: 'T', participantSegment: 'T',
  hostTurn: 'T', guestTurn: 'T', moderatorTurn: 'T',
  speakerTurn: 'T', callSegmentCount: 4, meetingSegmentCount: 5,
  lessonSegmentCount: 6, speakerTurnCount: 7, keep: 1 });
for (const k of ['callSegment', 'lessonSegment', 'teacherSegment',
  'studentSegment', 'meetingSegment', 'participantTurn',
  'participantSegment', 'hostTurn', 'guestTurn', 'moderatorTurn',
  'speakerTurn']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.callSegmentCount, 4, 'privacy callSegmentCount kept');
eq(clean.meetingSegmentCount, 5, 'privacy meetingSegmentCount kept');
eq(clean.lessonSegmentCount, 6, 'privacy lessonSegmentCount kept');
eq(clean.speakerTurnCount, 7, 'privacy speakerTurnCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Klassenpasswort: ', 'Schulklassenpasswort: ',
  'كلمة مرور الفصل: ', 'رمز دخول الفصل: ',
  'Passwort für die Klasse: ', 'كود دخول الفصل: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.castmagic.io/share/abc',
  'https://app.podsqueeze.com/share/abc',
  'https://auphonic.com/share/abc',
  'https://elevenlabs.io/share/abc', 'https://murf.ai/share/abc',
  'https://lovo.ai/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.castmagic.io/', 'https://app.podsqueeze.com/',
  'https://auphonic.com/', 'https://elevenlabs.io/',
  'https://murf.ai/', 'https://lovo.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the latest app release: 5 MB',
  'Newest version package size: 5 MB', 'حجم أحدث إصدار: 5 MB',
  'حجم إصدار التطبيق الأحدث: 5 MB',
  'Größe der neuesten App-Version: 5 MB',
  'Paketgröße der neuesten App-Version: 5 MB',
  'Größe des aktuellsten Pakets: 5 MB',
  'Latest release package size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا واحد وعشرين مساء'), '19:39', 'الثامنة إلا واحد وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا اتنين وعشرين مساء'), '19:38', 'الثامنة إلا اتنين وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة الا ثلاثة وعشرين مساء'), '19:37', 'الثامنة الا ثلاثة وعشرين مساء');
eq(zstd.normalize24HourTime('السابعة إلا أربعة وعشرين صباحا'), '06:36', 'السابعة إلا أربعة وعشرين صباحا');
eq(zstd.normalize24HourTime('الثامنة وستة وعشرين مساء'), '20:26', 'الثامنة وستة وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا تسعة وعشرين مساء'), '19:31', 'الثامنة إلا تسعة وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part•2', 'Part·2', 'Part◦2', 'Part●2', 'Part○2',
  'Part▪2', 'Part▫2', 'Part‣2', 'Part⁃2', 'Part–2', 'Part—2',
  'Teil•2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && [...'•·◦●○▪▫‣⁃–—◆◇■□▲△★☆➤→►✦✧❖⬢⬣✿❀➔➜⟶'].every((g) => pySrc.includes(g)) && pySrc.includes(String.raw`(?:\(|\)|\[|\]|{|}|\x22|,|\x27|«|»|‹|›|“|”|‘|’|„|؛|،`)
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R71');
const storage: any = await import('../services/storageService');
for (const m of ['disk capacity is exhausted',
  'storage space exhausted', 'Festplattenplatz ist erschöpft',
  'القرص خلصان', 'الذاكرة خلصان', 'no capacity left',
  'disk space exhausted', 'Speicherplatzkapazität erschöpft']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['delete-planned', 'removal-planned', 'حذف مخطط',
  'مخططة للحذف', 'löschung-vorgesehen', 'حذف مرتقب']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archiving-planned', 'archive-planned',
  'أرشفة مخططة لها', 'مخططة للأرشفة', 'archivierung-vorgesehen',
  'أرشفة مرتقبة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round71Grain20261221: ${n} checks passed`);
