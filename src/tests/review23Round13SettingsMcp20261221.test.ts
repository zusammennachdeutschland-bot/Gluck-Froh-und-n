import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, validateAndSanitizeBackupPayload,
  sanitizeVisitRecord, sanitizeActionPlanRecord,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';

/** Review23 ROUND13 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round13SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP key strip: pairing/invite codes (pairing IS the P2P credential
// in this app), totp/auth seeds, account/license/activation/service-
// account keys and encryptionSalt survived; innocents stay.
{
  const out: any = stripCreds({
    pairingCode: '111111', inviteCode: 'x', serviceAccountKey: 'k',
    accountKey: 'k', licenseKey: 'k', activationKey: 'k',
    totpSeed: 's', authSeed: 's', encryptionSalt: 's',
    categoryKey: 'keep', monkey: 'banana', keyboard: 'qwerty', author: 'Abdo',
  });
  assert.deepEqual(out, { categoryKey: 'keep', monkey: 'banana', keyboard: 'qwerty', author: 'Abdo' },
    'pairing/seed/account-key spellings stripped, innocents kept');
}

// 2) MCP free-text labels: pin/otp/totp/pass/userPass/pairingCode/
// seedPhrase/AccountKey labels leaked their values whole (key strip
// knew pin/totp since R7/R8, the label redactor never learned them).
{
  for (const secret of [
    'pin: 987654', 'otp: 123456', 'totp: 999888', 'pass: hunter2x',
    'userPass: hunter2x', 'loginPass=hunter2x', 'pairingCode: 424242',
    'AccountKey=abcDEF1234567890xyz==',
  ]) {
    assert.ok(!redactLinks(`note ${secret} end`).includes(secret.split(/[:=]\s*/)[1]),
      `labelled secret redacted: ${secret.split(':')[0]}`);
  }
  const sp = redactLinks('seedPhrase: "alpha beta gamma delta" end');
  assert.ok(!sp.includes('alpha') && !sp.includes('delta'), 'quoted seed phrase redacted whole');
  assert.equal(redactLinks('compass: north, lesson at 10:30'), 'compass: north, lesson at 10:30',
    'ordinary text survives');
}

// 3) Supervision gender: the HOD import recognises girl/female/أنثى/بنت,
// but backup restore only exact 'Girl' — every other spelling restored
// as Boy in BOTH germanStudents and top-level hodStudents.
{
  const ss: any = sanitizeSchoolSettings({
    germanStudents: [
      { id: 'g1', gender: 'girl' }, { id: 'g2', gender: 'أنثى' },
      { id: 'g3', gender: 'female' }, { id: 'g4', gender: ' Girl ' },
      { id: 'g5', gender: 'boy' }, { id: 'g6', gender: 'ذكر' },
    ],
  });
  assert.deepEqual(ss.germanStudents.map((s: any) => s.gender),
    ['Girl', 'Girl', 'Girl', 'Girl', 'Boy', 'Boy']);
  const v: any = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { hodStudents: [{ id: 'h1', gender: 'female' }, { id: 'h2', gender: 'بنت' }] },
  });
  assert.deepEqual(v.data.hodStudents.map((s: any) => s.gender), ['Girl', 'Girl']);
}

