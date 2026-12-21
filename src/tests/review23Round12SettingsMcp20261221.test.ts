import assert from 'node:assert/strict';
import {
  sanitizeVisitRecord, sanitizeComplaintRecord, sanitizeActionPlanRecord,
  sanitizeSchoolSettings, validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';

/** Review23 ROUND12 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round12SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP free-text redaction: Stripe secret keys use underscores
// (sk_live_… — the dash pattern missed them), HTTP Basic credentials,
// Google refresh tokens (1//0…), Facebook access tokens (EAA…) and
// OAuth callback params leaked whole from notes.
{
  for (const secret of [
    'sk_live_'+'4eC39HqLyjWDarjtT1zdp7dc',
    'sk_test_'+'4eC39HqLyjWDarjtT1zdp7dc',
    'Basic dXNlcjpwYXNzd29yZA==',
    '1//0gabcdefghijklmnopqrstuvwxyz0123456789ABCD',
    'EAACEdEose0cBA1234567890abcdefghijklmnopqrstuv',
  ]) {
    assert.ok(!redactLinks(`note ${secret} end`).includes(secret.split(' ').pop()!),
      `bare secret redacted: ${secret.slice(0, 12)}…`);
  }
  const cb = redactLinks('cb https://example.com/cb?access_token=ya29.secretvalue&refresh_token=1//0secret&code=4/0AX4XfWhsecretcode&state=ok end');
  assert.ok(!cb.includes('ya29.secretvalue'), 'access_token param redacted');
  assert.ok(!cb.includes('4/0AX4XfWhsecretcode'), 'oauth code param redacted');
  // (whole-URL portal pattern may take state too — stronger, fine)
  assert.ok(!cb.includes('1//0secret'), 'refresh_token param redacted');
  assert.equal(redactLinks('lesson at 10:30, group B2'), 'lesson at 10:30, group B2',
    'ordinary text survives');
}

// 2) MCP key strip: sessionCookie/authCookie (cookie as suffix),
// backupCodes, recoveryPhrase and oneTimeCode survived the strip.
{
  const out: any = stripCreds({
    sessionCookie: 'a', authCookie: 'b', backupCodes: ['c'],
    recoveryPhrase: 'd', oneTimeCode: 'e',
    monkey: 'banana', keyboard: 'qwerty', author: 'Abdo', keep: 'v',
  });
  assert.deepEqual(out, { monkey: 'banana', keyboard: 'qwerty', author: 'Abdo', keep: 'v' },
    'cookie/backup/recovery/one-time keys stripped, innocents kept');
}

// 3) Supervision deleted:'false' (string) tombstoned live records via
// Boolean('false') === true — R10 fixed students/groups only. Real
// tombstones ('true'/1/true) must stay deleted.
{
  assert.equal(sanitizeVisitRecord({ id: 'v', deleted: 'false' }, 0).deleted, false);
  assert.equal(sanitizeComplaintRecord({ id: 'c', deleted: 'false' }, 0).deleted, false);
  assert.equal((sanitizeActionPlanRecord({ id: 'a', deleted: 'false' }, 0) as any).deleted, false);
  assert.equal(sanitizeVisitRecord({ id: 'v', deleted: 'true' }, 0).deleted, true);
  assert.equal(sanitizeComplaintRecord({ id: 'c', deleted: 1 }, 0).deleted, true);
  const ss: any = sanitizeSchoolSettings({
    visitRecords: [{ id: 'v', deleted: 'false' }],
    complaints: [{ id: 'c', deleted: 'false' }],
    termVisitPlannerSettings: { plannedVisits: [{ id: 'tv', deleted: 'false' }] },
  });
  assert.equal(ss.visitRecords[0].deleted, false, 'nested visit not tombstoned');
  assert.equal(ss.complaints[0].deleted, false, 'nested complaint not tombstoned');
  assert.equal(ss.termVisitPlannerSettings.plannedVisits[0].deleted, false, 'term visit not tombstoned');
  const v: any = validateAndSanitizeBackupPayload({
    data: { schoolNotes: [{ id: 'n', title: 'x', content: 'y', deleted: 'false' }] },
  });
  assert.equal(v.data.schoolNotes[0].deleted, false, 'school note not tombstoned');
}

// 4) Visit overallScore is /75 everywhere in the UI but restore kept
// 99 / -5, skewing averages and printing 99/75. periodNumber kept
// Arabic digits / fractions / 99 (Number('٣') is NaN downstream).
{
  assert.equal(sanitizeVisitRecord({ id: 'v', overallScore: 99 }, 0).overallScore, 75);
  assert.equal(sanitizeVisitRecord({ id: 'v', overallScore: -5 }, 0).overallScore, 0);
  assert.equal(sanitizeVisitRecord({ id: 'v', overallScore: 70 }, 0).overallScore, 70, 'legit score kept');
  assert.equal(sanitizeVisitRecord({ id: 'v', periodNumber: '٣' }, 0).periodNumber, '3');
  assert.equal(sanitizeVisitRecord({ id: 'v', periodNumber: '2.5' }, 0).periodNumber, '3');
  assert.equal(sanitizeVisitRecord({ id: 'v', periodNumber: 99 }, 0).periodNumber, '16');
  assert.equal(sanitizeVisitRecord({ id: 'v', periodNumber: 0 }, 0).periodNumber, '1');
  assert.equal(sanitizeVisitRecord({ id: 'v', periodNumber: 'junk' }, 0).periodNumber, '1');
  const ss: any = sanitizeSchoolSettings({
    stageFollowUps: [{ id: 'f', includedVisits: [{ teacherName: 'T', overallScore: 99 }] }],
  });
  assert.equal(ss.stageFollowUps[0].includedVisits[0].overallScore, 75, 'included visit clamped too');
}

// 5) Complaint junk timestamp was kept verbatim and month fell back to
// the CURRENT month, misfiling the complaint; a valid legacy date
// must win, and month must derive from the resolved timestamp.
{
  const c = sanitizeComplaintRecord(
    { id: 'c', timestamp: 'junk', date: '2026-10-05' }, 0);
  assert.ok(String(c.timestamp).startsWith('2026-10-05'), `timestamp from date, got ${c.timestamp}`);
  assert.equal(c.month, 'October', 'month from resolved date, not today');
  assert.equal((c as any).date, '2026-10-05');
  const bad = sanitizeComplaintRecord(
    { id: 'c2', timestamp: '2026-13-45T99:99:99Z', date: '2026-02-31' }, 0);
  assert.ok(!Number.isNaN(Date.parse(String(bad.timestamp))), 'impossible timestamp replaced');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(String((bad as any).date)), 'impossible date replaced');
  const good = sanitizeComplaintRecord(
    { id: 'c3', timestamp: '2026-10-05T10:00:00.000Z', month: 'October' }, 0);
  assert.equal(good.timestamp, '2026-10-05T10:00:00.000Z', 'legit timestamp kept');
  assert.equal(good.month, 'October');
}

// 6) Todos (settings category) passed restore raw: an object text
// crashed the widget render, completed:'false' rendered done, an
// impossible dueDate and junk createdAt survived.
{
  const v: any = validateAndSanitizeBackupPayload({
    data: {
      todos: [
        { id: 't1', text: 'call parent', completed: 'false', dueDate: '2026-02-31', createdAt: 'junk' },
        { id: 't2', text: { x: 1 }, completed: true },
        { id: 't3', text: 'done thing', completed: 'true', dueDate: '2026-12-25', createdAt: 123 },
        { text: 'no id' },
      ],
    },
  });
  const todos = v.data.todos;
  assert.equal(todos.length, 3, 'object-text todo dropped, no-id kept with minted id');
  const t1 = todos.find((t: any) => t.id === 't1');
  assert.equal(t1.completed, false, "completed:'false' is not done");
  assert.equal(t1.dueDate, undefined, 'impossible dueDate dropped');
  assert.equal(typeof t1.createdAt, 'number', 'junk createdAt replaced');
  const t3 = todos.find((t: any) => t.id === 't3');
  assert.equal(t3.completed, true);
  assert.equal(t3.dueDate, '2026-12-25', 'legit dueDate kept');
  assert.equal(t3.createdAt, 123, 'legit createdAt kept');
}

console.log('[PASS] review23 round12 settings/backup/supervision/MCP/security');
