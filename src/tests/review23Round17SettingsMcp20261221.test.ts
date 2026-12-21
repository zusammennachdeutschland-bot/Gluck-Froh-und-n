import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, sanitizeNotificationSettings, sanitizeWorkingHours,
  validateAndSanitizeBackupPayload, dedupeById, normalizeArchivedState,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import {
  getSchoolSettings, getActiveSchoolDayKeys, calculatePeriodsTimings, parseTimeToMinutes,
} from '../utils/schoolUtils';
import { probeImageDimensions } from '../utils/fileImportGuards';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';
import { icsTimeHhMmSs } from '../utils/schoolScheduleIcsUtils';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, escapeIcsText } from '../utils/exportUtils';

/** Review23 ROUND17 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round17SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP keys: IBAN / card / national-id / passport / tax-id /
// recovery-key values survived the export strip and the pending
// redactor (R16 stripped bankAccount; the IBAN itself leaked).
{
  const out: any = stripCreds({
    iban: 'EG380019000500000000263180002', teacherIbanNumber: 'EG1',
    cardNumber: '4111111111111111', cvv: '123', cvc: '456',
    nationalId: '29901011234567', studentNationalId: 'x',
    passportNumber: 'A1234567', taxId: '123-456-789', recoveryKey: 'rk',
    cardName: 'keep', nationalGrade: 'keep2', name: 'Abdo',
  });
  assert.deepEqual(out, { cardName: 'keep', nationalGrade: 'keep2', name: 'Abdo' },
    'iban/card/id keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({ iban: 'EG38', note: 'hi' });
  assert.equal(pending.iban, '[redacted]', 'pending IBAN redacted');
  assert.equal(pending.note, 'hi');
}

// 2) MCP free text: Arabic/German credential labels leaked whole
// (the label redactor was English-only), and OAuth fragment /
// generic credential query params (#access_token=, ?key=,
// ?auth_token=, ?session_id=) survived.
{
  for (const secret of ['hunter2secret', 'abc123secret', '987654321', 'geheim123', 'geheim456']) {
    const text = {
      hunter2secret: 'كلمة السر: hunter2secret end',
      abc123secret: 'كلمة المرور = abc123secret end',
      '987654321': 'الرقم السري: 987654321 end',
      geheim123: 'Passwort: geheim123 end',
      geheim456: 'Kennwort=geheim456 end',
    }[secret];
    assert.ok(!redactLinks(text).includes(secret), `labelled secret redacted: ${secret}`);
  }
  assert.equal(redactLinks('كلمة جديدة: مرحبا'), 'كلمة جديدة: مرحبا', 'ordinary Arabic kept');
  const frag = redactLinks('cb https://example.com/cb#access_token=FRAGSECRET&state=ok end');
  assert.ok(!frag.includes('FRAGSECRET'), 'fragment access_token redacted');
  assert.ok(frag.includes('state=ok'), 'fragment state kept');
  for (const url of [
    'https://example.com/x?key=plainsecretvalue123&x=1',
    'https://example.com/x?auth_token=plainsecretvalue123&x=1',
    'https://example.com/x?session_id=plainsecretvalue123&x=1',
  ]) {
    assert.ok(!redactLinks(url).includes('plainsecretvalue123'), `credential param redacted: ${url}`);
  }
}

// 3) Boolean case/whitespace variants: R14 taught 'true'/'false'
// but 'True' / ' FALSE ' still inverted/lost meaning across
// settings, supervision, sync ingress and tombstones; a string
// archived:'true' restored active; installment notifications
// 'false' restored ON via Boolean().
{
  const ns = sanitizeNotificationSettings({
    masterEnabled: ' FALSE ', lessonReminder: { enabled: 'True' },
  } as any)!;
  assert.equal(ns.masterEnabled, false, "masterEnabled ' FALSE ' is off");
  assert.equal(ns.lessonReminder.enabled, true, "enabled 'True' is on");
  const ss: any = sanitizeSchoolSettings({
    teachers: [{ id: 't1', name: 'T', isActive: 'False' }],
    complaints: [{ id: 'c1', weeklyReportSent: ' TRUE ' }],
    visitRecords: [{ id: 'v1', deleted: 'True' }],
    staffAttendanceRecords: [{ id: 'a1', notifiedSecretary: 'True' }],
  });
  assert.equal(ss.teachers[0].isActive, false, "isActive 'False' is inactive");
  assert.equal(ss.complaints[0].weeklyReportSent, true);
  assert.equal(ss.visitRecords[0].deleted, true, "deleted 'True' tombstones");
  assert.equal(ss.staffAttendanceRecords[0].notifiedSecretary, true);
  assert.equal(normalizeArchivedState({ archived: 'true' }).archived, true,
    "archived 'true' is archived");
  assert.equal(normalizeArchivedState({ archived: ' FALSE ' }).archived, false);
  const deduped = dedupeById([
    { id: 'x', updatedAt: 1000, deleted: false },
    { id: 'x', updatedAt: 1000, deleted: 'True' },
  ] as any[]);
  assert.equal((deduped[0] as any).deleted, 'True', "deleted 'True' tombstone wins tie");
  const gs: any = getSchoolSettings({
    schoolSettings: { presence: { '1': { active: 'False', arrivalTime: '07:30', departureTime: '14:30' } } },
  } as any);
  assert.equal(gs.presence['1'].active, false, "synced active 'False' is a day off");
  const now = Date.now();
  const clean: any = sanitizeIntegrationSyncState({
    zoom: { connected: 'True', hasCredentials: ' TRUE ', updatedAt: now },
    grain: { enabled: ' FALSE ', connected: 'False', disconnectedAt: now, updatedAt: now },
  });
  assert.equal(clean.zoom.connected, true);
  assert.equal(clean.grain.enabled, false);
  assert.equal(clean.grain.connected, false, 'tombstoned False kept');
  const payload = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: {
      notifications: [{ id: 'n1', title: 'T', read: 'True' }],
      todos: [{ id: 'td1', text: 'x', completed: 'True' }],
      financeInstallments: [{ id: 'i1', name: 'I', notificationsEnabled: 'false' }],
      students: [{ id: 's1', name: 'S', archived: 'true' }],
    },
  });
  assert.equal(payload.isValid, true);
  assert.equal(payload.data.notifications[0].read, true, "read 'True' is read");
  assert.equal(payload.data.todos[0].completed, true, "completed 'True' is done");
  assert.equal(payload.data.financeInstallments[0].notificationsEnabled, false,
    "notificationsEnabled 'false' is off");
  assert.equal((payload.data.students[0] as any).archived, true, "student archived 'true'");
  assert.equal(payload.data.students[0].status, 'archived');
}

// 4) Legacy Sunday=7 (R7 workingDays) and Arabic/Persian day maps:
// presence/schedule/custom/planner/weekly-hours dropped day 7 and
// Arabic keys, so a Sunday-off restored as a working Sunday.
{
  const payload = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: {
      profile: {
        displayName: 'Abdo',
        weeklyWorkingHours: {
          '١': { isOff: true, startTime: '09:00', endTime: '21:00' },
          '7': { isOff: true, startTime: '10:00', endTime: '20:00' },
          '0': { isOff: false, startTime: '09:00', endTime: '21:00' },
        },
      },
    },
  });
  const weekly = payload.data.profile.weeklyWorkingHours;
  assert.equal(weekly[1].isOff, true, 'Arabic weekly day kept');
  assert.equal(weekly[0].isOff, false, 'explicit Sunday 0 wins over legacy 7');
  const ss: any = sanitizeSchoolSettings({
    presence: { '7': { active: false, arrivalTime: '07:30', departureTime: '14:30' } },
    schedule: { '٧': [{ periodNumber: 1, subjectName: 'Sun' }] },
    customTimedSessions: [{ id: 'c1', dayKey: '7', startTime: '09:00', endTime: '09:45' }],
    termVisitPlannerSettings: { workingDays: ['7', '١', 2] },
  });
  assert.equal(ss.presence['0'].active, false, 'presence day 7 is Sunday off');
  assert.equal(ss.schedule['0'][0].subjectName, 'Sun', 'Arabic ٧ schedule is Sunday');
  assert.equal(ss.customTimedSessions[0].dayKey, '0', 'custom dayKey 7 is Sunday');
  assert.deepEqual(ss.termVisitPlannerSettings.workingDays, ['0', '1', '2'],
    'planner workingDays 7 is Sunday');
  const gs: any = getSchoolSettings({
    schoolSettings: {
      presence: { '7': { active: false, arrivalTime: '07:30', departureTime: '14:30' } },
      schedule: { '7': [{ periodNumber: 1, subjectName: 'Sun' }] },
      customTimedSessions: [{ id: 'c1', dayKey: 7, startTime: '09:00', endTime: '09:45' }],
    },
  } as any);
  assert.equal(gs.presence['0'].active, false, 'synced presence 7 is Sunday off');
  assert.equal(gs.schedule['0'][0].subjectName, 'Sun');
  assert.equal(gs.customTimedSessions[0].dayKey, '0');
  assert.deepEqual(
    getActiveSchoolDayKeys({ presence: { '7': { active: false } } } as any),
    ['1', '2', '3', '4'], 'active days exclude legacy Sunday 7');
  assert.ok(getActiveSchoolDayKeys({ presence: { '۵': { active: true } } } as any).includes('5'),
    'Persian presence day kept');
  const timings = calculatePeriodsTimings({
    periodsCount: 2, firstPeriodStart: '08:00', defaultDuration: 45,
    customDurations: { '۱': 60 },
  } as any);
  assert.equal(timings[0].duration, 60, 'Persian custom-duration key applies');
  assert.equal(timings[0].isCustom, true);
}

// 5) German afternoon markers: '7:30 nachmittags' / '8:15 abends'
// restored/exported as morning in every time parser.
{
  const wh = sanitizeWorkingHours({
    workingDays: [1], startTime: '7:30 nachmittags', endTime: '8:15 abends',
  })!;
  assert.equal(wh.startTime, '19:30');
  assert.equal(wh.endTime, '20:15');
  assert.equal(sanitizeWorkingHours({
    workingDays: [1], startTime: '7:30 morgens', endTime: '12:30 nachmittags',
  })!.startTime, '07:30', 'morgens stays morning');
  assert.equal(parseTimeToMinutes('7:30 nachmittags'), 19 * 60 + 30);
  assert.equal(parseTimeToMinutes('12:30 nachmittags'), 12 * 60 + 30);
  assert.equal(parseTimeToMinutes('7:30 vormittags'), 7 * 60 + 30);
  assert.equal(icsTimeHhMmSs('7:30 nachmittags'), '193000');
  assert.equal(icsTimeHhMmSs('8:15 abends'), '201500');
  assert.equal(icsTimeHhMmSs('19:30 nachmittags'), '000000', 'invalid marker hour falls back');
}

// 6) Settings language/timezone spellings: BCP47 'de-DE'/'ar_EG'
// dropped the language (R14 only taught 'DE'), and a lowercase
// timezone rode to Zoom/Calendar non-canonical.
{
  const payload = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: {
      profile: { displayName: 'Abdo', language: 'de-DE', defaultZoomTimezone: 'africa/cairo' },
      reportLanguage: 'ar_EG',
    },
  });
  assert.equal(payload.data.profile.language, 'de', 'de-DE language kept');
  assert.equal(payload.data.reportLanguage, 'ar', 'ar_EG report language kept');
  assert.equal(payload.data.profile.defaultZoomTimezone, 'Africa/Cairo',
    'timezone canonicalized');
  const now = Date.now();
  const clean: any = sanitizeIntegrationSyncState({
    zoom: { defaultTimezone: 'europe/berlin', connected: true, updatedAt: now },
    googleCalendar: { calendarTimeZone: 'utc', connected: true, updatedAt: now },
  });
  assert.equal(clean.zoom.defaultTimezone, 'Europe/Berlin');
  assert.equal(clean.googleCalendar.calendarTimeZone, 'UTC');
}

// 7) Image guard: an SVG behind a BOM (UTF-8 or UTF-16), a DOCTYPE
// internal subset, unquoted attrs, or scientific-notation sizes
// bypassed the decode cap.
{
  const svg = (s: string) => probeImageDimensions(new TextEncoder().encode(s));
  assert.deepEqual(svg('\ufeff<svg width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'UTF-8 BOM svg probed');
  const utf16 = new Uint8Array([0xff, 0xfe,
    ...[...'<svg width="20000" height="20000"></svg>'].flatMap((c) => [c.charCodeAt(0), 0])]);
  assert.deepEqual(probeImageDimensions(utf16),
    { width: 20000, height: 20000 }, 'UTF-16LE svg probed');
  assert.deepEqual(
    svg('<!DOCTYPE svg [ <!ENTITY x "y"> ]><svg width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'DOCTYPE internal subset svg probed');
  assert.deepEqual(svg('<svg width=20000 height=20000></svg>'),
    { width: 20000, height: 20000 }, 'unquoted attrs probed');
  assert.deepEqual(svg('<svg width="2e4" height="2e4" viewBox="0 0 100 100"></svg>'),
    { width: 20000, height: 20000 }, 'scientific-notation size probed');
}

// 8) Settings search: joined multi-word queries (googlecalendar),
// fullwidth/ligature spellings and Persian ک/ی never matched.
{
  const item = (title: string) => ({ title, description: '', keywords: '' });
  assert.equal(matchesSettingsSearch(item('Google Calendar'), 'googlecalendar'), true);
  assert.equal(matchesSettingsSearch(item('Wi-Fi only updates'), 'wifionly'), true);
  assert.equal(matchesSettingsSearch(item('Wi-Fi'), 'ｗｉｆｉ'), true, 'fullwidth query matches');
  assert.equal(matchesSettingsSearch(item('File backup'), 'ﬁle'), true, 'ligature query matches');
  assert.equal(matchesSettingsSearch(item('يكي'), 'یکی'), true, 'Persian kaf/yeh matches Arabic');
  assert.equal(matchesSettingsSearch(item('المظهر'), 'zoom'), false, 'non-match excluded');
}

// 9) Export guards: bidi/letter-mark prefixes hid CSV formulas
// (R15 word-joiner/soft-hyphen), and U+2028/U+2029/NEL/C1
// controls injected line breaks into ICS text.
{
  for (const prefix of ['\u200e', '\u200f', '\u061c', '\u202a', '\u2066']) {
    assert.ok(escapeCsvCell(`${prefix}=cmd`).startsWith("'"),
      `formula guarded behind U+${prefix.codePointAt(0)!.toString(16)}`);
  }
  assert.equal(escapeCsvCell('Ahmed'), 'Ahmed', 'plain cell untouched');
  assert.equal(escapeIcsText('a\u2028b\u2029c\u0085d'), 'a\\nb\\nc\\nd',
    'unicode line separators escaped');
  assert.equal(escapeIcsText('a\u0081b'), 'ab', 'C1 control dropped');
}

// 10) Supervision gender/status spellings: 'F' / انثى (no hamza) /
// طالبة / weiblich restored as Boy, and a padded action-plan
// status ' resolved ' restored ACTIVE.
{
  const ss: any = sanitizeSchoolSettings({
    germanStudents: ['F', 'انثى', 'طالبة', 'weiblich', 'M']
      .map((gender, i) => ({ id: `g${i}`, nameAr: 'x', gender })),
    actionPlans: [{ id: 'ap1', status: ' resolved ' }],
  });
  assert.deepEqual(ss.germanStudents.map((s: any) => s.gender),
    ['Girl', 'Girl', 'Girl', 'Girl', 'Boy'], 'gender spellings kept');
  assert.equal(ss.actionPlans[0].status, 'RESOLVED', 'padded resolved status kept');
}

console.log('review23Round17SettingsMcp20261221: all assertions passed');
