import assert from 'node:assert/strict';
import {
  sanitizeWorkingHours, parseUpdatedAt, normalizeTermValue,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { getSchoolSettings, parseTimeToMinutes } from '../utils/schoolUtils';
import { icsTimeHhMmSs } from '../utils/schoolScheduleIcsUtils';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell } from '../utils/exportUtils';

/** Review23 ROUND18 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round18SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP free text: token-only userinfo (Sentry DSN / git token URL,
// no colon password) and Zapier/IFTTT/Make webhook URLs, whose path
// IS the credential, leaked whole (R9 covered Discord/Slack only).
{
  const dsn = redactLinks('dsn https://abc123secretkey@o123.ingest.sentry.io/456 end');
  assert.ok(!dsn.includes('abc123secretkey'), 'Sentry DSN key redacted');
  const git = redactLinks('clone https://plainsecretvalue123@github.com/x/y.git end');
  assert.ok(!git.includes('plainsecretvalue123'), 'token-only userinfo redacted');
  assert.equal(redactLinks('see https://example.com/@abdo end'),
    'see https://example.com/@abdo end', 'path @ handle kept');
  for (const url of [
    'https://hooks.zapier.com/hooks/catch/123/abcdefsecret/',
    'https://maker.ifttt.com/trigger/x/with/key/SECRETKEY123',
    'https://hook.eu1.make.com/abcdef123456secret',
  ]) {
    assert.ok(!redactLinks(`hook ${url} end`).includes('secret'),
      `webhook URL redacted: ${url}`);
  }
}

// 2) MCP free text: bare Supabase secret / Paddle / Polar keys leaked
// (sb_secret_ is the new service-role key spelling).
{
  for (const k of [
    'sb_secret_' + 'A'.repeat(30),
    'pdl_live_apikey_' + 'A'.repeat(30),
    'polar_oat_' + 'A'.repeat(30),
  ]) {
    assert.ok(!redactLinks(`note ${k} end`).includes(k), `bare key redacted: ${k.slice(0, 12)}`);
  }
}

// 3) MCP keys: the sender wallet number (auto-payment transfers),
// Orange/Etisalat Cash numbers, ownerUid and modelAnswer survived
// the export strip (R16 stripped instaPay/vodafoneCash only).
{
  const out: any = stripCreds({
    walletNumber: '01001234567', orangeCashNumber: '01201234567',
    etisalatCashNumber: '01111234567', ownerUid: 'uid-secret-1',
    modelAnswer: 'the answer', expectedAnswer: 'also answer',
    walletName: 'keep', name: 'Abdo',
  });
  assert.deepEqual(out, { walletName: 'keep', name: 'Abdo' },
    'wallet/uid/answer keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({ ownerUid: 'uid-secret-1', note: 'hi' });
  assert.equal(pending.ownerUid, '[redacted]', 'pending ownerUid redacted');
  assert.equal(pending.note, 'hi');
}

// 4) MCP phone redaction: an Egyptian landline (02 …) typed into a
// note survived whole — only mobiles were redacted.
{
  assert.ok(!redactPhones('call 02 2390 1234 end').includes('2390'),
    'Cairo landline redacted');
  assert.ok(!redactPhones('call +20 2 2390 1234 end').includes('2390'),
    'international landline redacted');
  assert.equal(redactPhones('room 02 at 2390'), 'room 02 at 2390',
    'short numbers kept');
}

// 5) Time markers: tanwin-after-alif (صباحاً, the keyboard spelling)
// was rejected outright, and ظهراً/عصراً/ليلاً/فجراً plus German
// mittags/nachts restored/exported as morning in every parser.
{
  const wh = sanitizeWorkingHours({
    workingDays: [1], startTime: '7:30 صباحاً', endTime: '4:30 عصراً',
  })!;
  assert.equal(wh.startTime, '07:30', 'صباحاً is morning');
  assert.equal(wh.endTime, '16:30', 'عصراً is afternoon');
  assert.equal(sanitizeWorkingHours({
    workingDays: [1], startTime: '12:30 ظهراً', endTime: '11:30 ليلاً',
  })!.endTime, '23:30', 'ليلاً is night');
  assert.equal(parseTimeToMinutes('4:30 عصراً'), 16 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:30 ظهراً'), 12 * 60 + 30);
  assert.equal(parseTimeToMinutes('5:30 فجراً'), 5 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:30 mittags'), 12 * 60 + 30);
  assert.equal(parseTimeToMinutes('11:30 nachts'), 23 * 60 + 30);
  assert.equal(icsTimeHhMmSs('4:30 عصراً'), '163000');
  assert.equal(icsTimeHhMmSs('11:30 nachts'), '233000');
  assert.equal(icsTimeHhMmSs('7:30 صباحاً'), '073000');
}

// 6) parseUpdatedAt: Egyptian DD/MM/YYYY either fell back to "now"
// (day > 12 — a stale copy won every merge) or swapped day/month
// (05/06 read as May 6). Day-first must parse as written.
{
  const fallback = 999;
  const dmy = parseUpdatedAt('21/12/2025', fallback);
  assert.equal(new Date(dmy).getFullYear(), 2025);
  assert.equal(new Date(dmy).getMonth(), 11, '21/12 is 21 December');
  assert.equal(new Date(dmy).getDate(), 21);
  const swapped = parseUpdatedAt('05/06/2025', fallback);
  assert.equal(new Date(swapped).getMonth(), 5, '05/06 is 5 June, not May 6');
  assert.equal(new Date(swapped).getDate(), 5);
  const dotted = parseUpdatedAt('5.6.2025', fallback);
  assert.equal(new Date(dotted).getMonth(), 5, 'German 5.6.2025 is 5 June');
  assert.equal(parseUpdatedAt('31/02/2025', fallback), fallback,
    'impossible DD/MM falls back');
}

// 7) Terms: bare digit / Arabic digit / T1 / semester N never
// canonicalized, and the sync ingress kept a raw '٢' currentTerm
// that matched no term filter.
{
  assert.equal(normalizeTermValue('1'), 'Term 1');
  assert.equal(normalizeTermValue('٢'), 'Term 2');
  assert.equal(normalizeTermValue('T3'), 'Term 3');
  assert.equal(normalizeTermValue('semester 2'), 'Term 2');
  assert.equal(normalizeTermValue('Term 12'), 'Term 12', 'unknown kept');
  const gs: any = getSchoolSettings({ schoolSettings: { currentTerm: '٢' } } as any);
  assert.equal(gs.currentTerm, 'Term 2', 'synced currentTerm canonicalized');
}

// 8) Working days as names: 'Mon' / 'tuesday' / 'الأربعاء' restored
// as no working days at all (R15 taught digits only).
{
  const wh = sanitizeWorkingHours({
    workingDays: ['Mon', 'tuesday', 'الأربعاء', 'الخميس', 'Fri', 5] as any,
    startTime: '09:00', endTime: '21:00',
  })!;
  assert.deepEqual([...wh.workingDays].sort(), [1, 2, 3, 4, 5],
    'day names restored');
  const payload = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: { profile: { displayName: 'Abdo', workingHours: {
      workingDays: ['Sunday', 'السبت'], startTime: '09:00', endTime: '21:00' } } },
  });
  assert.deepEqual(
    [...payload.data.profile.workingHours.workingDays].sort(), [0, 6],
    'profile day names restored');
}

// 9) Settings search: a zero-width joiner pasted into the query,
// an apostrophe, a dot spelling (wi.fi) and '&' vs 'and' never
// matched the plain title.
{
  const item = (title: string) => ({ title, description: '', keywords: '' });
  assert.equal(matchesSettingsSearch(item('Google Calendar'), 'google\u200bcalendar'), true,
    'zero-width in query ignored');
  assert.equal(matchesSettingsSearch(item("Teacher's profile"), 'teachers'), true,
    'apostrophe title matches plain query');
  assert.equal(matchesSettingsSearch(item('Wi-Fi'), 'wi.fi'), true,
    'dot spelling matches hyphen title');
  assert.equal(matchesSettingsSearch(item('Backup & Restore'), 'backup and restore'), true,
    '& title matches and query');
  assert.equal(matchesSettingsSearch(item('Backup and Restore'), 'backup & restore'), true,
    'and title matches & query');
  assert.equal(matchesSettingsSearch(item('المظهر'), 'zoom'), false, 'non-match excluded');
}

// 10) CSV formula guard: invisible math/format prefixes
// (U+2061–2064, U+206A–206F, interlinear U+FFF9–FFFB, variation
// selector U+FE0F) hid the formula starter (R17 covered bidi marks).
{
  for (const p of ['\u2061', '\u2062', '\u2063', '\u2064', '\u206A', '\u206F',
    '\uFFF9', '\uFFFA', '\uFFFB', '\uFE0F']) {
    assert.ok(escapeCsvCell(`${p}=cmd`).startsWith("'"),
      `prefix U+${p.codePointAt(0)!.toString(16)} guarded`);
  }
  assert.equal(escapeCsvCell('plain'), 'plain', 'plain cell untouched');
  assert.equal(escapeCsvCell(-5), '-5', 'numeric negative stays numeric');
}

console.log('review23Round18SettingsMcp20261221: all assertions passed');
