import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, validateAndSanitizeBackupPayload,
  sanitizeNotificationSettings, sanitizeInspirationMessages,
  sanitizeComplaintRecord, sanitizeVisitRecord,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';

/** Review23 ROUND14 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round14SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP key strip: TOTP enrolment URIs (the otpauth URL embeds the
// seed), magic/reset/invite links, join/room codes, webhook
// signatures and password salts survived; innocents stay.
{
  const out: any = stripCreds({
    otpauthUrl: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP', totpUri: 'otpauth://totp/y',
    magicLink: 'https://x/m/abc', resetLink: 'https://x/r/abc', inviteLink: 'https://x/i/abc',
    loginLink: 'https://x/l/abc', joinCode: '123456', roomCode: '987654',
    webhookSignature: 'sig', passwordSalt: 'salt',
    teacherSignature: 'Herr A', roomName: 'Room 5', inviteCount: 3, author: 'Abdo',
  });
  assert.deepEqual(out, { teacherSignature: 'Herr A', roomName: 'Room 5', inviteCount: 3, author: 'Abdo' },
    'otpauth/link/code/signature/salt spellings stripped, innocents kept');
}

// 2) MCP free text: an otpauth:// URI, generic credential query
// params (?secret=/?api_key=/?signature=) and bare provider keys
// (Replicate/Resend/Tavily/Firecrawl/PlanetScale/Sentry/PostHog/
// Pinecone/Doppler/Vault) leaked whole from notes.
{
  const secrets = [
    'otpauth://totp/Herr:abdo?secret=JBSWY3DPEHPK3PXP&issuer=Herr',
    'https://api.example.com/v1?api_key=abcDEF1234567890xyz',
    'https://api.example.com/hook?secret=abcDEF1234567890xyz',
    'https://api.example.com/hook?signature=abcDEF1234567890xyz',
    'r8_' + 'Ab1'.repeat(12), 're_' + 'Ab1_'.repeat(9),
    'tvly-' + 'Ab1'.repeat(10), 'fc-' + 'a1b2c3d4'.repeat(4),
    'pscale_tkn_' + 'Ab1'.repeat(10), 'sntrys_' + 'eyJ'.repeat(10),
    'phx_' + 'Ab1'.repeat(12), 'pcsk_' + 'Ab1'.repeat(12),
    'dp.st.heroku.' + 'Ab1'.repeat(12), 'hvs.' + 'Ab1'.repeat(10),
  ];
  for (const secret of secrets) {
    const out = redactLinks(`note ${secret} end`);
    assert.ok(!out.includes(secret), `bare secret redacted: ${secret.slice(0, 18)}…`);
    assert.ok(!out.includes('JBSWY3DPEHPK3PXP'), 'totp seed gone');
  }
  assert.equal(redactLinks('lesson at 10:30, room 5, re-read chapter 3'),
    'lesson at 10:30, room 5, re-read chapter 3', 'ordinary text survives');
}

// 3) Legacy string/number booleans in settings+supervision: the
// deleted:'false' truth set was fixed rounds 10-13, but the same
// spellings on OTHER booleans inverted meaning — a muted master
// switch restored ON, an inactive teacher restored active, a
// working presence day restored off, an off day restored working,
// and weekly-report-sent flags were lost (report re-sent).
{
  const ns: any = sanitizeNotificationSettings({
    masterEnabled: 'false', alarmModeEnabled: 'true',
    lessonReminder: { enabled: 'false', sound: 'bell', priority: 'high' },
    dailySummaryIncludeIncome: 'false',
  });
  assert.equal(ns.masterEnabled, false, "masterEnabled:'false' stays muted");
  assert.equal(ns.alarmModeEnabled, true);
  assert.equal(ns.lessonReminder.enabled, false, "category enabled:'false' stays off");
  assert.equal(ns.dailySummaryIncludeIncome, false);

  const ss: any = sanitizeSchoolSettings({
    teachers: [
      { id: 't1', name: 'Off', isActive: 'false' },
      { id: 't3', name: 'Hod', isActive: 'true', isHod: 'true' },
    ],
    presence: { '1': { active: 'true', arrivalTime: '07:30', departureTime: '14:30' } },
    staffAttendanceRecords: [
      { id: 'a1', teacherId: 't3', date: '2026-12-21', type: 'absence', notifiedSecretary: 'true' },
    ],
  });
  assert.equal(ss.teachers[0].isActive, false, "isActive:'false' teacher stays inactive");
  assert.equal(ss.teachers[1].isActive, true);
  assert.equal(ss.teachers[1].isHod, true, "isHod:'true' kept");
  assert.equal(ss.presence['1'].active, true, "presence active:'true' stays a working day");
  assert.equal(ss.staffAttendanceRecords[0].notifiedSecretary, true);

  const v: any = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    profile: { displayName: 'A', isGoogleConnected: 'true', enableLessonAlerts: 'false' },
    workingHours: { workingDays: [1], startTime: '09:00', endTime: '21:00' },
    todos: [{ id: 'x', text: 'hi' }],
  });
  assert.equal(v.isValid, true);
  assert.equal(v.data.profile.isGoogleConnected, true);
  assert.equal(v.data.profile.enableLessonAlerts, false);

  const msgs: any = sanitizeInspirationMessages([{ id: 'm1', text: 'hi', isFavorite: 'true', isCustom: 'true' }]);
  assert.equal(msgs[0].isFavorite, true);
  assert.equal(msgs[0].isCustom, true);
  assert.equal(sanitizeComplaintRecord({ id: 'c', weeklyReportSent: 'true' }, 0).weeklyReportSent, true,
    'complaint weekly report not re-sent');
  assert.equal(sanitizeVisitRecord({ id: 'v', weeklyReportSent: 'true', isDownloaded: 'false' }, 0).weeklyReportSent, true);
  assert.equal(sanitizeVisitRecord({ id: 'v', isDownloaded: 'false' }, 0).isDownloaded, false);
}

// 4) Supervision tombstones R12 missed: staffAttendance /
// parentComplaints / stageReports / weeklyPlanStatuses /
// bookletObservations / stageFollowUps spread deleted raw, so
// deleted:'false' (truthy string) hid live records from every
// consumer filtering !deleted, and junk updatedAt spread verbatim.
{
  const ss: any = sanitizeSchoolSettings({
    staffAttendanceRecords: [{ id: 'a1', teacherId: 't1', date: '2026-12-21', type: 'absence', deleted: 'false', updatedAt: 'junk' }],
    parentComplaints: [{ id: 'p1', status: 'new', deleted: 'false' }],
    stageReports: [{ id: 'r1', status: 'draft', timestamp: 1, deleted: 'false' }],
    weeklyPlanStatuses: [{ id: 'w1', status: 'sent', deleted: 'false' }],
    bookletObservations: [{ id: 'b1', className: '10A', status: 'completed', deleted: 'false', updatedAt: 'junk' }],
    stageFollowUps: [{ id: 'f1', date: '2026-12-21', deleted: 'false' }],
  });
  for (const key of ['staffAttendanceRecords', 'parentComplaints', 'stageReports',
    'weeklyPlanStatuses', 'bookletObservations', 'stageFollowUps']) {
    assert.equal(ss[key][0].deleted, false, `${key} deleted:'false' is not a tombstone`);
  }
  assert.equal(typeof ss.staffAttendanceRecords[0].updatedAt, 'number');
  assert.equal(typeof ss.bookletObservations[0].updatedAt, 'number');
  const dead: any = sanitizeSchoolSettings({
    staffAttendanceRecords: [{ id: 'a2', teacherId: 't1', date: '2026-12-21', type: 'absence', deleted: 'true' }],
  });
  assert.equal(dead.staffAttendanceRecords[0].deleted, true, 'real tombstone stays deleted');
}

// 5) Case-variant enums: a legacy 'LATE_ARRIVAL' staff record
// restored as a full absence, 'RESOLVED' parent complaint
// resurrected as new, 'SENT' plan/report reset, 'COMPLETED'
// booklet reset — and settings theme/language/reportLanguage
// case variants were dropped to defaults.
{
  const ss: any = sanitizeSchoolSettings({
    staffAttendanceRecords: [
      { id: 'a1', teacherId: 't1', date: '2026-12-21', type: 'LATE_ARRIVAL' },
      { id: 'a2', teacherId: 't1', date: '2026-12-21', type: ' Early_Leave ' },
    ],
    parentComplaints: [{ id: 'p1', status: 'RESOLVED' }],
    stageReports: [{ id: 'r1', status: 'SENT', timestamp: 1 }],
    weeklyPlanStatuses: [{ id: 'w1', status: 'Sent' }],
    bookletObservations: [{ id: 'b1', className: '10A', status: 'COMPLETED', updatedAt: 1 }],
    stageFollowUps: [{ id: 'f1', date: '2026-12-21', periodType: 'MONTHLY' }],
  });
  assert.equal(ss.staffAttendanceRecords[0].type, 'late_arrival', 'late arrival not a full absence');
  assert.equal(ss.staffAttendanceRecords[1].type, 'early_leave');
  assert.equal(ss.parentComplaints[0].status, 'resolved');
  assert.equal(ss.stageReports[0].status, 'sent');
  assert.equal(ss.weeklyPlanStatuses[0].status, 'sent');
  assert.equal(ss.bookletObservations[0].status, 'completed');
  assert.equal(ss.stageFollowUps[0].periodType, 'monthly');

  const v: any = validateAndSanitizeBackupPayload({
    version: '2.0.0', theme: 'Dark', reportLanguage: 'AR',
    profile: { displayName: 'A', language: 'DE' },
    todos: [{ id: 'x', text: 'hi' }],
  });
  assert.equal(v.data.theme, 'dark');
  assert.equal(v.data.reportLanguage, 'ar');
  assert.equal(v.data.profile.language, 'de');
}

console.log('review23 round14 settings/mcp: all ok');
