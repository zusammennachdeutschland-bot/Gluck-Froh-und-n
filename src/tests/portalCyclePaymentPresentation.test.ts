import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatRemainingLessons,
  resolvePortalPaymentPresentation
} from '../shared/parentPortalPaymentPresentation';

// W3 (2026-12-04) — portal payment presentations: cycle-progress bar +
// due-timing ('upfront' vs 'on_completion') on ParentPortalPage.
// Pure-function tests (node:assert, tsx) + structural pins on the page
// source (no DOM harness in the repo, same as parentPortalSubPages.test.ts).
//
// W3-P1..P13: resolvePortalPaymentPresentation + formatRemainingLessons.
// W3-S1..S7:  the page wires the helper, the new i18n keys, the bar, the
//   neutral line, and the "I paid" gating; header and card share one label.
// Run: tsx src/tests/portalCyclePaymentPresentation.test.ts
// (NOT registered in package.json — the coordinator registers it.)

console.log('--- Running Portal Cycle Payment Presentation Tests (W3) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

const pageSrc = read('src/pages/ParentPortalPage.tsx');

// Live case (both variants): Abdullah — pending, amountDue 200, cycle 2/4.
const abdullah = { status: 'pending', amountDue: 200, cycle: { current: 2, total: 4 } };

console.log('Testing [W3-P1] on-completion, nothing due yet — bar + neutral, no amount, no button...');
{
  const p = resolvePortalPaymentPresentation({ ...abdullah, dueTiming: 'on_completion', cycleDue: false });
  assert.equal(p.dueTiming, 'on_completion');
  assert.equal(p.cycleDue, false);
  assert.equal(p.nothingDueYet, true);
  assert.equal(p.useNeutralLabel, true);
  assert.equal(p.showAmountDue, false, 'no amount line while nothing is due');
  assert.equal(p.showIPaidButton, false, 'no "I paid" button while nothing is due');
  assert.equal(p.cyclePct, 50);
  assert.equal(p.lessonsRemaining, 2);
  console.log('✅ [W3-P1] on-completion, nothing due yet — bar + neutral, no amount, no button');
}

console.log('Testing [W3-P2] upfront — amount + button from cycle start, bar underneath...');
{
  const p = resolvePortalPaymentPresentation({ ...abdullah, dueTiming: 'upfront', cycleDue: true });
  assert.equal(p.nothingDueYet, false);
  assert.equal(p.useNeutralLabel, false);
  assert.equal(p.showAmountDue, true);
  assert.equal(p.showIPaidButton, true);
  assert.equal(p.cyclePct, 50);
  assert.equal(p.lessonsRemaining, 2);
  console.log('✅ [W3-P2] upfront — amount + button from cycle start, bar underneath');
}

console.log('Testing [W3-P3] old snapshot (no dueTiming/cycleDue) renders exactly as today...');
{
  const p = resolvePortalPaymentPresentation({ ...abdullah });
  assert.equal(p.dueTiming, 'on_completion', 'missing dueTiming defaults to on_completion');
  assert.equal(p.cycleDue, true, 'missing cycleDue defaults to the old rule (amount > 0, not settled)');
  assert.equal(p.nothingDueYet, false, 'old snapshot never goes neutral');
  assert.equal(p.showAmountDue, true);
  assert.equal(p.showIPaidButton, true);
  assert.equal(p.cyclePct, 50);
  console.log('✅ [W3-P3] old snapshot (no dueTiming/cycleDue) renders exactly as today');
}

console.log('Testing [W3-P4] old snapshot, fee not set (amount 0) is NOT neutral...');
{
  const p = resolvePortalPaymentPresentation({ status: 'pending', amountDue: 0, cycle: { current: 2, total: 4 } });
  assert.equal(p.cycleDue, false, 'old rule: no amount means nothing due');
  assert.equal(p.nothingDueYet, false, 'amount 0 keeps the honest fee-not-set state, not the neutral line');
  assert.equal(p.showAmountDue, false);
  assert.equal(p.showIPaidButton, false);
  console.log('✅ [W3-P4] old snapshot, fee not set (amount 0) is NOT neutral');
}

console.log('Testing [W3-P5] partial mid-cycle (status partial, cycleDue false) keeps the remaining amount...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'partial', amountDue: 100, dueTiming: 'on_completion', cycleDue: false,
    cycle: { current: 2, total: 4 }
  });
  assert.equal(p.nothingDueYet, false, 'a partial status never hides the remaining amount');
  assert.equal(p.showAmountDue, true);
  assert.equal(p.showIPaidButton, true);
  console.log('✅ [W3-P5] partial mid-cycle (status partial, cycleDue false) keeps the remaining amount');
}

