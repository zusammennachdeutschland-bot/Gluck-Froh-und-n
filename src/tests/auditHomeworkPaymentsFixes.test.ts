import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
    assert.ok(fn.includes("window.open(url, '_blank')"), 'WhatsApp must still open');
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
    assert.ok(fn.includes('window.confirm'), 'mark-all-sent must confirm first');
    assert.ok(fn.includes('recordStudentReportDispatched'), 'mark-all-sent still records after confirmation');
  });

  // ---------------------------------------------------------------- Item 14
  check('14: ReportsView mark-as-paid has no magic 200 and blocks priceless lessons', () => {
    const fn = extractFunction(reports, 'const handleMarkAsPaid =');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in ReportsView');
    assert.ok(fn.includes('amountDue === undefined'), 'must explicitly check for a missing price');
    assert.ok(fn.includes('triggerToast'), 'must show an explicit error instead of assuming a price');
    assert.ok(fn.includes('return;'), 'must block marking paid without a price');
  });
  check('14: Finance single-lesson mark-paid has no magic 200 and blocks priceless lessons', () => {
    const fn = extractFunction(finance, 'const handleMarkSingleLessonPaid =');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in FinanceStudentPayments');
    assert.ok(fn.includes('amountDue === undefined'), 'must explicitly check for a missing price');
    assert.ok(fn.includes('triggerToast'), 'must show an explicit error instead of assuming a price');
    assert.ok(fn.includes('return;'), 'must block marking paid without a price');
  });
  check('14: updateLessonPaymentStatus has no magic 200 and no date-only match', () => {
    const fn = extractFunction(appCtx, 'const updateLessonPaymentStatus = (');
    assert.ok(!fn.includes('|| 200'), 'magic 200 fallback still present in updateLessonPaymentStatus');
    assert.ok(!fn.includes('matchesDate'), 'date-only payment matching must be gone');
    assert.ok(fn.includes('hasPrice'), 'must compute an explicit hasPrice guard');
    assert.ok(
      fn.includes("status === 'paid' && customAmountPaid === undefined && !hasPrice"),
      'must block marking paid with no price and no explicit amount'
    );
    assert.ok(fn.includes('triggerToast'), 'block must show an explicit error');
    assert.ok(fn.includes('p.lessonId === lessonId'), 'matching must be by lessonId');
  });

  // ---------------------------------------------------------------- Item 15
  check('15: quick-complete confirms and never writes fake grades/notes', () => {
    const fn = extractFunction(timeline, 'const handleQuickCompleteLesson =');
    assert.ok(fn.includes('window.confirm'), 'quick-complete must confirm first');
    assert.ok(!fn.includes('= -1'), 'quick-complete must never write -1 grades');
    assert.ok(!fn.includes("'wiederholen'"), "quick-complete must never write 'wiederholen'");
    assert.ok(!fn.includes('homeworkTitle:'), 'quick-complete must not invent a homework title');
    assert.ok(!fn.includes('teacherNotes:'), 'quick-complete must not invent teacher notes');
    assert.ok(fn.includes("homeworkStatus: 'none'"), 'honest "no homework assigned" state must still be recorded');
  });
  check('15: quick-cancel confirms before cancelling', () => {
    const fn = extractFunction(timeline, 'const handleQuickCancelLesson =');
    assert.ok(fn.includes('window.confirm'), 'quick-cancel must confirm first');
    assert.ok(fn.includes('cancelLesson('), 'cancel must still run after confirmation');
  });

  process.stdout.write('✓ All audit homework/payments fixes checks passed\n');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