// 4) Staff attendance: uppercase absenceScope/absenceStatus restored
// verbatim — consumers compare === 'lesson_based' / === 'unexcused', so
// a lesson absence showed as full-day and UNEXCUSED showed as excused.
// Impossible date, Arabic-digit/fraction period, negative/huge minutes,
// legacy times and object notifiedAt/stageManagerId also spread raw.
{
  const ss: any = sanitizeSchoolSettings({
    staffAttendanceRecords: [{
      id: 'a', teacherId: 't', date: '31.12.2026', type: 'absence',
      absenceScope: 'LESSON_BASED', absenceStatus: 'UNEXCUSED',
      periodNumber: '٣', delayMinutes: -500, lostMinutes: 99999,
      scheduledArrivalTime: '7:5', actualArrivalTime: '2:30 PM',
      notifiedAt: { x: 1 }, stageManagerId: { x: 1 },
      replacementAssignments: [{ periodNumber: 2.5, className: '5A' }],
    }, {
      id: 'b', teacherId: 't', date: '2026-02-31', type: 'late_arrival',
      absenceScope: { x: 1 }, absenceStatus: 'junk',
    }],
  });
  const [a, b] = ss.staffAttendanceRecords;
  assert.equal(a.date, '2026-12-31', 'variant date canonicalized');
  assert.equal(a.absenceScope, 'lesson_based');
  assert.equal(a.absenceStatus, 'unexcused');
  assert.equal(a.periodNumber, 3, 'Arabic-digit period kept as number');
  assert.equal(a.delayMinutes, 0, 'negative delay clamped');
  assert.equal(a.lostMinutes, 1440, 'huge lost minutes clamped to a day');
  assert.equal(a.scheduledArrivalTime, '07:05');
  assert.equal(a.actualArrivalTime, '14:30');
  assert.equal(a.notifiedAt, undefined);
  assert.equal(a.stageManagerId, undefined);
  assert.equal(a.replacementAssignments[0].periodNumber, 3, 'fraction period rounded');
  assert.match(b.date, /^\d{4}-\d{2}-\d{2}$/, 'impossible date replaced');
  assert.notEqual(b.date, '2026-02-31');
  assert.equal(b.absenceScope, undefined, 'object scope dropped');
  assert.equal(b.absenceStatus, undefined, 'junk status dropped');
}

