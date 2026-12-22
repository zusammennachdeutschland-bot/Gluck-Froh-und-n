import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R59 Grain/Zoom/sync/OTA/storage — NEW beyond R58:
 * (1) title labels Unterrichtsschwerpunkt:/Stundenschwerpunkt:/
 *     Lernziel der Stunde:/Thema der Lektion:/Lesson theme:/
 *     Class topic:/Main theme:/Central topic:/Teaching point:/
 *     Schwerpunkt des Unterrichts:/Kernthema der Stunde:/Focus:/
 *     Main focus: kept as text; موضوع اليوم:/عنوان المحاضرة:/
 *     شرح الدرس:/اللي درسناه:/ما تم تدريسه:/هدف الدرس:/ناتج التعلم:
 *     dropped whole title.
 * (2) homework Hausaufgabe für zu Hause:/Übung für morgen:/
 *     Lernaufgabe:/Hausarbeit:/Practice assignment:/
 *     Take-home assignment:/Homework for next time:/واجب البيت:/
 *     المطلوب من الطلاب:/المطلوب من الطالبات:/مهمة منزلية:/
 *     تكليف البيت:/واجب للمرة القادمة:/شغل منزلي: labels kept.
 * (3) glänzend/selbstbewusst/lernbereit/confident/attentive/
 *     motivated/focused/متمكنة/واثقة/نشيطة/متعثرة/متأخرة/
 *     محتاجة دعم/محتاجة متابعة/يحتاج مساعدة/fleißige/motivierte/
 *     konzentrierte/aufmerksame/engagierte/souveräne/
 *     selbstständige/zuverlässige/kreative/needs help/very weak
 *     levels vanished.
 * (4) أنجزت/عملت/خلصت/كتبت/حليت/سلمت/finished it/did it/
 *     completed it/fertig gemacht/abgehakt/تم الانتهاء/أنهيت/كملت
 *     homework marks unmarked; ما عملتش/معملتش/لم أنجز/ما خلصتش/
 *     not done yet/didn't do it/نسيت/ما كتبتش/ما سلمتهاش/
 *     unfinished/not yet done/لسه ما عملهاش/ما أنجزتهاش unmarked.
 * (5) Webinar-ID:/Webinar code:/Webinar link:/Meeting number:/
 *     Meetingnummer:/Besprechungsnummer:/Sitzungsnummer:/
 *     Teilnahmenummer:/Einwahlnummer:/Zugangsnummer:/
 *     Gastgeberpasswort:/Startcode:/Beitrittskennwort:/
 *     Einladungspasswort:/Freigabepasswort:/رابط الاجتماع:/
 *     كلمة سر الويبينار:/رقم الويبينار:/معرف الويبينار:/
 *     كود الويبينار:/باسورد الويبينار:/رمز الويبينار: leaked
 *     Grain+Zoom (+Python).
 * (6) transcriberOutput/dictationResult/dictatedWords/
 *     spokenContent/speechLines/voiceLines/audioLines/
 *     recognitionResult/recognizedAudio/voiceWords/meetingWords/
 *     callWords/lessonWords/speakerWords survived sync/backup
 *     privacy sanitize, while transcriptionStatus/Count,
 *     hasTranscription, transcriptDuration/Language/Available,
 *     captionLanguage/Duration, captionsAvailable,
 *     subtitleLanguage, utteranceDuration metadata was stripped.
 * (7) Session/Refresh/ID/OAuth token:/Personal/Secret/Client/
 *     Account key:/API secret:/Your API key:/Access key is:/
 *     Token value:/Dein/Ihr/Mein Token:/Der Token lautet:/
 *     Das Token ist:/مفتاح الجلسة:/توكن الجلسة:/رمز الجلسة:/
 *     كود الدخول:/مفتاح سري:/التوكن الشخصي:/التوكن هو:/
 *     المفتاح هو:/الكود هو: labels glued.
 * (8) threads post/reddit comments/linkedin posts/t.me channel
 *     message/soundcloud track/spotify episode/apple podcast/
 *     bsky post/vidyard watch/wistia embed/mux stream/
 *     mediadelivery play/cloudflarestream iframe recording links
 *     unharvestable; homepages skipped. Drive stays material-only.
 * (9) OTA 'gut/fast fünf MB'/'beinahe/mehr als/weniger als/
 *     over/under/at least/bis zu/up to/max. 5 MB'/'5 MB or more'/
 *     '5 MB max'/'5 MB groß'/'5 point 2 MB'/'5 MByte(s)'/
 *     'Größe:/Size: 5 MB' read null.
 * (10) Zoom 'sieben Uhr dreißig/vierzig/fünfzig abends',
 *     'sieben Uhr dreißig/zwanzig' bare, 'acht Uhr abends',
 *     'sieben abends', 'سبعة وخمس/وعشر دقايق بالليل',
 *     'سبعة إلا خمس دقايق بالليل', 'ستة ونص العشا',
 *     'سبعة ونص ليلاً/في الليل', 'واحدة ونص الضهر',
 *     'seven thirty/twenty-five in the evening',
 *     'half/quarter past seven pm', 'seven thirty pm',
 *     '7:30 in the evening', '… am Abend' fell back to 17:00.
 * (11) mirror 'fourth…tenth part'/'Section 2'/'Part VI/VII'/
 *     'Number 2'/'Nummer Zwei'/'رقم اثنين'/محاضرة/لقاء/مقابلة/
 *     شرح/جزء/بارت 2/'{Part 2}'/'#2'/'•|/|_|*|~|+ Part 2'
 *     suffix polluted group core+runner+Python.
 *     '(Part 2)' stays terminal.
 * (12) storage quota 'storage space is full'/'not enough
 *     storage'/'insufficient space'/'space limit exceeded'/
 *     'storage capacity exceeded'/'disk space full'/
 *     'hard drive full'/'Speicherplatz ist voll'/
 *     'Speicher ist belegt'/'Kein Speicher mehr'/
 *     'Festplatte voll'/'Datenträger voll'/المساحة مليانة/
 *     التخزين مليان/مفيش مساحة/مساحة غير كافية/الذاكرة امتلأت/
 *     امتلأ التخزين/'no storage space'/'out of storage'/
 *     'storage exceeded' unrecognised (no eviction).
 * (13) tombstone in-trash-can/trash-can/recycle-bin/
 *     in-recycle-bin/im-mülleimer/mülleimer/ausradiert/beseitigt/
 *     في سلة المحذوفات/سلة المحذوفات/محذوف نهائيا/تم حذفه/
 *     تم حذفها/حذفت/أزيلت/soft-delete/hard-deleted/
 *     permanently-deleted/marked-for-deletion/pending-deletion/
 *     to-be-deleted/deleted-permanently/in-deleted-items +
 *     in-the-archive/archiv/archive/في الارشيف/تم أرشفته/أرشفت/
 *     soft-archive/marked-archived/archiving/to-archive/
 *     في الأرشيفات status and ok/yep/yeah/affirmative/checked/
 *     [✓]/☑/done/jawohl/genau/ايوة/تماماً/حاضر flag sync
 *     tombstones resurrected in merge.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round59Grain20261221.test.ts */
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
for (const l of ['Unterrichtsschwerpunkt', 'Stundenschwerpunkt',
  'Lernziel der Stunde', 'Thema der Lektion', 'Lesson theme',
  'Class topic', 'Main theme', 'Central topic', 'Teaching point',
  'Schwerpunkt des Unterrichts', 'Kernthema der Stunde', 'Focus',
  'Main focus', 'موضوع اليوم', 'عنوان المحاضرة', 'شرح الدرس',
  'اللي درسناه', 'ما تم تدريسه', 'هدف الدرس', 'ناتج التعلم']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Hausaufgabe für zu Hause: اقرأ النص',
  'Übung für morgen: اكتب الكلمات', 'Lernaufgabe: احفظ الكلمات',
  'Hausarbeit: اكتب الجمل', 'Practice assignment: حل التمرين',
  'Take-home assignment: اقرأ القصة', 'Homework for next time: راجع الدرس',
  'واجب البيت: ذاكر الكلمات']).join('|'),
  'اقرأ النص|اكتب الكلمات|احفظ الكلمات|اكتب الجمل|حل التمرين|اقرأ القصة|راجع الدرس|ذاكر الكلمات',
  'composer homework labels R59');
