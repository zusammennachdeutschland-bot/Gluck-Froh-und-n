import assert from 'node:assert/strict';
import { calculateStudentDueBannerTotals, resolveInstallmentRemainingAmount } from '../services/financeService';
let n=0; const eq=(a:any,b:any,m:string)=>{assert.equal(a,b,m);n++;};
// B1-1 negative paid/discount (corrupt/sync) must not inflate banner debt above gross
eq(calculateStudentDueBannerTotals([], [{id:'p1',studentId:'s1',status:'pending',amountDue:600,amountPaid:-200,lessonIds:['l1']} as any]).totalAmountDueFromStudents,600,'negative paid inflates banner');
eq(calculateStudentDueBannerTotals([], [{id:'p2',studentId:'s1',status:'pending',amountDue:600,amountPaid:0,discountAmount:-100,lessonIds:['l1']} as any]).totalAmountDueFromStudents,600,'negative discount inflates banner');
eq(calculateStudentDueBannerTotals([], [{id:'p3',studentId:'s1',status:'pending',amountDue:600,amountPaid:Number.NaN,discountAmount:Number.POSITIVE_INFINITY,lessonIds:['l1']} as any]).totalAmountDueFromStudents,600,'non-finite banner');
// B1-2 stored installment remainder cannot exceed original-down (stale/sync)
eq(resolveInstallmentRemainingAmount({remainingAmount:9999,originalAmount:1200,downPayment:200,paidInstallments:0,installmentAmount:250} as any),1000,'stored remainder above plan total');
eq(resolveInstallmentRemainingAmount({remainingAmount:500,originalAmount:0,downPayment:0,paidInstallments:0,installmentAmount:250} as any),500,'unknown original keeps stored');
console.log(`moneyFinanceDiscoveryB1_20261221: ${n} checks passed`);
