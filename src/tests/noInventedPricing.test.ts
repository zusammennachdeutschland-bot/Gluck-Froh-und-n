import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getStudentCyclePricing,
  getRealPricePerSession,
  isGroupMissingPricing
} from '../utils/paymentUtils';

// NO-INVENTED-PRICING — Abdo's decision (2026-12-01, "صفر وأنا أكتب السعر
// بنفسي", extended from the 200s to the 300/2400/1200/250/150 fallbacks):
// when a student/group has NO fee set, the program must NEVER invent a
// price. Default is 0 / empty and he types the price himself. These tests
// lock the remaining invented-price defaults: getStudentCyclePricing's
// 300/2400 fallbacks, AddLessonModal's 1200/250, GroupForm's 1200/150, and
// the AppContext/scheduleUtils 1200 derivations — plus the 5 leftover games
// (Memory/Race/Sentence/Sorting/Wheel) whose victory was unconditional.
// Run with:
//   npx tsx src/tests/noInventedPricing.test.ts

console.log('--- Running No-Invented-Pricing Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// Minimal student/group shapes (cast — only the pricing fields matter).
const feeLessStudent = (over: Record<string, unknown> = {}): any => ({
  id: 's1',
  name: 'Test Student',
  ...over
});
const feeLessGroup = (over: Record<string, unknown> = {}): any => ({
  id: 'g1',
  name: 'Test Group',
  sessionCount: 4,
  ...over
});

// ------------------------------------------------------- pricing, BEHAVIORAL
check('pricing: fee-less package group → amountDue 0, pricePerSession 0', () => {
  const r = getStudentCyclePricing(feeLessStudent(), feeLessGroup({ paymentCycle: 'monthly' }));
  assert.deepEqual(
    { cycleLength: r.cycleLength, amountDue: r.amountDue, pricePerSession: r.pricePerSession },
    { cycleLength: 4, amountDue: 0, pricePerSession: 0 }
  );
});

check('pricing: fee-less per-lesson group → amountDue 0, pricePerSession 0', () => {
  const r = getStudentCyclePricing(feeLessStudent(), feeLessGroup({ paymentCycle: 'per_lesson' }));
  assert.deepEqual(
    { cycleLength: r.cycleLength, amountDue: r.amountDue, pricePerSession: r.pricePerSession },
    { cycleLength: 1, amountDue: 0, pricePerSession: 0 }
  );
});

check('pricing: fee-less individual student → amountDue 0, pricePerSession 0', () => {
  const r = getStudentCyclePricing(feeLessStudent());
  assert.equal(r.amountDue, 0);
  assert.equal(r.pricePerSession, 0);
});

check('pricing: fee-less per-lesson student → amountDue 0', () => {
  const r = getStudentCyclePricing(feeLessStudent({ paymentPlan: 'per_lesson' }));
  assert.deepEqual(
    { cycleLength: r.cycleLength, amountDue: r.amountDue, pricePerSession: r.pricePerSession },
    { cycleLength: 1, amountDue: 0, pricePerSession: 0 }
  );
});

check('pricing: real prices still flow through unchanged', () => {
  const pkg = getStudentCyclePricing(
    feeLessStudent(),
    feeLessGroup({ paymentCycle: 'monthly', monthlyPackagePrice: 1200, sessionCount: 4 })
  );
  assert.deepEqual(
    { cycleLength: pkg.cycleLength, amountDue: pkg.amountDue, pricePerSession: pkg.pricePerSession },
    { cycleLength: 4, amountDue: 1200, pricePerSession: 300 }
  );
  const per = getStudentCyclePricing(
    feeLessStudent(),
    feeLessGroup({ paymentCycle: 'per_lesson', pricePerSession: 250 })
  );
  assert.deepEqual(
    { cycleLength: per.cycleLength, amountDue: per.amountDue, pricePerSession: per.pricePerSession },
    { cycleLength: 1, amountDue: 250, pricePerSession: 250 }
  );
  const custom = getStudentCyclePricing(
    feeLessStudent({ paymentPlan: 'custom_bundle', customBundlePrice: 800, bundleSize: 4 })
  );
  assert.equal(custom.amountDue, 800);
  assert.equal(custom.pricePerSession, 200);
});

check('pricing: missing-pricing helpers agree with the 0 fallback', () => {
  assert.equal(isGroupMissingPricing(feeLessGroup({ paymentCycle: 'monthly' })), true);
  assert.equal(
    isGroupMissingPricing(feeLessGroup({ paymentCycle: 'monthly', monthlyPackagePrice: 1200 })),
    false
  );
  assert.equal(getRealPricePerSession(feeLessStudent(), feeLessGroup({ paymentCycle: 'monthly' })), null);
  assert.equal(
    getRealPricePerSession(feeLessStudent(), feeLessGroup({ paymentCycle: 'monthly', monthlyPackagePrice: 1200 })),
    300
  );
});

// ------------------------------------------------------------- pricing, SOURCE
const paymentUtils = read('src/utils/paymentUtils.ts');
const appContext = read('src/context/AppContext.tsx');
const addLesson = read('src/components/AddLessonModal.tsx');
const groupForm = read('src/components/GroupForm.tsx');
const scheduleUtils = read('src/utils/scheduleUtils.ts');

check('source: getStudentCyclePricing invents no 300/2400', () => {
  assert.ok(!paymentUtils.includes('|| 300'), 'paymentUtils still falls back to 300');
  assert.ok(!paymentUtils.includes(': 2400'), 'paymentUtils still falls back to 2400');
  assert.ok(paymentUtils.includes('student.pricePerLesson || 0'), 'per-lesson fallback must be 0');
});

check('source: no invented 1200/250 in lesson/group creation paths', () => {
  assert.ok(!appContext.includes('monthlyPackagePrice || 1200'), 'AppContext still invents 1200');
  assert.ok(!appContext.includes('monthlyPackagePrice: 1200'), 'AppContext still stores invented 1200');
  assert.ok(!addLesson.includes('monthlyPackagePrice || 1200'), 'AddLessonModal still invents 1200');
  assert.ok(!addLesson.includes(': 250,'), 'AddLessonModal still invents 250 for no-group lessons');
  assert.ok(!groupForm.includes('|| 1200'), 'GroupForm still invents 1200');
  assert.ok(!groupForm.includes(': 150)'), 'GroupForm still invents 150 per-session');
  assert.ok(!scheduleUtils.includes('monthlyPackagePrice || 1200'), 'scheduleUtils still invents 1200');
});

// ------------------------------------------------------- games, STRUCTURAL
// No DOM harness exists in this repo, so the 5 games' win gates are locked
// structurally (each end-of-game branch must go through the shared 60%
// rule) plus behaviorally via decideTemplateGameEnd in
// auditGamesAttendanceFixes.test.ts. A `passed: true` literal anywhere in
// these files would be an unconditional victory again.
const games = [
  'src/shared/components/games/LernstudioMemoryGame.tsx',
  'src/shared/components/games/LernstudioRaceGame.tsx',
  'src/shared/components/games/LernstudioSentenceGame.tsx',
  'src/shared/components/games/LernstudioSortingGame.tsx',
  'src/shared/components/games/LernstudioWheelGame.tsx'
];
for (const g of games) {
  const src = read(g);
  const short = g.split('/').pop();
  check(`games: ${short} gates victory on decideTemplateGameEnd, no passed:true`, () => {
    assert.ok(src.includes('decideTemplateGameEnd('), `${short} must call decideTemplateGameEnd`);
    assert.ok(!src.includes('passed: true'), `${short} still has an unconditional passed: true`);
    // The payload comes from the gate directly (`passed: end.passed`) or
    // through a reporter (`reportCompletion(end.passed, ...)`).
    assert.ok(
      src.includes('passed: end.passed') || src.includes('reportCompletion(end.passed'),
      `${short} payload must come from the gate`
    );
  });
}

console.log('--- All No-Invented-Pricing Tests passed ---');
