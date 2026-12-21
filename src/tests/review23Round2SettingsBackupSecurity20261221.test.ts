import assert from 'node:assert/strict';
import { validateAndSanitizeBackupPayload } from '../utils/backupEngine';

/**
 * Review23 round2 — Settings/Backup/Supervision+MCP/Security.
 * Own test file, intentionally NOT wired into package.json.
 * Run: npx tsx src/tests/review23Round2SettingsBackupSecurity20261221.test.ts
 */

// Corrupt non-array homework/picker/pruned sections are refused up
// front like every other collection (previously spread raw via
// ...data and crashed/wrote garbage mid-restore).
for (const key of ['homeworkAssignments', 'homeworkSubmissions', 'pickerNames', 'prunedLessonIds']) {
  const r = validateAndSanitizeBackupPayload({ version: '2.5.0', data: { [key]: 'corrupt' } });
  assert.equal(r.isValid, false, `${key} non-array rejected`);
}

// Corrupt theme/accentColor never reach storage: an accentColor
// object used to persist and crash applyAccentToDocument on boot.
const bad = validateAndSanitizeBackupPayload({
  version: '2.5.0',
  data: {
    theme: { evil: true },
    accentColor: { replace: 'x' },
    pickerNames: ['Ahmed', 42, null, '  ', 'Mona'],
    prunedLessonIds: ['les1', 7, ''],
    homeworkAssignments: [{ id: 'hw1' }, 'junk', null, ['x'], { id: 'hw1', newer: true }],
    homeworkSubmissions: [{ id: 'sub1' }, 42],
  },
});
assert.equal(bad.isValid, true);
assert.equal(bad.data.theme, undefined, 'object theme dropped');
assert.equal(bad.data.accentColor, undefined, 'object accentColor dropped');
assert.deepEqual(bad.data.pickerNames, ['Ahmed', 'Mona'], 'pickerNames strings only');
// Stale expectation 2026-12-21: numeric id 7 canonicalises to '7'
// (R23R30 refField, same as every other id reader) so the pruned row
// stays pruned instead of resurrecting; output is still strings only.
assert.deepEqual(bad.data.prunedLessonIds, ['les1', '7'], 'prunedLessonIds strings only');
assert.equal(bad.data.homeworkAssignments.length, 1, 'homework rows objects only, deduped');
assert.equal(bad.data.homeworkSubmissions.length, 1, 'submission rows objects only');

// Legit values survive unchanged (preset, hex, hex- prefixed).
for (const accentColor of ['blue', '#3b82f6', 'hex-3b82f6', 'accent-rose']) {
  const r = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: { theme: 'amoled', accentColor, pickerNames: [], homeworkAssignments: [] },
  });
  assert.equal(r.isValid, true);
  assert.equal(r.data.theme, 'amoled');
  assert.equal(r.data.accentColor, accentColor, `accent ${accentColor} kept`);
  assert.deepEqual(r.data.homeworkAssignments, [], 'empty homework section stays empty, not undefined');
}

// Absent sections stay undefined so partial restore skips them.
const absent = validateAndSanitizeBackupPayload({ version: '2.5.0', data: { students: [] } });
assert.equal(absent.isValid, true);
assert.equal(absent.data.homeworkAssignments, undefined);
assert.equal(absent.data.theme, undefined);
assert.equal(absent.data.accentColor, undefined);

console.log('[PASS] review23 round2 settings/backup/security');
