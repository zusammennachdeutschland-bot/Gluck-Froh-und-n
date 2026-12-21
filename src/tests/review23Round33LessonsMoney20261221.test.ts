/** Review23 round33 LESSONS/MONEY.
 * Lead: studentsPortalDiscovery pin vs WhatsAppDispatchQueueModal
 * archived guard — behavior is STRONGER (variant flags/stamps/Arabic
 * status/padded id), pin updated there; live-ness asserted here.
 * Fresh: Arabic money/lesson status tokens (مدفوع/معفي/مكتملة/ملغاة)
 * in paymentUtils/lessonUtils/moneyUi, نعم flags + 'no' stamps in
 * the gone predicates, future updatedAt poison in dedupe, padded
 * ids in duplicate-name/restore-batch guards, raw .deleted reads
 * left in DataHealth/HomeworkFollowUp/StudentPhoneSync/Zoom manager
 * (deleted:'false' group made its rows purgeable orphans).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round33LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDispatchQueueStudentLive, sumDispatchDueReminderAmount } from '../components/WhatsAppDispatchQueueModal';
import { isGoneLessonRow, recordedStamp, pickAuthoritativeLesson, deduplicatePaymentsList } from '../utils/lessonUtils';
import { isQuickPayableRecord, isPaymentRecordDueBy, getReportUnpaidContributions, isAdvanceCreditPaymentRecord, hasExplicitStudentPrice } from '../utils/paymentUtils';
import { isLiveActiveRecord, findDuplicateNameInGroup, findMoveDuplicateConflict, selectGroupArchiveRestoreBatch } from '../utils/studentGroupGuards';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// --- 1. Lead: dispatch guard stronger than the old pin.
eq(isDispatchQueueStudentLive({ deleted: 'false', archived: 'no' }), true, 'dispatch: false/no flags live');
for (const gone of [{ deleted: 'نعم' }, { isDeleted: 'yes' }, { deletedAt: '2026-12-15' },
  { archivedAt: 1766000000000 }, { status: 'مؤرشف' }, { status: 'محذوف' }, { isArchived: 'on' }]) {
  eq(isDispatchQueueStudentLive(gone), false, `dispatch: ${JSON.stringify(gone)} gone`);
}
eq(sumDispatchDueReminderAmount([{ amountDue: '٤٠٠' }, { amountDue: true }, { amountDue: '1٬600' }]),
  2000, 'dispatch due sum: Arabic/grouped real, boolean 0 never invented');

// --- 2. Gone predicates: نعم flag gone, 'no'/'لا' stamp live.
for (const gone of [{ deleted: 'نعم' }, { archived: 'نعم' }, { isDeleted: 'نعم' }]) {
  eq(isGoneLessonRow(gone), true, `lesson gone: ${JSON.stringify(gone)}`);
}
for (const live of [{ deletedAt: 'no' }, { archivedAt: 'لا' }, { deletedAt: 'false' }]) {
  eq(isGoneLessonRow(live), false, `lesson live: ${JSON.stringify(live)} stamp is no stamp`);
  eq(isLiveActiveRecord(live), true, `guard live: ${JSON.stringify(live)}`);
}

// --- 3. Future stamp poison: year-2999 updatedAt must not win
// dedupe forever nor propagate; the real newer correction wins.
const now = Date.now();
eq(recordedStamp('2999-01-01T00:00:00Z') <= now + 86400000, true, 'recordedStamp: future clamped');
eq(recordedStamp(now - 60000), now - 60000, 'recordedStamp: past untouched');
const staleFuture = { id: 'l1', status: 'completed', amountPaid: 400, amountDue: 400, updatedAt: '2999-01-01T00:00:00Z' } as any;
const correction = { id: 'l1', status: 'completed', amountPaid: 150, amountDue: 400, updatedAt: now - 1000 } as any;
// Both completed+paid-score; future copy listed first (tie would keep it).
const { survivor } = pickAuthoritativeLesson(correction, staleFuture);
eq(survivor.amountPaid, 150, 'dedupe: future-stamp stale amount does not revert correction');
eq(survivor.updatedAt <= now + 86400000, true, 'dedupe: survivor stamp not poisoned future');

// --- 4. Arabic money status: مدفوع never payable/due again,
// معفي exempt, advance-payment variants, custom-bundle variant.
const pay = (over: any = {}) => ({ id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, ...over });
eq(isQuickPayableRecord(pay({ status: 'مدفوع', amountPaid: 400 })), false, 'quick-pay: مدفوع settled');
eq(isQuickPayableRecord(pay({ status: 'معفي' })), false, 'quick-pay: معفي exempt');
eq(isQuickPayableRecord(pay({ paymentType: 'advance payment' })), false, 'quick-pay: advance-payment variant');
eq(isQuickPayableRecord(pay({ amountDue: '٤٠٠' })), true, 'quick-pay: Arabic due payable');
eq(isQuickPayableRecord(pay({ amountDue: true })), false, 'quick-pay: boolean due 0 never payable');
eq(isPaymentRecordDueBy(pay({ status: 'مدفوع' }), '2026-12-21'), false, 'due-by: مدفوع not due');
eq(isPaymentRecordDueBy(pay({ status: 'لم يحن بعد', dueDate: '2026-12-01' }), '2026-12-21'), false, 'due-by: not-yet Arabic not due');
deep(getReportUnpaidContributions([
  pay({ id: 'paid1', status: 'مدفوع', amountPaid: 400, lessonIds: ['l1'] }),
  pay({ id: 'pend1', lessonIds: ['l1'] }),
] as any, [{ id: 's1', status: 'active' }] as any, '2026-12-21').map((c) => c.record.id),
  [], 'reports unpaid: مدفوع record covers its pending twin');
eq(isAdvanceCreditPaymentRecord(pay({ status: 'مدفوع', paymentType: 'مقدم', amountPaid: 400 })), true,
  'advance: Arabic type+status is advance credit');
eq(hasExplicitStudentPrice({ paymentPlan: 'custom bundle', customBundlePrice: '١٦٠٠' } as any), true,
  'explicit price: custom-bundle variant + Arabic price');

// --- 5. Payment dedupe: مدفوع twin covers pending, never double-bill.
const deduped = deduplicatePaymentsList([
  pay({ id: 'a', status: 'مدفوع', amountPaid: 400, lessonIds: ['l1'] }),
  pay({ id: 'b', lessonIds: ['l1'] }),
]);
deep(deduped.deduplicated.map((p: any) => p.id), ['a'], 'payment dedupe: مدفوع covers pending twin');

// --- 6. Arabic lesson status in dedupe merge: مكتملة/مدفوع survive.
const merged = pickAuthoritativeLesson(
  { id: 'l2', status: 'scheduled', updatedAt: now - 1000 } as any,
  { id: 'l2', status: 'مكتملة', paymentStatus: 'مدفوع', amountPaid: '٤٠٠', updatedAt: now - 2000 } as any,
).survivor;
eq(merged.status, 'completed', 'dedupe: مكتملة lesson is completed');
eq(merged.paymentStatus, 'paid', 'dedupe: مدفوع stamp preserved as paid');

// --- 7. Unpaid singles: مدفوع record covers, ملغاة owes nothing.
const single = (over: any = {}) => ({ id: 'l9', studentId: 's1', date: '2026-12-14', status: 'completed',
  paymentStatus: 'pending', amountDue: 400, amountPaid: 0, ...over });
deep(selectUnpaidSingleLessons({ lessons: [single()], payments: [pay({ status: 'مدفوع', amountPaid: 400, lessonIds: ['l9'] })],
  groups: [], students: [{ id: 's1' }] as any, todayStr: '2026-12-21' }).map((l: any) => l.id),
  [], 'unpaid singles: مدفوع record covers the lesson');
deep(selectUnpaidSingleLessons({ lessons: [single({ status: 'ملغاة' })], payments: [],
  groups: [], students: [{ id: 's1' }] as any, todayStr: '2026-12-21' }).map((l: any) => l.id),
  [], 'unpaid singles: ملغاة cancelled owes nothing, frees number');
deep(selectUnpaidSingleLessons({ lessons: [single({ amountDue: true })], payments: [],
  groups: [], students: [{ id: 's1' }] as any, todayStr: '2026-12-21' }).map((l: any) => l.id),
  [], 'unpaid singles: boolean due is 0, never a notice');

// --- 8. Padded ids in duplicate-name / move / restore-batch guards.
const roster = [
  { id: ' s1 ', name: 'Judy Mahmoud', groupId: ' g1 ', status: 'active' },
  { id: 's2', name: 'Judy Mahmoud', groupId: 'g2', status: 'active' },
] as any;
eq(findDuplicateNameInGroup(roster, 'Judy Mahmoud', 'g1')?.id, ' s1 ',
  'dup-name: padded groupId still collides');
eq(findDuplicateNameInGroup(roster, 'Judy Mahmoud', 'g1', new Set([' s1 '])), undefined,
  'dup-name: padded exclude id excludes');
eq(findMoveDuplicateConflict(roster, [' s2 '], 'g1')?.studentId, 's2',
  'move conflict: padded moving id resolves');
const batch = selectGroupArchiveRestoreBatch([
  { id: 's3', status: 'archived', archivedGroupId: ' g1 ', archivedWithGroupId: ' g1 ', archivedWithGroupAt: '١٧٦٦٠٠٠٠٠٠٠٠٠' },
  { id: 's4', status: 'archived', archivedGroupId: 'g1', archivedWithGroupId: 'g1', archivedWithGroupAt: 1766000000001 },
] as any, { id: 'g1', archivedBatchAt: 1766000000000 } as any);
deep(batch.map((s: any) => s.id), ['s3'], 'restore batch: padded ids + Arabic-digit stamp revive own batch only');

// --- 9. Source pins: no raw .deleted/.archived truthiness left in
// the four remaining lessons/money components.
for (const f of ['components/DataHealthCenterModal.tsx', 'components/HomeworkFollowUpModal.tsx',
  'components/StudentPhoneSyncModal.tsx', 'components/ZoomIntegrationsManager.tsx']) {
  const body = src(f).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/!?\w+(?:\?\.)?\.(?:deleted|archived)\b(?!\s*[:=])/.test(
    body.replace(/is(?:Deleted|Archived|LiveActive)Record\([^)]*\)/g, '')
      .replace(/deleted: Boolean\([^)]*\)/g, '')),
    `${f}: no raw deleted/archived truthiness read`); n++;
}

console.log(`review23Round33LessonsMoney: ${n} assertions passed`);