eq(comp.parseLectureHomeworkOptions(['المطلوب من الطلاب: اقرأ النص',
  'المطلوب من الطالبات: اكتب الكلمات', 'مهمة منزلية: احفظ الكلمات',
  'تكليف البيت: حل التمرين', 'واجب للمرة القادمة: اكتب الجمل',
  'شغل منزلي: راجع الدرس']).join('|'),
  'اقرأ النص|اكتب الكلمات|احفظ الكلمات|حل التمرين|اكتب الجمل|راجع الدرس',
  'composer homework labels R59b');
for (const [level, ar] of [['glänzend', 'ممتاز'], ['selbstbewusst', 'جيد'],
  ['lernbereit', 'جيد'], ['confident', 'جيد'], ['attentive', 'جيد'],
  ['motivated', 'جيد'], ['focused', 'جيد'], ['متمكنة', 'جيد'],
  ['واثقة', 'جيد'], ['نشيطة', 'جيد'], ['متعثرة', 'يحتاج دعم'],
  ['متأخرة', 'يحتاج دعم'], ['محتاجة دعم', 'يحتاج دعم'],
  ['محتاجة متابعة', 'يحتاج دعم'], ['يحتاج مساعدة', 'يحتاج دعم'],
  ['fleißige', 'جيد'], ['motivierte', 'جيد'], ['konzentrierte', 'جيد'],
  ['aufmerksame', 'جيد'], ['engagierte', 'جيد'], ['souveräne', 'جيد'],
  ['selbstständige', 'جيد'], ['zuverlässige', 'جيد'], ['kreative', 'جيد'],
  ['needs help', 'يحتاج دعم'], ['very weak', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const h of ['أنجزت', 'عملت', 'خلصت', 'كتبت', 'حليت', 'سلمت',
  'finished it', 'did it', 'completed it', 'fertig gemacht',
  'abgehakt', 'تم الانتهاء', 'أنهيت', 'كملت']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: تم'), `hwDone yes ${h}`);
}
for (const h of ['ما عملتش', 'معملتش', 'لم أنجز', 'ما خلصتش',
  'not done yet', "didn't do it", 'نسيت', 'ما كتبتش', 'ما سلمتهاش',
  'unfinished', 'not yet done', 'لسه ما عملهاش', 'ما أنجزتهاش']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, h)?.includes('الواجب السابق: لم يتم'), `hwDone no ${h}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const tpl of ['Webinar-ID: ', 'Webinar code: ', 'Webinar link: ',
  'Meeting number: ', 'Meetingnummer: ', 'Besprechungsnummer: ',
  'Sitzungsnummer: ', 'Teilnahmenummer: ', 'Einwahlnummer: ',
  'Zugangsnummer: ', 'Gastgeberpasswort: ', 'Startcode: ',
  'Beitrittskennwort: ', 'Einladungspasswort: ',
  'Freigabepasswort: ', 'رابط الاجتماع: ', 'كلمة سر الويبينار: ',
  'رقم الويبينار: ', 'معرف الويبينار: ', 'كود الويبينار: ',
  'باسورد الويبينار: ', 'رمز الويبينار: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET), `grain redact ${tpl.trim()}`);
  ok(!zoom.redactZoomSecrets(tpl + SECRET).includes(SECRET), `zoom redact ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('webinar[\\s-]?id') && pySrc.includes('besprechungsnummer')
  && pySrc.includes('رابط الاجتماع'), 'py sanitize pin R59');
const clean = grain.sanitizeEntityForGrainPrivacy({ transcriberOutput: 'T',
  dictationResult: 'T', dictatedWords: 'T', spokenContent: 'T',
  speechLines: 'T', voiceLines: 'T', audioLines: 'T',
  recognitionResult: 'T', recognizedAudio: 'T', voiceWords: 'T',
  meetingWords: 'T', callWords: 'T', lessonWords: 'T', speakerWords: 'T',
  transcriptionStatus: 'done', transcriptionCount: 2, hasTranscription: true,
  transcriptDuration: 60, transcriptLanguage: 'de', transcriptAvailable: true,
  captionLanguage: 'de', captionDuration: 60, captionsAvailable: true,
  subtitleLanguage: 'ar', utteranceDuration: 5, keep: 1 });
for (const k of ['transcriberOutput', 'dictationResult', 'dictatedWords',
  'spokenContent', 'speechLines', 'voiceLines', 'audioLines',
  'recognitionResult', 'recognizedAudio', 'voiceWords', 'meetingWords',
  'callWords', 'lessonWords', 'speakerWords']) {
  eq(clean[k], undefined, `privacy ${k} stripped`);
}
eq(clean.transcriptionStatus, 'done', 'privacy transcriptionStatus kept');
eq(clean.transcriptionCount, 2, 'privacy transcriptionCount kept');
eq(clean.hasTranscription, true, 'privacy hasTranscription kept');
eq(clean.transcriptDuration, 60, 'privacy transcriptDuration kept');
eq(clean.transcriptLanguage, 'de', 'privacy transcriptLanguage kept');
eq(clean.transcriptAvailable, true, 'privacy transcriptAvailable kept');
eq(clean.captionLanguage, 'de', 'privacy captionLanguage kept');
eq(clean.captionDuration, 60, 'privacy captionDuration kept');
eq(clean.captionsAvailable, true, 'privacy captionsAvailable kept');
eq(clean.subtitleLanguage, 'ar', 'privacy subtitleLanguage kept');
eq(clean.utteranceDuration, 5, 'privacy utteranceDuration kept');
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['Session token: ', 'Refresh token: ', 'ID token: ',
  'OAuth token: ', 'Personal key: ', 'Secret key: ', 'API secret: ',
  'Client key: ', 'Account key: ', 'Your API key: ',
  'Access key is: ', 'Token value: ', 'Dein Token: ', 'Ihr Token: ',
  'Mein Token: ', 'Der Token lautet: ', 'Das Token ist: ',
  'مفتاح الجلسة: ', 'توكن الجلسة: ', 'رمز الجلسة: ', 'كود الدخول: ',
  'مفتاح سري: ', 'التوكن الشخصي: ', 'التوكن هو: ', 'المفتاح هو: ',
  'الكود هو: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://www.threads.net/@user/post/abc123',
  'https://www.reddit.com/r/deutsch/comments/abc123/title/',
  'https://www.linkedin.com/posts/user_activity-123',
  'https://t.me/channel/123',
  'https://soundcloud.com/user/track-name',
  'https://open.spotify.com/episode/abc123',
  'https://podcasts.apple.com/eg/podcast/name/id123?i=456',
  'https://bsky.app/profile/user.bsky.social/post/abc123',
  'https://share.vidyard.com/watch/abc123',
  'https://fast.wistia.net/embed/iframe/abc123',
  'https://stream.mux.com/abc123.m3u8',
  'https://iframe.mediadelivery.net/play/123/abc',
  'https://customer-abc.cloudflarestream.com/xyz/iframe']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://www.threads.net/', 'https://www.reddit.com/',
  'https://www.linkedin.com/', 'https://t.me/', 'https://soundcloud.com/',
  'https://open.spotify.com/', 'https://podcasts.apple.com/',
  'https://bsky.app/', 'https://vidyard.com/', 'https://wistia.net/',
  'https://mux.com/', 'https://mediadelivery.net/',
  'https://cloudflarestream.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const s of ['gut fünf MB', 'fast fünf MB', 'beinahe 5 MB',
  'mehr als 5 MB', 'weniger als 5 MB', 'over 5 MB', 'under 5 MB',
  'at least 5 MB', '5 MB or more', '5 MB max', 'max. 5 MB',
  'bis zu 5 MB', 'up to 5 MB', '5 MByte', '5 MBytes', '5 MB groß',
  'Größe: 5 MB', 'Size: 5 MB']) {
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
eq(ota.otaManifestSizeBytes('5 point 2 MB'), 5200000, 'ota size 5 point 2 MB');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('sieben Uhr dreißig abends'), '19:30', 'sieben Uhr dreißig abends');
eq(zstd.normalize24HourTime('sieben Uhr vierzig abends'), '19:40', 'sieben Uhr vierzig abends');
eq(zstd.normalize24HourTime('sieben Uhr fünfzig abends'), '19:50', 'sieben Uhr fünfzig abends');
eq(zstd.normalize24HourTime('sieben Uhr dreißig'), '07:30', 'sieben Uhr dreißig bare');
eq(zstd.normalize24HourTime('sieben Uhr zwanzig'), '07:20', 'sieben Uhr zwanzig bare');
eq(zstd.normalize24HourTime('acht Uhr abends'), '20:00', 'acht Uhr abends');
eq(zstd.normalize24HourTime('sieben abends'), '19:00', 'sieben abends');
eq(zstd.normalize24HourTime('سبعة وخمس دقايق بالليل'), '19:05', 'Arabic وخمس دقايق');
eq(zstd.normalize24HourTime('سبعة وعشر دقايق بالليل'), '19:10', 'Arabic وعشر دقايق');
eq(zstd.normalize24HourTime('سبعة إلا خمس دقايق بالليل'), '18:55', 'Arabic إلا خمس دقايق');
eq(zstd.normalize24HourTime('ستة ونص العشا'), '18:30', 'Arabic العشا');
eq(zstd.normalize24HourTime('سبعة ونص ليلاً'), '19:30', 'Arabic ليلاً');
eq(zstd.normalize24HourTime('سبعة ونص في الليل'), '19:30', 'Arabic في الليل');
eq(zstd.normalize24HourTime('واحدة ونص الضهر'), '13:30', 'Arabic الضهر');
eq(zstd.normalize24HourTime('seven thirty in the evening'), '19:30', 'seven thirty evening');
eq(zstd.normalize24HourTime('seven twenty-five in the evening'), '19:25', 'seven twenty-five evening');
eq(zstd.normalize24HourTime('half past seven pm'), '19:30', 'half past seven pm');
eq(zstd.normalize24HourTime('quarter past seven pm'), '19:15', 'quarter past seven pm');
eq(zstd.normalize24HourTime('seven thirty pm'), '19:30', 'seven thirty pm');
eq(zstd.normalize24HourTime('7:30 in the evening'), '19:30', '7:30 in the evening');
eq(zstd.normalize24HourTime('sieben Uhr dreißig am Abend'), '19:30', 'am Abend');
eq(zstd.normalize24HourTime('halb acht am Abend'), '19:30', 'halb acht am Abend');
eq(zstd.normalize24HourTime('viertel vor acht am Abend'), '19:45', 'viertel vor acht am Abend');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['fourth part', 'fifth part', 'Section 2', 'Part VI',
  'Part VII', 'Number 2', 'Nummer Zwei', 'رقم اثنين', 'محاضرة 2',
  'لقاء 2', 'مقابلة 2', 'شرح 2', 'جزء 2', 'بارت 2', '{Part 2}',
  '#2', '• Part 2', '/ Part 2', '_ Part 2', '* Part 2', '~ Part 2',
  '+ Part 2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part 2)'), false, 'mirror (Part 2) terminal');
