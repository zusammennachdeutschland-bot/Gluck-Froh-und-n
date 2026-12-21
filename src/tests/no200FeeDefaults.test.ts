import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// NO-200 — Abdo's decision (2026-12-01, his tap "صفر وأنا أكتب السعر بنفسي"):
// when a student/group has NO fee set, the program must NEVER invent 200 EGP.
// Default is 0 / empty and he types the price himself. These tests lock the
// remaining invented-200 defaults outside the save-report path (F-P2-10,
// already fixed) — toggle, migration, report modal, add-lesson, start-now.
// Run with:
//   npx tsx src/tests/no200FeeDefaults.test.ts

console.log('--- Running No-200 Fee Defaults Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const appContext = read('src/context/AppContext.tsx');
const reportModal = read('src/components/LessonControlModal.tsx');
const addLesson = read('src/components/AddLessonModal.tsx');
const startNow = read('src/components/StartLessonNowModal.tsx');

// ------------------------------------------------------------------ toggle
check('toggle: no monthlyFee || 200 — a fee-less student gets amount 0', () => {
  assert.ok(!appContext.includes('monthlyFee || 200'), 'toggle still invents 200');
  assert.ok(
    appContext.includes('const fee = targetSt.monthlyFee || 0;'),
    'toggle fee must fall back to 0'
  );
});

check('toggle: a 0 fee records no Finance income transaction', () => {
  // N9-F2: the no-record branch no longer mints its own paid record +
  // income at all — a 0 fee creates a PENDING record above, and the paid
  // path routes through markCyclePaymentPaid, which refuses a cycle with
  // amountDue <= 0 (and the caller here requires dueCycle.amountDue > 0).
  // So a 0 fee must never create invented income: assert the branch
  // contains no direct income mint and gates on a positive due cycle.
  const idx = appContext.indexOf('const fee = targetSt.monthlyFee || 0;');
  assert.ok(idx >= 0);
  const after = appContext.slice(idx, idx + 3500);
  assert.ok(after.includes('amountDue: 0,'), '0-fee record must be amountDue 0, never an invented fee');
  assert.ok(after.includes('amountPaid: 0,'), '0-fee record must be amountPaid 0');
  assert.ok(after.includes("status: 'pending'"), '0-fee record must stay pending, never paid');
  assert.ok(after.includes('dueCycle.amountDue > 0'), 'paid path must require a positive due-cycle amount');
  assert.ok(after.includes('markCyclePaymentPaid'), 'paid path must settle through markCyclePaymentPaid');
  assert.ok(!after.includes('addFinanceTransaction'), 'toggle no-record branch must not mint Finance income directly');
});

// --------------------------------------------------------------- migration
check('migration: per-lesson group price default is 0, not 200', () => {
  assert.ok(
    appContext.includes('(existingGroup.pricePerSession || existingGroup.monthlyPackagePrice || 0)'),
    'migration default must be 0'
  );
  assert.ok(!appContext.includes('monthlyPackagePrice || 200'), 'migration still invents 200');
});

// ------------------------------------------------------------ report modal
// Integrator finisher: pins updated to money22/money27-sanitised forms
// (missing/boolean/negative money = 0); the no-invented-200 rule is unchanged.
check('report modal: payment defaults are 0, not 200', () => {
  assert.ok(!reportModal.includes('|| 200'), 'LessonControlModal still contains || 200');
  assert.ok(
    reportModal.includes('return Math.max(0, money22(selectedLesson?.amountPaid)) || Math.max(0, money22(selectedLesson?.amountDue));'),
    'paymentAmountInput initial state must fall back to 0'
  );
  assert.ok(
    reportModal.includes('if (!st) return Math.max(0, money22(selectedLesson.amountDue));'),
    'collection fee without student must fall back to 0'
  );
  assert.ok(
    reportModal.includes('return Math.max(0, money22(stPricing.pricePerSession));'),
    'per-lesson collection fee must fall back to 0'
  );
  assert.ok(
    reportModal.includes('Math.max(0, money22(pricing?.pricePerSession))'),
    'sync-effect default amount must fall back to 0'
  );
  assert.ok(
    reportModal.includes('const singleAmount = paymentAmountInput > 0 ? paymentAmountInput : Math.max(0, money22(selectedLesson?.amountDue));'),
    'toggle amount must fall back to 0'
  );
});

// ------------------------------------------------------------- add lesson
check('add lesson: per-lesson group price default is 0, not 200', () => {
  assert.ok(!addLesson.includes('|| 200'), 'AddLessonModal still contains || 200');
  assert.ok(
    addLesson.includes('return Math.max(0, money22(group.pricePerSession));'),
    'new-lesson per-lesson price must fall back to 0'
  );
});

// ----------------------------------------------------------- start lesson
check('start now: amountDue starts at 0 and every price fallback is 0', () => {
  assert.ok(!startNow.includes('|| 200'), 'StartLessonNowModal still contains || 200');
  assert.ok(!startNow.includes(': 200'), 'StartLessonNowModal still contains : 200');
  assert.ok(startNow.includes('let amountDue = 0;'), 'amountDue initializer must be 0');
  assert.ok(
    startNow.includes('amountDue = startLessonAmountDue(selectedGroup, false);'),
    'group amountDue must fall back to 0'
  );
  assert.ok(
    startNow.includes('amountDue = startLessonAmountDue(grp, true);'),
    'single-student amountDue must fall back to 0'
  );
  assert.ok(
    startNow.includes('const per = money27(pricing.pricePerSession);'),
    'offline instant per-lesson fee must fall back to 0'
  );
});

// -------------------------------------------------------- whole-src sweep
check('sweep: no fee expression in src/ still falls back to 200', () => {
  const feeFallback200 = /(monthlyFee|pricePerSession|amountDue|amountPaid|monthlyPackagePrice)\s*(\|\||\?\?)\s*200\b/;
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry);
      if (statSync(p).isDirectory()) {
        if (entry !== 'tests') walk(p);
      } else if (/\.(ts|tsx)$/.test(entry)) {
        const src = readFileSync(p, 'utf8');
        if (feeFallback200.test(src)) bad.push(p);
      }
    }
  };
  walk(join(root, 'src'));
  assert.deepEqual(bad, [], `fee fallback to 200 remains in: ${bad.join(', ')}`);
});

console.log('--- All No-200 Fee Defaults Tests passed ---');
