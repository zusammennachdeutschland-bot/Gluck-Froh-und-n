import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { derivePaymentRecordStatus } from '../context/AppContext';
import { resolveShortcutKey } from '../hooks/useDesktopShortcuts';
import { countDistinctPlayableItems, isGameStartDisabled } from '../shared/components/LernstudioGameSetupScreen';
import { planHodTeacherDeletion } from '../utils/schoolUtils';

/**
 * Act-as-Abdo sandbox gaps (team 12/12, 2026-12-22): discount/exemption
 * + full cycle completion, keyboard shortcuts, student-in-two-groups
 * creation, second-group money partial, games >=4 items, homework
 * cloud signed-out, HOD teacher cleanup traces, finance badge.
 */
const read = (p: string) => readFileSync(p, 'utf8');

const grp = (id: string, price = 150): any => ({
  id, name: id, grade: 'Grade 5', type: 'online', sessionCount: 4,
  paymentCycle: 'package', pricePerSession: price,
});
const stu = (over: any = {}): any => ({
  id: 's1', name: 'Judy Mahmoud', groupId: 'g1', status: 'active',
  joinedDate: '2026-09-01', ...over,
});
const les = (gid: string, n: number, over: any = {}): any => ({
  id: `${gid}-l${n}`, groupId: gid, groupName: gid,
  date: `2026-11-${String(n * 3).padStart(2, '0')}`, time: '17:00',
  type: 'online', status: 'completed', sessionNumber: n,
  totalSessionsInPackage: 4,
  report: { studentAttendance: { s1: 'present' } },
  studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
  ...over,
});
const four = (gid: string) => [1, 2, 3, 4].map((n) => les(gid, n));
const rec = (over: any = {}): any => ({
  id: 'p1', studentId: 's1', studentName: 'Judy Mahmoud', groupId: 'g1',
  groupName: 'g1', bundleSize: 4, amountDue: 600, amountPaid: 0,
  status: 'pending', lessonIds: four('g1').map((l) => l.id),
  lessonDates: [], dueDate: '2026-11-12', ...over,
});

// --- 1. Full cycle completion + discount/exemption
{
  const due = calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'), []);
  assert.equal(due.length, 1, '4/4 completed = one due cycle');
  assert.equal(due[0].amountDue, 600);
  assert.equal(due[0].status, 'due');
  assert.deepEqual(
    calculateDuePaymentCycles([stu()], [grp('g1')], four('g1').slice(0, 3), []),
    [], '3/4 on-completion timing = nothing due yet');
  // Full discount settles; partial discount nets off.
  assert.deepEqual(calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'),
    [rec({ discountAmount: 600 })]), [], 'discount 600/600 settles');
  assert.deepEqual(calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'),
    [rec({ discountAmount: 600, status: 'exempted', paymentType: 'exemption' })]),
    [], 'exemption record settles');
  const net = calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'),
    [rec({ discountAmount: 200 })]);
  assert.equal(net[0].amountDue, 400, 'discount 200 leaves 400 due');
  assert.deepEqual(calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'),
    [rec({ discountAmount: 200, amountPaid: 400, status: 'partial' })]),
    [], 'cash 400 + discount 200 settles 600');
  const part = calculateDuePaymentCycles([stu()], [grp('g1')], four('g1'),
    [rec({ discountAmount: 200, amountPaid: 200, status: 'partial' })]);
  assert.equal(part[0].amountDue, 200);
  assert.equal(derivePaymentRecordStatus(400, 600, 200), 'paid');
  assert.equal(derivePaymentRecordStatus(200, 600, 200), 'partial');
  assert.equal(derivePaymentRecordStatus(0, 600, 600), 'paid',
    'full discount = settled (paid status by design)');
  // Exempted lessons never bill.
  assert.deepEqual(calculateDuePaymentCycles([stu()], [grp('g1')],
    four('g1').map((l) => ({ ...l, paymentStatus: 'exempted',
      studentPayments: { s1: { paymentStatus: 'exempted', amountPaid: 0 } } })), []),
    [], 'exempted lessons = no due');
  // Manual partial/discount entry now exists + context threads discount.
  const fin = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.match(fin, /partialModalCycle/, 'partial/discount modal exists');
  assert.match(fin, /discountAmount: discount/, 'modal sends discount');
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /const newDiscount = Math\.max\(0, round2\(Number\(data\.discountAmount\)/,
    'markCyclePaymentPaid threads new discount');
  assert.match(ctx, /discountAmount: newDiscount > 0 \? newDiscount : undefined/,
    'new record stores discount');
}

// --- 2. Keyboard shortcuts on Arabic layout / Alt chars
assert.equal(resolveShortcutKey({ key: 'l', code: 'KeyL' }), 'l');
assert.equal(resolveShortcutKey({ key: 'ل', code: 'KeyL' }), 'l', 'Arabic Alt+L');
assert.equal(resolveShortcutKey({ key: 'ن', code: 'KeyK' }), 'k', 'Arabic Ctrl+K');
assert.equal(resolveShortcutKey({ key: '¡', code: 'Digit1' }), '1', 'macOS Alt+1');
assert.equal(resolveShortcutKey({ key: '٤', code: 'Digit4' }), '4', 'Arabic digit');
assert.equal(resolveShortcutKey({ key: 'Escape', code: 'Escape' }), 'escape');
assert.match(read('src/hooks/useDesktopShortcuts.ts'),
  /const keyLower = resolveShortcutKey\(e\)/, 'hook uses physical-key fallback');