// 5) Supervision dates: visit/action-plan/parent-complaint/stage
// follow-up/planned-visit dates kept impossible/variant strings —
// new Date('2026-02-31') renders Invalid Date / March in print, and
// variant dates never match ISO month filters. Weekly-log weekNumber
// and stage timestamps were unbounded too.
{
  const visit = sanitizeVisitRecord({ id: 'v', visitedDate: '31.12.2026' }, 0);
  assert.equal(visit.visitedDate, '2026-12-31');
  const badVisit = sanitizeVisitRecord({ id: 'v', visitedDate: '2026-02-31', date: '2026-12-30' }, 0);
  assert.equal(badVisit.visitedDate, '2026-12-30', 'valid legacy date wins over impossible visitedDate');
  const ap = sanitizeActionPlanRecord(
    { id: 'a', startDate: '2026-02-31', weeklyLogs: [{ weekNumber: -2, logDate: '31.12.2026' }] }, 0);
  assert.match(ap.startDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(ap.startDate, '2026-02-31');
  assert.equal(ap.weeklyLogs[0].weekNumber, 1);
  assert.equal(ap.weeklyLogs[0].logDate, '2026-12-31');
  const ss: any = sanitizeSchoolSettings({
    parentComplaints: [{ id: 'p', date: '31.12.2026' }],
    stageReports: [{ id: 'r', weekTitle: 'W', timestamp: -5 }],
    stageFollowUps: [{ id: 'f', date: '31.12.2026', timestamp: -5 }],
    weeklyPlanStatuses: [{ id: 'w', gradeBand: 'G', status: 'sent', weekNumber: -3, sentAt: 'junk' }],
    termVisitPlannerSettings: {
      term: 'الثاني', startDate: '31.12.2026', endDate: '2026-02-31',
      workingDays: [1, 2, '3'],
      plannedVisits: [{ id: 'pv', dayKey: 2, date: '31.12.2026', periodNumber: 99 }],
    },
    customTimedSessions: [{ id: 'c', dayKey: 1, startTime: '08:00', endTime: '08:45' }],
    schedule: { '1': [{ id: 's', periodNumber: 2.5, startTime: '7:5', endTime: '2:30 PM' }] },
  });
  assert.equal(ss.parentComplaints[0].date, '2026-12-31');
  assert.ok(ss.stageReports[0].timestamp > 0, 'negative stage-report timestamp replaced');
  assert.equal(ss.stageFollowUps[0].date, '2026-12-31');
  assert.ok(ss.stageFollowUps[0].timestamp > 0);
  assert.equal(ss.weeklyPlanStatuses[0].weekNumber, 1, 'negative week clamped');
  assert.equal(ss.weeklyPlanStatuses[0].sentAt, undefined, 'junk sentAt dropped');
  assert.equal(ss.termVisitPlannerSettings.term, 'Term 2', 'planner term canonicalized');
  assert.equal(ss.termVisitPlannerSettings.startDate, '2026-12-31');
  assert.equal(ss.termVisitPlannerSettings.endDate, '', 'impossible endDate cleared, not invented');
  assert.deepEqual(ss.termVisitPlannerSettings.workingDays, ['1', '2', '3'],
    'numeric working days kept as string keys');
  const pv = ss.termVisitPlannerSettings.plannedVisits[0];
  assert.equal(pv.dayKey, '2', 'numeric dayKey becomes the string key consumers compare');
  assert.equal(pv.date, '2026-12-31');
  assert.equal(pv.periodNumber, 16, 'period clamped to schedule max');
  assert.equal(ss.customTimedSessions[0].dayKey, '1');
  assert.equal(ss.schedule['1'][0].periodNumber, 3);
  assert.equal(ss.schedule['1'][0].startTime, '07:05');
  assert.equal(ss.schedule['1'][0].endTime, '14:30');
}

// 6) Settings/backup leftovers: notification read:'false' rendered read
// (Boolean('false')), junk notification/school-note dates survived,
// school-note fraction period + NaN version, an unbounded https
// background URL, and negative/fraction profile goals.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      notifications: [
        { id: 'n1', title: 't', read: 'false', date: 'junk' },
        { id: 'n2', title: 't', read: 'true', date: '2026-12-30T10:00:00.000Z' },
      ],
      schoolNotes: [{ id: 'sn', text: 'x', periodNumber: 2.5, version: NaN, date: '31.12.2026', createdAt: 'junk' }],
      customAiBackgrounds: [
        { id: 'bg1', dataUrl: 'https://example.com/' + 'a'.repeat(5000), createdAt: NaN },
        { id: 'bg2', dataUrl: 'https://example.com/bg.png', createdAt: 1735689600000 },
      ],
      profile: { displayName: 'T', weeklyIncomeGoal: -100, monthlyIncomeGoal: 5000, financeStreak: 2.5 },
    },
  });
  assert.equal(v.isValid, true);
  assert.equal(v.data.notifications[0].read, false, "read:'false' is unread");
  assert.ok(Number.isFinite(Date.parse(v.data.notifications[0].date)), 'junk date replaced with a real instant');
  assert.equal(v.data.notifications[1].read, true);
  assert.equal(v.data.notifications[1].date, '2026-12-30T10:00:00.000Z', 'valid date kept');
  assert.equal(v.data.schoolNotes[0].periodNumber, 3);
  assert.equal(v.data.schoolNotes[0].version, 1, 'NaN version replaced');
  assert.equal(v.data.schoolNotes[0].date, '2026-12-31');
  assert.ok(Number.isFinite(Date.parse(v.data.schoolNotes[0].createdAt)), 'junk createdAt replaced');
  assert.equal(v.data.customAiBackgrounds[0].dataUrl, '', 'unbounded https background dropped');
  assert.ok(v.data.customAiBackgrounds[0].createdAt > 0, 'NaN createdAt replaced');
  assert.equal(v.data.customAiBackgrounds[1].dataUrl, 'https://example.com/bg.png');
  assert.equal(v.data.profile.weeklyIncomeGoal, undefined, 'negative goal dropped');
  assert.equal(v.data.profile.monthlyIncomeGoal, 5000);
  assert.equal(v.data.profile.financeStreak, 3, 'fraction streak rounded');
}

console.log('review23Round13SettingsMcp20261221: all assertions passed');
