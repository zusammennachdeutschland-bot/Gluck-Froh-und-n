import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// REVIEW ROUND 3 (2026-12-02), P2 GROUP 2 — games + certificate:
//   P2-1  Wheel "Finish" before the first question recorded a phantom LOSS
//         (0 questions → accuracy 0, passed:false) in the record/homework.
//   P2-2  Award button: a failed certificate-PDF share failed silently
//         (shareCertificate's boolean was discarded), and nothing linked
//         the PDF step to the report-text step; an old certificate from a
//         past cycle was shared as-is with no date shown.
//   P2-17 Race/Wheel team-count toggle zeroed the accuracy refs but did
//         not restart the match itself (question index, clock, pool seed).
//
// No DOM harness exists in this repo, so these are source pins (the same
// pattern as certPdfInReport.test.ts) plus order checks. Run with:
//   npx tsx src/tests/p2Group2GamesCert.test.ts

console.log('--- Running P2 Group 2 (Games + Certificate) Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

function fnBody(src: string, marker: string): string {
  const start = src.indexOf(marker);
  assert.ok(start >= 0, `marker not found: ${marker}`);
  const end = src.indexOf('\n  };', start);
  assert.ok(end > start, `function end not found after: ${marker}`);
  return src.slice(start, end);
}

// --- P2-1: Wheel Finish on 0 questions -------------------------------
const wheelSrc = read('src/shared/components/games/LernstudioWheelGame.tsx');

check('P2-1: finishWheelMatch reports nothing with 0 answered questions', () => {
  // The guard must sit inside finishWheelMatch, after the game is marked
  // finished and BEFORE any accuracy/onGameComplete computation.
  const finishAt = wheelSrc.indexOf('const finishWheelMatch');
  const guardAt = wheelSrc.indexOf('if (totalRef.current === 0) return;', finishAt);
  // Integrator: Team33 routed accuracy through computeWholeDeckAccuracy
  // (whole-deck denominator); the guard-before-accuracy order is unchanged.
  const accuracyAt = wheelSrc.indexOf('const accuracy = computeWholeDeckAccuracy(', finishAt);
  const reportAt = wheelSrc.indexOf('onGameComplete({', finishAt);
  assert.ok(finishAt >= 0 && guardAt > finishAt, 'finishWheelMatch must guard on 0 answered questions');
  assert.ok(accuracyAt > guardAt, 'guard must run before the accuracy computation');
  assert.ok(reportAt > guardAt, 'guard must run before onGameComplete');
});

check('P2-1: Finish button disabled until the first answer', () => {
  assert.ok(
    wheelSrc.includes('disabled={isGameFinished || answeredCount === 0}'),
    'Finish button must be disabled while no question has been answered'
  );
  assert.ok(
    wheelSrc.includes('setAnsweredCount((c) => c + 1)'),
    'answeredCount must increment with every submitted answer'
  );
  const resets = wheelSrc.split('setAnsweredCount(0)').length - 1;
  assert.ok(resets >= 2, 'answeredCount must reset in handleRestartWheel and handleToggleTeamCount');
});

// --- P2-17: team-count toggle restarts the match ----------------------
const raceSrc = read('src/shared/components/games/LernstudioRaceGame.tsx');

check('P2-17: Race toggle resets question index, clock and pool seed', () => {
  const body = fnBody(raceSrc, 'const handleToggleTeamCount');
  assert.ok(body.includes('setQIndex(0)'), 'Race toggle must restart from the first question');
  assert.ok(body.includes('startedAtRef.current = Date.now()'), 'Race toggle must restart the match clock');
  assert.ok(body.includes('setSessionSeed(Date.now())'), 'Race toggle must reshuffle the question pool');
});

check('P2-17: Wheel toggle resets clock, seed and spin/question UI', () => {
  const body = fnBody(wheelSrc, 'const handleToggleTeamCount');
  assert.ok(body.includes('startedAtRef.current = Date.now()'), 'Wheel toggle must restart the match clock');
  assert.ok(body.includes('setSessionSeed(Date.now())'), 'Wheel toggle must reshuffle the question pool');
  assert.ok(body.includes('setIsSpinning(false)'), 'Wheel toggle must stop a spin in progress');
  assert.ok(body.includes('setSelectedSegment(null)'), 'Wheel toggle must clear the landed segment');
  assert.ok(body.includes('setActiveQuestion(null)'), 'Wheel toggle must clear the active question');
  assert.ok(body.includes('setEventAlert(null)'), 'Wheel toggle must clear the event alert');
});

// --- P2-2: certificate share failure + step link ----------------------
const modalSrc = read('src/components/ArabicParentReportModal.tsx');

check('P2-2: certificate share result is never discarded', () => {
  assert.ok(modalSrc.includes("from '@capacitor/toast'"), 'Modal must import the native Toast');
  // Hang hunt (2026-12-24): shareCertificate is dynamic-imported at the
  // tap sites (static import dragged the jspdf/html2canvas chain into
  // first-open parse) — the boolean capture must survive that form.
  const captures = modalSrc.split("const shared = await (await import('../utils/certificateExportUtils')).shareCertificate(").length - 1;
  assert.ok(captures >= 2, 'Both share paths (Award button + onCertificateSaved) must capture shareCertificate’s boolean');
  const notifies = modalSrc.split('notifyCertShareResult(shared)').length - 1;
  assert.ok(notifies >= 2, 'Both share paths must report the result through notifyCertShareResult');
  // shareCertificate itself never throws (returns false), but the
  // dynamic import can reject on chunk-load failure; both paths must
  // catch that and toast it as a failed share, never fail silently.
  const importFailures = modalSrc.split('notifyCertShareResult(false)').length - 1;
  assert.ok(importFailures >= 2, 'Both share paths must catch a dynamic-import rejection and report it as a failed share');
});

check('P2-2: failed share toasts, successful share reminds about the report text', () => {
  assert.ok(modalSrc.includes('تعذّرت مشاركة شهادة PDF'), 'A failed share must show a clear error toast');
  assert.ok(modalSrc.includes('الشهادة اتبعتت — ابعت نص التقرير دلوقتي'), 'A successful share must remind the teacher to send the report text');
  assert.ok(
    modalSrc.includes('isStudentReportDispatched(activeStudent.id'),
    'The reminder must be skipped when the report text was already sent for this lesson+student'
  );
});

check('P2-2: Award button title shows the certificate issue date', () => {
  assert.ok(modalSrc.includes('latestCertDateStr'), 'Award title must include the certificate date');
  assert.ok(modalSrc.includes('صادرة في ${latestCertDateStr}'), 'Arabic title must show "صادرة في <date>"');
});

console.log('--- All P2 Group 2 Tests Passed ---');