// --- 3+4. Two groups: creation extras + second-group money partial
{
  const modal = read('src/components/AddStudentModal.tsx');
  assert.match(modal, /extraGroupIds: cleanExtras/, 'creation saves extra groups');
  assert.match(modal, /toggleExtraGroupId\(prev, g\.id, groupId\)/,
    'creation multi-select toggles extras');
  assert.match(read('src/context/AppContext.tsx'),
    /extraGroupIds: isArchivedRecord\(studentData\) \? \[\] : normalizeExtraGroupIds\(/,
    'addStudent normalizes extras + live-group filter');

  const both = calculateDuePaymentCycles(
    [stu({ extraGroupIds: ['g2'] })], [grp('g1'), grp('g2', 100)],
    [...four('g1'), ...four('g2')], []);
  assert.equal(both.length, 2, 'both groups bill');
  assert.equal(both.find((c) => c.groupId === 'g2')?.amountDue, 400);
  const partial = calculateDuePaymentCycles(
    [stu({ extraGroupIds: ['g2'] })], [grp('g1'), grp('g2', 100)],
    [...four('g1'), ...four('g2')],
    [rec({ id: 'p2', groupId: 'g2', groupName: 'g2', amountDue: 400,
      amountPaid: 200, status: 'partial', lessonIds: four('g2').map((l) => l.id) })]);
  assert.equal(partial.find((c) => c.groupId === 'g2')?.amountDue, 200,
    'second-group partial leaves its own remainder');
  assert.equal(partial.find((c) => c.groupId === 'g1')?.amountDue, 600,
    'primary group untouched by second-group partial');
}

// --- 5. Games >= 4 distinct playable items
assert.equal(countDistinctPlayableItems([
  { german: 'Haus', arabic: 'بيت' }, { german: 'Haus', arabic: 'بيت' },
  { german: '  ', arabic: 'x' }, { german: 'Baum', arabic: 'شجرة' },
]), 2, 'duplicates/blanks do not inflate the pool');
assert.equal(countDistinctPlayableItems([
  { german: 'Haus', arabic: 'بيت' }, { german: 'Baum', arabic: 'شجرة' },
  { german: 'Hund', arabic: 'كلب' }, { german: 'Katze', arabic: 'قطة' },
]), 4);
assert.equal(isGameStartDisabled(3, 4), true);
assert.equal(isGameStartDisabled(4, 4), false, 'exactly 4 distinct starts');
assert.match(read('src/shared/components/LernstudioGameSetupScreen.tsx'),
  /countDistinctPlayableItems\(getSetPlayableItems\(set\)\)/,
  'setup pool counts distinct playable, not raw rows');

// --- 6. Homework cloud signed-out names the real blocker
{
  const hw = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.match(hw, /غير مسجل الدخول حالياً بحساب Google/,
    'signed-out banner exists');
  assert.match(hw, /تم الحفظ محلياً فقط لأنك غير مسجل الدخول/,
    'create-while-signed-out message names sign-in, not network');
  assert.match(hw, /createdCloudSynced \? \(/,
    'share link only offered when cloud-synced');
}

// --- 7. HOD teacher cleanup traces
{
  const plan = planHodTeacherDeletion({
    teachers: [{ id: 't1', name: 'Emad' }, { id: 't2', name: 'Hagar' }],
    teacherSchedules: { t1: { 0: [] }, t2: { 0: [] } },
    schedule: { 0: [{ teacherId: 't1' }, { teacherId: 't2' }, { teacherId: 'hod' }] },
    customTimedSessions: [
      { id: 'c1', teacherId: 't1' } as any,
      { id: 'c2', teacherId: 't2' } as any,
    ],
  }, 't1');
  assert.deepEqual(plan.teachers.map((t: any) => t.id), ['t2']);
  assert.deepEqual(Object.keys(plan.teacherSchedules), ['t2']);
  assert.deepEqual(plan.schedule[0].map((r: any) => r.teacherId), ['t2', 'hod'],
    'shared schedule mirror cleaned (was the trace left behind)');
  assert.deepEqual(plan.customTimedSessions.map((c: any) => c.id), ['c2']);
  assert.match(read('src/components/HodHubView.tsx'),
    /planHodTeacherDeletion\(/, 'HOD delete uses the cascade planner');
}

// --- 8. Finance badge visible from overflow
{
  const nav = read('src/components/BottomNav.tsx');
  assert.match(nav, /hiddenBadgeTotal/, 'overflow badge total computed');
  assert.match(nav, /tabIndex === dockTabs\.length - 1 && hiddenBadgeTotal > 0/,
    'last dock button carries hidden badge');
}

console.log('sandboxGapsTeam12_20261222: ok');
