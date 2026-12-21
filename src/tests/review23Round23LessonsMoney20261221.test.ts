/** Review23 round23 LESSONS/MONEY.
 * Fresh: finance backup tombstones (lead), calendar ICS export merge,
 * student/group list partition + guards, Reports pay/collected,
 * finance monthly-goal input, dispatch queue membership.
 * Variant stored tokens must equal canonical; boolean/missing money
 * is 0, never paid; archived/deleted = doesn't exist.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round23LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateAndSanitizeBackupPayload } from '../utils/backupEngine';
import { buildTutoringLessonIcsEvent, mergeExportLessons } from '../components/ScheduleView';
import {
  findDuplicateNameInGroup, selectGroupArchiveRestoreBatch,
  isLiveActiveRecord, isArchivedRecord,
} from '../utils/studentGroupGuards';
import { resolveReportGroupPayTargets, reportCollectedAmount } from '../components/ReportsView';
import { resolveMonthlyGoalInput } from '../components/finance/FinanceDashboard';
import { resolveDispatchQueueStudentIds } from '../utils/whatsappQueueUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

// 1. Finance backup: isDeleted / deletedAt / status:'deleted' finance
// records resurrected on restore (field-only deletedFlag). Live
// deleted:'false' stays live.
const restored: any = validateAndSanitizeBackupPayload({
  version: 2,
  financeAccounts: [
    { id: 'a1', name: 'Live', deleted: 'false' },
    { id: 'a2', name: 'Gone', isDeleted: true },
    { id: 'a3', name: 'Gone2', deletedAt: '2026-12-01T00:00:00Z' },
  ],
  financeCategories: [{ id: 'c1', name: 'Gone', isDeleted: 'yes' }],
  financeTransactions: [
    { id: 't1', type: 'income', amount: 500, accountId: 'a1', isDeleted: 1 },
    { id: 't2', type: 'income', amount: 500, accountId: 'a1', deleted: 'false' },
  ],
  financeRecurring: [{ id: 'r1', name: 'Gone', amount: 100, accountId: 'a1', deletedAt: 1765000000000 }],
  financeInstallments: [
    { id: 'i1', name: 'Gone', status: 'deleted', accountId: 'a1' },
    { id: 'i2', name: 'Live', status: 'active', accountId: 'a1', deleted: 'false' },
  ],
}).sanitizedData;
const byId = (arr: any[], id: string) => arr.find((x) => x.id === id);
eq(byId(restored.financeAccounts, 'a1').deleted, false, 'backup finance: deleted:false string stays live');
eq(byId(restored.financeAccounts, 'a2').deleted, true, 'backup finance: account isDeleted tombstones');
eq(byId(restored.financeAccounts, 'a3').deleted, true, 'backup finance: account deletedAt tombstones');
eq(byId(restored.financeCategories, 'c1').deleted, true, 'backup finance: category isDeleted:yes tombstones');
eq(byId(restored.financeTransactions, 't1').deleted, true, 'backup finance: tx isDeleted:1 tombstones');
eq(byId(restored.financeTransactions, 't2').deleted, false, 'backup finance: tx deleted:false stays live');
eq(byId(restored.financeRecurring, 'r1').deleted, true, 'backup finance: recurring deletedAt tombstones');
eq(byId(restored.financeInstallments, 'i1').deleted, true, 'backup finance: installment status deleted tombstones, not active');
eq(byId(restored.financeInstallments, 'i2').deleted, false, 'backup finance: live installment stays live');

// 2. Calendar ICS: deleted-spelling variants must not export, and a
// tombstone explicit row suppresses its projected twin.
const ics = (l: any) => buildTutoringLessonIcsEvent({ lesson: l, groupName: 'G', grade: '5', location: '' });
const baseLesson = { id: 'l1', date: '2026-12-22', time: '17:00', status: 'scheduled', type: 'online' };
ok(ics({ ...baseLesson, deleted: 'false' }), 'ics: deleted:false string still exports');
eq(ics({ ...baseLesson, isDeleted: true }), null, 'ics: isDeleted never exports');
eq(ics({ ...baseLesson, deletedAt: '2026-12-01' }), null, 'ics: deletedAt never exports');
eq(ics({ ...baseLesson, status: ' Deleted ' }), null, 'ics: status deleted never exports');
deep(mergeExportLessons(
  [{ id: 'l1', isDeleted: true }, { id: 'l2', deleted: 'false' }] as any,
  [{ id: 'l1' }, { id: 'l3', deletedAt: 123 }] as any,
).map((l: any) => l.id), ['l2'], 'ics merge: tombstone suppresses projected twin, deleted:false lives');

// 3. Student/group lists + guards: archived/deleted spelling variants.
eq(isLiveActiveRecord({ status: ' Archived ' } as any), false, 'lists: status Archived not active');
eq(isLiveActiveRecord({ archived: 'true' } as any), false, 'lists: archived:true-string not active');
eq(isLiveActiveRecord({ isArchived: 1 } as any), false, 'lists: isArchived not active');
eq(isLiveActiveRecord({ deleted: 'false', status: 'active' } as any), true, 'lists: deleted:false string is live');
eq(isLiveActiveRecord({ isDeleted: true } as any), false, 'lists: isDeleted not active');
eq(isArchivedRecord({ archived: 'yes' } as any), true, 'lists: archived:yes is archived');
eq(isArchivedRecord({ status: 'archived', deleted: 'true' } as any), false, 'lists: deleted archived is gone, not archived-list');
eq(findDuplicateNameInGroup([
  { id: 's1', name: 'Judy Mahmoud', groupId: 'g1', archived: 'true' },
] as any, 'Judy Mahmoud', 'g1'), undefined, 'guard: archived-variant namesake does not block');
ok(findDuplicateNameInGroup([
  { id: 's1', name: 'Judy Mahmoud', groupId: 'g1', deleted: 'false' },
] as any, 'Judy Mahmoud', 'g1'), 'guard: deleted:false namesake still blocks');
deep(selectGroupArchiveRestoreBatch([
  { id: 's1', status: ' Archived ', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: '777' },
  { id: 's2', archived: 'true', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 777 },
  { id: 's3', status: 'archived', archivedGroupId: 'g1' },
] as any, { id: 'g1', archivedBatchAt: 777 } as any).map((s: any) => s.id),
  ['s1', 's2'], 'guard: restore batch reads archived variants + string batch stamp');
const studentsSrc = readFileSync(new URL('../components/StudentsView.tsx', import.meta.url), 'utf8');
ok(studentsSrc.includes('isLiveActiveRecord') && studentsSrc.includes('isArchivedRecord'),
  'lists: StudentsView partitions via the shared guard');

// 4. Reports: pay targets skip archived/deleted variants, never skip
// deleted:false; exempted-by-paymentType never billed; grouped money.
const lesson: any = {
  id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed',
  report: { studentAttendance: {} }, studentPayments: {
    s5: { paymentType: ' Exemption ', amountDue: 400 },
    s6: { status: 'partial', amountDue: '1,000', amountPaid: '250' },
  },
};
const targets = resolveReportGroupPayTargets(lesson, [
  { id: 's1', groupId: 'g1', archived: 'true' },
  { id: 's2', groupId: 'g1', status: ' Archived ' },
  { id: 's3', groupId: 'g1', isDeleted: true },
  { id: 's4', groupId: 'g1', deleted: 'false' },
  { id: 's5', groupId: 'g1' },
  { id: 's6', groupId: 'g1' },
] as any, 400, { id: 'g1', pricePerSession: 400 } as any, '2026-12-21');
deep(targets.map((t) => t.studentId), ['s4', 's6'], 'reports: only live non-exempt billed');
eq(targets.find((t) => t.studentId === 's6')?.remaining, 750, 'reports: grouped-string due minus partial');
eq(reportCollectedAmount({ status: 'paid', amountPaid: '1,000', deleted: 'false' } as any), 1000,
  'reports collected: grouped string counts, deleted:false lives');
eq(reportCollectedAmount({ status: 'paid', amountPaid: 1000, isDeleted: true } as any), 0,
  'reports collected: isDeleted counts nothing');
eq(reportCollectedAmount({ status: 'paid', amountPaid: true } as any), 0,
  'reports collected: boolean money is 0');

// 5. Monthly goal input: grouped / Arabic digits are the typed goal,
// never 30 EGP or silently kept; empty/0 clears; junk keeps (null).
eq(resolveMonthlyGoalInput('30,000'), 30000, 'goal: grouped input is 30000, not 30');
eq(resolveMonthlyGoalInput('٣٠٠٠٠'), 30000, 'goal: Arabic digits read');
eq(resolveMonthlyGoalInput(' 1500.5 '), 1500.5, 'goal: decimal reads');
eq(resolveMonthlyGoalInput(''), 0, 'goal: empty clears');
eq(resolveMonthlyGoalInput('0'), 0, 'goal: zero clears');
eq(resolveMonthlyGoalInput('-500'), null, 'goal: negative rejected, old kept');
eq(resolveMonthlyGoalInput('abc'), null, 'goal: junk rejected, old kept');
eq(resolveMonthlyGoalInput('1e999'), null, 'goal: Infinity rejected');

// 6. Dispatch membership: whitespace/duplicate snapshot ids must not
// inflate a partial snapshot into trusted-full and hide a member.
deep(resolveDispatchQueueStudentIds(['s1', ' s1 ', 's2'], ['s1', 's2', 's3']),
  ['s1', 's2', 's3'], 'dispatch: duplicate snapshot id hides nobody');
deep(resolveDispatchQueueStudentIds([' Single ', ' s1 '], ['s1', 's2']),
  ['s1', 's2'], 'dispatch: single-variant + padded id normalised');
deep(resolveDispatchQueueStudentIds(['s1', 's2', 's9'], [' s1 ', 's2']),
  ['s1', 's2', 's9'], 'dispatch: full snapshot trusted, leaver stays');

console.log(`review23Round23LessonsMoney: ${n} assertions passed`);
