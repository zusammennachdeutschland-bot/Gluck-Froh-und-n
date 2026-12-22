/**
 * Sixth-pass W4 — NEW problems G1–G9 (review 2026-12-07).
 * One file, run with: ./node_modules/.bin/tsx src/tests/sixthPassW4NewProblems.test.ts
 * Evidence level: code + unit/HTTP tests only — nothing here is a live
 * on-device check.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

(globalThis as any).__TEST_ENV__ = true;

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..');
const readSrc = (rel: string) => readFileSync(join(SRC, rel), 'utf8');

function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => console.log(`✅ ${name}`))
    .catch((err) => {
      console.error(`❌ ${name}:`, err);
      throw err;
    });
}

async function main() {
  // ========================================================================
  // G1 — Grain correction clears stale part-1 grainMeta when part 2 survives
  // ========================================================================
  await check('G1: moving part 1 away clears part-1 fields, keeps part 2', async () => {
    const { correctGrainRecordingAssignment } = await import('../services/grainService');
    const part1Url = 'https://grain.co/r/part1';
    const part2Url = 'https://grain.co/r/part2';
    const previousLesson: any = {
      id: 'les_old',
      groupId: 'g1',
      title: 'Old lesson',
      date: '2026-12-05',
      status: 'completed',
      recordingLink: part1Url,
      recordingLink2: part2Url,
      grainMeta: {
        source: 'grain',
        matchingStatus: 'confirmed',
        confirmedLessonId: 'les_old',
        lastSyncedAt: '2026-12-05T10:00:00.000Z',
        recordingId: 'rec_p1',
        recordingTitle: 'Part 1 title',
        recordingUrl: part1Url,
        startTimestamp: '2026-12-05T08:00:00.000Z',
        endTimestamp: '2026-12-05T08:40:00.000Z',
        durationMinutes: 40,
        shareAccessClassification: 'public',
        recordingIdPart2: 'rec_p2',
        recordingTitlePart2: 'Part 2 title',
        recordingUrlPart2: part2Url,
        startTimestampPart2: '2026-12-05T08:40:00.000Z',
        endTimestampPart2: '2026-12-05T09:00:00.000Z',
        durationMinutesPart2: 20,
        shareAccessClassificationPart2: 'public',
        part2StartGapMinutes: 0,
        workflowStatuses: ['part1_detected', 'part2_detected']
      }
    };
    const targetLesson: any = {
      id: 'les_new',
      groupId: 'g1',
      title: 'New lesson',
      date: '2026-12-05',
      status: 'scheduled'
    };
    const recording: any = {
      id: 'rec_p1',
      title: 'Part 1 title',
      startDatetime: '2026-12-05T08:00:00.000Z',
      endDatetime: '2026-12-05T08:40:00.000Z',
      durationSeconds: 2400,
      durationMinutes: 40,
      recordingUrl: part1Url,
      sourcePlatform: 'zoom',
      matchStatus: 'suggested',
      confidenceScore: 0.9,
      matchReasons: [],
      candidates: [],
      lastSyncedAt: '2026-12-05T10:00:00.000Z'
    };
    const res = correctGrainRecordingAssignment({
      recording,
      targetLesson,
      previousLesson,
      groups: [],
      students: []
    });
    const patch: any = res.previousLessonPatch;
    assert.ok(patch, 'a previous-lesson patch must be produced');
    assert.equal(patch.recordingLink, undefined, 'part-1 link is removed');
    assert.equal(patch.recordingLink2, part2Url, 'part-2 link survives');
    const meta = patch.grainMeta;
    assert.ok(meta, 'kept meta must exist (part 2 survives)');
    assert.equal(meta.recordingId, '', 'stale part-1 id cleared');
    assert.equal(meta.recordingTitle, '', 'stale part-1 title cleared');
    assert.equal(meta.recordingUrl, '', 'stale part-1 url cleared');
    assert.equal(meta.startTimestamp, '', 'stale part-1 start cleared');
    assert.equal(meta.endTimestamp, '', 'stale part-1 end cleared');
    assert.equal(meta.durationMinutes, 0, 'stale part-1 duration cleared');
    assert.equal(meta.shareAccessClassification, undefined, 'part-1 classification dropped');
    assert.equal(meta.recordingIdPart2, 'rec_p2', 'part-2 id untouched');
    assert.equal(meta.recordingUrlPart2, part2Url, 'part-2 url untouched');
    assert.equal(meta.recordingTitlePart2, 'Part 2 title', 'part-2 title untouched');
    assert.equal(meta.durationMinutesPart2, 20, 'part-2 duration untouched');
    assert.ok(!meta.workflowStatuses?.includes('part1_detected'), 'part1_detected badge dropped');
    assert.ok(meta.workflowStatuses?.includes('part2_detected'), 'part2_detected badge kept');
  });

  await check('G1 (mirror): moving part 2 away keeps part 1 intact', async () => {
    const { correctGrainRecordingAssignment } = await import('../services/grainService');
    const part1Url = 'https://grain.co/r/part1';
    const part2Url = 'https://grain.co/r/part2';
    const previousLesson: any = {
      id: 'les_old',
      groupId: 'g1',
      title: 'Old lesson',
      date: '2026-12-05',
      status: 'completed',
      recordingLink: part1Url,
      recordingLink2: part2Url,
      grainMeta: {
        source: 'grain',
        matchingStatus: 'confirmed',
        confirmedLessonId: 'les_old',
        lastSyncedAt: '2026-12-05T10:00:00.000Z',
        recordingId: 'rec_p1',
        recordingTitle: 'Part 1 title',
        recordingUrl: part1Url,
        startTimestamp: '2026-12-05T08:00:00.000Z',
        endTimestamp: '2026-12-05T08:40:00.000Z',
        durationMinutes: 40,
        recordingIdPart2: 'rec_p2',
        recordingTitlePart2: 'Part 2 title',
        recordingUrlPart2: part2Url,
        startTimestampPart2: '2026-12-05T08:40:00.000Z',
        endTimestampPart2: '2026-12-05T09:00:00.000Z',
        durationMinutesPart2: 20
      }
    };
    const targetLesson: any = { id: 'les_new', groupId: 'g1', title: 'New', date: '2026-12-05', status: 'scheduled' };
    const recording: any = {
      id: 'rec_p2',
      title: 'Part 2 title',
      startDatetime: '2026-12-05T08:40:00.000Z',
      endDatetime: '2026-12-05T09:00:00.000Z',
      durationSeconds: 1200,
      durationMinutes: 20,
      recordingUrl: part2Url,
      sourcePlatform: 'zoom',
      matchStatus: 'suggested',
      confidenceScore: 0.9,
      matchReasons: [],
      candidates: [],
      lastSyncedAt: '2026-12-05T10:00:00.000Z'
    };
    const res = correctGrainRecordingAssignment({ recording, targetLesson, previousLesson, groups: [], students: [] });
    const meta: any = (res.previousLessonPatch as any)?.grainMeta;
    assert.equal(meta.recordingId, 'rec_p1', 'part-1 id survives a part-2 move');
    assert.equal(meta.recordingUrl, part1Url, 'part-1 url survives a part-2 move');
    assert.equal(meta.recordingIdPart2, undefined, 'moved part-2 id cleared');
    assert.equal(meta.recordingUrlPart2, undefined, 'moved part-2 url cleared');
  });

  // ========================================================================
  // G2 — payment reminder must not send a fake phone / InstaPay handle
  // ========================================================================
  await check('G2: no fake phone/InstaPay fallback in the payment reminder', () => {
    const src = readSrc('components/LessonControlModal.tsx');
    assert.ok(!src.includes("'01012345678'"), 'fake phone fallback must be gone');
    assert.ok(!src.includes("'abdulrahman@instapay'"), 'fake InstaPay fallback must be gone');
    // Integrator: R2-B superseded the غير محدد placeholder — only
    // CONFIGURED destinations are listed via the shared builder, and
    // with none configured there is no transfer block at all.
    assert.ok(src.includes("buildPaymentMethodLines(profile, 'ar')"), 'reminder lists configured destinations via the shared builder');
    assert.ok(!src.includes("profile.phone ||"), 'no phone placeholder fallback');
    assert.ok(!src.includes("profile.instaPayId ||"), 'no InstaPay placeholder fallback');
  });

  // ========================================================================
  // G3 — homework deadline: date-only string, end-of-day server rule, editable
  // ========================================================================
  await check('G3: date-only deadline stays open through its deadline day (server rule)', async () => {
    const expressApp = await import('../api/expressApp');
    const { __isCacheableServerAssignmentForTesting } = await import('../server/firebaseAdmin');
    const openHook = (expressApp as any).__isServerAssignmentOpenForTesting as (hw: any) => boolean;
    assert.equal(typeof openHook, 'function', 'test hook must exist');
    const realNow = Date.now;
    try {
      // 16:00 Cairo on the deadline day: the old code closed at 02:00 Cairo.
      (Date as any).now = () => Date.parse('2026-12-10T14:00:00.000Z');
      const hw: any = { id: 'hw_g3', isActive: true, status: 'active', deadline: '2026-12-10' };
      assert.equal(openHook(hw), true, 'date-only deadline must be open at 16:00 Cairo on the day');
      assert.equal(__isCacheableServerAssignmentForTesting(hw), true, 'firebaseAdmin cache rule must agree');
      // 02:30 Cairo the day AFTER the deadline: closed.
      (Date as any).now = () => Date.parse('2026-12-11T00:30:00.000Z');
      assert.equal(openHook(hw), false, 'deadline must be closed the day after');
      assert.equal(__isCacheableServerAssignmentForTesting(hw), false, 'firebaseAdmin cache rule must agree');
      // A legacy full-ISO deadline keeps exact-instant semantics.
      (Date as any).now = () => Date.parse('2026-12-10T14:00:00.000Z');
      assert.equal(
        openHook({ id: 'hw_g3', isActive: true, status: 'active', deadline: '2026-12-10T00:00:00.000Z' }),
        false,
        'legacy ISO instant deadline still closes at its stored instant'
      );
      assert.equal(
        openHook({ id: 'hw_g3', isActive: true, status: 'active' }),
        true,
        'no deadline stays open'
      );
    } finally {
      (Date as any).now = realNow;
    }
  });

  await check('G3: modal stores the date string as-is and exposes deadline editing', () => {
    const src = readSrc('shared/components/LernstudioHomeworkModal.tsx');
    assert.ok(!src.includes('new Date(deadlineDate).toISOString()'), 'UTC-midnight construction must be gone');
    assert.ok(src.includes('deadline: hasDeadline && deadlineDate ? deadlineDate : '), 'create path stores the date string as-is');
    assert.ok(src.includes('editHwDeadline'), 'edit path carries a deadline state');
    assert.ok(src.includes('deadline: editHwDeadline.trim()'), 'edit save passes the deadline through');
    assert.ok(src.includes('setEditHwDeadline(homeworkDeadlineToCairoDateInput(hw.deadline))'), 'edit prefill converts legacy ISO deadlines to the Cairo calendar day');
    const syncSrc = readSrc('shared/homeworkStorageSync.ts');
    assert.ok(syncSrc.includes("'deadline'"), 'updateHomeworkAssignmentMetadata accepts deadline');
    const playerSrc = readSrc('pages/HomeworkPlayerPage.tsx');
    // Review20 #24: date-only deadline formatted as a calendar day,
    // not UTC-midnight (which shifted the displayed day).
    assert.ok(
      playerSrc.includes('formatHomeworkDeadlineAr(assignment.deadline)'),
      'player deadline display uses calendar-day formatter'
    );
  });

  // ========================================================================
  // G4 — per-question check-answer cap (HTTP: full endpoint, real oracle)
  // ========================================================================
  await check('G4: 4th probe of the SAME question in an hour is 429, other questions unaffected', async () => {
    const expressAppMod = await import('../api/expressApp');
    const expressApp = (expressAppMod as any).default;
    const { getInMemoryAdminFirestore } = await import('../server/firebaseAdmin');
    const { resetHomeworkStoresForTesting, __setCheckAnswerAttemptCapForTesting } = expressAppMod as any;
    resetHomeworkStoresForTesting();
    __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
    const inMemDb = getInMemoryAdminFirestore();
    const hwId = `hw_g4_${Date.now()}`;
    await inMemDb.collection('homework_assignments').doc(hwId).set({
      id: hwId,
      ownerUid: 'teacher_g4',
      title: 'G4 oracle homework',
      createdAt: new Date().toISOString(),
      isActive: true,
      status: 'active',
      audienceMode: 'open',
      setSnapshot: {
        id: 'set_g4',
        title: 'G4 set',
        customExercises: [
          { id: 'ex_g4_1', correctAnswer: 'der Hund' },
          { id: 'ex_g4_2', correctAnswer: 'die Katze' }
        ]
      }
    });
    const server = expressApp.listen(0);
    try {
      const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
      const probe = (questionId: string) =>
        fetch(`${baseUrl}/api/homework/check-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentId: hwId,
            questionId,
            exerciseId: questionId,
            selectedAnswer: 'falsch'
          })
        });
      for (let i = 1; i <= 3; i++) {
        const res = await probe('ex_g4_1');
        assert.equal(res.status, 200, `probe ${i} of question 1 must be allowed (got ${res.status})`);
        const body: any = await res.json();
        assert.equal(body.isCorrect, false, 'wrong answer grades false');
      }
      const fourth = await probe('ex_g4_1');
      assert.equal(fourth.status, 429, '4th probe of the same question must be rate-limited');
      const other = await probe('ex_g4_2');
      assert.equal(other.status, 200, 'a different question still has its own budget');
    } finally {
      server.close();
    }
  });

  // ========================================================================
  // G5 — credit-card debt sign: currentBalance is the amount owed, positive
  // ========================================================================
  await check('G5: credit spending grows positive debt; paying the bill shrinks it', async () => {
    const { computeAccountBalance, recalculateAllAccountBalances } = await import('../services/financeService');
    const credit: any = {
      id: 'acc_credit', name: 'Credit Card', type: 'credit', initialBalance: 0,
      currentBalance: 0, creditLimit: 10000, currency: 'EGP', createdAt: '2026-01-01T00:00:00.000Z'
    };
    const cash: any = {
      id: 'acc_cash', name: 'Cash', type: 'cash', initialBalance: 1000,
      currentBalance: 1000, currency: 'EGP', createdAt: '2026-01-01T00:00:00.000Z'
    };
    const txs: any[] = [
      { id: 'tx1', accountId: 'acc_credit', type: 'expense', amount: 5000, categoryId: 'Shopping', date: '2026-12-01T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z' }
    ];
    assert.equal(computeAccountBalance(credit, txs), 5000, 'spending 5000 on the card = 5000 owed (was -5000)');
    // Paying the bill: transfer FROM cash TO the card.
    txs.push({ id: 'tx2', accountId: 'acc_cash', toAccountId: 'acc_credit', type: 'transfer', amount: 2000, categoryId: 'Bill', date: '2026-12-02T10:00:00.000Z', createdAt: '2026-12-02T10:00:00.000Z' });
    assert.equal(computeAccountBalance(credit, txs), 3000, 'paying 2000 of the bill leaves 3000 owed');
    assert.equal(computeAccountBalance(cash, txs), -1000, 'cash side of the bill payment is unchanged (1000 - 2000)');
    // Refund to the card (income) reduces the debt.
    txs.push({ id: 'tx3', accountId: 'acc_credit', type: 'income', amount: 500, categoryId: 'Refund', date: '2026-12-03T10:00:00.000Z', createdAt: '2026-12-03T10:00:00.000Z' });
    assert.equal(computeAccountBalance(credit, txs), 2500, 'a 500 refund leaves 2500 owed');
    // Adjustment is a direct balance correction in the account's own units.
    txs.push({ id: 'tx4', accountId: 'acc_credit', type: 'adjustment', amount: 1000, categoryId: 'Correction', date: '2026-12-04T10:00:00.000Z', createdAt: '2026-12-04T10:00:00.000Z' });
    assert.equal(computeAccountBalance(credit, txs), 3500, 'a +1000 adjustment raises the recorded debt to 3500');
    // Spending FROM the card (transfer out) grows the debt.
    txs.push({ id: 'tx5', accountId: 'acc_credit', toAccountId: 'acc_cash', type: 'transfer', amount: 700, categoryId: 'Cash', date: '2026-12-05T10:00:00.000Z', createdAt: '2026-12-05T10:00:00.000Z' });
    assert.equal(computeAccountBalance(credit, txs), 4200, 'a 700 transfer out of the card leaves 4200 owed');
    // Displays read it correctly now: available = limit - debt; debt > 0 renders.
    const debt = computeAccountBalance(credit, txs);
    assert.equal(Math.max(0, 10000 - debt), 5800, 'available credit is limit - debt, never above the limit');
    assert.ok(debt > 0, 'totalDebt is positive so the debt line renders');
    // Cash / investment accounts are unaffected.
    const plainCash: any = { ...cash, initialBalance: 1000 };
    const cashTxs: any[] = [
      { id: 'c1', accountId: 'acc_cash', type: 'expense', amount: 200, categoryId: 'Food', date: '2026-12-01T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z' },
      { id: 'c2', accountId: 'acc_cash', type: 'transfer', amount: 100, toAccountId: 'acc_other', categoryId: 'Move', date: '2026-12-01T11:00:00.000Z', createdAt: '2026-12-01T11:00:00.000Z' },
      { id: 'c3', accountId: 'acc_other', type: 'transfer', amount: 50, toAccountId: 'acc_cash', categoryId: 'Move', date: '2026-12-01T12:00:00.000Z', createdAt: '2026-12-01T12:00:00.000Z' }
    ];
    assert.equal(computeAccountBalance(plainCash, cashTxs), 750, 'cash balance convention is unchanged');
    const investment: any = { id: 'acc_inv', name: 'Invest', type: 'investment', initialBalance: 10000, currentBalance: 10000, currency: 'EGP', createdAt: '2026-01-01T00:00:00.000Z' };
    assert.equal(
      computeAccountBalance(investment, [{ id: 'i1', accountId: 'acc_inv', type: 'investment_return', amount: 500, categoryId: 'Return', date: '2026-12-01T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z' }]),
      10500,
      'investment return still adds'
    );
    const [recalcCredit, recalcCash] = recalculateAllAccountBalances([credit, cash], txs);
    assert.equal(recalcCredit.currentBalance, 4200, 'recalculate honours the credit convention');
    assert.equal(recalcCash.currentBalance, -300, 'recalculate honours the cash convention');
  });

  // ========================================================================
  // G6 — report filenames carry the time (F9 residual)
  // ========================================================================
  await check('G6: all three report filenames append formatLocalTimeCompact()', () => {
    const src = readSrc('components/ArabicParentReportModal.tsx');
    // Pin updated: normalizeDateToISO joined the same import after
    // formatLocalTimeCompact, so it is no longer the last specifier.
    assert.ok(/import \{[^}]*\bformatLocalTimeCompact\b[^}]*\} from '\.\.\/utils\/timeUtils'/.test(src), 'helper must be imported');
    assert.ok(src.includes('Student_Report_${activeStudent?.name || \'Student\'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt'), 'student report filename has time');
    assert.ok(src.includes('Group_Report_${lesson.groupName || lesson.title || \'Group\'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt'), 'group report filename has time');
    assert.ok(src.includes('Parent_Report_${activeStudent?.name || \'Student\'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt'), 'parent report filename has time');
  });

  // ========================================================================
  // G7 — upcoming bucket excludes overdue; overdue gets its own line
  // ========================================================================
  await check('G7: upcoming filter is diff >= 0 && diff <= 7 with a separate overdue line', () => {
    const src = readSrc('components/finance/FinanceDashboard.tsx');
    assert.ok(src.includes('if (diff >= 0 && diff <= 7)'), 'upcoming filter must exclude overdue (diff < 0)');
    assert.ok(!src.includes('if (diff <= 7)'), 'no bare diff <= 7 filter may remain');
    assert.ok(src.includes('overdueCount') && src.includes('overdueAmount'), 'an overdue bucket must exist');
    assert.ok(src.includes('التزامات متأخرة'), 'overdue items get their own rendered line');
  });

  // ========================================================================
  // G8 — second live lesson must not silently abandon the first timer
  // ========================================================================
  // Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
await check('G8: startActiveLessonTimer refuses a second session; call sites warn', () => {
    const ctx = readSrc('context/AppContext.tsx');
    assert.ok(ctx.includes('activeLessonSession.lessonId !== lesson.id'), 'guard on a different running session must exist');
    assert.ok(ctx.includes('startActiveLessonTimer refused'), 'refusal must be logged');
    assert.ok(ctx.includes('startActiveLessonTimer: (lesson: Lesson) => boolean;'), 'context type reports the refusal');
    const start = readSrc('components/StartLessonNowModal.tsx');
    assert.ok(start.includes('if (!startActiveLessonTimer(existingLesson))'), 'existing-lesson start_live warns on refusal');
    assert.ok(start.includes('if (!startActiveLessonTimer(addedLesson))'), 'new-lesson start_live warns on refusal');
    assert.ok(start.includes('في حصة تانية شغالة دلوقتي'), 'teacher gets an Arabic warning toast');
    const control = readSrc('components/LessonControlModal.tsx');
    assert.ok(control.includes("normTok22(selectedLesson.status) === 'in_progress' && !activeLessonSession"), 'auto-start still only fires with no session at all');
  });

  // ========================================================================
  // G9 — runSyncCycle keeps owed extras across a merge failure + a restart
  // ========================================================================
  await check('G9: merge failure keeps owed acks/deferrals; restart restores them from storage', async () => {
    const { __setSimulatePrimaryDbForTests, storage } = await import('../services/storageService');
    const orch = await import('../services/sync/syncOrchestrator');
    const { runSyncCycle, __resetPendingPeerExtrasForTests, __flushPendingPeerExtrasForTests, __simulatePendingPeerExtrasRestartForTests } = orch;
    __setSimulatePrimaryDbForTests(true);
    try {
      __resetPendingPeerExtrasForTests();
      await __flushPendingPeerExtrasForTests();

      const makeDs = (throwOnSave: boolean): any => {
        const state: Record<string, any[]> = {
          groups: [],
          students: [],
          lessons: [
            { id: 'les_1', title: 'Lesson 1', status: 'scheduled', updatedAt: 1000, originRevision: 1, originDeviceId: 'dev_A' }
          ],
          payments: [],
          transactions: [],
          schoolNotes: [],
          notifications: [],
          settings: [{
            id: 'singleton_teacher_settings', updatedAt: 1000, originRevision: 1,
            recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
            dismissedDashboardLessons: []
          }]
        };
        let syncState: any = {
          localDeviceId: 'dev_A',
          localDeviceName: 'Device A',
          localRevisionCounter: 20,
          peerWatermarkTable: {},
          pairedPeers: [{ deviceId: 'dev_B', deviceName: 'Device B', pairingToken: 'tok_ab', lastKnownIp: '127.0.0.1', port: 41234, lastSyncedTimestamp: 0 }]
        };
        return {
          state,
          get syncState() { return syncState; },
          getLocalData() { return state; },
          getSyncState() { return syncState; },
          async saveMergedData(type: string, merged: any[]) {
            if (throwOnSave) throw new Error('G9 test: simulated save failure after exchange');
            state[type] = merged;
          },
          async updateSyncState(next: any) { syncState = next; }
        };
      };

      // Cycle 1 (success): the peer's reply owes us acks + a deferred list.
      const ds1 = makeDs(false);
      const cycle1 = await runSyncCycle('dev_B', ds1, 'Manual Sync', async () => ({
        senderDeviceId: 'dev_B',
        records: { lessons: [] },
        syncEvents: [{ id: 'evt_1', type: 'session_cancelled', payload: { lessonId: 'les_1' } }],
        deferredRecordIds: ['rec_deferred_by_peer']
      } as any));
      assert.equal(cycle1.success, true, 'cycle 1 must succeed');
      assert.equal(ds1.state.lessons[0].status, 'cancelled', 'the session_cancelled event was applied');
      await __flushPendingPeerExtrasForTests();

      // Cycle 2 (merge failure): exchange succeeds, saveMergedData throws.
      // NOTE: this must run BEFORE any successful cycle consumes the owed
      // extras — a successful cycle delivers them and drops them by design.
      const ds2 = makeDs(true);
      const cycle2 = await runSyncCycle('dev_B', ds2, 'Manual Sync', async () => ({
        senderDeviceId: 'dev_B',
        records: {
          lessons: [{ id: 'les_new', title: 'New', status: 'scheduled', updatedAt: Date.now(), originRevision: 5, originDeviceId: 'dev_B' }]
        },
        syncEvents: [],
        deferredRecordIds: []
      } as any));
      assert.equal(cycle2.success, false, 'cycle 2 must fail on the simulated save failure');
      await __flushPendingPeerExtrasForTests();
      const persisted: any = await storage.getItem('dl_pending_peer_extras_v1');
      const owed = persisted?.['dev_B'];
      assert.ok(owed, 'extras must still be persisted after the failed cycle');
      assert.ok((owed.appliedEventIds || []).includes('evt_1'), 'applied-event ack survives the merge failure');
      assert.ok((owed.deferredByPeer || []).includes('rec_deferred_by_peer'), 'M1 deferredByPeer force-include list survives the merge failure');

      // Restart simulation AFTER the failure: the in-memory map is gone,
      // storage still holds what cycle 2 failed to deliver.
      __simulatePendingPeerExtrasRestartForTests();
      let capturedOutbound: any = null;
      const dsRestart = makeDs(false);
      const restartCycle = await runSyncCycle('dev_B', dsRestart, 'Manual Sync', async (outbound: any) => {
        capturedOutbound = outbound;
        return { senderDeviceId: 'dev_B', records: {} } as any;
      });
      assert.equal(restartCycle.success, true, 'post-restart cycle must succeed');
      assert.ok(
        (capturedOutbound?.appliedEventIds || []).includes('evt_1'),
        'the owed applied-event ack must be restored from storage and travel on the next outbound'
      );

      // The recovery cycle delivered the extras, so the NEXT cycle owes
      // nothing — no infinite re-send.
      let captured3: any = null;
      const ds3 = makeDs(false);
      const cycle3 = await runSyncCycle('dev_B', ds3, 'Manual Sync', async (outbound: any) => {
        captured3 = outbound;
        return { senderDeviceId: 'dev_B', records: {} } as any;
      });
      assert.equal(cycle3.success, true, 'follow-up cycle must succeed');
      assert.ok(
        !(captured3?.appliedEventIds || []).includes('evt_1'),
        'delivered acks are dropped after a successful cycle, not re-sent forever'
      );
    } finally {
      __resetPendingPeerExtrasForTests();
      await __flushPendingPeerExtrasForTests();
      __setSimulatePrimaryDbForTests(false);
    }
  });

  console.log('\n🎉 ALL SIXTH-PASS W4 (G1–G9) TESTS PASSED');
}

main().catch((err) => {
  console.error('\nSixth-pass W4 tests FAILED:', err);
  process.exit(1);
});
