import assert from 'node:assert/strict';
import {
  normalizeArchivedState, dedupeById, sanitizeActionPlanRecord,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { probeImageDimensions } from '../utils/fileImportGuards';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { foldIcsLine } from '../utils/exportUtils';

/** Review23 ROUND22 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round22SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9';
const host = (...p: string[]) => p.join('.');

// 1) MCP keys: onlineHomeworkShortId IS the homework shortId under a
// longer name (exact 'shortId' was stripped, the report field was
// not), recording-link digit suffixes (existingRecordingLink2 /
// recordingLink3), WhatsApp usernames (contact handle = phone
// equivalent), a full accountNumber, Zoom host/account emails and
// Zoom meeting ids survived the export strip.
{
  const out: any = stripCreds({
    onlineHomeworkShortId: 'x', homeworkShortId: 'x',
    existingRecordingLink2: 'x', recordingLink3: 'x',
    parentUsername: 'x', studentUsername: 'x', whatsappUsername: 'x',
    accountNumber: 'x', bankAccountNumber: 'x',
    hostEmail: 'x', accountEmail: 'x',
    zoomMeetingId: 'x', normalizedLessonZoomId: 'x',
    name: 'keep', financeAccountId: 'keep', groupId: 'keep',
    matchedGroupId: 'keep', avatarUrl: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', financeAccountId: 'keep', groupId: 'keep',
    matchedGroupId: 'keep', avatarUrl: 'keep',
  }, 'shortId/contact/account/zoom-id keys stripped, innocents kept');
}

// 2) MCP free text: anyone-with-link share hosts beyond the
// Drive/Dropbox family (Box/Loom/WeTransfer/MediaFire/Gofile/
// SharePoint/Airtable/iCloud), recording hosts (Vimeo/Streamable)
// and link shorteners leaked whole, scheme and scheme-less.
{
  for (const url of [
    H + host('app', 'box', 'com') + '/s/' + T,
    host('box', 'com') + '/s/' + T,
    H + host('www', 'loom', 'com') + '/share/' + T,
    host('loom', 'com') + '/share/' + T,
    H + host('we', 'tl') + '/t-' + T,
    H + host('www', 'mediafire', 'com') + '/file/' + T + '/x',
    H + host('gofile', 'io') + '/d/' + T,
    H + host('contoso', 'sharepoint', 'com') + '/:f:/g/personal/x/' + T,
    H + host('airtable', 'com') + '/shr' + T,
    H + host('www', 'icloud', 'com') + '/iclouddrive/' + T,
    H + host('vimeo', 'com') + '/' + T,
    H + host('streamable', 'com') + '/' + T,
    H + host('bit', 'ly') + '/' + T,
    host('tinyurl', 'com') + '/' + T,
  ]) {
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `share/short link redacted: ${url.slice(0, 48)}`);
  }
}

// 3) MCP free text: Egyptian loanword/Arabic credential labels
// (الباسورد هو / رمز التحقق / كود الدخول), German 'Passwort
// lautet', bare Razorpay/Brevo/Flutterwave keys, a lowercase IBAN
// and Amex/dotted card groupings leaked whole.
{
  for (const s of [
    `الباسورد هو ${T}`, `الباسوورد: ${T}`, `رمز التحقق: ${T}`,
    `كود الدخول هو ${T}`, `Passwort lautet ${T}`,
    `rzp_live_${T}abcdef`, `xkeysib-${T}${T}`,
    `FLWSECK_TEST-${T}abcdef`,
    'iban eg380019000500000000263180002',
    'card 3782 822463 10005 end',
    'card 4111.1111.1111.1111 end',
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label/key redacted: ${s.slice(0, 40)}`);
    assert.ok(!/eg38|3782|4111/.test(redactLinks(s)), `iban/card redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('the password is required'), 'the password is required');
}

// 4) MCP phones: non-Cairo/Alexandria landlines (Tanta 040,
// Mansoura 050, Ismailia 064, Assiut 088), a zero-width joiner
// inside a mobile and fullwidth digits survived redaction.
{
  for (const s of ['040 1234567', '0501234567', '0641234567', '0881234567',
    '0100\u200b1234567', '０１００１２３４５６７']) {
    assert.ok(!/\d{4}/.test(redactPhones(`call ${s} end`)),
      `phone redacted: ${JSON.stringify(s)} -> ${redactPhones(s)}`);
  }
  assert.equal(redactPhones('lesson 2026-12-21 at 19:00'), 'lesson 2026-12-21 at 19:00');
}

// 5) Supervision enum synonyms: booklet finished/تم, weekly-plan
// delivered/submitted/تم الإرسال, stage-report submitted,
// parent-complaint تم الحل/under_review (reopened as new),
// planned-visit canceled/done/postponed (cancelled visit
// resurrected as planned), staff late/تأخير/غياب + full-day scope,
// period-type semester/شهري all reset to defaults.
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'finished' }, { status: 'تم' }, { status: 'in_progress' }],
    weeklyPlanStatuses: [{ status: 'delivered' }, { status: 'submitted' }, { status: 'تم الإرسال' }],
    stageReports: [{ status: 'submitted' }, { status: 'تم الإرسال' }],
    parentComplaints: [{ status: 'تم الحل' }, { status: 'under_review' }, { status: 'قيد المعالجة' }],
    staffAttendanceRecords: [
      { type: 'late' }, { type: 'غياب' },
      { type: 'تأخير', absenceScope: 'full-day', absenceStatus: 'غير مبرر' },
    ],
    stageFollowUps: [{ periodType: 'semester' }, { periodType: 'شهري' }],
    termVisitPlannerSettings: {
      plannedVisits: [{ status: 'canceled' }, { status: 'done' }, { status: 'postponed' }],
    },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['completed', 'completed', 'partially_completed']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['sent', 'sent', 'sent']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status), ['sent', 'sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['resolved', 'in_progress', 'in_progress']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['late_arrival', 'absence', 'late_arrival']);
  assert.equal(school.staffAttendanceRecords[2].absenceScope, 'full_day');
  assert.equal(school.staffAttendanceRecords[2].absenceStatus, 'unexcused');
  assert.deepEqual(school.stageFollowUps.map((x: any) => x.periodType),
    ['termly', 'monthly']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['cancelled', 'completed', 'rescheduled']);
}

// 6) Archived/deleted timestamps: archivedAt/deletedAt restored
// live, a deletedAt tombstone lost dedupe ties, and supervision
// records carrying isDeleted/deletedAt (not deleted) resurrected.
{
  assert.equal(normalizeArchivedState({ archivedAt: 1766000000000 }).archived, true);
  assert.equal(normalizeArchivedState({ archivedAt: '2026-12-01T00:00:00Z' }).archived, true);
  assert.equal(normalizeArchivedState({ deletedAt: 1766000000000 }).deleted, true);
  assert.equal(normalizeArchivedState({ archivedAt: null }).archived, false);
  assert.equal(normalizeArchivedState({ archivedAt: 0 }).archived, false);
  const deduped: any[] = dedupeById([
    { id: '1', updatedAt: 100, name: 'live' },
    { id: '1', updatedAt: 100, deletedAt: 100, name: 'tomb' },
  ] as any);
  assert.equal(deduped[0].name, 'tomb', 'deletedAt tombstone wins tie');
  assert.equal(sanitizeActionPlanRecord({ isDeleted: true }, 0).deleted, true);
  assert.equal(sanitizeActionPlanRecord({ deletedAt: 1766000000000 }, 0).deleted, true);
  assert.equal(sanitizeActionPlanRecord({ deleted: false }, 0).deleted, false);
}

// 7) SVG dimension probe: numeric character references in
// width/height (&#50;0000 = 20000, decoded by the XML parser) and
// leading-dot decimals (.5e5) were unprobeable (null = within cap).
{
  const svg = (s: string) => probeImageDimensions(new TextEncoder().encode(s));
  assert.deepEqual(svg('<svg width="&#50;0000" height="&#x32;0000"></svg>'),
    { width: 20000, height: 20000 }, 'entity width probed');
  assert.deepEqual(svg('<svg width=".5e5" height=".5e5"></svg>'),
    { width: 50000, height: 50000 }, 'leading-dot width probed');
  assert.deepEqual(svg('<svg width="100" height="50"></svg>'),
    { width: 100, height: 50 }, 'plain svg still probed');
}

// 8) Settings search: a non-breaking hyphen in the title never
// matched 'wifi', and the Arabic transliteration زوم never matched
// the زووم/Zoom keyword (partial from earlier rounds).
{
  assert.equal(matchesSettingsSearch(
    { title: 'Wi\u2011Fi only', description: '', keywords: '' }, 'wifi'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم اجتماعات' }, 'زوم'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'WhatsApp', description: '', keywords: 'واتساب رسائل' }, 'واتس'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'backup'), false);
}

// 9) ICS folding split an emoji from its skin-tone modifier onto
// the continuation line (broken glyph in strict parsers).
{
  const folded = foldIcsLine('x'.repeat(70) + '👍🏽'.repeat(5));
  for (const line of folded.split('\r\n')) {
    assert.ok(!/^ [\u{1F3FB}-\u{1F3FF}]/u.test(line),
      `skin tone not orphaned: ${JSON.stringify(line.slice(0, 20))}`);
  }
}

// 10) Backup variants: an Arabic-digit version ('٢') was refused
// as unsupported; an encrypted payload pasted with surrounding
// quotes or a data: URI prefix, or a password typed in the other
// Unicode normalization (NFC vs NFD é), read as wrong password.
(async () => {
  assert.equal(validateAndSanitizeBackupPayload({ version: '٢', students: [] }).isValid, true);
  const enc = await encryptBackupData({ students: [] }, 'pw123456');
  assert.deepEqual(await decryptBackupData(`"${enc}"`, 'pw123456'), { students: [] },
    'quoted backup decrypts');
  assert.deepEqual(
    await decryptBackupData(`data:application/octet-stream;base64,${enc}`, 'pw123456'),
    { students: [] }, 'data-uri backup decrypts');
  const encNfd = await encryptBackupData({ students: [] }, 'cafe\u0301pw9');
  assert.deepEqual(await decryptBackupData(encNfd, 'caf\u00e9pw9'), { students: [] },
    'NFC-typed password decrypts NFD-encrypted backup');
  console.log('review23Round22SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
