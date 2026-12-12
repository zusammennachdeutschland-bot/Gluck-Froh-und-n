/**
 * F3 pin test (fourth-pass review 2026-12-07): the firestore.rules
 * teacher-command type allowlist must equal TEACHER_COMMAND_TYPES in
 * src/shared/teacherCommands.ts (single source of truth).
 *
 * The rules had 17 types while the app had 29: the MCP server writes the
 * doc via the Admin SDK (bypassing rules), the listener executes it, and
 * then the client's status write-back is denied with PERMISSION_DENIED
 * for the 14 missing types — the doc stays 'pending' forever, gets
 * re-delivered, and can never be rejected either. Two rules entries
 * (assign_course_lesson, open_level_for_student) were dead weight: the
 * app removed those commands 2026-12-04. This test reads the live app
 * list and parses the rules allowlist out of firestore.rules and
 * asserts they are the same set, so a future type added in one place
 * fails loudly until the other place is changed to match. It does NOT
 * deploy the rules.
 *
 * Also pins the 500-char result-message cap: the rules keep
 * `data.result.message.size() <= 500`, and the real store's updateStatus
 * truncates before writing (truncateTeacherCommandResult) instead of
 * loosening the rules — a longer executor message must never deny the
 * write-back. The truncation is unit-tested directly; the store wiring
 * is pinned by source so a refactor cannot silently drop it.
 *
 * Run: ./node_modules/.bin/tsx src/tests/teacherCommandRulesPin.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEACHER_COMMAND_TYPES } from '../shared/teacherCommands';
import {
  TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS,
  truncateTeacherCommandResult,
} from '../services/teacherCommandListener';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    })
    .catch((err) => {
      console.error(`FAIL - ${name}`);
      throw err;
    });
}

/** The type allowlist inside isValidTeacherCommand in firestore.rules. */
function parseRulesAllowlist(rulesSrc: string): string[] {
  const match = rulesSrc.match(/data\.type is string && data\.type in \[([^\]]+)\]/);
  assert.ok(match, 'firestore.rules (isValidTeacherCommand) must list the allowed types with `data.type in [...]`');
  return match![1]
    .split(',')
    .map((entry) => entry.trim().replace(/^'|'$/g, ''))
    .filter(Boolean);
}

async function main(): Promise<void> {
  await check('rules teacher-command allowlist == TEACHER_COMMAND_TYPES (F3)', () => {
    const appTypes = [...TEACHER_COMMAND_TYPES];
    const rulesTypes = parseRulesAllowlist(read('firestore.rules'));

    assert.equal(
      new Set(rulesTypes).size,
      rulesTypes.length,
      `rules allowlist has duplicate entries: ${rulesTypes.join(', ')}`
    );

    const missing = appTypes.filter((t) => !rulesTypes.includes(t));
    assert.deepEqual(
      missing,
      [],
      `types live in the app but missing from firestore.rules — their status write-back is denied and the doc stays pending forever: ${missing.join(', ')}`
    );

    const dead = rulesTypes.filter((t) => !(TEACHER_COMMAND_TYPES as readonly string[]).includes(t));
    assert.deepEqual(
      dead,
      [],
      `types in firestore.rules but absent from the app (dead weight — remove them): ${dead.join(', ')}`
    );

    assert.deepEqual(
      [...rulesTypes].sort(),
      [...appTypes].sort(),
      'rules allowlist and TEACHER_COMMAND_TYPES must be the same set'
    );
  });

  await check('rules keep the 500-char result-message cap', () => {
    const rulesSrc = read('firestore.rules');
    assert.ok(
      /data\.result\.message\.size\(\) <= 500/.test(rulesSrc),
      'firestore.rules (isValidTeacherCommand) must keep `data.result.message.size() <= 500` as the backstop'
    );
    assert.equal(
      TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS,
      500,
      'the truncation cap in the listener must match the rules cap (500)'
    );
  });

  await check('truncateTeacherCommandResult: short message passes through untouched', () => {
    const result = { ok: true, message: 'تم التنفيذ' };
    assert.equal(truncateTeacherCommandResult(result), result, 'short result must be returned as-is (same object)');
  });

  await check('truncateTeacherCommandResult: 500-char message passes through untouched', () => {
    const result = { ok: true, message: 'x'.repeat(500) };
    assert.equal(truncateTeacherCommandResult(result), result);
  });

  await check('truncateTeacherCommandResult: 501+ chars truncated to exactly 500, ok preserved', () => {
    const long = 'ن'.repeat(600);
    const out = truncateTeacherCommandResult({ ok: false, message: long });
    assert.equal(out.ok, false);
    assert.equal(out.message.length, 500);
    assert.equal(out.message, 'ن'.repeat(500));
  });

  await check('real store updateStatus truncates before writing (source pin)', () => {
    const listenerSrc = read('src/services/teacherCommandListener.ts');
    const updateStatusBlock = listenerSrc.match(/async updateStatus\(id, status, result\) \{[^}]+\}/);
    assert.ok(updateStatusBlock, 'createFirestoreTeacherCommandStore must define updateStatus');
    assert.ok(
      updateStatusBlock![0].includes('truncateTeacherCommandResult(result)'),
      'updateStatus must write truncateTeacherCommandResult(result), not the raw result — otherwise a long message denies the write-back'
    );
  });

  await check('rules allow the server-stamped idempotencyKey (decided cards reappearing, 2026-12-12)', () => {
    const rulesSrc = read('firestore.rules');
    // Every command doc carries idempotencyKey (mcpServer queueTeacherCommand).
    // If hasOnly omits it, EVERY status write-back is PERMISSION_DENIED,
    // the doc stays 'pending', and the decided card reappears on every
    // app start/update.
    assert.ok(
      /hasOnly\(\[[^\]]*'idempotencyKey'[^\]]*\]\)/.test(rulesSrc),
      'isValidTeacherCommand hasOnly must include idempotencyKey'
    );
    assert.ok(
      rulesSrc.includes("data.idempotencyKey.size() <= 512"),
      'idempotencyKey size cap present'
    );
    assert.ok(
      rulesSrc.includes("incomingData.get('idempotencyKey', '') == existingData.get('idempotencyKey', '')"),
      'status transition must pin idempotencyKey unchanged'
    );
    const serverSrc = read('src/api/mcpServer.ts');
    assert.ok(serverSrc.includes('idempotencyKey\n  };') || serverSrc.includes('idempotencyKey,'), 'server stamps idempotencyKey');
  });

  console.log(`✅ Teacher-command rules pin passed (${passed} checks)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
