import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload,
  analyzeBackupPayload,
  sanitizeSchoolSettings
} from '../utils/backupEngine';

/** Review23 round5 settings/backup/supervision. Run: npx tsx src/tests/review23Round5SettingsBackupSupervision20261221.test.ts */
const emptyState = {
  students: [], groups: [], lessons: [], payments: [], notifications: [],
  profile: { displayName: 'T' } as any
};

// Junk-only sections beyond the original guard list must refuse the
// file, not sanitize to [] and wipe live data on replace restore.
for (const key of [
  'hodStudents', 'hodComplaints', 'hodActionPlans', 'hodVisits',
  'customAiBackgrounds', 'financeCategories', 'financeRecurring',
  'financeInstallments', 'financeNotifications', 'inspirationMessages',
  'zoomMeetingRecords', 'zoomMeetingHistory', 'grainRecordingMatches',
  'groupWeeklySessions', 'grainGroupLearningRecords'
]) {
  const r = validateAndSanitizeBackupPayload({ version: '2.0.0', data: { [key]: [null, 42, 'junk'] } });
  assert.equal(r.isValid, false, `${key} junk-only must be refused`);
  assert.match(r.errorMessage || '', new RegExp(key));
}
// A genuinely empty section still validates (intentional clear).
assert.equal(
  validateAndSanitizeBackupPayload({ version: '2.0.0', data: { hodVisits: [] } }).isValid, true);

// Presence-only partial backups (no claimed categories) derive their
// category for every section, not just the old hand-kept list.
for (const [key, value, category] of [
  ['financeTransactions', [{ id: 'tx1', amount: 5 }], 'financial'],
  ['hodVisits', [{ id: 'v1', teacherName: 'A' }], 'school_hod'],
  ['notificationSettings', { masterEnabled: false }, 'notifications'],
  ['pickerNames', ['Ahmed'], 'settings'],
  ['grainRecordingMatches', [{ id: 'g1' }], 'meeting_links'],
  ['customAiBackgrounds', [{ id: 'b1', dataUrl: 'https://x/y.png' }], 'settings']
] as const) {
  const a = analyzeBackupPayload({ version: '2.0.0', data: { [key]: value } }, emptyState);
  assert.equal(a.isValid, true, `${key} analysis valid`);
  assert.ok(a.categories.includes(category as any), `${key} -> ${category}, got ${a.categories}`);
}

// Certificate object fields cannot survive into template renders.
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { certificates: [{ id: 'c1', studentName: { x: 1 }, recipientName: { y: 2 },
      certificateType: { z: 3 }, language: ['ar'], template: 42 }] }
  });
  assert.equal(r.isValid, true);
  const cert = r.data.certificates[0];
  assert.equal(cert.recipientName, 'Student');
  assert.equal(cert.certificateType, 'achievement');
  assert.equal(cert.language, 'en');
  assert.equal(cert.template, 'classic');
  const ok = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { certificates: [{ id: 'c2', studentName: 'Mona', certificateType: 'honor', language: 'ar', template: 'elegant' }] }
  });
  assert.equal(ok.data.certificates[0].recipientName, 'Mona');
  assert.equal(ok.data.certificates[0].template, 'elegant');
}

// Supervision status/period fields are typed.
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      hodComplaints: [{ id: 'h1', status: { x: 1 } }],
      hodStudents: [{ id: 's1', nameAr: 'أ', status: ['active'] }]
    }
  });
  assert.equal(r.data.hodComplaints[0].status, 'pending');
  assert.equal(r.data.hodStudents[0].status, 'active');
  const school = sanitizeSchoolSettings({
    stageReports: [{ id: 'r1', status: { x: 1 } }, { id: 'r2', status: 'sent' }],
    stageFollowUps: [
      { id: 'f1', periodType: { x: 1 }, teachersData: [] },
      { id: 'f2', periodType: 'termly', teachersData: [] }
    ]
  }) as any;
  assert.equal(school.stageReports[0].status, 'draft');
  assert.equal(school.stageReports[1].status, 'sent');
  assert.equal(school.stageFollowUps[0].periodType, 'weekly');
  assert.equal(school.stageFollowUps[1].periodType, 'termly');
}

console.log('review23Round5SettingsBackupSupervision20261221: all assertions passed');
