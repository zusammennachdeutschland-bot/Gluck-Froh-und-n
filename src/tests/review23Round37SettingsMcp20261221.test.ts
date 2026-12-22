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
  isHodRecordDeleted, isActionPlanActive, isParentComplaintResolved,
} from '../utils/hodRecordUtils';

/** Review23 ROUND37 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round37SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: permanent/force-delete spellings
//    (status + flag + stamp), Arabic محذوف نهائيا/حذف نهائي,
//    German endgültig/dauerhaft gelöscht, أرشيف/في الارشيف/
//    مؤرشف نهائيا/endgültig archiviert/stillgelegt/ausgemustert,
//    and boolish t/✓/صح/wahr/١ restored live/active.
//    (inactive/cancelled/hidden/disabled/archivedBatchAt and
//    pending/marked-for-deletion untouched — product calls.)
{
  for (const s of ['permanent_delete', 'force_deleted',
    'forceDeleted', 'محذوف نهائيا', 'حذف نهائي',
    'تم حذفه نهائيا', 'endgültig gelöscht',
    'dauerhaft gelöscht'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['forceDeleted', 'isForceDeleted'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['forceDeletedAt', 'permanentlyDeletedAt',
    'deletedTimestamp'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  for (const s of ['أرشيف', 'في الارشيف', 'مؤرشف نهائيا',
    'endgültig archiviert', 'stillgelegt', 'ausgemustert'])
    assert.equal(normalizeArchivedState({ status: s }).archived, true, s);
  assert.equal(normalizeArchivedState({ permanentlyArchived: true }).archived, true);
  for (const f of ['archivedTimestamp', 'dateArchived', 'date_archived'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).archived, true, f);
  for (const v of ['t', 'T', '✓', '✔', 'صح', 'wahr', '١'])
    assert.equal(normalizeArchivedState({ deleted: v }).deleted, true, v);
  assert.equal(normalizeArchivedState({ deleted: 'f' }).deleted, false);
  assert.equal(normalizeArchivedState({ forceDeleted: false }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', forceDeleted: true },
      { id: 's2', name: 'B', status: 'محذوف نهائيا' },
      { id: 's3', name: 'C', status: 'أرشيف' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  assert.equal(isHodRecordDeleted({ status: 'force_deleted' }), true);
  assert.equal(isHodRecordDeleted({ status: 'محذوف نهائيا' }), true);
  assert.equal(isHodRecordDeleted({ forceDeleted: true }), true);
  assert.equal(isHodRecordDeleted({ deletedTimestamp: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ forceDeleted: false }), false);
}

// 2) MCP keys: revolut/binance/coinbase/kraken accounts,
//    ledger/trezor addresses, slack/teams user ids,
//    moodle/canvas usernames, paypalMeLink and zelleRecipient
//    survived. (address/DOB/medical/salary/family/lat-long
//    untouched — product call.)
{
  const leak = ('revolutAccount binanceAccount coinbaseAccount '
    + 'krakenAccount ledgerAddress trezorAddress slackUserId '
    + 'teamsUserId moodleUsername canvasUsername paypalMeLink '
    + 'zelleRecipient').split(' ');
  const obj: any = { name: 'keep', accountName: 'keep',
    channelName: 'keep', teamsName: 'keep', slackChannel: 'keep',
    moodleCourse: 'keep', recipientName: 'keep' };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.accountName, 'keep');
  assert.equal(out.teamsName, 'keep');
  assert.equal(out.recipientName, 'keep');
}

// 3) MCP free text: رمز/رقم الخزنة, Alarmanlage Code,
//    Tresorcode, اسم عائلة الأم and Geburtsname der Mutter
//    labels leaked; gitlab/bitbucket profile hosts leaked
//    scheme-less (github was known).
{
  for (const t of ['رمز الخزنة: 4321', 'رقم الخزنة: 4321',
    'Alarmanlage Code: 4321', 'Tresorcode: 4321',
    'اسم عائلة الأم: Fluffy', 'Geburtsname der Mutter: Fluffy'])
    assert.ok(!/(4321|Fluffy)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('Tresorcode is required'),
    'Tresorcode is required');
  const hosts = ['gitlab' + '.com/abdo', 'bitbucket' + '.org/abdo'];
  for (const h of hosts)
    assert.ok(redactLinks(h) !== h && !redactLinks(h).includes('abdo'),
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly-plan تم إرساله/أرسلته/
//    abgeschickt reset to not_sent (resend risk), وصل/empfangen
//    likewise, تحت المراجعة/in Prüfung not_sent, يحتاج تصحيح/
//    mit Anmerkungen not_sent; staff حضر متأخر (no tanween)
//    showed absence; absence شهادة مرضية/ärztliches Attest/
//    ظروف عائلية/وفاة قريب/Trauerfall undefined; scope
//    حصص اليوم/كل الحصص/alle Stunden and أول/آخر حصة
//    undefined; complaint تم حلها نهائيا counted pending;
//    action-plan خلصتها/أنهيتها counted active. (half-day
//    scope + action-plan ملغي/متوقفة untouched.)
{
  for (const s of ['تم إرساله', 'أرسلته', 'abgeschickt',
    'تحت المراجعة', 'in Prüfung'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'sent', s);
  for (const s of ['وصل', 'empfangen'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'confirmed', s);
  for (const s of ['يحتاج تصحيح', 'mit Anmerkungen'])
    assert.equal(normalizeWeeklyPlanStatus(s), 'issue', s);
  assert.equal(normalizeStaffAttendanceType('حضر متأخر'), 'late_arrival');
  for (const s of ['شهادة مرضية', 'ärztliches Attest',
    'ظروف عائلية', 'وفاة قريب', 'Trauerfall'])
    assert.equal(normalizeAbsenceStatus(s), 'excused', s);
  for (const s of ['حصص اليوم', 'كل الحصص', 'alle Stunden'])
    assert.equal(normalizeAbsenceScope(s), 'full_day', s);
  for (const s of ['أول حصة', 'آخر حصة'])
    assert.equal(normalizeAbsenceScope(s), 'lesson_based', s);
  assert.equal(isParentComplaintResolved({ status: 'تم حلها نهائيا' }), true);
  for (const s of ['خلصتها', 'أنهيتها'])
    assert.equal(isActionPlanActive({ status: s }), false, s);
  assert.equal(isActionPlanActive({ status: 'قيد المتابعة' }), true);
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تم إرساله' }, { id: 'w2', status: 'abgeschickt' },
      { id: 'w3', status: 'empfangen' }, { id: 'w4', status: 'يحتاج تصحيح' },
    ],
    stageReports: [
      { id: 'r1', status: 'تم إرساله' }, { id: 'r2', status: 'abgeschickt' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'حضر متأخر', absenceScope: 'كل الحصص', absenceStatus: 'شهادة مرضية' },
      { id: 'a2', type: 'غياب', absenceScope: 'أول حصة', absenceStatus: 'Trauerfall' },
    ],
    parentComplaints: [{ id: 'c1', status: 'تم حلها نهائيا' }],
    actionPlans: [
      { id: 'p1', status: 'خلصتها' }, { id: 'p2', status: 'قيد المتابعة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['sent', 'sent', 'confirmed', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'absence']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceStatus),
    ['excused', 'excused']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status), ['resolved']);
  assert.deepEqual(ss.actionPlans.map((p: any) => p.status),
    ['RESOLVED', 'ACTIVE']);
}

// 5) Settings search: Arabic/German synonyms of the real
//    keywords never matched (سطوع/إضاءة/helligkeit, صوتيات/
//    lautstärke, أجندة, مستندات/dokumente, وثائق, فيديو,
//    محاضرات, zahlungsmethoden, datenschutz).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const theme = 'theme appearance color accent dark light amoled tinted language arabic english german ثيم لون مظهر داكن فاتح لغة عربي';
  const notif = 'notifications alerts alarm sound reminder bell إشعارات تنبيهات منبه صوت تذكير';
  const zoom = 'zoom calendar meetings google زووم تقويم اجتماعات';
  const files = 'files downloads pdf certificates worksheets archive folder ملفات محملة شهادات أرشيف طباعة';
  const grain = 'zoom grain calendar meetings recordings sync google تكامل زووم جراين تقويم تسجيلات اجتماعات';
  const pay = 'payment finance instapay vodafone cash bank transfer دفع مالية انستاباي فودافون كاش تحويل';
  const danger = 'danger erase wipe reset delete clear منطقة الخطر مسح حذف إعادة تعيين password';
  const cases: Array<[string, string]> = [
    [theme, 'سطوع'], [theme, 'إضاءة'], [theme, 'helligkeit'],
    [notif, 'صوتيات'], [notif, 'lautstärke'],
    [zoom, 'أجندة'], [zoom, 'محاضرات'],
    [files, 'مستندات'], [files, 'dokumente'], [files, 'وثائق'],
    [grain, 'فيديو'], [pay, 'zahlungsmethoden'],
    [danger, 'datenschutz'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: Egyptian format controls U+13439–U+13446 (the
//    range stopped at U+13438, then jumped to U+13447) hid the
//    formula and survived ICS text; figure-dash / hyphen-bullet
//    / small-em-dash minus spellings (U+2012/U+2043/U+FE58)
//    hid it too.
{
  for (const cp of [0x13439, 0x1343A, 0x13440, 0x13446]) {
    const c = String.fromCodePoint(cp);
    assert.equal(escapeCsvCell(`${c}=cmd`), `'${c}=cmd`, cp.toString(16));
    assert.equal(escapeIcsText(`a${c}b`), 'ab', cp.toString(16));
  }
  for (const c of ['\u2012', '\u2043', '\uFE58'])
    assert.equal(escapeCsvCell(`${c}cmd`), `'${c}cmd`, c);
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeIcsText('plain text'), 'plain text');
}

// 7) Backup password: stroke letters typed as their base
//    (ħ typed h, ŋ typed n, ŧ typed t — the ł/đ family was
//    known, these three were not) read as wrong password.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'passħ123');
  assert.equal(await decryptBackupData(enc, 'passh123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'passŋ123');
  assert.equal(await decryptBackupData(enc2, 'passn123'), '{"a":2}');
  const enc3 = await encryptBackupData(JSON.stringify({ a: 3 }), 'passŧ123');
  assert.equal(await decryptBackupData(enc3, 'passt123'), '{"a":3}');
}

console.log('review23Round37SettingsMcp20261221: all checks passed');