console.log('Testing [W3-P6] partial mid-cycle (status partial, cycleDue true) keeps the remaining amount...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'partial', amountDue: 100, dueTiming: 'on_completion', cycleDue: true,
    cycle: { current: 2, total: 4 }
  });
  assert.equal(p.nothingDueYet, false);
  assert.equal(p.showAmountDue, true);
  assert.equal(p.showIPaidButton, true);
  console.log('✅ [W3-P6] partial mid-cycle (status partial, cycleDue true) keeps the remaining amount');
}

console.log('Testing [W3-P7] per-lesson (cycle null) is unchanged — no bar, no neutral state...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'pending', amountDue: 200, dueTiming: 'on_completion', cycleDue: false, cycle: null
  });
  assert.equal(p.cyclePct, null, 'no cycle means no bar');
  assert.equal(p.lessonsRemaining, 0);
  assert.equal(p.nothingDueYet, false, 'each lesson is its own cycle — the neutral state never applies');
  assert.equal(p.showAmountDue, true, 'per-lesson amount stays shown as today');
  assert.equal(p.showIPaidButton, true);
  console.log('✅ [W3-P7] per-lesson (cycle null) is unchanged — no bar, no neutral state');
}

console.log('Testing [W3-P8] paid cycle — no amount, no button, bar still shows position...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'paid', amountDue: 0, dueTiming: 'on_completion', cycleDue: false,
    cycle: { current: 4, total: 4 }
  });
  assert.equal(p.nothingDueYet, false);
  assert.equal(p.showAmountDue, false);
  assert.equal(p.showIPaidButton, false);
  assert.equal(p.cyclePct, 100);
  assert.equal(p.lessonsRemaining, 0);
  console.log('✅ [W3-P8] paid cycle — no amount, no button, bar still shows position');
}

console.log('Testing [W3-P9] exempted cycle — no amount, no button, bar at 50%...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'exempted', amountDue: 0, dueTiming: 'upfront', cycleDue: false,
    cycle: { current: 2, total: 4 }
  });
  assert.equal(p.nothingDueYet, false);
  assert.equal(p.showAmountDue, false);
  assert.equal(p.showIPaidButton, false);
  assert.equal(p.cyclePct, 50);
  console.log('✅ [W3-P9] exempted cycle — no amount, no button, bar at 50%');
}

console.log('Testing [W3-P10] on-completion cycle complete (4/4) is due, never neutral...');
{
  const p = resolvePortalPaymentPresentation({
    status: 'pending', amountDue: 200, dueTiming: 'on_completion', cycleDue: false,
    cycle: { current: 4, total: 4 }
  });
  assert.equal(p.lessonsRemaining, 0);
  assert.equal(p.nothingDueYet, false, '0 lessons left means the fee is due');
  assert.equal(p.showAmountDue, true);
  assert.equal(p.showIPaidButton, true);
  console.log('✅ [W3-P10] on-completion cycle complete (4/4) is due, never neutral');
}

console.log('Testing [W3-P11] cycle percent is capped 0–100...');
{
  assert.equal(
    resolvePortalPaymentPresentation({ status: 'pending', amountDue: 200, cycle: { current: 5, total: 4 } }).cyclePct,
    100
  );
  assert.equal(
    resolvePortalPaymentPresentation({ status: 'pending', amountDue: 200, cycle: { current: 0, total: 4 } }).cyclePct,
    0
  );
  assert.equal(
    resolvePortalPaymentPresentation({ status: 'pending', amountDue: 200, cycle: { current: 1, total: 3 } }).cyclePct,
    (1 / 3) * 100
  );
  console.log('✅ [W3-P11] cycle percent is capped 0–100');
}

