import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R69 Grain/Zoom/sync/OTA/storage — NEW beyond R68:
 * (1) title Covered in today's lesson/Inhalt der heutigen
 *     Stunde/What was taught today/Heutiger Unterrichtsstoff
 *     kept as text; موضوع النهاردة:/محتوى درس النهاردة:/
 *     شرح حصة النهاردة:/اللي خدناه النهاردة:/اتكلمنا
 *     النهاردة عن:/اللي اتعلموه النهاردة: dropped whole title.
 * (2) homework Take-home homework:/Aufgaben zu Hause:/
 *     Exercises for at home:/Homework to do at home:/
 *     Übungen zu Hause:/Aufgabe für zuhause: labels kept.
 * (3) ممتازة أوي/ضعيفة أوي/ضعيف أوي/really weak/very poor
 *     levels vanished.
 * (4) أنجز الواجب كله/الواجب خلصان/كتب الواجب كله/خلص
 *     واجبه/أنهت الواجب/كملت الواجب كله marks unmarked;
 *     الواجب لسه ما خلصش/ما كملش الواجب/لسه الواجب ناقص/
 *     الواجب ما اكتملش/ما أنهاش الواجب/لسه ما أنهاش
 *     الواجب unmarked.
 * (5) Kennwort für das Meeting:/Passwort für den Unterricht:/
 *     Kennwort für den Unterricht:/كلمة سر الحصة:/رمز دخول
 *     الويبينار:/كود دخول الويبينار:/كلمة مرور الويبينار:/
 *     كلمة سر الدرس: leaked Grain+Zoom (+Python).
 * (6) verbatimTurn/originalTurn/spokenTurn/voiceTurn/
 *     speechTurn/dialogueLine/conversationLine/turnLine/
 *     spokenLine/voiceLine/speechLine survived sync/backup
 *     privacy sanitize, while dialogueWordCount/
 *     conversationWordCount/turnCount/utteranceWordCount
 *     metadata must stay kept.
 * (7) Meetingpasswort:/Unterrichtspasswort:/كلمة مرور
 *     الحصة:/رمز دخول الحصة:/Passwort für das Meeting:/
 *     كود دخول الاجتماع: (Grain+Zoom) labels glued.
 * (8) sybill share/deepgram share/rev transcript/squadcast
 *     share/podcastle share/cleanvoice share recording links
 *     unharvestable; homepages skipped. Drive material-only.
 * (9) OTA 'Size of the new app version:/New version package
 *     size:/حجم إصدار التطبيق الجديد:/حجم النسخة الأحدث:/
 *     Größe der neuesten Version:/Paketgröße der neuen
 *     Version:/Größe des neuen Pakets:/App version size:'
 *     null.
 * (10) Zoom الثامنة إلا خمسة عشر/إلا خمس عشر مساء (and الا
 *     spelling, morning, وخمسة عشر) fell back to 17:00.
 * (11) mirror 'Part(2'/'Part)2'/'Part[2'/'Part]2'/'Part{2'/
 *     'Part}2'/'Part"2'/"Part'2"/'Part,2'/'Teil,2' suffix
 *     polluted group core+runner+Python. '(Part-2)' stays
 *     terminal.
 * (12) storage quota 'storage capacity exhausted'/'no storage
 *     capacity'/'Festplatte erschöpft'/القرص نفد/المساحة
 *     خلصانة/التخزين نفد/الذاكرة نفدت unrecognised (no
 *     eviction).
 * (13) tombstone حذف منتظر التنفيذ/بانتظار تنفيذ الحذف/
 *     delete-awaiting/deletion-scheduled/löschung-geplant/
 *     منتظرة تنفيذ الحذف and archive-scheduled/
 *     archivierung-geplant/بانتظار تنفيذ الأرشفة/أرشفة
 *     منتظرة التنفيذ/archival-scheduled/منتظرة تنفيذ
 *     الأرشفة status sync tombstones resurrected.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round69Grain20261221.test.ts */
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
for (const l of ["Covered in today's lesson", 'Inhalt der heutigen Stunde',
  'What was taught today', 'Heutiger Unterrichtsstoff',
  'موضوع النهاردة', 'محتوى درس النهاردة', 'شرح حصة النهاردة',
  'اللي خدناه النهاردة', 'اتكلمنا النهاردة عن', 'اللي اتعلموه النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Take-home homework: اكتب الكلمات',
  'Aufgaben zu Hause: راجع الدرس', 'Exercises for at home: حل التمرين',
  'Homework to do at home: ذاكر الدرس', 'Übungen zu Hause: احفظ الكلمات',
  'Aufgabe für zuhause: اقرأ النص']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الدرس|احفظ الكلمات|اقرأ النص',
  'composer homework labels R69');
