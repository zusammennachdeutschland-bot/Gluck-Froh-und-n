/**
 * MCP wiring tests (W4, 2026-12-03).
 *
 * The two gaps that made 3 of the 17 MCP commands dead ends:
 * - MW-Q1..Q5: prepare_parent_reports / send_payment_reminder enqueue
 *   messages into the pending-dispatch outbox (gluck_pending_dispatch_v1),
 *   and the dispatch-queue modal now surfaces them as queue items with
 *   the existing Send and Skip actions (send clears on confirm, skip
 *   clears at once, nothing is ever sent automatically).
 * - MW-G1..G6: open_level_for_student writes per-student B1/B2 unlocks,
 *   and CourseLearnPage now consults that store when it builds the
 *   course host gate (unlocked student sees B1/B2, locked student does
 *   not, unlock is per-student not global).
 * - MW-S1..S2: structural pins — the modal reads the outbox and clears
 *   entries through the same pure helpers this suite tests, and the
 *   Learn page builds its host flag from the unlock store.
 *
 * No modal render here (React + AppContext under tsx): the modal and the
 * page are tested through the same pure helpers they use, plus source
 * pins on the wiring itself — the pattern courseHostMode.test.ts uses.
 *
 * Run: ./node_modules/.bin/tsx src/tests/mcpWiring.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  enqueuePendingDispatchMessage,
  getPendingDispatchMessages,
  clearPendingDispatchMessage,
  getVisiblePendingDispatchMessages,
  applyPendingDispatchConfirmed,
} from '../utils/whatsappQueueUtils';
import {
  openCourseLevelForStudent,
  getOpenCourseLevelsForStudent,
  isCourseLevelOpenForStudent,
} from '../shared/courseLevelUnlocks';
import {
  resolveCourseB1B2Open,
  resolveOpenCourseLevelsForStudent,
} from '../pages/CourseLearnPage';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(repoRoot, p), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const DATE = '2026-12-03';
const OTHER_DATE = '2026-12-04';

async function runMcpWiringTests() {
  // --- 1. Pending outbox surfaces in the queue ---------------------------
  const r1 = enqueuePendingDispatchMessage({
    kind: 'parent_report',
    studentId: 'mw_s1',
    studentName: 'Student One',
    groupName: 'Freitag',
    lessonId: 'mw_l1',
    dateStr: DATE,
    message: 'report one',
  });
  const r2 = enqueuePendingDispatchMessage({
    kind: 'payment_reminder',
    studentId: 'mw_s2',
    studentName: 'Student Two',
    groupName: 'Freitag',
    dateStr: DATE,
    message: 'reminder two',
  });
  const r3 = enqueuePendingDispatchMessage({
    kind: 'parent_report',
    studentId: 'mw_s3',
    studentName: 'Student Three',
    dateStr: OTHER_DATE,
    message: 'report three',
  });

  try {
    check('MW-Q1: outbox entries surface for their date only (all-mode shows all, morning mode none)', () => {
      const all = getPendingDispatchMessages();
      assert.equal(all.length, 3);
      const forDate = getVisiblePendingDispatchMessages(all, { dateStr: DATE });
      assert.deepEqual(
        forDate.map((m) => m.id).sort(),
        [r1.id, r2.id].sort()
      );
      assert.deepEqual(
        getVisiblePendingDispatchMessages(all, { dateStr: OTHER_DATE }).map((m) => m.id),
        [r3.id]
      );
      assert.equal(
        getVisiblePendingDispatchMessages(all, { dateStr: 'all' }).length,
        3
      );
      // Morning mode confirms today's lesson times only — never the outbox.
      assert.deepEqual(
        getVisiblePendingDispatchMessages(all, { dateStr: DATE, morningMode: true }),
        []
      );
      assert.deepEqual(
        getVisiblePendingDispatchMessages(all, { dateStr: 'all', morningMode: true }),
        []
      );
    });

    check('MW-Q2: queue-only — surfacing never sends or clears anything', () => {
      // Read/surface repeatedly, exactly as the modal does on open and
      // on every date change: the outbox must be untouched afterwards.
      getPendingDispatchMessages();
      getVisiblePendingDispatchMessages(getPendingDispatchMessages(), { dateStr: DATE });
      getVisiblePendingDispatchMessages(getPendingDispatchMessages(), { dateStr: 'all' });
      const stillThere = getPendingDispatchMessages();
      assert.equal(stillThere.length, 3);
      assert.deepEqual(
        stillThere.map((m) => m.id).sort(),
        [r1.id, r2.id, r3.id].sort()
      );
    });

    check('MW-Q3: send clears — confirming a sent outbox entry removes it (and only it)', () => {
      applyPendingDispatchConfirmed(r1, '10:35 ص');
      const remaining = getPendingDispatchMessages();
      assert.deepEqual(
        remaining.map((m) => m.id).sort(),
        [r2.id, r3.id].sort()
      );
    });

    check('MW-Q4: skip clears — skipping an outbox entry removes it (and only it)', () => {
      clearPendingDispatchMessage(r2.id);
      const remaining = getPendingDispatchMessages();
      assert.deepEqual(
        remaining.map((m) => m.id),
        [r3.id]
      );
    });

    check('MW-Q5: a payment reminder confirms by clearing only (no report dispatch, no payment change)', () => {
      const reminder = enqueuePendingDispatchMessage({
        kind: 'payment_reminder',
        studentId: 'mw_s4',
        studentName: 'Student Four',
        dateStr: DATE,
        message: 'reminder four',
      });
      try {
        applyPendingDispatchConfirmed(reminder, '11:00 ص');
        const remaining = getPendingDispatchMessages();
        assert.deepEqual(
          remaining.map((m) => m.id),
          [r3.id]
        );
      } finally {
        clearPendingDispatchMessage(reminder.id);
      }
    });
  } finally {
    clearPendingDispatchMessage(r1.id);
    clearPendingDispatchMessage(r2.id);
    clearPendingDispatchMessage(r3.id);
  }

  // --- 2. Per-student B1/B2 gate ------------------------------------------
  check('MW-G1: a locked student sees A1/A2 only (null/empty id never opens)', () => {
    assert.equal(resolveCourseB1B2Open('mw_locked_1'), false);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('mw_locked_1'), ['A1', 'A2']);
    assert.equal(resolveCourseB1B2Open(null), false);
    assert.equal(resolveCourseB1B2Open(''), false);
    assert.equal(resolveCourseB1B2Open(undefined), false);
    assert.deepEqual(resolveOpenCourseLevelsForStudent(null), ['A1', 'A2']);
  });

  check('MW-G2: a student unlocked for B1 sees B1 (B2 stays closed for them)', () => {
    openCourseLevelForStudent('mw_stu_b1', 'B1');
    assert.equal(isCourseLevelOpenForStudent('mw_stu_b1', 'B1'), true);
    assert.equal(isCourseLevelOpenForStudent('mw_stu_b1', 'B2'), false);
    assert.deepEqual(getOpenCourseLevelsForStudent('mw_stu_b1'), ['B1']);
    assert.equal(resolveCourseB1B2Open('mw_stu_b1'), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('mw_stu_b1'), ['A1', 'A2', 'B1']);
  });

  check('MW-G3: the unlock is per-student, not global — another student stays locked', () => {
    assert.equal(resolveCourseB1B2Open('mw_stu_other'), false);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('mw_stu_other'), ['A1', 'A2']);
    assert.equal(isCourseLevelOpenForStudent('mw_stu_other', 'B1'), false);
  });

  check('MW-G4: a B2-only unlock opens B2 without opening B1 in the per-level list', () => {
    openCourseLevelForStudent('mw_stu_b2', 'B2');
    assert.equal(isCourseLevelOpenForStudent('mw_stu_b2', 'B2'), true);
    assert.equal(isCourseLevelOpenForStudent('mw_stu_b2', 'B1'), false);
    assert.equal(resolveCourseB1B2Open('mw_stu_b2'), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('mw_stu_b2'), ['A1', 'A2', 'B2']);
  });

  check('MW-G5: the global/host gate still opens everything for everyone else', () => {
    assert.equal(resolveCourseB1B2Open('mw_locked_1', true), true);
    assert.deepEqual(resolveOpenCourseLevelsForStudent('mw_locked_1', true), [
      'A1', 'A2', 'B1', 'B2',
    ]);
  });

  check('MW-G6: unlocking is idempotent — opening B1 twice stores it once', () => {
    openCourseLevelForStudent('mw_stu_b1', 'B1');
    assert.deepEqual(getOpenCourseLevelsForStudent('mw_stu_b1'), ['B1']);
  });

  // --- 3. Structural pins — the wiring itself -----------------------------
  check('MW-S1: the dispatch-queue modal reads the outbox and clears entries via the shared helpers', () => {
    const modal = read('src/components/WhatsAppDispatchQueueModal.tsx');
    assert.ok(modal.includes('getPendingDispatchMessages'), 'modal must read the outbox');
    assert.ok(modal.includes('getVisiblePendingDispatchMessages'), 'modal must filter entries for the date on screen');
    assert.ok(modal.includes('applyPendingDispatchConfirmed'), 'confirm must clear the outbox entry');
    assert.ok(modal.includes('handleSendPendingDispatch'), 'modal must have a pending-entry send handler');
    assert.ok(modal.includes('handleSkipPendingDispatch'), 'modal must have a pending-entry skip handler');
    assert.ok(modal.includes('visiblePendingDispatch.map'), 'modal must render the visible pending entries');
    assert.ok(modal.includes('!morningMode && visiblePendingDispatch.length > 0'), 'pending section must be hidden in morning mode');
    assert.ok(modal.includes('مُجهَّزة عبر MCP'), 'pending entries must be marked queued-by-MCP');
    // Queue-only: no timer or background job ever sends a pending entry.
    assert.ok(!modal.includes('setInterval'), 'modal must never auto-send on a timer');
    // Existing queue derivation / success-card logic untouched.
    assert.ok(
      modal.includes('const isAllSent = totalCount > 0 && sentCount === totalCount;'),
      'success card must still require every queue student actually sent'
    );
  });

  check('MW-S2: the Learn page builds its host gate from the per-student unlock store', () => {
    const page = read('src/pages/CourseLearnPage.tsx');
    assert.ok(page.includes('courseLevelUnlocks'), 'page must consult the unlock store');
    assert.ok(page.includes('resolveCourseB1B2Open'), 'page must resolve the gate per student');
    assert.ok(page.includes('b1b2Open: boolean'), 'host config must allow an open gate, not hardcode false');
    assert.ok(
      page.includes('b1b2Open: resolveCourseB1B2Open(id.studentId, false, id.openCourseLevels)'),
      'host object must carry the per-student gate decision (identity unlocks preferred)'
    );
    assert.ok(!page.includes('b1b2Open: false'), 'no hardcoded-closed gate must remain in the page');
    assert.ok(page.includes('resolveOpenCourseLevelsForStudent'), 'page must expose the per-student open levels');
  });
}

await runMcpWiringTests();

console.log(`\n${passed} passed`);
