import assert from 'node:assert/strict';
import {
  dedupeById, sanitizeSchoolSettings, encryptBackupData,
  decryptBackupData, validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { foldIcsLine } from '../utils/exportUtils';

/** Review23 ROUND23 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round23SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9';
const host = (...p: string[]) => p.join('.');

// 1) MCP keys: contact channels that do not contain 'phone' survived
// the export strip — the app's own whatsappNumber (profile/settings),
// mobile/contact numbers, telegram/instagram handles (R22 stripped
// parent/student/whatsapp usernames only) and parent/student/teacher/
// contact emails (R22 stripped host/account/owner only). Contact
// names and boolean flags stay.
{
  const out: any = stripCreds({
    whatsappNumber: 'x', mobileNumber: 'x', contactNumber: 'x',
    telephoneNumber: 'x', telegramUsername: 'x', instagramHandle: 'x',
    telegramHandle: 'x', parentEmail: 'x', studentEmail: 'x',
    teacherEmail: 'x', contactEmail: 'x', guardianEmail: 'x',
    name: 'keep', contactName: 'keep', whatsappEnabled: true,
    emailVerified: true, mobileAppVersion: 'keep',
  });
  assert.deepEqual(out, {
    name: 'keep', contactName: 'keep', whatsappEnabled: true,
    emailVerified: true, mobileAppVersion: 'keep',
  }, 'contact number/handle/email keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({
    whatsappNumber: '01001234567', parentEmail: 'a@example.com',
  });
  assert.equal(pending.whatsappNumber, '[redacted]');
  assert.equal(pending.parentEmail, '[redacted]');
}

// 2) MCP free text: anyone-with-link share/invite/join/reset paths on
// a generic host, Drive open?id=, OneDrive resid, Google Photos share
// links and a bare contact email in a note leaked whole. Short
// dictionary paths (/join/class) stay.
{
  for (const url of [
    H + host('example', 'com') + '/share/' + T + 'abcdef',
    H + host('example', 'com') + '/invite/' + T + 'abcdef',
    H + host('example', 'com') + '/join/' + T + 'abcdef',
    H + host('example', 'com') + '/reset/' + T + 'abcdef',
    H + host('drive', 'google', 'com') + '/open?id=' + T,
    host('drive', 'google', 'com') + '/open?id=' + T,
    H + host('onedrive', 'live', 'com') + '/redir?resid=' + T,
    H + host('photos', 'app', 'goo', 'gl') + '/' + T,
    H + host('photos', 'google', 'com') + '/share/' + T,
    H + host('share', 'icloud', 'com') + '/photos/' + T,
  ]) {
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `generic share link redacted: ${url.slice(0, 48)}`);
  }
  assert.ok(!redactLinks('mail parent.contact@example.com end')
    .includes('parent.contact@example.com'), 'bare email redacted');
  assert.equal(redactLinks(H + host('example', 'com') + '/join/class'),
    H + host('example', 'com') + '/join/class');
}

// 3) MCP free text labels: Egyptian possessive label forms
// (الباسورد بتاعي / كلمة السر بتاعتي), German compound/qualified
// labels (Zoom-Passwort:, Passwort für Zoom:) and English
// 'password for zoom is' leaked whole.
{
  for (const s of [
    `الباسورد بتاعي ${T}`, `كلمة السر بتاعتي ${T}`,
    `الرقم السري بتاعي ${T}`,
    `Zoom-Passwort: ${T}`, `Passwort für Zoom: ${T}`,
    `Meeting-Kennwort: ${T}`,
    `password for zoom is ${T}`, `the wifi password is ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('the password is required'), 'the password is required');
}

// 4) MCP phones: country code + trunk zero without '+' (the wa.me
// spelling typed bare, 2001001234567 / 20 0100 …) survived; the
// +-prefixed twin was already redacted.
{
  for (const s of ['2001001234567', '20 0100 123 4567', '٢٠٠١٠٠١٢٣٤٥٦٧']) {
    assert.ok(!/\d{4}/.test(redactPhones(`call ${s} end`)),
      `phone redacted: ${s} -> ${redactPhones(s)}`);
  }
  assert.equal(redactPhones('lesson 2026-12-21 at 19:00'), 'lesson 2026-12-21 at 19:00');
  assert.equal(redactPhones('id 2010012345678'), 'id 2010012345678');
}

// 5) Backup dedupe: an archived duplicate lost the tie to the live
// copy (order-dependent resurrection — deleted tombstones already
// win ties), and a deletedAt:'0'/'false' non-stamp counted as a
// tombstone and beat the live copy.
{
  const archived: any[] = dedupeById([
    { id: '1', updatedAt: 100, status: 'active', name: 'live' },
    { id: '1', updatedAt: 100, status: 'archived', archived: true, name: 'arch' },
  ] as any);
  assert.equal(archived[0].name, 'arch', 'archived copy wins tie');
  for (const stamp of ['0', 'false', 'null']) {
    const deduped: any[] = dedupeById([
      { id: '1', updatedAt: 100, name: 'live' },
      { id: '1', updatedAt: 100, deletedAt: stamp, name: 'fake' },
    ] as any);
    assert.equal(deduped[0].name, 'live', `deletedAt:'${stamp}' is not a tombstone`);
  }
}

// 6) Supervision enum synonyms: Arabic booklet states, weekly-plan
// received/approved, published stage reports, open/closed/new Arabic
// parent complaints, late-arrival/sick staff types, week/month
// period types and visited/missed planned visits all reset to
// defaults (a visited visit resurrected as planned).
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [
      { status: 'مكتمل جزئيا' }, { status: 'غير مكتمل' }, { status: 'لا ينطبق' },
    ],
    weeklyPlanStatuses: [{ status: 'تم الاستلام' }, { status: 'approved' }],
    stageReports: [{ status: 'published' }, { status: 'تم النشر' }],
    parentComplaints: [
      { status: 'open' }, { status: 'مفتوحة' },
      { status: 'مغلقة' }, { status: 'جديدة' },
    ],
    staffAttendanceRecords: [
      { type: 'حضور متأخر' }, { type: 'إجازة مرضية' }, { type: 'absent' },
    ],
    stageFollowUps: [{ periodType: 'week' }, { periodType: 'month' }],
    termVisitPlannerSettings: {
      plannedVisits: [
        { status: 'visited' }, { status: 'missed' },
        { status: 'تمت الزيارة' }, { status: 'لم تتم' },
      ],
    },
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['partially_completed', 'not_completed', 'na']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['confirmed', 'confirmed']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status), ['sent', 'sent']);
  assert.deepEqual(school.parentComplaints.map((x: any) => x.status),
    ['new', 'new', 'resolved', 'new']);
  assert.deepEqual(school.staffAttendanceRecords.map((x: any) => x.type),
    ['late_arrival', 'absence', 'absence']);
  assert.deepEqual(school.stageFollowUps.map((x: any) => x.periodType),
    ['weekly', 'monthly']);
  assert.deepEqual(
    school.termVisitPlannerSettings.plannedVisits.map((x: any) => x.status),
    ['completed', 'cancelled', 'completed', 'cancelled']);
}

// 7) Settings search: a query carrying the Arabic definite article
// (النسخ) never matched the bare keyword (نسخ), and the واي فاي /
// غرين transliterations never matched Wi-Fi / Grain keywords.
{
  assert.equal(matchesSettingsSearch(
    { title: 'Backup', description: '', keywords: 'نسخ احتياطي' }, 'النسخ'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Wi-Fi only', description: '', keywords: 'wifi' }, 'واي فاي'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Grain', description: '', keywords: 'جرين تسجيلات' }, 'غرين'), true);
  assert.equal(matchesSettingsSearch(
    { title: 'Zoom', description: '', keywords: 'زووم' }, 'backup'), false);
}

// 8) ICS folding split an Arabic haraka (combining mark) from its
// base letter onto the continuation line.
{
  const folded = foldIcsLine('x'.repeat(74) + 'ب\u064e'.repeat(10));
  for (const line of folded.split('\r\n')) {
    assert.ok(!/^ [\u064b-\u065f]/.test(line),
      `haraka not orphaned: ${JSON.stringify(line.slice(0, 20))}`);
  }
}

// 9) Backup variants: an encrypted payload pasted inside a markdown
// code fence (chat round-trip, like R22's quotes/data-URI) and a
// password typed with Latin digits for an Arabic-digit password
// (keyboard switch, like R22's NFC/NFD) read as wrong password.
// Group type spellings ('Online'/'zoom'/أونلاين) restored offline.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw123456');
  assert.deepEqual(await decryptBackupData('```\n' + enc + '\n```', 'pw123456'),
    { students: [] }, 'fenced backup decrypts');
  assert.deepEqual(await decryptBackupData('```json\n' + enc + '\n```', 'pw123456'),
    { students: [] }, 'json-fenced backup decrypts');
  const encAr = await encryptBackupData({ students: [] }, 'pw١٢٣٤٥٦');
  assert.deepEqual(await decryptBackupData(encAr, 'pw123456'), { students: [] },
    'Latin-digit password decrypts Arabic-digit backup');
  const v = validateAndSanitizeBackupPayload({
    version: 2,
    groups: [
      { id: 'g1', name: 'A', type: 'Online' },
      { id: 'g2', name: 'B', type: 'zoom' },
      { id: 'g3', name: 'C', type: 'أونلاين' },
      { id: 'g4', name: 'D', type: 'حضوري' },
      { id: 'g5', name: 'E', type: 'offline' },
    ],
  });
  assert.deepEqual(v.data.groups.map((g: any) => g.type),
    ['online', 'online', 'online', 'offline', 'offline']);
  console.log('review23Round23SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
