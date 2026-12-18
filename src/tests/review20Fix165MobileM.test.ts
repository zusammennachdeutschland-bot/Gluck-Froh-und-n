import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const schedule = src('../components/ScheduleView.tsx');
const freeTime = src('../components/FreeTimeSlotsView.tsx');
const groupForm = src('../components/GroupForm.tsx');
const students = src('../components/StudentsView.tsx');
const groupProfile = src('../components/GroupProfileModal.tsx');
const phoneSync = src('../components/StudentPhoneSyncModal.tsx');
const recurring = src('../components/finance/FinanceRecurring.tsx');
const studentPayments = src('../components/finance/FinanceStudentPayments.tsx');
const balance = src('../components/finance/modals/BalanceAdjustmentModal.tsx');

// M02-1 reschedule sheet capped + scrollable
assert.match(schedule, /max-w-sm w-full max-h-\[92dvh\] overflow-y-auto overscroll-contain/);
// M02-2 conflict + empty-day actions 44px
assert.match(schedule, /min-h-11 px-3 py-1 text-\[11px\] font-bold bg-primary/);
assert.match(schedule, /min-h-11 px-3 inline-flex items-center text-xs font-bold text-primary hover:underline/);
// M02-3 free-time chips/toggle/duration/date 44px (5 sites)
assert.equal((freeTime.match(/min-h-11/g) || []).length >= 5, true, 'free-time min-h-11 sites');
// M03 P2 day label no overlap
assert.match(groupForm, /grid grid-cols-1 min-\[480px\]:grid-cols-2/);
assert.match(groupForm, /text-xs font-bold text-primary shrink-0 truncate/);
assert.match(groupForm, /min-h-\[44px\] flex-1 min-w-0 bg-transparent/);
assert.doesNotMatch(groupForm, /text-primary w-6/);
// M03 kebab menus capped
assert.equal((students.match(/max-h-\[60dvh\] overflow-y-auto overscroll-contain/g) || []).length, 2);
// M03 recordings chip is a 44px button
assert.match(students, /min-h-\[44px\] min-w-\[44px\] justify-center font-bold text-primary bg-primary-soft/);
// M03 badge shrink-0
assert.match(groupProfile, /w-8 h-8 shrink-0 rounded-xl bg-primary/);
// M03 icons centered + search clear padding
assert.match(groupProfile, /Search className="w-3\.5 h-3\.5 absolute left-3 top-1\/2 -translate-y-1\/2/);
assert.match(phoneSync, /Phone className="w-3\.5 h-3\.5 absolute left-2\.5 top-1\/2 -translate-y-1\/2/);
assert.match(phoneSync, /placeholder="ابحث باسم الطالب أو الرقم\.\.\."\s*\n\s*className="min-h-\[44px\] w-full pl-8 pr-11/);
// M04 P2 recurring overlay cannot spill
assert.match(recurring, /payingId === rec\.id \? 'min-h-\[204px\]'/);
assert.match(recurring, /absolute inset-0 bg-surface\/95[^"]*overflow-y-auto overscroll-contain/);
// M04 history header truncation
assert.match(studentPayments, /min-w-0 truncate max-w-\[120px\] text-\[10px\] font-bold px-2 py-0\.5 rounded-md bg-surface-hover/);
assert.match(studentPayments, /min-w-0 flex-1 text-sm font-black text-text-main truncate/);
// M04 balance sheet safe-area
assert.match(balance, /p-3\.5 sm:p-4 pb-safe-bottom/);
// Bottom-bar rule: zero sticky bottom-0 in scope files
for (const [name, s] of Object.entries({ schedule, freeTime, groupForm, students, groupProfile, phoneSync, recurring, studentPayments, balance })) {
  assert.doesNotMatch(s, /sticky[^"']*bottom-0|bottom-0[^"']*sticky/, `${name}: sticky bottom-0`);
}
console.log('review20Fix165MobileM: all assertions passed');
