import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateAndSanitizeBackupPayload, sanitizeSchoolSettings } from '../utils/backupEngine';
import { __redactLiveLinksFromTextForTesting as redactLinks } from '../api/mcpServer';

/** Review23 round10 settings/backup/supervision+MCP/security.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round10SettingsBackupSupervision20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Legacy archived:true (status left 'active'/junk) must normalize at
// backup-restore ingress for students AND groups — status-only checks
// everywhere else resurrect an archived student/group after restore.
// Status variants ('ARCHIVED', ' archived ') and junk status objects
// likewise; active records stay active; archived flag stays in sync.
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      groups: [
        { id: 'g1', name: 'FlagArchived', status: 'active', archived: true },
        { id: 'g2', name: 'UpperArchived', status: 'ARCHIVED' },
        { id: 'g3', name: 'Live', status: 'active', archived: false },
        { id: 'g4', name: 'JunkStatus', status: { x: 1 } },
      ],
      students: [
        { id: 's1', name: 'FlagArchived', groupId: 'g3', status: 'active', archived: true },
        { id: 's2', name: 'SpacedArchived', groupId: 'g3', status: ' archived ' },
        { id: 's3', name: 'Live', groupId: 'g3', status: 'active' },
        { id: 's4', name: 'JunkStatus', groupId: 'g3', status: ['archived'] },
        { id: 's5', name: 'DeletedString', groupId: 'g3', status: 'active', deleted: 'false' },
      ],
    },
  });
  assert.equal(r.isValid, true);
  const g = Object.fromEntries(r.data.groups.map((x: any) => [x.id, x]));
  assert.equal(g.g1.status, 'archived', 'flag-only archived group normalized');
  assert.equal(g.g1.archived, true);
  assert.equal(g.g2.status, 'archived', 'uppercase ARCHIVED normalized');
  assert.equal(g.g2.archived, true, 'archived flag synced from status');
  assert.equal(g.g3.status, 'active');
  assert.equal(g.g3.archived, false);
  assert.equal(g.g4.status, 'active', 'junk group status -> active, not object');
  const s = Object.fromEntries(r.data.students.map((x: any) => [x.id, x]));
  assert.equal(s.s1.status, 'archived', 'flag-only archived student normalized');
  assert.equal(s.s1.archived, true);
  assert.equal(s.s2.status, 'archived', 'spaced archived normalized');
  assert.equal(s.s2.archived, true);
  assert.equal(s.s3.status, 'active');
  assert.equal(s.s3.archived, false);
  assert.equal(s.s4.status, 'active', 'junk student status -> active');
  assert.equal(s.s5.deleted, false, "deleted:'false' string must not vanish student");
}

// 2) Supervision copies: hodStudents + schoolSettings.germanStudents
// same legacy-flag normalization (two copies of the same roster).
{
  const r = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      hodStudents: [
        { id: 'h1', nameAr: 'أ', status: 'active', archived: true },
        { id: 'h2', nameAr: 'ب', status: 'ARCHIVED' },
        { id: 'h3', nameAr: 'ج', status: 'active' },
      ],
    },
  });
  assert.equal(r.isValid, true);
  const h = Object.fromEntries(r.data.hodStudents.map((x: any) => [x.id, x]));
  assert.equal(h.h1.status, 'archived', 'hod flag-only archived normalized');
  assert.equal(h.h2.status, 'archived');
  assert.equal(h.h3.status, 'active');

  const ss: any = sanitizeSchoolSettings({
    germanStudents: [
      { id: 'h1', nameAr: 'أ', status: 'active', archived: true },
      { id: 'h3', nameAr: 'ج', status: { x: 1 } },
    ],
  });
  assert.equal(ss.germanStudents[0].status, 'archived', 'germanStudents flag-only archived');
  assert.equal(ss.germanStudents[1].status, 'active', 'germanStudents junk status -> active');
}

// 2b) Supervision teachers: isActive is the archive equivalent — a
// legacy archived:true / status:'archived' teacher must not restore
// as active.
{
  const ss: any = sanitizeSchoolSettings({
    teachers: [
      { id: 't1', name: 'FlagArchived', archived: true },
      { id: 't2', name: 'StatusArchived', status: 'ARCHIVED', isActive: true },
      { id: 't3', name: 'Live', isActive: true },
      { id: 't4', name: 'Inactive', isActive: false },
    ],
  });
  const t = Object.fromEntries(ss.teachers.map((x: any) => [x.id, x]));
  assert.equal(t.t1.isActive, false, 'flag-archived teacher inactive');
  assert.equal(t.t2.isActive, false, 'status-archived teacher inactive');
  assert.equal(t.t3.isActive, true);
  assert.equal(t.t4.isActive, false);
}

// 3) DataHealth: flag-only archived students/groups are not active,
// not profile-warning fodder, and NEVER cleanup-purgeable; archived
// groups still count as existing refs (lessons not orphaned).
{
  const src = readFileSync(new URL('../components/DataHealthCenterModal.tsx', import.meta.url), 'utf8');
  // Stale-pin update (checkpoint fix): R33 collapsed the 4 raw
  // status/archived!==true sites into isLiveActiveRecord — the
  // scan roster and the purge guard both derive from it (same
  // rule, stronger: variant tombstones, deleted:'false' live).
  assert.ok(src.includes('students.filter(s => isLiveActiveRecord(s))'),
    'scan activeStudents excludes flag-archived');
  assert.ok(src.includes('isLiveActiveRecord(st) && isOrphan(st.groupId)'),
    'cleanup purge never touches archived variants');
  assert.ok(!/status !== 'archived'\)/.test(src), 'no status-only archived site left');
  // Archived groups remain valid refs: currentGroupIds must not drop them.
  assert.ok(!/currentGroupIds = new Set\(groups\.filter\(g => !g\.deleted && [^)]*archived/.test(src),
    'archived group still an existing ref, lessons not orphan-purged');
}

// 4) MCP free-text redaction: bare provider secrets not covered in
// rounds 8/9 (Google OAuth/client-secret, GitLab, HuggingFace, xAI,
// SendGrid, Telegram bot, AWS session, DigitalOcean, Shopify, npm).
for (const secret of [
  'GOCSPX-' + 'A'.repeat(28),
  'ya29.' + 'B'.repeat(40),
  'glpat-' + 'C'.repeat(20),
  'hf_' + 'D'.repeat(34),
  'xai-' + 'E'.repeat(40),
  'SG.' + 'F'.repeat(22) + '.' + 'G'.repeat(43),
  '123456789:AA' + 'H'.repeat(33),
  'ASIA' + 'I'.repeat(16),
  'dop_v1_' + 'a'.repeat(64),
  'shpat_' + 'b'.repeat(32),
  'npm_' + 'c'.repeat(36),
]) {
  const out = redactLinks(`note ${secret} end`);
  assert.ok(!out.includes(secret), `bare secret redacted: ${secret.slice(0, 10)}…`);
}
// Ordinary text / ids survive.
assert.ok(redactLinks('lesson 123456789 at 10:30, group g1').includes('123456789'));

console.log('review23Round10SettingsBackupSupervision20261221: all assertions passed');