for (const [level, ar] of [['ممتازة أوي', 'ممتاز'],
  ['ضعيفة أوي', 'يحتاج دعم'], ['ضعيف أوي', 'يحتاج دعم'],
  ['really weak', 'يحتاج دعم'], ['very poor', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أنجز الواجب كله', 'الواجب خلصان', 'كتب الواجب كله',
  'خلص واجبه', 'أنهت الواجب', 'كملت الواجب كله']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['الواجب لسه ما خلصش', 'ما كملش الواجب', 'لسه الواجب ناقص',
  'الواجب ما اكتملش', 'ما أنهاش الواجب', 'لسه ما أنهاش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const l of ['Kennwort für das Meeting', 'Passwort für den Unterricht',
  'Kennwort für den Unterricht', 'كلمة سر الحصة', 'رمز دخول الويبينار',
  'كود دخول الويبينار', 'كلمة مرور الويبينار', 'كلمة سر الدرس']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر الحصة') && pySrc.includes('kennwort für das meeting'),
  'py sanitize pin R69');
const clean = grain.sanitizeEntityForGrainPrivacy({ verbatimTurn: 'T',
  originalTurn: 'T', spokenTurn: 'T', voiceTurn: 'T', speechTurn: 'T',
  dialogueLine: 'T', conversationLine: 'T', turnLine: 'T',
  spokenLine: 'T', voiceLine: 'T', speechLine: 'T',
  dialogueWordCount: 4, conversationWordCount: 5,
  turnCount: 6, utteranceWordCount: 7, keep: 1 });
for (const k of ['verbatimTurn', 'originalTurn', 'spokenTurn', 'voiceTurn',
  'speechTurn', 'dialogueLine', 'conversationLine', 'turnLine',
  'spokenLine', 'voiceLine', 'speechLine']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.dialogueWordCount, 4, 'privacy dialogueWordCount kept');
eq(clean.conversationWordCount, 5, 'privacy conversationWordCount kept');
eq(clean.turnCount, 6, 'privacy turnCount kept');
eq(clean.utteranceWordCount, 7, 'privacy utteranceWordCount kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Meetingpasswort: ', 'Unterrichtspasswort: ',
  'كلمة مرور الحصة: ', 'رمز دخول الحصة: ',
  'Passwort für das Meeting: ', 'كود دخول الاجتماع: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://app.sybill.ai/share/abc',
  'https://app.deepgram.com/share/abc', 'https://www.rev.com/transcript/abc',
  'https://app.squadcast.fm/share/abc', 'https://app.podcastle.ai/share/abc',
  'https://app.cleanvoice.ai/share/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://app.sybill.ai/', 'https://app.deepgram.com/',
  'https://www.rev.com/', 'https://app.squadcast.fm/',
  'https://app.podcastle.ai/', 'https://app.cleanvoice.ai/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['Size of the new app version: 5 MB',
  'New version package size: 5 MB', 'حجم إصدار التطبيق الجديد: 5 MB',
  'حجم النسخة الأحدث: 5 MB', 'Größe der neuesten Version: 5 MB',
  'Paketgröße der neuen Version: 5 MB', 'Größe des neuen Pakets: 5 MB',
  'App version size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة إلا خمسة عشر مساء'), '19:45', 'الثامنة إلا خمسة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا خمس عشر مساء'), '19:45', 'الثامنة إلا خمس عشر مساء');
eq(zstd.normalize24HourTime('الثامنة الا خمسة عشر مساء'), '19:45', 'الثامنة الا خمسة عشر مساء');
eq(zstd.normalize24HourTime('السابعة إلا خمسة عشر صباحا'), '06:45', 'السابعة إلا خمسة عشر صباحا');
eq(zstd.normalize24HourTime('الثامنة وخمسة عشر مساء'), '20:15', 'الثامنة وخمسة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ربع مساء'), '19:45', 'الثامنة إلا ربع مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part(2', 'Part)2', 'Part[2', 'Part]2', 'Part{2',
  'Part}2', 'Part"2', "Part'2", 'Part,2', 'Teil,2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes(String.raw`(?:[-_~|/+:@%&;?<>\\]?|[\^*$!`) /* py separator class expanded since R67-72: pin prefix + glyphs, not exact contiguous class */
  && [...'•·◦●○▪▫‣⁃–—'].every((g) => pySrc.includes(g)) && pySrc.includes(String.raw`(?:\(|\)|\[|\]|{|}|\x22|,|\x27`)
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R69');
const storage: any = await import('../services/storageService');
for (const m of ['storage capacity exhausted', 'no storage capacity',
  'Festplatte erschöpft', 'القرص نفد', 'المساحة خلصانة',
  'التخزين نفد', 'الذاكرة نفدت']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['حذف منتظر التنفيذ', 'بانتظار تنفيذ الحذف',
  'delete-awaiting', 'deletion-scheduled', 'löschung-geplant',
  'منتظرة تنفيذ الحذف']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['archive-scheduled', 'archivierung-geplant',
  'بانتظار تنفيذ الأرشفة', 'أرشفة منتظرة التنفيذ',
  'archival-scheduled', 'منتظرة تنفيذ الأرشفة']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round69Grain20261221: ${n} checks passed`);