console.log('Testing [W3-P12] remaining-lessons plural forms (ar 1/2/3+, de, en)...');
{
  assert.equal(formatRemainingLessons(1, 'ar'), 'باقي حصة');
  assert.equal(formatRemainingLessons(2, 'ar'), 'باقي حصتين');
  assert.equal(formatRemainingLessons(3, 'ar'), 'باقي 3 حصص');
  assert.equal(formatRemainingLessons(5, 'ar'), 'باقي 5 حصص');
  assert.equal(formatRemainingLessons(1, 'de'), 'noch 1 Stunde');
  assert.equal(formatRemainingLessons(2, 'de'), 'noch 2 Stunden');
  assert.equal(formatRemainingLessons(5, 'de'), 'noch 5 Stunden');
  assert.equal(formatRemainingLessons(1, 'en'), '1 lesson left');
  assert.equal(formatRemainingLessons(2, 'en'), '2 lessons left');
  assert.equal(formatRemainingLessons(5, 'en'), '5 lessons left');
  console.log('✅ [W3-P12] remaining-lessons plural forms (ar 1/2/3+, de, en)');
}

console.log('Testing [W3-P13] neutral line composes exactly as specified in ar/de/en...');
{
  const ar = `الدفع مع اكتمال السايكل · ${formatRemainingLessons(2, 'ar')}`;
  assert.equal(ar, 'الدفع مع اكتمال السايكل · باقي حصتين');
  const de = `Zahlung bei Zyklusende · ${formatRemainingLessons(2, 'de')}`;
  assert.equal(de, 'Zahlung bei Zyklusende · noch 2 Stunden');
  const en = `Payment at cycle end · ${formatRemainingLessons(2, 'en')}`;
  assert.equal(en, 'Payment at cycle end · 2 lessons left');
  console.log('✅ [W3-P13] neutral line composes exactly as specified in ar/de/en');
}

// --- Structural pins on ParentPortalPage.tsx ------------------------------

console.log('Testing [W3-S1] page imports the presentation helper...');
{
  assert.ok(
    pageSrc.includes("from '../shared/parentPortalPaymentPresentation'"),
    'page must import the presentation helper'
  );
  assert.ok(pageSrc.includes('resolvePortalPaymentPresentation'), 'page must use resolvePortalPaymentPresentation');
  assert.ok(pageSrc.includes('formatRemainingLessons'), 'page must use formatRemainingLessons');
  console.log('✅ [W3-S1] page imports the presentation helper');
}

console.log('Testing [W3-S2] new i18n keys exist in ar/de/en with the exact strings...');
{
  for (const [key, ar, de, en] of [
    ['paymentDueOnCompletion', 'الدفع مع اكتمال السايكل', 'Zahlung bei Zyklusende', 'Payment at cycle end'],
    ['paymentDueAtCycleEnd', 'مع اكتمال السايكل', 'bei Zyklusende', 'at cycle end']
  ] as const) {
    assert.ok(pageSrc.includes(`${key}: '${ar}'`), `ar ${key} must be '${ar}'`);
    assert.ok(pageSrc.includes(`${key}: '${de}'`), `de ${key} must be '${de}'`);
    assert.ok(pageSrc.includes(`${key}: '${en}'`), `en ${key} must be '${en}'`);
  }
  console.log('✅ [W3-S2] new i18n keys exist in ar/de/en with the exact strings');
}

console.log('Testing [W3-S3] one status label drives header + card (they cannot disagree)...');
{
  assert.ok(
    pageSrc.includes('paymentPresentation.useNeutralLabel'),
    'label must switch on useNeutralLabel'
  );
  assert.ok(pageSrc.includes('? t.paymentDueAtCycleEnd'), 'neutral label must be t.paymentDueAtCycleEnd');
  // The header stats line renders {paymentLabel} — the same value the card
  // renders — so a neutral header always pairs with a neutral card.
  const childCard = pageSrc.slice(pageSrc.indexOf('const childCard'), pageSrc.indexOf('const levelCard'));
  assert.ok(childCard.includes('{paymentLabel}'), 'header stats must render the shared paymentLabel');
  assert.ok(childCard.includes('{paymentClass}'), 'header stats must render the shared paymentClass');
  assert.ok(childCard.includes('t.cycle'), 'header stats must still show the cycle position');
  console.log('✅ [W3-S3] one status label drives header + card (they cannot disagree)');
}

