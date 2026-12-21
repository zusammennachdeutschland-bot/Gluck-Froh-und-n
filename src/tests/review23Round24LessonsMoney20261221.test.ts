/** Review23 round24 LESSONS/MONEY.
 * Leads: StudentsView inline gender/type/completed stats and
 * FinanceDashboard this-month date variants. Fresh: homework
 * follow-up all-female wording, financeService deleted spellings.
 * Variant stored tokens must equal canonical; boolean/missing
 * money/grades are never invented; deleted/archived = absent,
 * deleted:'false' is live.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round24LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  resolveExplicitStudentGender, getStudentGender, isLikelyFemaleStudent, getStudentRoleLabel, getArabicAttendanceString,
} from '../utils/genderUtils';
import { computeStudentListStats, isOnlineModeToken, normalizeGradeToken, buildStudentLessonOnlineMap } from '../components/StudentsView';
import { computeFinanceAccountStats } from '../components/finance/FinanceAccounts';
import { financeTxMonthKey, selectFinanceMonthTransactions } from '../components/finance/FinanceDashboard';
import {
  isDeletedFinanceRecord, getSignedTransactionAmount, isFinanceRecurringActive,
  dedupeInvestmentPeriodTransactions, ensureLiveDefaultFinanceAccount,
  isKnownAccountTransaction, accountCurrencyOf,
} from '../services/financeService';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1. Gender tokens: ' Female '/'Girl'/أنثى counted as a boy in the
// StudentsView summary (truthy, so no name inference either), and a
// blank/unknown gender counted as assigned-male, never unassigned.
eq(resolveExplicitStudentGender(' Female '), 'female', 'gender: padded female');
eq(resolveExplicitStudentGender('GIRL'), 'female', 'gender: girl synonym');
eq(resolveExplicitStudentGender('أنثى'), 'female', 'gender: Arabic female');
eq(resolveExplicitStudentGender(' Male '), 'male', 'gender: padded male');
eq(resolveExplicitStudentGender('boy'), 'male', 'gender: boy synonym');
eq(resolveExplicitStudentGender('ذكر'), 'male', 'gender: Arabic male');
eq(resolveExplicitStudentGender('   '), null, 'gender: blank is unassigned');
eq(resolveExplicitStudentGender('unknown'), null, 'gender: unknown is unassigned');
eq(resolveExplicitStudentGender(true), null, 'gender: boolean is unassigned');
eq(getStudentGender({ gender: ' Female ', name: 'Ahmed' } as any), 'female',
  'gender: explicit variant beats name inference');
eq(getStudentGender({ gender: 'unknown', name: 'مريم' } as any), 'female',
  'gender: unknown falls back to name, not male');
eq(isLikelyFemaleStudent('Ahmed', ' Female ' as any), true, 'gender: explicit arg variant');
eq(isLikelyFemaleStudent('مريم', ' Male ' as any), false, 'gender: explicit male variant');
eq(getStudentRoleLabel({ gender: ' Girl ', name: 'Ahmed' } as any), 'الطالبة',
  'gender: role label reads variant');
const studentsSrc = src('../components/StudentsView.tsx');
ok(!studentsSrc.includes("s.gender ===") && !studentsSrc.includes('student.gender ==='),
  'lists: StudentsView summary/badge use shared gender reading');
ok(studentsSrc.includes('resolveExplicitStudentGender') && studentsSrc.includes('getStudentGender'),
  'lists: StudentsView wired to gender helpers');
const hwSrc = src('../components/HomeworkFollowUpModal.tsx');
ok(!hwSrc.includes("s.gender === 'female'") && hwSrc.includes('getStudentGender'),
  'dispatch: homework all-female wording reads gender variants');

// 2. Online/offline type + grade tokens in StudentsView summary,
// mode/grade filters and group icon: ' Online ' read offline and
// never matched the online filter; padded/numeric grade split
// buckets (numeric grade crashed .trim()).
eq(isOnlineModeToken(' Online '), true, 'type: padded online');
eq(isOnlineModeToken('ONLINE'), true, 'type: upper online');
eq(isOnlineModeToken(' offline '), false, 'type: offline');
eq(isOnlineModeToken(undefined), false, 'type: missing is offline');
eq(normalizeGradeToken(' Grade 5 '), 'Grade 5', 'grade: padded trims');
eq(normalizeGradeToken(5 as any), '5', 'grade: numeric grade does not crash');
eq(normalizeGradeToken('   '), '', 'grade: blank is no grade');
eq(normalizeGradeToken(null), '', 'grade: null is no grade');
ok(!studentsSrc.includes("type === 'online'") && !studentsSrc.includes("type === 'offline'"),
  'lists: StudentsView type compares normalised');
ok(!studentsSrc.includes('s.grade === selectedGrade') && !studentsSrc.includes('g.grade === selectedGrade'),
  'lists: grade filter compares normalised grade');

// 3. Completed-lesson sort stats: ' Completed ' lessons dropped,
// deleted:'false' dropped, isDeleted counted; ' Present '/' Yes '
// counted in totals but never as present/done; homework 'none'
// (no homework set) depressed the rate; string grades concatenated
// to NaN and boolean grade counted as 1.
const stats = computeStudentListStats(
  [{ id: 's1', groupId: 'g1' }, { id: 's2' }] as any,
  [
    { id: 'l1', groupId: 'g1', status: ' Completed ', deleted: 'false', report: {
      studentAttendance: { s1: ' Present ' }, studentHomeworkDone: { s1: ' Yes ' },
      studentDictationGrade: { s1: '8' }, studentExamGrade: { s1: '٩' } } },
    { id: 'l2', groupId: 'g1', status: 'completed', isDeleted: true, report: {
      studentAttendance: { s1: 'absent' }, studentHomeworkDone: { s1: 'no' },
      studentDictationGrade: { s1: 0 }, studentExamGrade: { s1: 0 } } },
    { id: 'l3', groupId: 'g1', status: 'completed', report: {
      studentAttendance: { s1: ' Late ' }, studentHomeworkDone: { s1: 'none' },
      studentDictationGrade: { s1: true }, studentExamGrade: { s1: -1 } } },
    { id: 'l4', studentId: 's2', status: 'completed', deletedAt: '2026-12-01', report: {
      attendanceStatus: 'present', homeworkStatus: 'completed' } },
    { id: 'l5', studentId: 's2', status: ' Completed ', report: {
      attendanceStatus: ' Absent ', homeworkStatus: ' Completed ' } },
  ] as any,
);
eq(stats.get('s1')?.attendanceRate, 100, 'stats: present+late variants, deleted lesson absent');
eq(stats.get('s1')?.homeworkRate, 100, "stats: yes variant counts, 'none' skipped");
eq(stats.get('s1')?.avgDictation, 8, 'stats: string grade reads, boolean grade ignored');
eq(stats.get('s1')?.avgExam, 9, 'stats: Arabic-digit grade reads, -1 sentinel ignored');
eq(stats.get('s2')?.attendanceRate, 0, 'stats: 1:1 absent variant, deletedAt lesson absent');
eq(stats.get('s2')?.homeworkRate, 100, 'stats: 1:1 homeworkStatus variant');

// 4. FinanceDashboard month bucket: the YYYY-MM prefix shortcut
// counted invalid dates ('2026-12-99', '2026-123') and zoned
// timestamps on their UTC month, while variant dates
// (01/12/2026, Arabic digits, padded) fell to a second rule;
// non-string dates crashed .startsWith.
eq(financeTxMonthKey({ date: '2026-12-01' } as any), '2026-12', 'month: ISO');
eq(financeTxMonthKey({ date: ' 2026-12-1 ' } as any), '2026-12', 'month: padded/unpadded');
eq(financeTxMonthKey({ date: '01/12/2026' } as any), '2026-12', 'month: DD/MM/YYYY');
eq(financeTxMonthKey({ date: '٢٠٢٦-١٢-٠١' } as any), '2026-12', 'month: Arabic digits');
eq(financeTxMonthKey({ date: '2026-12-31T23:30:00Z' } as any), '2027-01',
  'month: zoned instant buckets on Cairo month, not UTC prefix');
eq(financeTxMonthKey({ date: '2026-11-30T22:30:00Z' } as any), '2026-12',
  'month: zoned instant into December Cairo');
eq(financeTxMonthKey({ date: '2026-12-99' } as any), '', 'month: invalid day never counts');
eq(financeTxMonthKey({ date: '2026-123' } as any), '', 'month: prefix lookalike never counts');
eq(financeTxMonthKey({ date: 1765000000000 } as any), '', 'month: numeric date no crash, no invention');
eq(financeTxMonthKey({} as any), '', 'month: missing date');
const accounts = [{ id: 'a1', currency: 'EGP' }, { id: 'a2', currency: 'USD' }] as any;
const monthTxs = selectFinanceMonthTransactions([
  { id: 't1', type: 'income', amount: 100, accountId: 'a1', date: '01/12/2026', deleted: 'false' },
  { id: ' t1 ', type: 'income', amount: 100, accountId: 'a1', date: '2026-12-02' },
  { id: 't2', type: 'income', amount: 500, accountId: 'a1', date: '2026-12-03', isDeleted: true },
  { id: 't3', type: 'expense', amount: 50, accountId: ' a1 ', date: '2026-12-31T23:30:00Z' },
  { id: 't4', type: 'expense', amount: 50, accountId: 'a1', date: '2026-12-99' },
  { id: 't5', type: 'income', amount: 700, accountId: 'a2', date: '2026-12-05' },
  { id: 't6', type: 'income', amount: 900, accountId: 'ghost', date: '2026-12-05' },
  { id: 't7', type: 'income', amount: 300, accountId: 'a1', date: '2026-12-06', status: ' Deleted ' },
] as any, accounts, 2026, 11);
deep(monthTxs.map((t: any) => t.id), ['t1'],
  'month select: variant date+deleted:false live, dup id once, tombstones/zoned/invalid/USD/orphan out');
const dashSrc = src('../components/finance/FinanceDashboard.tsx');
ok(!dashSrc.includes('startsWith(currentMonthPrefix)') && !dashSrc.includes('startsWith(prefix)'),
  'finance: dashboard month/chart share the month selector');
ok((dashSrc.match(/selectFinanceMonthTransactions/g) || []).length >= 3,
  'finance: this-month and last-6-months both use selector');

// 5. financeService deleted spellings: deleted:'false' zeroed a
// signed amount / suspended a bill, isDeleted/deletedAt/status
// 'deleted' still moved money.
eq(isDeletedFinanceRecord({ deleted: 'false' }), false, 'finance deleted: false-string live');
eq(isDeletedFinanceRecord({ isDeleted: true }), true, 'finance deleted: isDeleted');
eq(isDeletedFinanceRecord({ deletedAt: '2026-12-01' }), true, 'finance deleted: deletedAt');
eq(isDeletedFinanceRecord({ status: ' Deleted ' }), true, 'finance deleted: status');
eq(isDeletedFinanceRecord({ deleted: 'yes' }), true, 'finance deleted: yes-string');
eq(getSignedTransactionAmount(
  { type: 'income', amount: 100, accountId: 'a1', deleted: 'false' } as any, 'a1'), 100,
  'signed: deleted:false income counts');
eq(getSignedTransactionAmount(
  { type: 'income', amount: 100, accountId: 'a1', isDeleted: true } as any, 'a1'), 0,
  'signed: isDeleted income is no money');
eq(isFinanceRecurringActive({ deleted: 'false' } as any), true, 'recurring: deleted:false active');
eq(isFinanceRecurringActive({ isDeleted: 1 } as any), false, 'recurring: isDeleted inactive');
deep(dedupeInvestmentPeriodTransactions([
  { id: 't1', deleted: 'false' }, { id: ' t1 ', deleted: 'false' }, { id: 't2', isDeleted: true },
] as any).map((t: any) => t.id), ['t1', 't2'],
  'dedupe: deleted:false rows dedupe by trimmed id, tombstone passes through');
eq(isKnownAccountTransaction({ accountId: ' a1 ' } as any, accounts), true,
  'known account: padded accountId is the same account');
eq(accountCurrencyOf(' a2 ', accounts), 'USD', 'currency: padded accountId resolves');
const ensured = ensureLiveDefaultFinanceAccount(
  [{ id: 'def', isDeleted: true, deletedAt: '2026-12-01', status: 'deleted', isActive: true }] as any,
  { id: 'def', name: 'Cash' } as any);
eq(isDeletedFinanceRecord(ensured[0]), false, 'default account: variant tombstone resurrected live');
eq((ensured[0] as any).isActive, true, 'default account: resurrected active');

eq(getArabicAttendanceString(' Present ', ' Female '), 'حاضرة ✅',
  'gender: attendance wording reads variant status/gender');
const onlineMap = buildStudentLessonOnlineMap([
  { studentId: 's1', type: 'offline', date: '2026-12-20', time: '17:00', status: 'completed' },
  { studentId: 's1', type: ' Online ', date: '2026-12-01', time: '17:00', status: 'completed' },
  { studentId: 's2', type: ' Online ', date: '2026-12-20', status: ' Cancelled ' },
  { studentId: 's2', type: 'offline', date: '2026-12-19', deleted: 'false' },
  { studentId: 's3', type: 'online', date: '2026-12-20', isDeleted: true },
] as any);
eq(onlineMap.get('s1'), false, 'online map: latest lesson wins, not array order');
eq(onlineMap.get('s2'), false, 'online map: cancelled variant ignored, deleted:false lives');
eq(onlineMap.has('s3'), false, 'online map: isDeleted lesson absent');
ok(studentsSrc.includes('activeGroups.forEach(g => map.set(g.id, g))'),
  'lists: archived/deleted group does not drive student mode/search');
const acctStats = computeFinanceAccountStats([
  { id: 't1', type: 'income', amount: 100, accountId: ' a1 ', deleted: 'false' },
  { id: ' t1 ', type: 'income', amount: 100, accountId: 'a1' },
  { id: 't2', type: 'expense', amount: 40, accountId: 'a1', isDeleted: true },
  { id: 't3', type: 'expense', amount: 30, accountId: 'a1', status: 'deleted' },
] as any, 'a1');
deep(acctStats, { income: 100, expense: 0, count: 1 },
  'account stats: padded account/id once, tombstone variants out');

console.log(`review23Round24LessonsMoney: ${n} assertions passed`);
