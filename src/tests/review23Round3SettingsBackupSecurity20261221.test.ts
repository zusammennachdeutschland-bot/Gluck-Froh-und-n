import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateAndSanitizeBackupPayload } from '../utils/backupEngine';

/**
 * Review23 round3 — Settings/Backup/Supervision+MCP/Security.
 * Own test file, intentionally NOT wired into package.json.
 * Run: npx tsx src/tests/review23Round3SettingsBackupSecurity20261221.test.ts
 */
const read = (p: string) => readFileSync(p, 'utf8');

// 1) Corrupt settings sections sanitize to usable shapes instead of
// reaching render raw (restore applies them with no default merge).
const r = validateAndSanitizeBackupPayload({
  version: '2.5.0',
  data: {
    notificationSettings: {
      masterEnabled: 'yes',
      lessonReminder: 'loud',
      lessonStart: { enabled: false, sound: 'evil', priority: 'urgent' },
      lessonReminderMinutesBefore: 'soon',
      dailySummaryTime: '25:99',
      alarmTone: 'siren'
    },
    inspirationSettings: { frequency: 'hourly', displayMethod: 'popup', source: 'mine', lastShownDate: 42 },
    inspirationMessages: [
      { id: 'a', text: 'Keep me', isFavorite: true },
      { text: 42 }, 'junk', null, { id: 7, text: 'Minted id' }
    ],
    workingHours: { workingDays: 'Mon-Fri', startTime: '9am', endTime: {} },
    profile: {
      id: 99, displayName: 'Abdo', email: { x: 1 }, currency: ['EGP'],
      avatarUrl: 42, isGoogleConnected: 'yes', lastSyncedAt: 123,
      workingHours: { workingDays: [1, 2, 2, 99, '3'], startTime: '08:30', endTime: '20:00' },
      weeklyWorkingHours: { 1: { isOff: 'no', startTime: 'bad', endTime: '21:00' }, 9: { isOff: true } },
      weeklyIncomeGoal: Number.NaN,
      schoolSettings: 'corrupt-string'
    },
    schoolSettings: {
      schoolName: 'Al Alsun',
      presence: { 1: { active: 'yes', arrivalTime: 'bad', departureTime: '14:30' }, 9: { active: true } },
      periodSettings: { periodsCount: 999, firstPeriodStart: '8am', defaultDuration: -5, customDurations: { 1: 30, x: 40, 2: 'long' } },
      schedule: { 1: 'not-an-array', 2: [{ periodNumber: '3', className: 42 }, 'junk', null] },
      teacherSchedules: { t1: { 1: [{ periodNumber: 2, className: '5A' }] }, t2: 'junk' },
      customTimedSessions: [{ id: 5, dayKey: '9', startTime: 'bad', className: 42 }],
      germanStudents: [{ nameAr: 'أحمد', gradeClass: 42, gender: '?' }, 'junk'],
      termVisitPlannerSettings: {
        term: 42, workingDays: ['1', '9', 2], visitsPerTeacherPerClass: 999,
        plannedVisits: [{ id: 'v1' }, 'junk'], requirements: 'junk'
      }
    }
  }
});
assert.equal(r.isValid, true);
const ns = r.data.notificationSettings;
assert.equal(ns.masterEnabled, true, 'non-boolean master falls back to default');
assert.equal(ns.lessonReminder.enabled, true, 'string category replaced by default category');
assert.equal(ns.lessonStart.enabled, false, 'real category toggle kept');
assert.equal(ns.lessonStart.sound, 'default', 'unknown sound replaced');
assert.equal(ns.lessonReminderMinutesBefore, 15, 'non-numeric minutes default (no .toString crash)');
assert.equal(ns.dailySummaryTime, '20:00');
assert.equal(ns.alarmTone, 'digital');
assert.deepEqual(
  [r.data.inspirationSettings.frequency, r.data.inspirationSettings.displayMethod, r.data.inspirationSettings.source],
  ['daily', 'both', 'all'], 'inspiration enums whitelisted');
assert.equal(r.data.inspirationSettings.lastShownDate, undefined);
assert.equal(r.data.inspirationMessages.length, 2, 'inspiration rows objects with text only');
assert.equal(r.data.inspirationMessages[0].isFavorite, true);
assert.deepEqual(r.data.workingHours, { workingDays: [], startTime: '09:00', endTime: '21:00' });
const p = r.data.profile;
assert.equal(p.email, '', 'object email dropped');
assert.equal(p.currency, 'EGP');
assert.equal(p.avatarUrl, '');
assert.equal(p.isGoogleConnected, false);
assert.equal(p.lastSyncedAt, null);
// R23R15/R17: string day '3' is a real working day now (was dropped).
assert.deepEqual(p.workingHours.workingDays, [1, 2, 3], 'workingDays ints in range, deduped');
assert.equal(p.weeklyWorkingHours[1].isOff, false);
assert.equal(p.weeklyIncomeGoal, undefined, 'NaN goal dropped');
assert.equal(p.schoolSettings?.schoolName, 'Al Alsun',
  'profile schoolSettings is the sanitized copy, never the raw corrupt fallback');