console.log('Testing [W3-S4] payment card renders the cycle bar in both branches...');
{
  const section = pageSrc.slice(pageSrc.indexOf('const paymentSection'), pageSrc.indexOf('const feedbackSection'));
  const bars = section.match(/pp-scorebar/g) || [];
  assert.equal(bars.length, 2, 'exactly two cycle bars: neutral branch + due branch');
  assert.ok(section.includes('width: `${paymentPresentation.cyclePct}%`'), 'bar width must come from cyclePct');
  assert.ok(section.includes('{t.cycle} {paymentCycle.current} {t.cycleOf} {paymentCycle.total}'), 'cycle line must read "X من Y"');
  console.log('✅ [W3-S4] payment card renders the cycle bar in both branches');
}

console.log('Testing [W3-S5] neutral branch has no amount, no button, no "pending"...');
{
  const section = pageSrc.slice(pageSrc.indexOf('const paymentSection'), pageSrc.indexOf('const feedbackSection'));
  const neutralStart = section.indexOf('paymentPresentation.nothingDueYet && paymentCycle');
  assert.ok(neutralStart >= 0, 'neutral branch must exist');
  const neutralBranch = section.slice(neutralStart, section.indexOf(') : (', neutralStart));
  for (const forbidden of ['t.amountDue', 't.iPaid', 'paymentAmountDue', 'PAYMENT_LABELS', 'paymentLabel']) {
    assert.equal(neutralBranch.includes(forbidden), false, `neutral branch must not contain ${forbidden}`);
  }
  assert.ok(neutralBranch.includes('t.paymentDueOnCompletion'), 'neutral branch must show the neutral line');
  assert.ok(neutralBranch.includes('formatRemainingLessons'), 'neutral branch must show the remaining lessons');
  // Amount + button are gated on the presentation, not on the raw amount.
  assert.ok(section.includes('{paymentPresentation.showAmountDue ? ('), 'amount line must be gated on showAmountDue');
  assert.ok(section.includes('{paymentPresentation.showIPaidButton ? ('), '"I paid" must be gated on showIPaidButton');
  assert.equal(
    section.includes('{paymentAmountDue > 0 ? ('),
    false,
    'no raw amountDue gating may remain in the payment section'
  );
  console.log('✅ [W3-S5] neutral branch has no amount, no button, no "pending"');
}

console.log('Testing [W3-S6] "I paid" flow itself is untouched (one confirmPayment call)...');
{
  const section = pageSrc.slice(pageSrc.indexOf('const paymentSection'), pageSrc.indexOf('const feedbackSection'));
  const calls = section.match(/void confirmPayment\(\)/g) || [];
  assert.equal(calls.length, 1, 'exactly one confirmPayment call — the flow did not change, only its visibility');
  assert.ok(section.includes('{t.iPaid}'), 'button label is still t.iPaid');
  console.log('✅ [W3-S6] "I paid" flow itself is untouched (one confirmPayment call)');
}

console.log('Testing [W3-S7] fee-not-set state still wins over the neutral line...');
{
  const section = pageSrc.slice(pageSrc.indexOf('const paymentSection'), pageSrc.indexOf('const feedbackSection'));
  assert.ok(section.includes('{paymentNoPrice ? ('), 'fee-not-set sub-line must still render');
  assert.ok(section.includes('t.paymentNoPriceSub'), 'fee-not-set explanation must still render');
  console.log('✅ [W3-S7] fee-not-set state still wins over the neutral line');
}

console.log('\n🎉 ALL PORTAL CYCLE PAYMENT PRESENTATION TESTS PASSED!');
