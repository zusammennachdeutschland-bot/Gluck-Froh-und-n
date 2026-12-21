import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText, foldIcsLine } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceStatus, normalizeAbsenceScope, normalizeSchoolNoteType,
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';
import { mergeComplaintSources } from '../utils/complaintMerge';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';

/** Review23 ROUND35 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round35SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Raw .deleted grep of the owned area: TeacherAttendanceModal
//    double-cover check, SchoolLessonNotesModal (hod students +
//    notes), SchoolTodayCard note badges, hodVisitMigration
//    tombstone monotonicity and complaintMerge deletion
//    monotonicity read the raw flag — deleted:'false' hid live
//    records while isDeleted/deletedAt/status:'deleted'/
//    deleted:'نعم' resurrected / never tombstoned.
{
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const p of ['../components/TeacherAttendanceModal.tsx',
    '../components/SchoolLessonNotesModal.tsx',
    '../components/SchoolTodayCard.tsx',
    '../utils/hodVisitMigration.ts', '../utils/complaintMerge.ts']) {
    const src = read(p);
    assert.ok(!/\.(deleted)\b(?!\s*[:=])/.test(
      src.replace(/deleted:\s*(true|false)/g, '').replace(/\.deletedAt/g, '')
        .replace(/isHodRecordDeleted\([^)]*\)/g, '')),
      `${p} still reads raw .deleted`);
  }
  // Behaviour: a variant tombstone in either complaint store kills
  // the live copy; deleted:'false' keeps it. Same for visit
  // migration (same id and composite key).
  assert.equal(mergeComplaintSources(
    [{ id: 'c1', deleted: 'نعم' } as any],
    [{ id: 'c1' } as any]).length, 0);
  assert.equal(mergeComplaintSources(
    [{ id: 'c1', deleted: 'false' } as any],
    [{ id: 'c1' } as any]).length, 1);
  const migrated: any[] = mergeHodVisitMigration(
    [{ id: 'v1', teacherId: 't1' } as any],
    [{ id: 'v1', teacherId: 't1', isDeleted: true } as any]);
  assert.equal(migrated[0].deleted, true);
  const migrated2: any[] = mergeHodVisitMigration(
    [{ id: 'v1', teacherId: 't1', className: '5A', date: '2026-12-01', periodNumber: 2 } as any],
    [{ id: 'v2', teacherId: 't1', className: '5A', date: '2026-12-01', periodNumber: 2, deleted: 'false' } as any]);
  assert.ok(!migrated2[0].deleted);
}

// 2) Backup resurrection: snake_case spellings (deleted_at /
//    archived_at / is_deleted / is_archived / soft_deleted_at),
//    bin/recycle family (binned/in_bin/recycle_bin/recycled,
//    isBinned/inBin/binnedAt), Arabic سلة المهملات/في السلة/
//    تم مسحه/مؤرشفه/بالأرشيف and German Papierkorb/geloescht/
//    abgelegt/archiv/in-archive/archive restored live/active.
//    (inactive/cancelled/hidden/disabled/archivedBatchAt untouched.)
{
  for (const s of ['binned', 'in_bin', 'recycle_bin', 'recycled',
    'سلة المهملات', 'في السلة', 'تم مسحه', 'papierkorb',
    'im papierkorb', 'geloescht'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['isBinned', 'binned', 'inBin', 'isRecycled', 'is_deleted'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['deleted_at', 'soft_deleted_at', 'binnedAt', 'recycledAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const s of ['archive', 'in-archive', 'archiv', 'abgelegt',
    'مؤرشفه', 'بالأرشيف'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState({ is_archived: true }).archived, true);
  assert.equal(normalizeArchivedState({ archived_at: '2026-12-01' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted_at: 'false' }).deleted, false);
  assert.equal(normalizeArchivedState({ is_deleted: false }).deleted, false);
  assert.equal(normalizeArchivedState({ archived_at: 'null' }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', deleted_at: '2026-12-01' },
      { id: 's2', name: 'B', status: 'binned' },
      { id: 's3', name: 'C', archived_at: '2026-12-01' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'binned' }), true);
  assert.equal(isHodRecordDeleted({ deleted_at: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ is_deleted: true }), true);
  assert.equal(isHodRecordDeleted({ deleted_at: 'false' }), false);
}

// 3) MCP keys: payment handles beyond R34 (revolut/zelle/monzo/
//    bunq/n26/chime/apple+google+samsung pay, metamask/trust
//    wallet), social profiles (threads/bluesky/mastodon/reddit/
//    twitch/spotify/github/gitlab/behance/medium/substack/
//    patreon), pickup/dismissal/locker/safe/vault/wifi codes,
//    beneficiary/recipient/payout/refund emails+accounts, device
//    serials (watch/tablet/laptop/phone/sim), esim/bluetooth/wifi
//    mac, backup/download/documents/home/appdata/cache/temp/
//    absolute/full/real paths and teams/webex/jitsi/slack/signal/
//    calendly/padlet/kahoot/schoology/seesaw/classdojo urls
//    survived. (address/DOB/medical/salary/family/lat-long
//    untouched — product call.)
{
  const leak = ('revolutTag revolutUsername zelleEmail zelleNumber '
    + 'monzoMe bunqAccount n26Account chimeAccount applePayId '
    + 'googlePayId samsungPayId metamaskAddress trustWalletAddress '
    + 'threadsProfile blueskyProfile mastodonProfile redditProfile '
    + 'twitchProfile spotifyProfile githubProfile gitlabUsername '
    + 'behanceUsername mediumUsername substackUrl patreonUrl '
    + 'pickupCode dismissalCode lockerCombination safeCombination '
    + 'vaultCode wifiCode hotspotCode beneficiaryEmail recipientEmail '
    + 'payoutEmail refundAccount watchSerial tabletSerial '
    + 'laptopSerial phoneSerial simSerial esimId bluetoothId '
    + 'wifiMac ethernetMac backupPath downloadPath documentsPath '
    + 'homeDirectory appDataPath cachePath tempPath absolutePath '
    + 'fullPath realPath teamsUrl webexUrl jitsiUrl slackUrl '
    + 'signalUrl calendlyUrl padletUrl kahootUrl schoologyLink '
    + 'seesawLink classdojoLink').split(' ');
  const obj: any = { name: 'keep', walletName: 'keep', profileName: 'keep',
    linkCount: 2, noteText: 'keep', hostName: 'keep', cardName: 'keep',
    deviceName: 'keep', courseName: 'keep', sessionNumber: 4,
    calendarName: 'keep', taxRate: 5, sortOrder: 6, bankName: 'keep',
    examTitle: 'keep', fileName: 'keep', storageUsed: 7,
    qrEnabled: true, pickupTime: 'keep', lockerNumber: 3,
    teamsName: 'keep', pathName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.name, 'keep');
  assert.equal(out.pickupTime, 'keep');
  assert.equal(out.lockerNumber, 3);
  assert.equal(out.teamsName, 'keep');
  assert.equal(out.pathName, 'keep');
  assert.equal(out.storageUsed, 7);
}

// 4) MCP free text: pickup/dismissal/wifi/hotspot code, safe
//    combination, security question/answer, account number and
//    Arabic كود الاستلام/كود الخزانة/كود الواي فاي/رقم الحساب/
//    إجابة سؤال الأمان labels leaked; profile/payment hosts
//    (threads.net/bsky.app/reddit.com/twitch.tv/github.com/
//    revolut.me/paypal.me/cash.app/venmo.com/monzo.me) leaked
//    scheme-less.
{
  for (const t of ['pickup code: 4321', 'dismissal code: 4321',
    'wifi code: ABC123', 'hotspot code: ABC123',
    'safe combination: 12-34-56', 'security answer: Fluffy',
    'account number: 123456789', 'كود الاستلام: 4321',
    'كود الخزانة: 4321', 'كود الواي فاي: ABC123',
    'رقم الحساب: 123456789', 'إجابة سؤال الأمان: فلافي'])
    assert.ok(!/(4321|ABC123|12-34-56|Fluffy|123456789|فلافي)/
      .test(redactLinks(t)), `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('pickup code is required'),
    'pickup code is required');
  const hosts = ['threads' + '.net/@abdo', 'bsky' + '.app/profile/abdo',
    'reddit' + '.com/user/abdo', 'twitch' + '.tv/abdo',
    'github' + '.com/abdo', 'revolut' + '.me/abdo',
    'paypal' + '.me/abdo', 'cash' + '.app/$abdo',
    'venmo' + '.com/abdo', 'monzo' + '.me/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 5) Supervision enums: weekly-plan تمت قراءته/قرأته/gelesen/
//    angesehen reset to not_sent (resend risk), تم رفعه/مرفوع/
//    hochgeladen likewise, غير مقبول/فيه ملاحظات/nicht
//    akzeptiert likewise; stage-report same restored draft;
//    staff-attendance وصل متأخر/حضر متأخراً/zu spät gekommen
//    showed absence, غادر مبكراً/مشي قبل الموعد/vorzeitig
//    verlassen showed absence; absence status عذر طبي/إجازة
//    مرضية/krankgemeldet/ärztlich entschuldigt undefined and
//    ohne Erlaubnis/unentschuldigtes Fehlen showed excused;
//    scope فترتين/einzelne Stunde lesson and اليوم الدراسي
//    كامل/den ganzen Tag/ganztägige full-day undefined; note
//    type تلميذات/مجموعات vanished from their tabs; complaint
//    gelöst/behoben/تم إغلاق الشكوى counted pending; action-
//    plan أنجزت/تم إنجازها/خلصت/fertiggestellt counted active.
//    (half-day scope + action-plan ملغي/متوقفة untouched.)
{
  assert.equal(normalizeWeeklyPlanStatus('تمت قراءته'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('قرأته'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('gelesen'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('angesehen'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('تم رفعه'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('مرفوع'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('hochgeladen'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('غير مقبول'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('فيه ملاحظات'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('nicht akzeptiert'), 'issue');
  assert.equal(normalizeStaffAttendanceType('وصل متأخر'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('حضر متأخراً'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('zu spät gekommen'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('غادر مبكراً'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('مشي قبل الموعد'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('vorzeitig verlassen'), 'early_leave');
  assert.equal(normalizeAbsenceStatus('عذر طبي'), 'excused');
  assert.equal(normalizeAbsenceStatus('إجازة مرضية'), 'excused');
  assert.equal(normalizeAbsenceStatus('krankgemeldet'), 'excused');
  assert.equal(normalizeAbsenceStatus('ärztlich entschuldigt'), 'excused');
  assert.equal(normalizeAbsenceStatus('ohne Erlaubnis'), 'unexcused');
  assert.equal(normalizeAbsenceStatus('unentschuldigtes Fehlen'), 'unexcused');
  assert.equal(normalizeAbsenceScope('فترتين'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('einzelne Stunde'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('اليوم الدراسي كامل'), 'full_day');
  assert.equal(normalizeAbsenceScope('den ganzen Tag'), 'full_day');
  assert.equal(normalizeAbsenceScope('ganztägige'), 'full_day');
  assert.equal(normalizeSchoolNoteType('تلميذات'), 'student');
  assert.equal(normalizeSchoolNoteType('مجموعات'), 'class');
  assert.equal(isParentComplaintResolved({ status: 'gelöst' }), true);
  assert.equal(isParentComplaintResolved({ status: 'behoben' }), true);
  assert.equal(isParentComplaintResolved({ status: 'تم إغلاق الشكوى' }), true);
  assert.equal(isActionPlanActive({ status: 'أنجزت' }), false);
  assert.equal(isActionPlanActive({ status: 'تم إنجازها' }), false);
  assert.equal(isActionPlanActive({ status: 'خلصت' }), false);
  assert.equal(isActionPlanActive({ status: 'fertiggestellt' }), false);
  assert.equal(isActionPlanActive({ status: 'قيد التنفيذ' }), true);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تمت قراءته' }, { id: 'w2', status: 'gelesen' },
      { id: 'w3', status: 'تم رفعه' }, { id: 'w4', status: 'غير مقبول' },
    ],
    stageReports: [
      { id: 'r1', status: 'تمت قراءته' }, { id: 'r2', status: 'hochgeladen' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'وصل متأخر', absenceScope: 'اليوم الدراسي كامل', absenceStatus: 'عذر طبي' },
      { id: 'a2', type: 'zu spät gekommen', absenceScope: 'فترتين', absenceStatus: 'ohne Erlaubnis' },
      { id: 'a3', type: 'غادر مبكراً', absenceScope: 'den ganzen Tag' },
    ],
    parentComplaints: [
      { id: 'c1', status: 'behoben' }, { id: 'c2', status: 'تم إغلاق الشكوى' },
    ],
    actionPlans: [
      { id: 'p1', status: 'خلصت' }, { id: 'p2', status: 'fertiggestellt' },
      { id: 'p3', status: 'قيد التنفيذ' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'confirmed', 'sent', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'late_arrival', 'early_leave']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', 'full_day']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'unexcused', undefined]);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['resolved', 'resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'RESOLVED', 'ACTIVE']);
}

// 6) Settings search: Arabic/German synonyms of the real keywords
//    never matched (جرس/glocke, خلفية/hintergrund, محفظة/
//    geldbörse, حوالة/überweisung, لقاءات, مجلدات/ordner,
//    اقتباسات/zitate, استضافة, رسالة/nachrichten, فيديوهات,
//    vorlagen, arbeitsblätter, drucken, stundenplan, ankunft,
//    abfahrt).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['notifications alerts alarm sound reminder bell إشعارات', 'جرس'],
    ['notifications alerts alarm sound reminder bell إشعارات', 'glocke'],
    ['theme appearance color accent dark light ثيم لون مظهر', 'خلفية'],
    ['theme appearance color accent dark light ثيم لون مظهر', 'hintergrund'],
    ['payment finance instapay bank transfer دفع مالية تحويل', 'محفظة'],
    ['payment finance instapay bank transfer دفع مالية تحويل', 'geldbörse'],
    ['payment finance instapay bank transfer دفع مالية تحويل', 'حوالة'],
    ['payment finance instapay bank transfer دفع مالية تحويل', 'überweisung'],
    ['zoom calendar meetings google زووم تقويم اجتماعات', 'لقاءات'],
    ['files downloads pdf certificates worksheets archive folder ملفات', 'مجلدات'],
    ['files downloads pdf certificates worksheets archive folder ملفات', 'ordner'],
    ['motivation inspiration gratitude quotes daily تحفيز عبارات', 'اقتباسات'],
    ['motivation inspiration gratitude quotes daily تحفيز عبارات', 'zitate'],
    ['cloud google firebase homework online domain sync سحابة', 'استضافة'],
    ['messages whatsapp templates parent رسائل قوالب', 'رسالة'],
    ['messages whatsapp templates parent رسائل قوالب', 'nachrichten'],
    ['messages whatsapp templates parent رسائل قوالب', 'vorlagen'],
    ['zoom grain calendar meetings recordings sync تسجيلات', 'فيديوهات'],
    ['files downloads pdf certificates worksheets archive folder طباعة', 'arbeitsblätter'],
    ['files downloads pdf certificates worksheets archive folder طباعة', 'drucken'],
    ['school hod periods arrival departure schedule مدرسة جدول', 'stundenplan'],
    ['school hod periods arrival departure schedule مدرسة جدول', 'ankunft'],
    ['school hod periods arrival departure schedule مدرسة جدول', 'abfahrt'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 7) CSV/ICS: superscript/subscript formula starters (⁺ ⁻ ⁼
//    ₊ ₋ ₌ — NFKC folds them to + - =) and Mongolian free-
//    variation-selector prefixes (U+180B–180D) hid the formula;
//    ICS text kept U+180B–180D and musical format controls
//    (U+1D173–1D17A) the CSV guard already strips, and folding
//    split the transgender sign (U+26A7) from its base.
{
  for (const c of ['\u207A', '\u207B', '\u207C', '\u208A', '\u208B', '\u208C'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`, c);
  for (const c of ['\u180B', '\u180C', '\u180D'])
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, c);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('a\u180Bb\u180Cc\u180Dd'), 'abcd');
  assert.equal(escapeIcsText('a\u{1D173}b\u{1D17A}c'), 'abc');
  assert.equal(escapeIcsText('plain text'), 'plain text');
  const line = 'X'.repeat(72) + '\u{1F3F3}\u26A7 sign';
  const folded = foldIcsLine(line);
  assert.ok(!folded.split('\r\n').some((p) => /^ \u26A7/u.test(p)),
    `transgender sign split: ${JSON.stringify(folded)}`);
  assert.equal(folded.replace(/\r\n /g, ''), line);
}

// 8) Backup password: Urdu ھ/ے typed ه/ي, retroflex ٹ/ڈ/ڑ typed
//    ت/د/ر, ⭐ typed ★, ✔ typed ✓ and Greek final sigma ς typed
//    σ spellings of the same password read as wrong password.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'passھے123');
  assert.equal(await decryptBackupData(enc, 'passهي123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'passٹڈڑ');
  assert.equal(await decryptBackupData(enc2, 'passتدر'), '{"a":2}');
  const enc3 = await encryptBackupData(JSON.stringify({ a: 3 }), 'pass⭐123');
  assert.equal(await decryptBackupData(enc3, 'pass★123'), '{"a":3}');
  const enc4 = await encryptBackupData(JSON.stringify({ a: 4 }), 'pass✔123');
  assert.equal(await decryptBackupData(enc4, 'pass✓123'), '{"a":4}');
  const enc5 = await encryptBackupData(JSON.stringify({ a: 5 }), 'passς123');
  assert.equal(await decryptBackupData(enc5, 'passσ123'), '{"a":5}');
}

console.log('review23Round35SettingsMcp20261221: all checks passed');