const ss = r.data.schoolSettings;
assert.deepEqual(ss.presence['1'], { active: false, arrivalTime: '07:30', departureTime: '14:30' });
assert.equal(ss.presence['9'], undefined, 'presence day keys 0-6 only');
assert.equal(ss.periodSettings.periodsCount, 16, 'periodsCount clamped');
assert.equal(ss.periodSettings.firstPeriodStart, '08:00');
assert.equal(ss.periodSettings.defaultDuration, 5, 'duration clamped to floor');
assert.deepEqual(ss.periodSettings.customDurations, { 1: 30 }, 'custom durations numeric only');
assert.deepEqual(ss.schedule['1'], [], 'non-array schedule day becomes empty (no .map crash)');
assert.equal(ss.schedule['2'].length, 1, 'schedule rows objects only');
assert.equal(ss.schedule['2'][0].className, undefined);
assert.equal(ss.teacherSchedules.t1['1'][0].className, '5A', 'legit teacher schedule kept');
assert.equal(ss.teacherSchedules.t2, undefined);
assert.equal(ss.customTimedSessions[0].dayKey, '0');
assert.equal(ss.customTimedSessions[0].startTime, '08:00');
assert.equal(ss.germanStudents.length, 1);
assert.equal(ss.germanStudents[0].gradeClass, '', 'gradeClass always a string (toUpperCase-safe)');
assert.equal(ss.germanStudents[0].gender, 'Boy');
assert.equal(ss.termVisitPlannerSettings.visitsPerTeacherPerClass, 20);
// Integrator: numeric day 2 coerces to '2' (only out-of-range '9' drops).
assert.deepEqual(ss.termVisitPlannerSettings.workingDays, ['1', '2']);
assert.equal(ss.termVisitPlannerSettings.plannedVisits.length, 1);
assert.equal(ss.termVisitPlannerSettings.requirements, undefined);

// Legit settings survive unchanged; absent sections stay undefined.
const legit = validateAndSanitizeBackupPayload({
  version: '2.5.0',
  data: {
    notificationSettings: { masterEnabled: false, lessonReminderMinutesBefore: 30, dailySummaryTime: '21:15' },
    workingHours: { workingDays: [1, 2, 3], startTime: '10:00', endTime: '22:00' }
  }
});
assert.equal(legit.data.notificationSettings.masterEnabled, false);
assert.equal(legit.data.notificationSettings.lessonReminderMinutesBefore, 30);
assert.equal(legit.data.notificationSettings.dailySummaryTime, '21:15');
assert.deepEqual(legit.data.workingHours, { workingDays: [1, 2, 3], startTime: '10:00', endTime: '22:00' });
const absent = validateAndSanitizeBackupPayload({ version: '2.5.0', data: { students: [] } });
assert.equal(absent.data.notificationSettings, undefined);
assert.equal(absent.data.inspirationMessages, undefined);
assert.equal(absent.data.workingHours, undefined);

// 2) Profile save must not wipe the avatar.
assert.ok(!read('src/components/TeacherProfileSection.tsx').includes('avatarUrl: undefined'),
  'profile save no longer clears avatarUrl');

// 3) Selective-restore file reader surfaces read failures.
const center = read('src/components/SmartBackupCenter.tsx');
const uploadAt = center.indexOf('const handleFileUpload');
const uploadBlock = center.slice(uploadAt, center.indexOf('const tryParseAndAnalyze', uploadAt));
assert.ok(uploadBlock.includes('reader.onerror'), 'handleFileUpload reader has onerror');
assert.ok(uploadBlock.includes('reader.onabort'), 'handleFileUpload reader has onabort');

// 4) MCP export redaction: pwd/passcode/passphrase/*Code spellings.
const { __stripCredentialKeysForTesting, __redactLiveLinksFromTextForTesting } =
  await import('../api/mcpServer.js');
const stripped: any = __stripCredentialKeysForTesting({
  pwd: 'hunter2x', passcode: '123456', passphrase: 'correct horse',
  verificationCode: '998877', recoveryCode: 'rec-123', accessCode: 'acc-123',
  note: 'keep me', author: 'Abdo', categoryKey: 'math'
});
for (const k of ['pwd', 'passcode', 'passphrase', 'verificationCode', 'recoveryCode', 'accessCode']) {
  assert.equal(stripped[k], undefined, `${k} stripped from export`);
}
assert.equal(stripped.note, 'keep me');
assert.equal(stripped.author, 'Abdo', 'author not a credential key');
assert.equal(stripped.categoryKey, 'math', 'categoryKey not a credential key');
const labelled = __redactLiveLinksFromTextForTesting(
  'pwd: hunter2x passcode=123456 verificationCode: 998877 note: hello');
assert.ok(!labelled.includes('hunter2x') && !labelled.includes('123456') && !labelled.includes('998877'),
  'labelled pwd/passcode/verificationCode redacted in free text');
assert.ok(labelled.includes('hello'), 'ordinary note text kept');

// 5) Wipe failure copy must not claim nothing was deleted
// (clearAllData clears storage before its later steps can throw).
const settings = read('src/components/SettingsView.tsx');
assert.ok(!settings.includes('Data wipe failed — nothing'), 'no false wipe-failure claim');
assert.ok(settings.includes('some data may already be deleted'), 'honest wipe-failure copy');

console.log('[PASS] review23 round3 settings/backup/security');
