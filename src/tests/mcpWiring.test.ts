/**
 * MCP wiring tests (W4, 2026-12-03).
 *
 * The two gaps that made 3 of the 17 MCP commands dead ends:
 * - MW-Q1..Q5: prepare_parent_reports / send_payment_reminder enqueue
 *   messages into the pending-dispatch outbox (gluck_pending_dispatch_v1),
 *   and the dispatch-queue modal now surfaces them as queue items with
 *   the existing Send and Skip actions (send clears on confirm, skip
 *   clears at once, nothing is ever sent automatically).
 * - MW-S1: structural pin — the modal reads the outbox and clears
 *   entries through the same pure helpers this suite tests. (MW-S2
 *   pinned the Learn page's gate wiring; removed with the page. MW-G6
 *   pinned the per-student unlock store's idempotency; removed
 *   2026-12-04 with the course tools — the store itself is kept and
 *   still pinned directly in teacherCommandExecutors.test.ts.)
 *
 * No modal render here (React + AppContext under tsx): the modal is
 * tested through the same pure helpers it uses, plus source pins on
 * the wiring itself.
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

  // --- 2. Structural pins — the wiring itself -----------------------------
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
}

await runMcpWiringTests();

console.log(`\n${passed} passed`);
