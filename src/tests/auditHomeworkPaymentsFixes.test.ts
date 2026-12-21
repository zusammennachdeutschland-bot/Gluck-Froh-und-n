import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveEffectiveLessonPaid } from '../utils/lessonUtils';
import { buildCyclePaymentId } from '../utils/paymentUtils';

// Audit fixes regression tests — Top 20 items 11, 13, 14, 15
// (BUG-10 remote homework check lock, BUG-07 WhatsApp "sent" forgery,
// BUG-09 magic 200 in payment paths, BUG-08 fake quick-completion reports).
// Source-level assertions: they pin the exact guards so a later edit cannot
// silently reintroduce the buggy pattern. Run with:
//   npx tsx src/tests/auditHomeworkPaymentsFixes.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

// Extract one function body (brace-matched) starting at the given marker.
function extractFunction(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `marker not found: ${startMarker}`);
  const brace = src.indexOf('{', start);
  assert.ok(brace >= 0, `no opening brace after: ${startMarker}`);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces after ${startMarker}`);
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

async function run(): Promise<void> {
  const hwPlayer = read('src/pages/HomeworkPlayerPage.tsx');
  const waQueue = read('src/components/WhatsAppDispatchQueueModal.tsx');
  const reports = read('src/components/ReportsView.tsx');
  const finance = read('src/components/finance/FinanceStudentPayments.tsx');
  const appCtx = read('src/context/AppContext.tsx');
  const timeline = read('src/components/TodaysProgressTimeline.tsx');

  // ---------------------------------------------------------------- Item 11
  check('11: remote check failure has a catch that unlocks the question', () => {
    const fn = extractFunction(hwPlayer, 'const handleSelectOption = async');
    const tryIdx = fn.indexOf('checkHomeworkAnswerRemotely');
    assert.ok(tryIdx >= 0, 'remote check call missing');
    const catchIdx = fn.indexOf('catch', tryIdx);
    const finallyIdx = fn.indexOf('finally', tryIdx);
    assert.ok(catchIdx > tryIdx, 'no catch after the remote check call');
    assert.ok(finallyIdx > catchIdx, 'catch must come before finally');
    const catchBody = fn.slice(catchIdx, finallyIdx);
    assert.ok(catchBody.includes('setSelectedChoice(null)'), 'catch must reset selectedChoice');
    assert.ok(catchBody.includes('setRemoteCheckError'), 'catch must surface an explicit error');
    assert.ok(catchBody.includes('choice: chosenOption'), 'error must keep the failed choice for retry');
  });
  check('11: remote-check error is cleared when advancing to the next question', () => {
    const fn = extractFunction(hwPlayer, 'const advanceToNextQuestion = (');
    assert.ok(fn.includes('setRemoteCheckError(null)'), 'advance must clear a stale remote-check error');
  });
  check('11: visible finish/exit button + retry exist during the test', () => {
    assert.ok(hwPlayer.includes('handleFinishHomeworkEarly'), 'early-finish handler missing');
    assert.ok(hwPlayer.includes('🏁 إنهاء وإرسال'), 'finish/exit button missing from the quiz HUD');
    assert.ok(hwPlayer.includes('handleRetryRemoteCheck'), 'remote-check retry handler missing');
    assert.ok(hwPlayer.includes('إعادة المحاولة'), 'retry button label missing');
    // The finish button must not race an in-flight check or feedback advance.
    const hud = hwPlayer.slice(hwPlayer.indexOf('handleFinishHomeworkEarly'));
    assert.ok(hud.includes('checkingRemoteAnswer || selectedChoice !== null'), 'finish must be disabled while checking / showing feedback');
  });

  // ---------------------------------------------------------------- Item 13
  check('13: Send & Advance no longer marks sent on window.open', () => {
    const fn = extractFunction(waQueue, 'const handleSendAndAdvance = async');
    assert.ok(!fn.includes('recordStudentReportDispatched'), 'send handler must not record a dispatch');
    assert.ok(!fn.includes('setSentMap'), 'send handler must not mark the student sent');
    assert.ok(fn.includes('setPendingSendConfirm'), 'send handler must stage a confirm step instead');
    assert.ok(fn.includes('openWhatsAppUrl(url)'), 'WhatsApp must still open');
  });
  check('13: phone-save failure is caught and shown, not a dead click', () => {
    const fn = extractFunction(waQueue, 'const handleSendAndAdvance = async');
    const saveIdx = fn.indexOf('saveToPhoneSubfolderAndRegister');
    assert.ok(saveIdx >= 0, 'save call missing');
    assert.ok(fn.indexOf('try {', 0) < saveIdx, 'save call must be inside try');
    assert.ok(fn.indexOf('catch', saveIdx) >= 0, 'save call must have a catch');
    assert.ok(fn.includes('setSaveError'), 'save failure must surface an error');
    assert.ok(waQueue.includes('saveError'), 'save error banner must be rendered');
  });
  check('13: only the confirm step records a dispatch / marks sent', () => {
    assert.ok(waQueue.includes('const handleConfirmSent ='), 'confirm-sent handler missing');
    const fn = extractFunction(waQueue, 'const handleConfirmSent =');
    assert.ok(fn.includes('recordStudentReportDispatched'), 'confirm step must record the dispatch');
    assert.ok(fn.includes('setSentMap'), 'confirm step must mark the student sent');
    assert.ok(waQueue.includes('هل أرسلت الرسالة'), 'confirm banner must ask whether the message was actually sent');
  });
  check('13: Mark all as sent requires confirmation', () => {
    const fn = extractFunction(waQueue, 'const handleMarkAllSent =');
    assert.ok(fn.includes('inAppConfirm'), 'S7-71: mark-all-sent must confirm first (in-app)');
    assert.ok(fn.includes('recordStudentReportDispatched'), 'mark-all-sent still records after confirmation');
  });

  // ---------------------------------------------------------------- Item 14
  check('14: ReportsView mark-as-paid has no magic 200 and blocks priceless lessons', () => {
    const fn = extractFunction(reports, 'const handleMarkAsPaid =');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in ReportsView');
    // Integrator: missing/non-positive price via money21 guard.
    assert.ok(fn.includes('!(money21(lesson.amountDue) > 0)'), 'must explicitly check for a missing price');
    assert.ok(fn.includes('triggerToast'), 'must show an explicit error instead of assuming a price');
    assert.ok(fn.includes('return;'), 'must block marking paid without a price');
  });
  check('14: Finance single-lesson mark-paid has no magic 200 and blocks priceless lessons', () => {
    const fn = extractFunction(finance, 'const handleMarkSingleLessonPaid =');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in FinanceStudentPayments');
    // Integrator finisher: guard is money21-sanitised (missing/boolean/<=0 all block).
    assert.ok(fn.includes('money21(lesson.amountDue) <= 0'), 'must explicitly check for a missing price');
    assert.ok(fn.includes('triggerToast'), 'must show an explicit error instead of assuming a price');
    assert.ok(fn.includes('return;'), 'must block marking paid without a price');
  });
  check('14: updateLessonPaymentStatus has no magic 200 and no date-only match', () => {
    const fn = extractFunction(appCtx, 'const updateLessonPaymentStatus = useCallback((');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in updateLessonPaymentStatus');
    assert.ok(!fn.includes('matchesDate'), 'date-only payment matching must be gone');
    assert.ok(fn.includes('hasPrice'), 'must compute an explicit hasPrice guard');
    assert.ok(
      fn.includes("if (status === 'paid' && finalPaid <= 0)"),
      'must block marking paid when the recorded amount is 0 (no price) — with or without an explicit amount (P2-3: the old no-explicit-amount carve-out let paid-at-0 through via the toggle fee)'
    );
    assert.ok(fn.includes('triggerToast'), 'block must show an explicit error');
    assert.ok(fn.includes('p.lessonId === lessonId'), 'matching must be by lessonId');
  });

  // ---------------------------------------------------------------- Item 15
  check('15: quick-complete confirms and never writes fake grades/notes', () => {
    const fn = extractFunction(timeline, 'const handleQuickCompleteLesson =');
    const execFn = extractFunction(timeline, 'const executeQuickCompleteLesson =');
    assert.ok(fn.includes('setPendingQuickAction'), 'quick-complete must confirm first (in-app)');
    assert.ok(!execFn.includes('= -1'), 'quick-complete must never write -1 grades');
    assert.ok(!execFn.includes("'wiederholen'"), "quick-complete must never write 'wiederholen'");
    assert.ok(!execFn.includes('homeworkTitle:'), 'quick-complete must not invent a homework title');
    assert.ok(!execFn.includes('teacherNotes:'), 'quick-complete must not invent teacher notes');
    assert.ok(execFn.includes("homeworkStatus: 'none'"), 'honest "no homework assigned" state must still be recorded');
  });
  check('15: quick-cancel confirms before cancelling', () => {
    const fn = extractFunction(timeline, 'const handleQuickCancelLesson =');
    assert.ok(fn.includes('setPendingQuickAction'), 'quick-cancel must confirm first (in-app)');
    assert.ok(timeline.includes('cancelLesson(targetLesson.id, undefined, targetLesson)'), 'cancel must still run after confirmation with the shown lesson snapshot');
  });

  // ------------------------------------------- Mark all as paid (2026-11-29)
  // Bulk "mark all as paid" in the cycles tab: a summary row + button above
  // the cards. Two-step confirm (first tap arms, second executes), the armed
  // state resets when the filtered list changes, execution covers ALL
  // filtered cycles (every page), and each item keeps its own card account
  // via handleMarkPaid — no hardcoded account.
  check('mark-all-paid: bulk button + two-step confirm exist in the cycles tab', () => {
    const cyclesIdx = finance.indexOf("activeTab === 'cycles'");
    assert.ok(cyclesIdx >= 0, 'cycles tab missing');
    const rowIdx = finance.indexOf('تعليم الكل كمدفوع', cyclesIdx);
    assert.ok(rowIdx > cyclesIdx, 'bulk mark-all button missing from the cycles tab');
    assert.ok(finance.includes('markAllPaidArmed'), 'armed state missing');
    assert.ok(finance.includes('تأكيد؟ تعليم'), 'confirm step text missing');
    assert.ok(finance.includes('دورة مستحقة — إجمالي'), 'bulk summary row (count + total) missing');
  });
  check('mark-all-paid: execution loops over ALL filtered cycles, not just the page', () => {
    const fn = extractFunction(finance, 'const handleMarkAllPaid =');
    // Review20 money: pricing-review cycles are excluded from bulk pay;
    // the filter both snapshots and excludes.
    assert.ok(fn.includes('const items = filteredDueCycles.filter(item => !item.needsPricingReview);'), 'must snapshot filteredDueCycles (minus pricing-review) before marking');
    assert.ok(fn.includes('handleMarkPaid(item)'), 'must delegate each item to handleMarkPaid');
    assert.ok(!fn.includes('paginatedDueCycles'), 'must NOT limit execution to the current page');
    assert.ok(fn.includes('setMarkAllPaidArmed(false)'), 'must disarm after execution');
    assert.ok(fn.includes('triggerToast'), 'must show one summary toast after execution');
  });
  check('mark-all-paid: armed state resets when the filtered list changes', () => {
    const resetIdx = finance.indexOf('setMarkAllPaidArmed(false)');
    assert.ok(resetIdx >= 0, 'no disarm call');
    const effectIdx = finance.lastIndexOf('useEffect', resetIdx);
    assert.ok(effectIdx >= 0, 'disarm must live in an effect');
    // The deps array comes AFTER the callback body, so slice past it.
    const effectBody = finance.slice(effectIdx, effectIdx + 400);
    assert.ok(effectBody.includes('setMarkAllPaidArmed(false)'), 'effect must disarm');
    assert.ok(effectBody.includes('filteredDueCycles.length'), 'effect must watch the filtered list length');
    assert.ok(effectBody.includes('searchTerm'), 'effect must watch the search filter');
    assert.ok(effectBody.includes('cyclesPage'), 'effect must watch the page');
  });
  check('mark-all-paid: per-item account preserved, no hardcoded account', () => {
    const fn = extractFunction(finance, 'const handleMarkAllPaid =');
    assert.ok(!fn.includes('accountId'), 'bulk handler must not pick an account itself');
    assert.ok(!fn.includes('markCyclePaymentPaid({'), 'bulk handler must not call markCyclePaymentPaid directly');
    const single = extractFunction(finance, 'const handleMarkPaid =');
    assert.ok(single.includes('getCardAccountId(item.id, item.groupId)'), 'each item must keep its own card account');
  });

  // ------------------------------------------- Offline auto-paid (2026-11-29)
  // A system-stamped 'pending' (lesson creation stamps it on every lesson)
  // must NOT count as a payment decision: offline lessons default to paid,
  // and only an explicit studentPayments entry (toggle/save path) wins.
  check('offline-auto-paid: fresh offline lesson defaults to paid', () => {
    assert.equal(
      resolveEffectiveLessonPaid(
        { type: 'offline', status: 'scheduled', paymentStatus: 'pending' },
        ['s1']
      ),
      true,
      'stamped pending must not block the offline default'
    );
    assert.equal(
      resolveEffectiveLessonPaid({ type: 'offline', status: 'scheduled' }, ['s1']),
      true,
      'offline with no status at all defaults to paid'
    );
    assert.equal(
      resolveEffectiveLessonPaid(
        { type: 'offline', status: 'scheduled', report: { paymentStatus: 'pending' } },
        ['s1']
      ),
      true,
      'a system-stamped pending on the report is not a decision either'
    );
  });
  check('offline-auto-paid: explicit unpaid mark sticks on reopen', () => {
    assert.equal(
      resolveEffectiveLessonPaid(
        {
          type: 'offline',
          status: 'scheduled',
          paymentStatus: 'pending',
          studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } }
        },
        ['s1']
      ),
      false,
      'toggle-written lesson-level entry (paymentStatus shape) must win'
    );
    assert.equal(
      resolveEffectiveLessonPaid(
        {
          type: 'offline',
          status: 'scheduled',
          paymentStatus: 'pending',
          report: { paymentStatus: 'pending', studentPayments: { s1: { status: 'pending', amount: 0 } } }
        },
        ['s1']
      ),
      false,
      'save-written report entry (status shape) must win'
    );
    assert.equal(
      resolveEffectiveLessonPaid(
        {
          type: 'offline',
          status: 'scheduled',
          studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 200 } }
        },
        ['s1']
      ),
      true,
      'explicit paid entry stays paid'
    );
  });
  check('offline-auto-paid: online still defaults to pending; cancelled never defaults paid', () => {
    assert.equal(
      resolveEffectiveLessonPaid(
        { type: 'online', status: 'scheduled', paymentStatus: 'pending' },
        ['s1']
      ),
      false
    );
    assert.equal(
      resolveEffectiveLessonPaid({ type: 'offline', status: 'cancelled' }, ['s1']),
      false
    );
    assert.equal(
      resolveEffectiveLessonPaid(
        { type: 'online', status: 'scheduled', groupId: 'g1', paymentStatus: 'paid' },
        ['s1'], undefined, { id: 'g1' }
      ),
      true,
      'a group lesson top-level paid status is explicit (report-card paid may carry no per-lesson amount)'
    );
    assert.equal(
      resolveEffectiveLessonPaid(
        { type: 'online', status: 'scheduled', paymentStatus: 'paid', amountPaid: 0 },
        ['s1']
      ),
      false,
      'a groupless paid stamp with no money settles nothing (paid-on-0)'
    );
  });
  check('offline-auto-paid: modal init + per-student map use the effective rule', () => {
    const modal = read('src/components/LessonControlModal.tsx');
    assert.ok(
      modal.includes('resolveEffectiveLessonPaid(selectedLesson, activeLessonStudents.map((st) => st.id), activeLessonStudents.some((st) => getCollectionFeeForStudent(st) > 0), targetGroup)'),
      'payment-sync effect must derive isLessonPaid from the effective rule (P2-3: price-aware)'
    );
    // extractFunction cannot be used here: the return-type annotation
    // `Record<string, { status: ... }>` contains braces, so brace-matching
    // stops at the signature. Slice a window past the signature instead.
    const buildIdx = modal.indexOf('const buildInitialStudentPayments =');
    assert.ok(buildIdx >= 0, 'buildInitialStudentPayments missing');
    // Integrator finisher: window widened (comments grew) and pins updated to
    // normTok22-normalised status reads; both entry shapes still read.
    const buildWindow = modal.slice(buildIdx, buildIdx + 4500);
    assert.ok(
      buildWindow.includes('normTok22(pDetail.status) || normTok22(pDetail.paymentStatus)'),
      'per-student map must read both entry shapes (toggle writes paymentStatus)'
    );
    assert.ok(
      buildWindow.includes("isEffectivelyOfflineLesson(selectedLesson, targetGroup) && normTok22(selectedLesson?.status) !== 'cancelled'"),
      'per-student offline default must skip cancelled lessons'
    );
  });
  check('offline-auto-paid: creation no longer stamps pending on offline lessons', () => {
    const addLesson = read('src/components/AddLessonModal.tsx');
    assert.ok(
      addLesson.includes("paymentStatus: type === 'offline' ? undefined : 'pending'"),
      'AddLessonModal must not stamp pending for offline lessons'
    );
    const sched = read('src/utils/scheduleUtils.ts');
    assert.ok(
      sched.includes("paymentStatus: normToken(group.type) === 'offline' ? undefined : 'pending'"),
      'scheduleUtils must not stamp pending for offline lessons'
    );
    const wa = read('src/components/WhatsAppDispatchQueueModal.tsx');
    assert.ok(
      wa.includes("paymentStatus: normTok26(group.type) === 'offline' ? undefined : 'pending'"),
      'WhatsAppDispatchQueueModal must not stamp pending for offline lessons'
    );
    assert.ok(
      appCtx.includes("paymentStatus: group.type === 'offline' ? undefined : 'pending'"),
      'AppContext lesson generation must not stamp pending for offline lessons'
    );
  });

  // ------------------------------------------- Homework grade /10 (2026-11-29)
  check('homework-grade: /10 picker appears only when homework is done', () => {
    const modal = read('src/components/LessonControlModal.tsx');
    assert.ok(modal.includes('const [studentHomeworkGrade, setStudentHomeworkGrade]'), 'grade state missing');
    assert.ok(modal.includes("stHw === 'yes'"), 'picker must be gated on done homework');
    assert.ok(modal.includes('hwg-${st.id}-${score}'), 'grade pills missing');
    assert.ok(modal.includes('studentHomeworkGrade: isSingleStudentAbsent ? {} : finalStudentHomeworkGrade'), 'grade must be saved in the report');
    const saveFn = extractFunction(modal, 'const handleSaveReport =');
    assert.ok(saveFn.includes("if (finalStudentHomeworkDone[st.id] !== 'yes')"), 'save must strip grades for homework that was not done');
    assert.ok(saveFn.includes('delete finalStudentHomeworkGrade[st.id]'), 'save must delete the stripped grade');
  });
  check('homework-grade: rules allowlist + portal Grades render it', () => {
    const rules = read('firestore.rules');
    assert.ok(rules.includes("'homeworkGrades'"), 'rules allowlist must include homeworkGrades');
    assert.ok(rules.includes("data.homeworkGrades is list && data.homeworkGrades.size() <= 3"), 'rules must cap homeworkGrades at 3');
    const page = read('src/pages/ParentPortalPage.tsx');
    assert.ok(page.includes('dto.homeworkGrades'), 'page must read homeworkGrades');
    assert.ok(page.includes('t.homeworkGrade'), 'page must label the homework subsection');
    const server = read('src/api/expressApp.ts');
    assert.ok(server.includes('dto.homeworkGrades = cleanGrades(snapAny.homeworkGrades, 3)'), 'server must pass homeworkGrades through');
  });

  // ------------------------------------------- Report modal buttons (2026-11-29)
  check('report-modal: print / call / Startseite buttons removed, send buttons kept', () => {
    const modal = read('src/components/ArabicParentReportModal.tsx');
    assert.ok(!modal.includes('handlePrint'), 'handlePrint must be gone');
    assert.ok(!modal.includes('<Printer'), 'print button must be gone');
    assert.ok(!modal.includes('<Phone'), 'call button must be gone');
    assert.ok(!modal.includes('<Home'), 'Startseite button must be gone');
    assert.ok(!modal.includes('onGoToHomeScreen'), 'onGoToHomeScreen prop must be gone');
    assert.ok(!modal.includes('auto_go_to_homescreen'), 'Startseite label must be gone');
    assert.ok(modal.includes("handleWhatsAppSend('parent')"), 'An Eltern senden must stay');
    assert.ok(modal.includes("handleWhatsAppSend('student')"), 'An Schüler must stay');
    const control = read('src/components/LessonControlModal.tsx');
    assert.ok(!control.includes('onGoToHomeScreen'), 'call site must be gone');
  });
  check('lesson-start: "Unterrichtsbeginn senden" removed, reminder stays', () => {
    const modal = read('src/components/LessonControlModal.tsx');
    assert.ok(!modal.includes('handleSendOfflineLessonStartMessage'), 'handler must be gone');
    assert.ok(!modal.includes('auto_send_lesson_started_notice'), 'button label must be gone');
    assert.ok(modal.includes('auto_send_lesson_reminder'), 'Lektionserinnerung senden must stay');
  });

  // ------------------------------------------- 2026-11-30 re-audit P1s
  check('P1-4: cycle payment IDs are unique even within the same millisecond', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i += 1) ids.add(buildCyclePaymentId('stu_p14'));
    assert.equal(ids.size, 1000, '1000 calls in one tick must produce 1000 distinct IDs');
    const one = buildCyclePaymentId('stu_p14');
    assert.ok(one.startsWith('pay_paid_stu_p14_'), 'ID keeps the pay_paid_<studentId>_ prefix');
    const ctx = read('src/context/AppContext.tsx');
    assert.ok(ctx.includes('buildCyclePaymentId(data.studentId)'), 'markCyclePaymentPaid must use the builder');
  });
  check('P1-2/P1-3: save strips absent student performance + blocks absent auto-paid', () => {
    const modal = read('src/components/LessonControlModal.tsx');
    const saveFn = extractFunction(modal, 'const handleSaveReport =');
    assert.ok(saveFn.includes('delete finalStudentPerformance[st.id]'), 'absent student performance must be stripped on save');
    // Unconditional absent-wins rule (replaces the old per-lesson-only
    // 'absentBlocksAutoPaid' carve-out — absentPaymentGuard.test.ts forbids
    // that string): every group-map entry goes through
    // resolveAbsentSafeStudentPayment, which returns pending/0 for an
    // absent student BEFORE any offline auto-paid default applies.
    assert.ok(saveFn.includes('resolveAbsentSafeStudentPayment('), 'group payment map must check attendance before offline auto-paid');
    assert.ok(saveFn.includes('finalStudentAttendance[st.id],'), 'the map must pass each student attendance into the absent-safe resolver');
    assert.ok(saveFn.includes('const singleEffectivePaid = isSingleStudentAbsent'), 'single-student auto-paid must be blocked for absent students');
    assert.ok(saveFn.includes("singleEffectivePaid ? 'paid' : (selectedLesson.paymentStatus || 'pending')"), 'the saved header status must follow the absent-safe effective paid flag');
  });
  check('P1-5: StartLessonNow instant save carries paid studentPayments for offline', () => {
    const modal = read('src/components/StartLessonNowModal.tsx');
    assert.ok(modal.includes("import { getStudentCyclePricing } from '../utils/paymentUtils'"), 'modal must price per-student fees');
    assert.ok(modal.includes('const instantStudentPayments = (() => {'), 'instant paid entries must be built before saving');
    assert.ok(modal.includes("if (att === 'absent') continue;"), 'absent students must never be defaulted to paid');
    assert.ok(modal.includes("lessonType !== 'offline'"), 'instant paid entries are offline-only');
    assert.equal(modal.split('studentPayments: instantStudentPayments').length - 1, 2, 'both saveLessonReport calls (existing + new lesson) must carry the entries');
    assert.ok(modal.includes('paymentStatus: instantPaymentStatus'), 'top-level status must follow the paid entries');
  });
  check('P1-11: mark-all-paid counts real outcomes, no unconditional success toast', () => {
    const finance = read('src/components/finance/FinanceStudentPayments.tsx');
    const fn = extractFunction(finance, 'const handleMarkAllPaid =');
    assert.ok(fn.includes('let succeeded = 0;'), 'must count successes');
    assert.ok(fn.includes('let failed = 0;'), 'must count failures');
    assert.ok(fn.includes('let succeededTotal = 0;'), 'must sum only the succeeded cycles');
    assert.ok(fn.includes('try {'), 'each item must be attempted inside try/catch');
    assert.ok(fn.includes('} catch {'), 'failures must be caught, not crash the loop');
    assert.ok(fn.includes('if (failed === 0)'), 'toast must branch on real outcomes');
    assert.ok(fn.includes('تعذّر تعليم'), 'partial failure must be reported honestly');
  });
  check('P1-12: replace restore sweeps tombstones; snapshot + undo keep them', () => {
    const center = read('src/components/SmartBackupCenter.tsx');
    assert.ok(center.includes('const sweepPurgedFromReplace ='), 'replace sweep helper missing');
    for (const [coll, types] of [
      ['finalStudents = sweepPurgedFromReplace(data.students', "'student'"],
      ['finalGroups = sweepPurgedFromReplace(data.groups', "'group'"],
      ['finalLessons = sweepPurgedFromReplace(data.lessons', "'lesson'"],
      ['finalCertificates = sweepPurgedFromReplace(data.certificates', "'certificates', 'certificate'"],
      ['finalSchoolNotes = sweepPurgedFromReplace(data.schoolNotes', "'schoolNotes'"],
      ['finalNotifications = sweepPurgedFromReplace(data.notifications', "'notifications'"],
      ['finalHodStudents = sweepPurgedFromReplace(data.hodStudents', "'hodStudents'"],
      ['sweepPurgedFromReplace(data.lernstudioSets', "'lernstudioSet', 'lernstudioSets'"]
    ] as const) {
      assert.ok(center.includes(coll), `replace must sweep ${coll}`);
      assert.ok(center.includes(types), `sweep must be type-aware (${types})`);
    }
    // H3/M9 (2026-12-06): the restore-point snapshot is now built by the
    // shared buildRestorePointSnapshot builder (which always carries the
    // delete tombstones) instead of the old inline literal — the pin
    // follows the new shape, same intent: undo must not lose tombstones.
    assert.ok(center.includes('buildRestorePointSnapshot({'), 'restore-point snapshot must be built by the shared builder');
    // F7 (fourth pass): the builder call now passes the full field set, so
    // recentlyDeleted is no longer the last field — pin that the call still
    // passes the tombstones, right before the new homework fields.
    assert.ok(center.includes('      recentlyDeleted,\n      homeworkAssignments: getLocalAssignments(),'), 'restore-point snapshot must remember the tombstones');
    const builder = read('src/utils/restorePointUtils.ts');
    assert.ok(builder.includes('recentlyDeleted: input.recentlyDeleted'), 'shared builder must carry the tombstones into the snapshot');
    assert.ok(center.includes('if (rp.recentlyDeleted)'), 'undo must restore the tombstones');
    assert.ok(center.includes('if (currentSnapshot.recentlyDeleted)'), 'commit-error rollback must restore the tombstones');
    assert.ok(center.includes("storage.setItem('dl_recently_deleted', rp.recentlyDeleted)"), 'undo must persist the tombstones');
  });
  check('P1-7: Android auto-backup is off (student data must not leave the device)', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    assert.ok(manifest.includes('android:allowBackup="false"'), 'allowBackup must be false');
    assert.ok(!manifest.includes('android:allowBackup="true"'), 'no allowBackup=true may remain');
  });
  check('P1-8: back step inside Lernstudio folders steps one folder level back', () => {
    const view = read('src/shared/components/LernstudioView.tsx');
    assert.ok(view.includes('if (selectedStageFolder)'), 'stage folder must step back first (deepest)');
    assert.ok(view.includes('if (selectedGradeBookFolder)'), 'book folder must step back');
    assert.ok(view.includes('if (selectedGradeFolder)'), 'grade folder must step back');
    assert.ok(view.includes('if (selectedSeriesFolder)'), 'series folder must step back last');
    assert.ok(view.includes('setSelectedStageFolder(null);'), 'stage step-back must clear the folder');
    assert.ok(view.includes('selectedSeriesFolder, selectedStageFolder, selectedGradeFolder, selectedGradeBookFolder]);'), 'folder state must be in the back-step effect deps');
  });
  check('P1-9: loading screens never count as dismissable overlays', () => {
    const loading = read('src/components/LoadingScreen.tsx');
    assert.ok(loading.includes('data-loading-screen="true"'), 'full-screen loading root must be marked');
    const nav = read('src/shared/backNavigation.ts');
    assert.ok(nav.includes('getDismissableOverlays'), 'overlay helper missing');
    assert.ok(nav.includes(".fixed.inset-0:not([data-loading-screen])"), 'helper must exclude loading screens');
    assert.ok(nav.includes('getTopmostDismissableOverlay'), 'topmost helper missing');
    const app = read('src/App.tsx');
    assert.ok(app.includes('getDismissableOverlays(document)'), 'nested-overlay count must use the helper');
    assert.ok(app.includes('getTopmostDismissableOverlay(document)'), 'dismissTopmostOverlay must use the helper');
    assert.ok(!app.includes("document.querySelectorAll('.fixed.inset-0')"), 'no raw .fixed.inset-0 overlay query may remain');
  });

  process.stdout.write('✓ All audit homework/payments fixes checks passed\n');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