ok(pySrc.includes('fourth') && pySrc.includes('محاضرة'), 'py mirror suffix pin R59');
const storage: any = await import('../services/storageService');
for (const m of ['storage space is full', 'not enough storage',
  'insufficient space', 'space limit exceeded',
  'storage capacity exceeded', 'disk space full', 'hard drive full',
  'Speicherplatz ist voll', 'Speicher ist belegt',
  'Kein Speicher mehr', 'Festplatte voll', 'Datenträger voll',
  'المساحة مليانة', 'التخزين مليان', 'مفيش مساحة',
  'مساحة غير كافية', 'الذاكرة امتلأت', 'امتلأ التخزين',
  'no storage space', 'out of storage', 'storage exceeded']) {
  eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
}
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['in-trash-can', 'trash-can', 'recycle-bin',
  'in-recycle-bin', 'im-mülleimer', 'mülleimer', 'ausradiert',
  'beseitigt', 'في سلة المحذوفات', 'سلة المحذوفات',
  'محذوف نهائيا', 'تم حذفه', 'تم حذفها', 'حذفت', 'أزيلت',
  'soft-delete', 'hard-deleted', 'permanently-deleted',
  'marked-for-deletion', 'pending-deletion', 'to-be-deleted',
  'deleted-permanently', 'in-deleted-items']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['in-the-archive', 'archiv', 'archive', 'في الارشيف',
  'تم أرشفته', 'أرشفت', 'soft-archive', 'marked-archived',
  'archiving', 'to-archive', 'في الأرشيفات']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
for (const v of ['ok', 'yep', 'yeah', 'affirmative', 'checked', '[✓]',
  '☑', 'done', 'jawohl', 'genau', 'ايوة', 'تماماً', 'حاضر']) {
  eq(merge.isDeletedSyncRecord({ deleted: v }), true, `sync deleted flag ${v}`);
  eq(merge.isArchivedSyncRecord({ archived: v }), true, `sync archived flag ${v}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round59Grain20261221: ${n} checks passed`);
