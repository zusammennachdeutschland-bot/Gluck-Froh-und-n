import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope,
  normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND38 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round38SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: hyphen spellings of the known
//    permanent/force/hard-delete and trash statuses
//    (force-deleted, in-trash, recycle-bin — hodRecordUtils
//    already folded '-' to '_', backup did not), forever/
//    دائم/للأبد and unwiderruflich/endgültig entfernt forms,
//    eliminated/annihilated/obliterated, تم إزالته/مزال,
//    double-space and trailing-period statuses, stored-away
//    archive spellings (مخزن/في المخزن/تم تخزينه/eingelagert/
//    im Archiv/in archive), erased/purged/expunged/void and
//    snake_case flags, deletion/removal/purge stamps, and
//    checkbox boolish spellings (x/✅/☑/checked/1.0/01/نعم.).
//    (inactive/cancelled/hidden/disabled untouched.)
{
  for (const s of ['force-deleted', 'permanent-delete',
    'permanently-deleted', 'hard-deleted', 'removed-permanently',
    'deleted-forever', 'delete-forever', 'in-trash', 'recycle-bin',
    'محذوف للأبد', 'حذف دائم', 'محذوف دائما', 'تم إزالته', 'مزال',
    'unwiderruflich gelöscht', 'endgültig entfernt',
    'dauerhaft entfernt', 'für immer gelöscht',
    'gelöscht endgültig', 'eliminated', 'annihilated',
    'obliterated', 'محذوف  نهائيا', 'deleted.'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['archiviert endgültig', 'مخزن', 'مخزنة',
    'في المخزن', 'تم تخزينه', 'eingelagert', 'im archiv',
    'in archive', 'بالارشيف', 'archived-permanently',
    'permanently-archived'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isErased', 'erased', 'isPurged', 'purged',
    'isPermanentlyDeleted', 'permanently_deleted',
    'is_force_deleted', 'force_delete', 'deletionFlag',
    'removedFlag', 'is_expunged', 'expunged', 'isVoided', 'void',
    'in_trash', 'is_in_trash'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['archiveFlag', 'archived_flag', 'is_shelved',
    'permanently_archived', 'isPermanentlyArchived'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['deletionTimestamp', 'removalTimestamp',
    'purgeDate', 'dateRemoved', 'removal_date', 'trashDate',
    'inTrashAt', 'erased_on', 'purged_on', 'expungedAt',
    'voidDate', 'dateTrashed'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['archived_date', 'archiveTimestamp',
    'dateRetired', 'retirementDate', 'shelvedAt', 'archivingDate'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['x', 'X', '✅', '☑', 'checked', 'si', 'oui',
    'نعم.', 'ja!', 'TRUE.', '1.0', '01'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'f' }).deleted, false);
  assert.equal(normalizeArchivedState({ isErased: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', isPurged: true },
      { id: 's2', name: 'B', status: 'force-deleted' },
      { id: 's3', name: 'C', status: 'في المخزن' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'محذوف للأبد' }), true);
  assert.equal(isHodRecordDeleted({ status: 'eliminated' }), true);
  assert.equal(isHodRecordDeleted({ isErased: true }), true);
  assert.equal(isHodRecordDeleted({ deletionTimestamp: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ isErased: false }), false);
}

// 2) MCP keys: more exchange accounts (kucoin/bybit/okx/
//    bitfinex/gemini/huobi/bitstamp), wallet-provider and
//    coin addresses (exodus/phantom/solflare/keplr, btc/eth/
//    sol/xrp/doge/ltc/ada/dot/bnb), provider user ids
//    (discord/telegram/whatsapp/apple/microsoft/grain/notion/
//    figma/github/gitlab), LMS usernames (blackboard/
//    schoology/seesaw/classdojo/edmodo/kahoot/quizizz) and
//    payment links/handles (venmo/cashApp/wise/revolut link,
//    zelleHandle, teacherWallet) survived.
{
  const leak = ('kucoinAccount bybitAccount okxAccount '
    + 'bitfinexAccount geminiAccount huobiAccount bitstampAccount '
    + 'exodusAddress phantomAddress solflareAddress keplrAddress '
    + 'btcAddress ethAddress solAddress xrpAddress dogeAddress '
    + 'ltcAddress adaAddress dotAddress bnbAddress '
    + 'discordUserId telegramUserId whatsappUserId appleUserId '
    + 'microsoftUserId grainUserId notionUserId figmaUserId '
    + 'githubUserId gitlabUserId blackboardUsername '
    + 'schoologyUsername seesawUsername classdojoUsername '
    + 'edmodoUsername kahootUsername quizizzUsername venmoLink '
    + 'cashAppLink wiseLink revolutLink zelleHandle teacherWallet')
    .split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    channelName: 'keep', walletName: 'keep', recipientName: 'keep',
    youtubeTitle: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.youtubeTitle, 'keep');
}

// 3) MCP free text: alarm/lock/elevator/garage/network code
//    labels (Arabic + German), mother first-name labels, and
//    رقم البطاقة البنكية (the qualifier was eaten as the
//    value, leaking the number) leaked; dev/profile hosts
//    (codeberg/sourceforge/gitea/npmjs/pypi/docker/kaggle/
//    huggingface and friends) leaked scheme-less.
{
  for (const t of ['رقم الإنذار: 4321', 'رمز الإنذار: 4321',
    'كود القفل: 4321', 'رقم القفل: 4321', 'Schlosscode: 4321',
    'Türcode: 4321', 'كود المصعد: 4321', 'رمز المصعد: 4321',
    'Aufzugcode: 4321', 'كود الجراج: 4321', 'Garagencode: 4321',
    'كود الشبكة: 4321', 'Netzwerkcode: 4321',
    'اسم الأم الأول: Fluffy', 'Vorname der Mutter: Fluffy',
    'رقم البطاقة البنكية: 4321'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Schlosscode is required'),
    'Schlosscode is required');
  const hosts = ['codeberg.org/abdo', 'gitea.com/abdo',
    'npmjs.com/~abdo', 'pypi.org/user/abdo', 'kaggle.com/abdo',
    'huggingface.co/abdo', 'soundcloud.com/abdo',
    'strava.com/athletes/abdo', 'goodreads.com/abdo',
    'flickr.com/photos/abdo', 'deviantart.com/abdo',
    'artstation.com/abdo', 'dribbble.com/abdo',
    'producthunt.com/@abdo', 'crunchbase.com/person/abdo',
    'hub.docker.com/u/abdo', 'sourceforge.net/projects/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly-plan بعته/بعتها/أرسلتها/
//    verschickt/abgesandt/قيد الإرسال/جاري المراجعة reset to
//    not_sent (resend risk), استلمته/وصلني/تم العلم likewise,
//    فيه أخطاء/mit Fehlern/يرجى التعديل not_sent; staff
//    حضرت متأخرة/تأخرت/kam zu spät showed absence and
//    انصرفت مبكرا/مشيت بدري/ging früher likewise; absence
//    إجازة أمومة/وفاة/ظروف صحية/مرض/krank/إذن undefined;
//    scope يوم دراسي كامل/ganzer Schultag and الحصة الأولى/
//    erste Stunde undefined; complaint تم حل الشكوى counted
//    pending; action-plan أنجزناها/كملناها counted active;
//    note schülerinnen vanished from the student tab.
//    (half-day scope + action-plan cancelled untouched.)
{
  for (const s of ['تم إرسالها إليه', 'أرسلتها', 'بعته', 'بعتها',
    'verschickt', 'abgesandt', 'قيد الإرسال', 'جاري المراجعة',
    'wird geprüft'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['استلمته', 'وصلني', 'zur Kenntnis genommen',
    'تم العلم', 'علمت به'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['فيه أخطاء', 'mit Fehlern', 'zur Überarbeitung',
    'يرجى التعديل'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['حضرت متأخرة', 'وصلت متأخرة', 'تأخرت',
    'kam zu spät', 'verspätete Ankunft'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['انصرفت مبكرا', 'غادرت مبكرة', 'مشيت بدري',
    'ging früher', 'früher weg', 'vorzeitiges Gehen'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['إجازة أمومة', 'Mutterschutz', 'وفاة',
    'حالة وفاة', 'ظروف صحية', 'مرض', 'krank', 'Krankheit',
    'إذن', 'بإذن مسبق', 'mit Erlaubnis'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('unentschuldigt gefehlt'), 'unexcused');
  for (const s of ['يوم دراسي كامل', 'ganzer Schultag', 'كل اليوم',
    'den ganzen Schultag'])
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  for (const s of ['ثاني حصة', 'ثالث حصة', 'الحصة الأولى',
    'الحصة الأخيرة', 'erste Stunde', 'letzte Stunde', 'حصتين فقط'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  for (const s of ['تم حل الشكوى', 'أغلقت نهائيا', 'انتهت الشكوى',
    'تمت معالجتها', 'عالجتها'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنجزناها', 'تم إنجازها بنجاح', 'انتهينا منها',
    'كملناها', 'أكملتها'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  assert.equal(normalizeSchoolNoteType('schülerinnen'), 'student');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بعته' }, { id: 'w2', status: 'verschickt' },
      { id: 'w3', status: 'استلمته' }, { id: 'w4', status: 'فيه أخطاء' },
    ],
    stageReports: [
      { id: 'r1', status: 'بعتها' }, { id: 'r2', status: 'abgesandt' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'حضرت متأخرة', absenceScope: 'يوم دراسي كامل', absenceStatus: 'إجازة أمومة' },
      { id: 'a2', type: 'مشيت بدري', absenceScope: 'الحصة الأولى', absenceStatus: 'krank' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم حل الشكوى' }],
    actionPlans: [
      { id: 'p1', status: 'أنجزناها' }, { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search against the REAL SettingsView keyword
//    strings: farbe/خط/schrift/font, vibration/ton, لقاء/
//    جدول/termin, مجلد/تنزيلات/dateien, aufnahmen, geld/
//    bargeld, خصوصية/privatsphäre/datenschutz (the R37
//    datenschutz->password mapping was dead against the real
//    danger keywords, which carry no password), sicherungs-
//    kopie, besuch/زيارة, nachricht/vorlage, benutzername,
//    adressbuch, versionsnummer/تحديث, أعطال/fehler,
//    اقتباس/zitat, hosting never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const backup = 'backup restore export import data health cleanup reset delete نسخ احتياطي استعادة بيانات حذف تنظيف';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const messages = 'messages whatsapp templates parent homework attendance zapfast external app desktop رسائل قوالب واتساب أولياء أمور زاب فاست كمبيوتر';
  const zoom = 'zoom calendar meetings google زووم تقويم اجتماعات';
  const grain = 'zoom grain calendar meetings recordings sync google تكامل زووم جراين تقويم تسجيلات اجتماعات';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const motivation = 'motivation inspiration gratitude quotes daily تحفيز امتنان عبارات تشجيع يومي';
  const profile = 'profile teacher name email schedule hours currency ملف شخصي اسم معلم ساعات عمل عملة';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const contacts = 'contacts google android unify klasse phone mom جهات اتصال أرقام هواتف توحيد';
  const about = 'about version build wizard developer update حول التطبيق إصدار نسخة مطور معالج';
  const repair = 'repair maintenance health cleanup duplicate إصلاح صيانة فحص سلامة تنظيف مكرر';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const cases: Array<[string, string]> = [
    [theme, 'farbe'], [theme, 'خط'], [theme, 'schrift'], [theme, 'font'],
    [notif, 'vibration'], [notif, 'ton'], [notif, 'اهتزاز'],
    [zoom, 'لقاء'], [zoom, 'جدول'], [zoom, 'termin'],
    [files, 'مجلد'], [files, 'تنزيلات'], [files, 'dateien'],
    [grain, 'aufnahmen'], [grain, 'صوتيات'],
    [pay, 'geld'], [pay, 'bargeld'],
    [danger, 'خصوصية'], [danger, 'privatsphäre'], [danger, 'datenschutz'],
    [backup, 'sicherungskopie'], [sync, 'verbindung'],
    [school, 'besuch'], [school, 'زيارة'],
    [messages, 'nachricht'], [messages, 'vorlage'],
    [profile, 'benutzername'], [contacts, 'adressbuch'],
    [about, 'versionsnummer'], [about, 'تحديث'],
    [repair, 'أعطال'], [repair, 'fehler'],
    [motivation, 'اقتباس'], [motivation, 'zitat'],
    [cloud, 'hosting'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: em-dash/horizontal-bar minus spellings and
//    heavy-plus/broken-bar/double-vertical starters hid the
//    formula; fullwidth delimiters (；，｜) and broken bar
//    split the row unquoted in NFKC-folding parsers;
//    noncharacters (U+FDD0–FDEF, U+FFFE/U+FFFF) survived ICS
//    text and hid a CSV formula as a prefix.
{
  for (const c of ['\u2014', '\u2015', '\u2795', '\u00A6', '\u2016'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`,
      c.codePointAt(0)!.toString(16));
  for (const s of ['x\uFF1B=cmd', 'x\uFF0C=cmd', 'x\uFF5C=cmd', 'x\u00A6=cmd'])
    assert.ok(escapeCsvCell(s).startsWith('"'), `quoted: ${s}`);
  for (const c of ['\uFDD0', '\uFDEF', '\uFFFE', '\uFFFF']) {
    assert.equal(escapeIcsText(`a${c}b`), 'ab',
      c.codePointAt(0)!.toString(16));
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`,
      c.codePointAt(0)!.toString(16));
  }
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: Hebrew final forms typed as their
//    regular letter (ך/ן/ף/ץ — only ם was known), stroke
//    letters ĸ/ƒ/ƀ/ƈ/ƌ/ƚ/ƞ/Ƥ/Ƭ typed as their base, and
//    Kurdish ە/ۆ/ێ typed ه/و/ي read as wrong password.
{
  const pairs: Array<[string, string]> = [
    ['passך123', 'passכ123'], ['passן123', 'passנ123'],
    ['passף123', 'passפ123'], ['passץ123', 'passצ123'],
    ['passĸ123', 'passk123'], ['passƒ123', 'passf123'],
    ['passƀ123', 'passb123'], ['passƈ123', 'passc123'],
    ['passƌ123', 'passd123'], ['passƚ123', 'passl123'],
    ['passƞ123', 'passn123'], ['passƤ123', 'passP123'],
    ['passƬ123', 'passT123'], ['passە123', 'passه123'],
    ['passۆ123', 'passو123'], ['passێ123', 'passي123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
  // Reverse direction: set plain, typed with the stroke letter.
  const enc = await encryptBackupData({ a: 2 }, 'passk123');
  assert.deepEqual(await decryptBackupData(enc, 'passĸ123'), { a: 2 });
}

// 8) R38b resurrection: تمت إزالته/محذوف من النظام/تم الحذف/
//    انمسح/نهائياً forms, aus dem System gelöscht/in den
//    Papierkorb/trash-can/permanently removed, forever-archive
//    spellings, *Record/tombstoned/recycleBin flags, removed/
//    trashed/purge stamps and VS16/تمام/jawohl boolish restored
//    live/active. (inactive/cancelled/hidden untouched.)
{
  for (const s of ['تمت إزالته', 'تمت إزالتها', 'محذوف من النظام',
    'حذف من النظام', 'تم حذفه من النظام', 'تم الحذف',
    'تم الحذف نهائيا', 'انمسح', 'اتمسحت', 'محذوف نهائياً',
    'حذف نهائيا', 'محذوفة نهائيا', 'aus dem System gelöscht',
    'in den Papierkorb', 'trash-can', 'permanently removed',
    'removed forever', 'gelöscht für immer',
    'endgültig vernichtet', 'ausgelöscht', 'getilgt', 'radiert'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const s of ['مؤرشف للأبد', 'أرشفة نهائية', 'تمت أرشفتها',
    'أرشفناه', 'archiviert für immer', 'dauerhaft archiviert',
    'ins Archiv', 'im Archiv abgelegt', 'في الأرشيف نهائيا',
    'مخزن نهائيا'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  for (const f of ['isRemovedRecord', 'removedRecord',
    'isTrashedRecord', 'deleteFlag', 'tombstoned', 'isTombstoned',
    'inTrashCan', 'isInTrashCan', 'recycleBin', 'isRecycleBin'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['isArchivedRecord', 'archiveRecord', 'isRetiredRecord'])
    assert.equal(normalizeArchivedState({ [f]: true }).archived, true, f);
  for (const f of ['removedTimestamp', 'trashedTimestamp',
    'deletedDateTime', 'deletionTime', 'removalTime',
    'purgeTimestamp', 'datePurged', 'dateErased', 'erasedDate',
    'voidedDate', 'dateVoided'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const f of ['archivedOn', 'archiveOn', 'retiredOn', 'shelvedOn'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['✔️', '☑️', 'تمام', 'أكيد', 'jawohl', 'sí',
    'sim', 'evet', 'yep', 'yeah', '01.0', '1,0'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'f' }).deleted, false);
  assert.equal(isHodRecordDeleted({ status: 'تمت إزالته' }), true);
  assert.equal(isHodRecordDeleted({ status: 'trash-can' }), true);
  assert.equal(isHodRecordDeleted({ isTombstoned: true }), true);
  assert.equal(isHodRecordDeleted({ removedTimestamp: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ deleted: 'تمام' }), true);
}

// 9) R38b MCP keys: mexc/gate/bitget accounts, wallet-provider
//    addresses, skype/zoom/teams/slack/notion/figma usernames
//    and revolutHandle survived.
{
  const leak = ('mexcAccount gateAccount bitgetAccount '
    + 'rainbowAddress coinbaseWalletAddress binanceWalletAddress '
    + 'okxWalletAddress ledgerWalletAddress trezorWalletAddress '
    + 'skypeUsername zoomUsername teamsUsername slackUsername '
    + 'notionUsername figmaUsername revolutHandle').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    walletName: 'keep', teamsName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.teamsName, 'keep');
}

// 10) R38b MCP free text: رمز الباب/رقم حساب البنك/رقم الهوية/
//     رمز الشبكة اللاسلكية/كلمة سر الخزنة and Haustürcode/
//     Eingangscode/Safe-Kombination/Bankkontonummer/IBAN-Nummer/
//     Mädchenname der Mutter/Reisepassnummer/Ausweisnummer/
//     WLAN-Schlüssel labels leaked; spotify/medium/substack/
//     patreon/ko-fi/buymeacoffee/wa.me/trello/airtable hosts
//     leaked scheme-less.
{
  for (const t of ['رمز الباب: 4321', 'Haustürcode: 4321',
    'Eingangscode: 4321', 'Eintrittscode: 4321',
    'Safe-Kombination: 4321', 'Tresorkombination: 4321',
    'رقم حساب البنك: 4321', 'Bankkontonummer: 4321',
    'Kontonummer: 4321', 'IBAN-Nummer: 4321',
    'Mädchenname der Mutter: Fluffy', 'Reisepassnummer: 4321',
    'رقم الهوية: 4321', 'Ausweisnummer: 4321',
    'رقم بطاقة الهوية: 4321', 'WLAN-Schlüssel: 4321',
    'رمز الشبكة اللاسلكية: 4321', 'كلمة سر الخزنة: 4321'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Kontonummer is required'),
    'Kontonummer is required');
  const hosts = ['spotify.com/user/abdo', 'medium.com/@abdo',
    'substack.com/@abdo', 'patreon.com/abdo', 'ko-fi.com/abdo',
    'buymeacoffee.com/abdo', 'wa.me/201234567890',
    'trello.com/b/abdo', 'airtable.com/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo')
      && !redactLinks(h).includes('201234567890'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 11) R38b supervision enums: weekly بعتناه/أرسلناه/قيد التدقيق/
//     eingesandt reset to not_sent (resend risk), استلمناه/
//     وصلتنا/تم استلامها likewise, يحتاج إعادة/مطلوب تعديل/
//     Korrektur nötig not_sent; staff وصل متأخراً/تأخر في
//     الحضور/verspätet erschienen showed absence and انصرف
//     مبكراً/غادر قبل الموعد/früh weggegangen likewise; absence
//     إجازة بدون راتب read UNEXCUSED (بدون substring) and
//     إجازة اعتيادية/سنوية/Urlaub/Elternzeit/حج/عمرة/زواج
//     undefined; complaint تم حل المشكلة/انحلت counted
//     pending; action أنهيناها/كملتها/تم تنفيذها counted
//     active; note schuelerinnen/gruppen vanished.
//     (half-day scope untouched — product call.)
{
  for (const s of ['بعتناه', 'أرسلناه', 'تم إرسالها للمراجعة',
    'قيد التدقيق', 'eingesandt'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['استلمناه', 'وصلتنا', 'تم استلامها'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['يحتاج إعادة', 'لازم يتعدل', 'مطلوب تعديل',
    'bitte korrigieren', 'Korrektur nötig'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  for (const s of ['وصل متأخراً', 'تأخر في الحضور',
    'متأخر عن الحضور', 'verspätet erschienen',
    'zu spät erschienen'])
    assert.equal(normalizeStaffAttendanceType(s), 'late_arrival', s);
  for (const s of ['انصرف مبكراً', 'غادر قبل الموعد',
    'مشي قبل نهاية اليوم', 'früh weggegangen', 'vorzeitig weg'])
    assert.equal(normalizeStaffAttendanceType(s), 'early_leave', s);
  for (const s of ['إجازة بدون راتب', 'إجازة اعتيادية',
    'إجازة سنوية', 'Urlaub', 'Erholungsurlaub', 'Sonderurlaub',
    'Elternzeit', 'حج', 'عمرة', 'زواج', 'Hochzeit'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  assert.equal(normalizeAbsenceStatus('بدون عذر'), 'unexcused');
  for (const s of ['تم حل المشكلة', 'انحلت', 'اتحلت',
    'gelöst worden', 'erledigt worden'])
    assert.equal(isParentComplaintResolved({ status: s }), true, s);
  for (const s of ['أنهيناها', 'كملتها', 'تم تنفيذها', 'نفذناها',
    'durchgeführt'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(normalizeSchoolNoteType('schuelerinnen'), 'student');
  assert.equal(normalizeSchoolNoteType('gruppen'), 'class');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'بعتناه' }, { id: 'w2', status: 'eingesandt' },
      { id: 'w3', status: 'استلمناه' }, { id: 'w4', status: 'يحتاج إعادة' },
    ],
    stageReports: [
      { id: 'r1', status: 'أرسلناه' }, { id: 'r2', status: 'تم استلامها' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصل متأخراً', absenceStatus: 'إجازة بدون راتب' },
      { id: 'a2', type: 'انصرف مبكراً', absenceStatus: 'Urlaub' },
      { id: 'a3', type: 'غياب', absenceStatus: 'بدون عذر' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم حل المشكلة' }],
    actionPlans: [
      { id: 'p1', status: 'أنهيناها' }, { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused', 'unexcused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 12) R38b settings search vs real keywords: nachtmodus/
//     وضع ليلي, schriftgröße/تكبير الخط (font mapping dead
//     against theme keywords), herunterladen, daten löschen,
//     koppeln (pairing dead vs pair), wolke, besuche.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين';
  const sync = 'sync devices pair pin qr مزامنة أجهزة ربط رمز اقتران';
  const cloud = 'cloud google firebase homework online domain sync sha1 سحابة واجبات أونلاين جوجل دومين';
  const school = 'school hod periods arrival departure schedule مدرسة قسم حصص حضور انصراف جدول';
  const cases: Array<[string, string]> = [
    [theme, 'nachtmodus'], [theme, 'وضع ليلي'],
    [theme, 'schriftgröße'], [theme, 'schriftgroesse'],
    [theme, 'تكبير الخط'], [files, 'herunterladen'],
    [danger, 'daten löschen'], [sync, 'koppeln'],
    [cloud, 'wolke'], [school, 'besuche'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 13) R38b CSV/ICS: underscore/middle-dot prefixes hid the
//     formula; heavy-minus/multiply/divide starters hid it;
//     fullwidth colon/question/ideographic-comma/full-stop and
//     middle-dot/bullet split the row unquoted; U+FFFD
//     survived ICS text and hid a CSV formula.
{
  for (const cp of [0xFE4D, 0xFE4E, 0xFE4F, 0xFF3F, 0x203F,
    0x2040, 0x2054, 0xFE33, 0xFE34, 0xFF65, 0x00B7, 0x0387,
    0x16EB, 0x16EC, 0x16ED, 0x2027, 0x22C5, 0x30FB, 0xFF0E,
    0xFF61, 0xFFFD]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, cp.toString(16));
  }
  for (const c of ['\u2796', '\u2797', '\u2716', '\u2715', '\u2573',
    '\u29D6', '\u29D7', '\u2A2F', '\u2A30', '\uFF3D', '\uFF3C',
    '\u29F5', '\u29F8', '\uFF0F', '\u2044', '\u2215', '\u29F6'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`,
      c.codePointAt(0)!.toString(16));
  for (const s of ['x\uFF1A=cmd', 'x\uFF1F=cmd', 'x\u3001=cmd',
    'x\uFF0E=cmd', 'x\u00B7=cmd', 'x\u2022=cmd'])
    assert.ok(escapeCsvCell(s).startsWith('"'), `quoted: ${s}`);
  assert.equal(escapeIcsText('a\uFFFDb'), 'ab');
  assert.equal(escapeCsvCell('plain'), 'plain');
}

// 14) R38b backup password: letterlike symbols with no NFKC
//     decomposition (℮/ℇ/℗/℞/℟/℣/℥/℩/Ⅎ/℻/ℼ/ℽ/ℾ/ℿ) typed
//     as their plain reading read as wrong password.
{
  const pairs: Array<[string, string]> = [
    ['pass℮123', 'passe123'], ['passℇ123', 'passe123'],
    ['pass℗123', 'passP123'], ['pass℞123', 'passRx123'],
    ['pass℟123', 'passR123'], ['pass℣123', 'passV123'],
    ['pass℥123', 'passoz123'], ['pass℩123', 'passi123'],
    ['passℲ123', 'passF123'], ['pass℻123', 'passFAX123'],
    ['passℼ123', 'passpi123'], ['passℽ123', 'passgamma123'],
    ['passℾ123', 'passGamma123'], ['passℿ123', 'passPi123'],
  ];
  for (const [set, typed] of pairs) {
    const enc = await encryptBackupData({ a: 1 }, set);
    assert.deepEqual(await decryptBackupData(enc, typed), { a: 1 }, set);
  }
  const enc = await encryptBackupData({ a: 2 }, 'passRx123');
  assert.deepEqual(await decryptBackupData(enc, 'pass℞123'), { a: 2 });
}

console.log('review23Round38SettingsMcp20261221: all checks passed');
