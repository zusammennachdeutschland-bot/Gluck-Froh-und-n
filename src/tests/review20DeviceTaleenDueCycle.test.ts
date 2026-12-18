import assert from 'node:assert/strict';
import { calculateDuePaymentCycles, getStudentCyclePricing } from '../utils/paymentUtils';
// Taleen 8-lesson cycle: due only on completion (on_completion default)
const group:any={id:'g1',name:'Taleen Private',sessionCount:8,paymentCycle:'monthly',monthlyPackagePrice:1600,pricePerSession:200};
const student:any={id:'s1',name:'Taleen Ahmed',groupId:'g1',bundleSize:8};
const lessons=[1,2,3].map(i=>({id:'l'+i,date:`2026-12-0${i}`,time:'20:00',groupId:'g1',status:'completed',sessionNumber:i,totalSessionsInPackage:8,studentPayments:{s1:{paymentStatus:'pending'}}}));
const rec:any={id:'p1',studentId:'s1',groupId:'g1',status:'due',amountDue:200,amountPaid:0,bundleSize:1,lessonIds:['l3'],lessonDates:['2026-12-03 (Session 3/8)']};
assert.equal(getStudentCyclePricing(student,group).cycleLength,8);
assert.equal(calculateDuePaymentCycles([student],[group],lessons as any,[rec]).length,0,'mid 8-cycle not due');
const full=[1,2,3,4,5,6,7,8].map(i=>({id:'l'+i,date:`2026-11-${String(i).padStart(2,'0')}`,time:'20:00',groupId:'g1',status:'completed',sessionNumber:i,totalSessionsInPackage:8,studentPayments:{s1:{paymentStatus:'pending'}}}));
assert.ok(calculateDuePaymentCycles([student],[group],full as any,[]).length>=1,'complete 8-cycle due');
console.log('Taleen due cycle ok');
