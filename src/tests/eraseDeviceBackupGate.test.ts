import assert from 'node:assert/strict';
import {
  evaluateEraseDeviceBackupGate,
  ERASE_DEVICE_MAX_BACKUP_AGE_MS
} from '../components/GoogleCloudSyncCard';

// OLD-18 — 'Erase this device' backup gate: a cloud copy only unlocks the
// erase action when it is restorable (same validator as a real restore) AND
// recent (at most ERASE_DEVICE_MAX_BACKUP_AGE_MS old). The local on-device
// backup never counts: the wipe deletes it too.

const NOW = new Date('2026-12-01T12:00:00.000Z').getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

function validBackupJson(timestampIso?: string): string {
  return JSON.stringify({
    timestamp: timestampIso ?? new Date(NOW - 2 * DAY_MS).toISOString(),
    version: '2.0.0',
    profile: { displayName: 'Teacher' },
    groups: [{ id: 'grp_1', name: 'Group 1' }],
    students: [{ id: 'st_1', name: 'Student 1', groupId: 'grp_1' }],
    lessons: [],
    payments: [],
    notifications: []
  });
}

interface TestCase {
  id: string;
  name: string;
  fn: () => void | Promise<void>;
}

const tests: TestCase[] = [];
function test(id: string, name: string, fn: () => void | Promise<void>) {
  tests.push({ id, name, fn });
}

test('EG-01', 'gate window is 7 days', () => {
  assert.equal(ERASE_DEVICE_MAX_BACKUP_AGE_MS, 7 * DAY_MS);
});

test('EG-02', 'no cloud copy at all -> no-cloud-copy, locked', () => {
  const s = evaluateEraseDeviceBackupGate(null, null, NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'no-cloud-copy');
  assert.equal(s.backupTimeIso, null);
});

test('EG-03', 'empty cloud copy string -> no-cloud-copy, locked', () => {
  const s = evaluateEraseDeviceBackupGate('', null, NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'no-cloud-copy');
});

test('EG-04', 'cloud copy that is not JSON -> cloud-copy-invalid, locked', () => {
  const s = evaluateEraseDeviceBackupGate('{not json', null, NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'cloud-copy-invalid');
});

test('EG-05', 'cloud copy with a non-array collection -> cloud-copy-invalid, locked', () => {
  const bad = JSON.stringify({
    timestamp: new Date(NOW - DAY_MS).toISOString(),
    version: '2.0.0',
    students: 'not-an-array'
  });
  const s = evaluateEraseDeviceBackupGate(bad, new Date(NOW - DAY_MS).toISOString(), NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'cloud-copy-invalid');
});

test('EG-06', 'cloud copy with unsupported future version -> cloud-copy-invalid, locked', () => {
  const bad = JSON.stringify({
    timestamp: new Date(NOW - DAY_MS).toISOString(),
    version: '3.0.0',
    students: []
  });
  const s = evaluateEraseDeviceBackupGate(bad, new Date(NOW - DAY_MS).toISOString(), NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'cloud-copy-invalid');
});

test('EG-07', 'valid recent cloud copy -> ok, unlocks erase', () => {
  const remoteIso = new Date(NOW - 2 * DAY_MS).toISOString();
  const s = evaluateEraseDeviceBackupGate(validBackupJson(), remoteIso, NOW);
  assert.equal(s.ok, true);
  assert.equal(s.reason, 'ok');
  assert.equal(s.backupTimeIso, remoteIso);
});

test('EG-08', 'valid cloud copy 10 days old -> cloud-copy-stale, locked', () => {
  const remoteIso = new Date(NOW - 10 * DAY_MS).toISOString();
  const s = evaluateEraseDeviceBackupGate(validBackupJson(), remoteIso, NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'cloud-copy-stale');
  assert.equal(s.backupTimeIso, remoteIso);
});

test('EG-09', 'boundary: 6d23h old -> ok; 7d1h old -> stale', () => {
  const justInside = new Date(NOW - (7 * DAY_MS - 60 * 60 * 1000)).toISOString();
  const inside = evaluateEraseDeviceBackupGate(validBackupJson(), justInside, NOW);
  assert.equal(inside.ok, true, '6d23h-old copy must still unlock');

  const justOutside = new Date(NOW - (7 * DAY_MS + 60 * 60 * 1000)).toISOString();
  const outside = evaluateEraseDeviceBackupGate(validBackupJson(), justOutside, NOW);
  assert.equal(outside.ok, false);
  assert.equal(outside.reason, 'cloud-copy-stale');
});

test('EG-10', 'no snapshot date: falls back to the payload timestamp', () => {
  const payloadIso = new Date(NOW - DAY_MS).toISOString();
  const s = evaluateEraseDeviceBackupGate(validBackupJson(payloadIso), null, NOW);
  assert.equal(s.ok, true);
  assert.equal(s.backupTimeIso, payloadIso);
});

test('EG-11', 'no date anywhere -> cloud-copy-stale, locked (recency unprovable)', () => {
  const noDate = JSON.stringify({ version: '2.0.0', students: [], groups: [] });
  const s = evaluateEraseDeviceBackupGate(noDate, null, NOW);
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'cloud-copy-stale');
});

test('EG-12', 'snapshot date wins over an older payload timestamp', () => {
  const remoteIso = new Date(NOW - DAY_MS).toISOString();
  const oldPayloadIso = new Date(NOW - 30 * DAY_MS).toISOString();
  const s = evaluateEraseDeviceBackupGate(validBackupJson(oldPayloadIso), remoteIso, NOW);
  assert.equal(s.ok, true);
  assert.equal(s.backupTimeIso, remoteIso);
});

test('EG-13', 'future-dated copy (clock skew) does not lock the gate', () => {
  const futureIso = new Date(NOW + DAY_MS).toISOString();
  const s = evaluateEraseDeviceBackupGate(validBackupJson(), futureIso, NOW);
  assert.equal(s.ok, true);
});

async function run() {
  console.log(`\nRunning ${tests.length} Erase-Device Backup Gate (OLD-18) Tests...\n`);
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      console.log(`  ✅ [${t.id}] ${t.name}`);
    } catch (err) {
      console.error(`  ❌ [${t.id}] ${t.name}`);
      console.error(err);
      process.exit(1);
    }
  }
  console.log(`\n🎉 All ${passed}/${tests.length} Erase-Device Backup Gate tests passed!\n`);
}

run();
