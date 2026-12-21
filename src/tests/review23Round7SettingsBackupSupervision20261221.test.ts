import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  absentTeachersOnDate,
  findStaffAttendanceConflict,
  calculateStaffAttendanceMetrics,
  formatSecretaryNotification
} from '../utils/staffAttendanceUtils';
import { sanitizeWorkingHours, validateAndSanitizeBackupPayload } from '../utils/backupEngine';

/** Review23 round7 settings/backup/supervision+MCP/security.
 *  Run: npx tsx src/tests/review23Round7SettingsBackupSupervision20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// 1) Legacy variant attendance dates: absent lookup + conflict guard.
{
  const settings: any = {
    staffAttendanceRecords: [
      { id: 'a1', teacherId: 't1', teacherName: 'A', date: '21.12.2026', type: 'absence' },
      { id: 'a2', teacherId: 't2', teacherName: 'B', date: '2026-12-21', type: 'absence', absenceScope: 'lesson_based', periodNumber: 3 }
    ]
  };
  const blocked = absentTeachersOnDate(settings, '2026-12-21');
  assert.equal(blocked.get('t1'), null, 'variant-date full-day absence blocks');
  assert.deepEqual([...(blocked.get('t2') || [])], [3]);
  const conflict = findStaffAttendanceConflict(settings.staffAttendanceRecords, {
    teacherId: 't1', date: '2026-12-21', type: 'late_arrival'
  });
  assert.equal(conflict?.id, 'a1', 'late record conflicts with variant-date full-day absence');
  assert.match(
    formatSecretaryNotification('absence' as any, 'A', '21.12.2026', 0),
    /21\/12\/2026/
  );
}

// 2) Metrics: variant-date absence counts in the attendance rate.
{
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const [y, m, d] = iso.split('-');
  const variant = `${d}.${m}.${y}`;
  const teachers: any[] = [{ id: 't1', name: 'A', isActive: true, stage: 'Primary' }];
  const settings: any = {
    presence: { [String(today.getDay())]: { active: true, arrivalTime: '07:30', departureTime: '14:30' } }
  };
  const metrics = calculateStaffAttendanceMetrics(
    [{ id: 'a1', teacherId: 't1', teacherName: 'A', date: variant, type: 'absence', stageName: 'Primary' } as any],
    teachers, settings, 'this_month', 'all'
  );
  assert.equal(metrics.totalAbsences, 1);
  assert.ok(metrics.averageAttendanceRate < 100, 'variant-date absence lowers the rate');
}

// 3) Working-hours Sunday 7 -> 0; profile name/defaultLocation typed.
{
  assert.deepEqual(
    sanitizeWorkingHours({ workingDays: [7, 1, 7, 99], startTime: '09:00', endTime: '21:00' })?.workingDays,
    [0, 1]
  );
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: { profile: { displayName: 'T', name: { x: 1 }, defaultLocation: ['loc'] } }
  });
  assert.equal(r.isValid, true);
  assert.equal((r.data.profile as any).name, undefined);
  assert.equal((r.data.profile as any).defaultLocation, undefined);
}

// 4) MCP redaction: jwt/hmac/*Pass keys + slash-grouped phone.
{
  const { __stripCredentialKeysForTesting, __redactPhonesFromTextForTesting } =
    await import('../api/mcpServer.js');
  const out: any = __stripCredentialKeysForTesting({
    jwt: 'aaa.bbb', hmacSignature: 'sig', userPass: 'pw', dbPass: 'pw2',
    note: 'call 0100/123/4567 please', teacherSignature: 'Herr A'
  });
  assert.equal(out.jwt, undefined);
  assert.equal(out.hmacSignature, undefined);
  assert.equal(out.userPass, undefined);
  assert.equal(out.dbPass, undefined);
  assert.equal(out.teacherSignature, 'Herr A', 'plain signature key kept');
  assert.ok(!__redactPhonesFromTextForTesting('0100/123/4567').includes('0100'));
}

// 5) SetupWizard: avatar preserved + reopen re-syncs from latest profile.
{
  const src = readFileSync(join(root, 'src/components/SetupWizard.tsx'), 'utf8');
  assert.ok(!src.includes("avatarUrl: '',"), 'finish must not wipe avatar');
  assert.ok(src.includes('connectedGoogleUser?.photoURL || profile.avatarUrl'));
  assert.ok(src.includes('profileRef.current'), 'manual open re-syncs stale form state');
}

console.log('review23Round7 settings/backup/supervision: all passed');
