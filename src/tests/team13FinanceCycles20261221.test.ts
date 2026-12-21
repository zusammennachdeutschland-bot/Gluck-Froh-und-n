import assert from 'node:assert/strict';
import {
  calculateDuePaymentCycles,
  calculateMonthlyIncomeForecast,
  getStudentCyclePricing,
  getRealPricePerSession,
  isGroupMissingPricing,
  hasExplicitStudentPrice,
} from '../utils/paymentUtils';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { resolvePortalPaymentPresentation } from '../shared/parentPortalPaymentPresentation';

// Team13 2026-12-21 — finance cycles / package due / payment timing.
// Corrupt recorded money/pricing must never invent a price, inflate a
// due above its recorded gross, or hide a real cycle; an invalid
// payment timing must read the same in Finance and the portal.

const grp: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const stu: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, n: number): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed',
  sessionNumber: n, totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending' } },
});
const full = [1, 2, 3, 4].map(i => lesson('l' + i, `2026-11-0${i}`, i));
let checks = 0;
const eq = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); checks++; };

// 1. Negative paid/discount never inflates due above recorded gross.
{
  const rec: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'due', amountDue: 600, amountPaid: -100, discountAmount: -50, bundleSize: 4, lessonIds: full.map(l => l.id) };
  const due = calculateDuePaymentCycles([stu], [grp], full, [rec]);
  eq(due.map(d => d.amountDue), [600], 'negative paid/discount must not inflate 600 to 750');
  eq(due.map(d => [d.amountPaid, d.discountAmount]), [[0, 0]], 'corrupt paid/discount read as 0');
}
// 2. Upfront mid-package negative paid likewise.
{
  const up = { ...stu, paymentDueTiming: 'upfront' };
  const lessons = [lesson('m1', '2026-12-01', 1), lesson('m2', '2026-12-08', 2)];
  const rec: any = { id: 'pm', studentId: 's1', groupId: 'g1', status: 'partial', amountDue: 600, amountPaid: -200, bundleSize: 4, lessonIds: ['m1', 'm2'] };
  eq(calculateDuePaymentCycles([up], [grp], lessons, [rec]).map(d => d.amountDue), [600], 'upfront negative paid must not inflate to 800');
}
// 3. Infinity amountDue / amountPaid, numeric-string amountDue.
{
  const mk = (patch: any): any => ({ id: 'p1', studentId: 's1', groupId: 'g1', status: 'due', amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: full.map(l => l.id), ...patch });
  eq(calculateDuePaymentCycles([stu], [grp], full, [mk({ amountDue: Infinity })]).map(d => d.amountDue), [600], 'Infinity gross heals from recorded group price, never infinite due');
  eq(calculateDuePaymentCycles([stu], [grp], full, [mk({ amountPaid: Infinity })]).map(d => d.amountDue), [600], 'Infinity paid must not hide the cycle');
  eq(calculateDuePaymentCycles([stu], [grp], full, [mk({ amountDue: '600' })]).map(d => d.amountDue), [600], 'numeric-string recorded gross keeps its value');
}
// 4. Corrupt pricing reads as no price (0), never negative/Infinity.
eq(getStudentCyclePricing(stu, { ...grp, monthlyPackagePrice: -600, pricePerSession: -150 }).amountDue, 0, 'negative package price = no price');
eq(getStudentCyclePricing({ id: 's1', name: 'S', paymentPlan: 'per_lesson', pricePerLesson: -200 } as any).amountDue, 0, 'negative per-lesson price = no price');
eq(getStudentCyclePricing({ id: 's1', name: 'S', pricePerLesson: Infinity } as any).amountDue, 0, 'Infinity price = no price');
eq(getStudentCyclePricing(stu, { ...grp, monthlyPackagePrice: Infinity }).amountDue, 600, 'Infinity package falls back to recorded per-session price');
eq(isGroupMissingPricing({ monthlyPackagePrice: Infinity, pricePerSession: 0 } as any), true, 'Infinity is missing pricing');
eq(hasExplicitStudentPrice({ paymentPlan: 'custom_bundle', customBundlePrice: Infinity } as any), false, 'Infinity custom price is not explicit');
eq(getRealPricePerSession(stu, { ...grp, monthlyPackagePrice: -600, pricePerSession: -150 }), null, 'no real price from negative prices');
// 5. Corrupt cycle lengths never negative/fractional.
eq(getStudentCyclePricing({ ...stu, paymentPlan: 'custom_bundle', customBundlePrice: 600, bundleSize: -4 }, grp).cycleLength, 4, 'negative bundle falls back to group cycle');
eq(getStudentCyclePricing({ ...stu, bundleSize: 2.5 }, grp).cycleLength, 2, 'fractional bundle floors');
eq(getStudentCyclePricing({ ...stu, bundleSize: undefined }, { ...grp, sessionCount: 2.5 }).cycleLength, 2, 'fractional sessionCount floors');
// 6. Invalid payment timing = default everywhere.
eq(resolvePaymentDueTiming({ paymentDueTiming: 'UPFRONT' } as any), 'on_completion', 'invalid timing resolves to default');
eq(resolvePaymentDueTiming({ paymentDueTiming: 'upfront' }), 'upfront', 'valid upfront kept');
{
  const pres = resolvePortalPaymentPresentation({
    status: 'pending', amountDue: 600, dueTiming: 'junk' as any,
    cycleDue: false, cycle: { current: 2, total: 4 },
  } as any);
  eq(pres.dueTiming, 'on_completion', 'portal invalid timing = on_completion');
  eq(pres.showAmountDue, false, 'portal must not show mid-cycle amount for invalid timing');
}
// 7. Corrupt startingSessionNumber does not split/prorate the cycle.
{
  const lessons = [lesson('a', '2026-11-01', 3), lesson('b', '2026-11-08', 4)];
  const due = calculateDuePaymentCycles([stu], [{ ...grp, startingSessionNumber: 5 }], lessons, []);
  eq(due.length, 1, 'start beyond cycle = one due, not two split dues');
  const dueFrac = calculateDuePaymentCycles([stu], [{ ...grp, startingSessionNumber: 2.5 }], lessons, []);
  eq(dueFrac.map(d => d.amountDue), [300], 'fractional start floors to a whole session (2 of 4), single prorated due');
}
// 8. Forecast ignores non-finite amounts.
eq(calculateMonthlyIncomeForecast([{ status: 'due', amountDue: Infinity, lessonDates: ['01/11/2026 (Session 4/4)'], studentId: 's1' } as any]), [], 'Infinity forecast amount dropped');
// 9. Valid paths unchanged: on_completion waits, upfront dues, complete dues.
eq(calculateDuePaymentCycles([stu], [grp], full.slice(0, 2), []).length, 0, 'on_completion mid-package not due');
eq(calculateDuePaymentCycles([{ ...stu, paymentDueTiming: 'upfront' }], [grp], full.slice(0, 2), []).map(d => d.amountDue), [600], 'upfront mid-package due in full');
eq(calculateDuePaymentCycles([stu], [grp], full, []).map(d => d.amountDue), [600], 'complete cycle due');

console.log(`team13FinanceCycles20261221 ok (${checks} checks)`);
