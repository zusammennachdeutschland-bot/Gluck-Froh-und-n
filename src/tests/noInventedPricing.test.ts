import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getStudentCyclePricing,
  getRealPricePerSession,
  isGroupMissingPricing
} from '../utils/paymentUtils';
import { resolveGroupUpdatePrice } from '../context/AppContext';
import {
  computeTemplateGameAccuracy,
  decideTemplateGameEnd,
  isTemplateGamePassed
} from '../shared/components/games/useTemplateGameQuestions';

// NO-INVENTED-PRICING — Abdo's decision (2026-12-01, "صفر وأنا أكتب السعر
// بنفسي", extended from the 200s to the 300/2400/1200/250/150 fallbacks):
// when a student/group has NO fee set, the program must NEVER invent a
// price. Default is 0 / empty and he types the price himself. These tests
// lock the remaining invented-price defaults: getStudentCyclePricing's
// 300/2400 fallbacks, AddLessonModal's 1200/250, GroupForm's 1200/150, and
// the AppContext/scheduleUtils 1200 derivations — plus the 5 leftover games
// (Memory/Race/Sentence/Sorting/Wheel) whose victory was unconditional.
// P1-1/P1-2 (re-review 2026-12-01): the Wheel 0-question finish hole
// (inline `: 100` accuracy defaults) and updateGroup's `?? 1200` — the
// string pins missed the `??` form, so the pins now cover `?? 1200` and
// `: 1200` too, and both fixes have behavioural coverage below.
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

// P1-1 (re-review 2026-12-01): a Wheel finish with 0 questions answered
// must NEVER pass. The shared rule already returns 0% for 0 attempts
// (computeTemplateGameAccuracy(0, 0) === 0) — the hole was the games'
// own inline `: 100` defaults feeding decideTemplateGameEnd(100).
check('games: 0 answered questions is 0% and never passes', () => {
  assert.equal(computeTemplateGameAccuracy(0, 0), 0);
  assert.equal(decideTemplateGameEnd(0).passed, false);
  assert.equal(decideTemplateGameEnd(0).showVictory, false);
  assert.equal(isTemplateGamePassed(0, 0), false);
  assert.equal(isTemplateGamePassed(6, 10), true);
  assert.equal(isTemplateGamePassed(5, 10), false);
});

// P1-2 (re-review 2026-12-01): a partial updateGroup on a price-less
// group must NOT stamp an invented price into stored data.
check('pricing: resolveGroupUpdatePrice never invents 1200', () => {
  // Package group, no price anywhere → 0 (was ?? 1200).
  assert.equal(resolveGroupUpdatePrice(false, {}, {}), 0);
  // A real stored price still flows through unchanged.
  assert.equal(resolveGroupUpdatePrice(false, {}, { monthlyPackagePrice: 1200 }), 1200);
  assert.equal(resolveGroupUpdatePrice(false, { monthlyPackagePrice: 800 }, {}), 800);
  // Per-lesson branch: same 0 fallback, real prices untouched.
  assert.equal(resolveGroupUpdatePrice(true, {}, {}), 0);
  assert.equal(resolveGroupUpdatePrice(true, { pricePerSession: 250 }, {}), 250);
  assert.equal(resolveGroupUpdatePrice(true, {}, { monthlyPackagePrice: 1200 }), 1200);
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
  // P2-21 / P1-2 (re-review 2026-12-01): the string pins missed the `??`
  // form — that is exactly how updateGroup's `?? 1200` slipped through.
  // `: 1200` is checked too; the only other `1200` hits in these files
  // are timeouts/comments/placeholders, never a price fallback.
  assert.ok(!appContext.includes('?? 1200'), 'AppContext still invents 1200 via ??');
  assert.ok(!appContext.includes(': 1200'), 'AppContext still invents 1200 via :');
  assert.ok(!addLesson.includes('monthlyPackagePrice || 1200'), 'AddLessonModal still invents 1200');
  assert.ok(!addLesson.includes('?? 1200'), 'AddLessonModal still invents 1200 via ??');
  assert.ok(!addLesson.includes(': 250,'), 'AddLessonModal still invents 250 for no-group lessons');
  assert.ok(!groupForm.includes('|| 1200'), 'GroupForm still invents 1200');
  assert.ok(!groupForm.includes('?? 1200'), 'GroupForm still invents 1200 via ??');
  assert.ok(!groupForm.includes(': 150)'), 'GroupForm still invents 150 per-session');
  assert.ok(!scheduleUtils.includes('monthlyPackagePrice || 1200'), 'scheduleUtils still invents 1200');
  assert.ok(!scheduleUtils.includes('?? 1200'), 'scheduleUtils still invents 1200 via ??');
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
    // P1-1 (re-review 2026-12-01): no accuracy default of `: 100;` — a
    // 0-attempt finish must compute 0%, never a free 100% pass.
    assert.ok(!src.includes(': 100;'), `${short} still defaults 0 attempts to 100% accuracy`);
  });
}

// P1-1 sweep: UltimateTicTacToe reported 100% accuracy with 0 vocab
// attempts (its `passed` is winner-based, not accuracy-based, so it could
// not fake a victory — but the reported accuracy was a lie). Same rule.
check('games: LernstudioUltimateTicTacToeGame.tsx reports 0% for 0 attempts', () => {
  const src = read('src/shared/components/games/LernstudioUltimateTicTacToeGame.tsx');
  assert.ok(!src.includes(': 100;'), 'UltimateTicTacToe still defaults 0 attempts to 100% accuracy');
  assert.ok(src.includes(') : 0;'), 'UltimateTicTacToe accuracy default must be 0');
});

// P2-14 (review 2026-12-02): the structural sweep above checks a FIXED
// list of game files — a new template game would slip through (the same
// pattern as the `?? 1200` pins missing the `??` form). This sweep reads
// EVERY Lernstudio*Game.tsx from disk and rejects the two
// unconditional-victory forms in ANY game file. No decideTemplateGameEnd
// requirement here — winner-based games legitimately end differently.
check('games: glob sweep — no : 100 accuracy default or passed:true in ANY game file', () => {
  const gamesDir = join(root, 'src', 'shared', 'components', 'games');
  const allGameFiles = readdirSync(gamesDir).filter((f) => /^Lernstudio.*Game\.tsx$/.test(f));
  assert.ok(allGameFiles.length >= 30, `expected many game files, found ${allGameFiles.length}`);
  for (const f of allGameFiles) {
    const src = read(`src/shared/components/games/${f}`);
    assert.ok(!src.includes(': 100;'), `${f} defaults 0 attempts to 100% accuracy`);
    assert.ok(!src.includes('passed: true'), `${f} has an unconditional passed: true`);
  }
});

console.log('--- All No-Invented-Pricing Tests passed ---');
