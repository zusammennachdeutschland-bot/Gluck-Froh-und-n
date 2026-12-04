/**
 * MCP unlock sync tests (W5) — REMOVED 2026-12-04 with the course tools.
 *
 * Abdo's decision ("شيلها", 2026-12-04): `open_level_for_student`,
 * `get_course_progress` and `assign_course_lesson` are gone — the in-app
 * course is removed, so nothing reads the unlocks any more. The previous
 * contents of this file (US-P1..P2 publisher unlocks, US-E1..E3 executor
 * republish) tested that machinery and were removed with it.
 *
 * What remains here is the removal guard: the two command types must not
 * be in the whitelist, and a stale queued doc for either must refuse
 * cleanly as an unknown command type (nothing executes, nothing is
 * written). The snapshot publisher still emits `openCourseLevels` (main
 * clone, rides the main push) and the store itself
 * (src/shared/courseLevelUnlocks.ts) still exists for it — the store is
 * still pinned directly in teacherCommandExecutors.test.ts.
 *
 * Run:
 *   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/mcpUnlockSync.test.ts
 */
import assert from 'node:assert/strict';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import { TEACHER_COMMAND_TYPES } from '../shared/teacherCommands';
import type {
  TeacherCommandContext,
  TeacherCommandDoc,
  TeacherCommandType
} from '../shared/teacherCommands';

// Set test environment flag for the test runner.
(globalThis as any).__TEST_ENV__ = true;

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function runUnlockSyncTests(): Promise<void> {
  console.log('================================================================================');
  console.log('MCP UNLOCK SYNC TEST SUITE (W5): removed course tools stay removed');
  console.log('================================================================================');

  await check('US-R1: open_level_for_student is not a command type any more', () => {
    assert.equal(
      (TEACHER_COMMAND_TYPES as readonly string[]).includes('open_level_for_student'),
      false
    );
  });

  await check('US-R2: assign_course_lesson is not a command type any more', () => {
    assert.equal(
      (TEACHER_COMMAND_TYPES as readonly string[]).includes('assign_course_lesson'),
      false
    );
  });

  await check('US-R3: a stale queued doc for either type refuses as unknown (nothing runs)', async () => {
    const ctx = { students: [], groups: [], lessons: [], payments: [], app: {} } as unknown as TeacherCommandContext;
    for (const type of ['open_level_for_student', 'assign_course_lesson']) {
      const cmd: TeacherCommandDoc = {
        id: `cmd_${type}`,
        type: type as TeacherCommandType,
        payload: { studentId: 's1', level: 'B1', lessonId: 'l351' },
        status: 'pending',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        createdBy: 'mcp',
        ownerUid: 'teacher1'
      };
      const res = await executeTeacherCommand(cmd, ctx);
      assert.equal(res.ok, false);
      assert.equal(res.message, 'unknown command type');
    }
  });

  console.log(`\n🎉 ALL MCP UNLOCK SYNC TESTS PASSED (${passed} checks)!`);
}

runUnlockSyncTests().catch((err) => {
  console.error('❌ MCP Unlock Sync Test Failed:', err);
  process.exit(1);
});
