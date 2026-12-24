import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculateDuePaymentCycles,
  getPaymentRecordNetRemaining,
  getReportUnpaidContributions,
  isPaymentRecordDueBy,
  recalculatePendingPaymentsForGroupPriceChange,
  removeStudentPaymentFromLessons,
} from '../utils/paymentUtils';
import {
  appendPaymentHistory,
  recomputeInstallmentRemainingAmount,
  resolveInstallmentStatusAfterEdit,
} from '../services/financeService';
import { parsePairingPayload } from '../services/sync/qrCodeService';
import { sanitizeIntegrationSyncState } from '../services/integrationSyncState';

// Team7 money+sync audit 2026-12-21: reproduce-first regressions.

const group: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const student: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, sess: number): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed', sessionNumber: sess,
  totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending' } },
});

// M1: every student archived -> their debt must not resurrect in Reports
// (liveStudentIds.size===0 used to disable the archived/ghost filter).
{
  const pay: any = { id: 'p1', studentId: 's1', status: 'pending', amountDue: 600, amountPaid: 0, dueDate: '2026-12-01', lessonIds: ['l1'], lessonDates: ['01/12/2026'] };
  const out = getReportUnpaidContributions([pay], [{ ...student, status: 'archived' }], '2026-12-21');
  assert.equal(out.length, 0, `M1 archived-only debt resurrected: ${JSON.stringify(out)}`);
}

// M2: negative paid/discount must never inflate net above gross.
{
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 600, amountPaid: -200 } as any), 600, 'M2 negative paid inflates');
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 600, amountPaid: 0, discountAmount: -100 } as any), 600, 'M2 negative discount inflates');
  assert.equal(getPaymentRecordNetRemaining({ amountDue: 600, amountPaid: Number.NaN, discountAmount: Number.POSITIVE_INFINITY } as any), 600, 'M2 non-finite');
}

// M3: legacy DD/MM/YYYY dueDate is judged by real date, not lexicographic.
{
  const past: any = { status: 'pending', dueDate: '28/11/2026' };
  const future: any = { status: 'pending', dueDate: '28/12/2026' };
  assert.equal(isPaymentRecordDueBy(past, '2026-12-21'), true, 'M3 past legacy dueDate');
  assert.equal(isPaymentRecordDueBy(future, '2026-12-21'), false, 'M3 future legacy dueDate');
}

// M4: price-change reprice with bundle 0 / negative price must not mint
// Infinity/negative amountDue.
{
  const rec: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: 0, bundleSize: 4, lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [] };
  for (const [price, bundle] of [[600, 0], [-600, 4], [Number.NaN, 4], [600, Number.NaN]] as const) {
    const { updatedPayments, changed } = recalculatePendingPaymentsForGroupPriceChange([rec], 'g1', new Set(['s1']), price, bundle);
    assert.equal(changed, false, `M4 price=${price} bundle=${bundle} changed`);
    assert.equal(updatedPayments[0].amountDue, 600);
  }
  // Zero price is a real teacher choice: full record reprices to 0 and
  // is never due (status stays open, net 0).
  const zero = recalculatePendingPaymentsForGroupPriceChange([rec], 'g1', new Set(['s1']), 0, 4);
  assert.equal(zero.updatedPayments[0].amountDue, 0, 'M4 zero price');
  assert.equal(getPaymentRecordNetRemaining(zero.updatedPayments[0]), 0);
}

// M5: un-pay clears a settled entry that lives only in report.studentPayments
// even when the top-level map holds a pending entry (mirror divergence).
{
  const l: any = {
    id: 'l1', date: '2026-12-12', groupId: 'g1', status: 'completed',
    paymentStatus: 'paid', amountPaid: 150,
    studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
    report: { paymentStatus: 'paid', amountPaid: 150, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 150 } } },
  };
  const [out] = removeStudentPaymentFromLessons([l], { studentId: 's1', groupId: 'g1', lessonIds: ['l1'] });
  assert.equal((out.report as any).studentPayments.s1.paymentStatus, 'pending', 'M5 report paid entry survived un-pay');
  assert.equal(out.paymentStatus, 'pending', 'M5 aggregate stayed paid');
  assert.equal(out.amountPaid, 0);
}

// M6: installment remainder never exceeds original via negative inputs;
// a plan with remaining debt is never 'completed' just because count=0.
{
  assert.equal(recomputeInstallmentRemainingAmount(1000, -200, -1, 300), 1000, 'M6 negative inputs inflate remainder');
  assert.equal(recomputeInstallmentRemainingAmount(1000, 200, 1, -300), 800, 'M6 negative installment inflates');
  assert.equal(resolveInstallmentStatusAfterEdit(0, 0, 500), 'active', 'M6 debt hidden as completed');
  assert.equal(resolveInstallmentStatusAfterEdit(4, 4, 0), 'completed');
  assert.equal(resolveInstallmentStatusAfterEdit(2, 4, 300), 'active');
}

// M7: payment history sums to collected even when delta has no date.
{
  const hist = appendPaymentHistory({ paymentHistory: [{ date: '2026-12-01', amount: 200 }] } as any, 200, 150, '');
  assert.equal(hist.reduce((s, h) => s + h.amount, 0), 350, `M7 history lost dateless delta: ${JSON.stringify(hist)}`);
}

// M8: zero-price complete cycle is never due; negative price invents nothing.
{
  const lessons = [1, 2, 3, 4].map(i => lesson('l' + i, `2026-11-0${i}`, i));
  const zeroGroup = { ...group, monthlyPackagePrice: 0, pricePerSession: 0 };
  assert.equal(calculateDuePaymentCycles([student], [zeroGroup], lessons, []).length, 0, 'M8 zero price due');
  const negGroup = { ...group, monthlyPackagePrice: -600, pricePerSession: -150 };
  const due = calculateDuePaymentCycles([student], [negGroup], lessons, []);
  assert.ok(due.every(d => d.amountDue > 0), `M8 negative due: ${JSON.stringify(due)}`);
}

// S1: pairing QR from another app / with a mangled PIN is not accepted
// as a one-action Gluck pairing code.
{
  const foreign = JSON.stringify({ app: 'other', v: 2, deviceId: 'd1', pin: '123456', ts: Date.now() });
  assert.equal(parsePairingPayload(foreign).valid, false, 'S1 foreign QR accepted');
  const mangled = JSON.stringify({ app: 'glueck', v: 2, deviceId: 'd1', pin: 'abc123456xyz', ts: Date.now() });
  assert.equal(parsePairingPayload(mangled).valid, false, 'S1 mangled PIN accepted');
  const seven = JSON.stringify({ app: 'glueck', v: 2, deviceId: 'd1', pin: '1234567', ts: Date.now() });
  assert.equal(parsePairingPayload(seven).valid, false, 'S1 7-digit PIN truncated+accepted');
  const good = JSON.stringify({ app: 'glueck', v: 2, deviceId: 'd1', deviceName: 'PC', pin: '123456', ts: Date.now() });
  assert.equal(parsePairingPayload(good).valid, true, 'S1 good QR rejected');
  assert.equal(parsePairingPayload('123456').valid, true, 'S1 bare PIN (one-action) rejected');
}

// S2: integration whitelist drops secret-shaped / unmasked values and
// non-vercel origins (no credential ever rides the sync record).
{
  const out: any = sanitizeIntegrationSyncState({
    zoom: { updatedAt: 5, connected: true, maskedAccountId: 'plain-id-123', clientSecret: 'x', hostEmail: 'a@b.c' },
    grain: { updatedAt: 5, connected: true, maskedToken: 'rawtoken', token: 'raw' },
    googleCalendar: { updatedAt: 5, connected: true, vercelDomain: 'https://evil.example.com', accessToken: 'raw' },
  });
  assert.equal(out.zoom.maskedAccountId, undefined, 'S2 unmasked zoom id synced');
  assert.equal(out.zoom.clientSecret, undefined);
  assert.equal(out.grain.maskedToken, undefined, 'S2 unmasked grain token synced');
  assert.equal(out.grain.token, undefined);
  assert.equal(out.googleCalendar.vercelDomain, undefined, 'S2 non-vercel origin synced');
  assert.equal(out.googleCalendar.accessToken, undefined);
}

// S3: archived AND deleted students can never (re)publish a portal
// snapshot (source pin: the force-publish guard covers both).
{
  const src = readFileSync(new URL('../services/parentPortalSnapshotPublisher.ts', import.meta.url), 'utf8');
  const guard = src.slice(src.indexOf('publishParentPortalSnapshotForStudentNow'));
  // Integrator: signature + guard comments grew past the old 1200
  // window; the archived/deleted guard itself is unchanged (wider).
  // Stale pin 2026-12-21: guard strengthened to archivedFlag34/goneFlag34
  // (archived/deleted flag+status variants), same fail-closed return.
  assert.ok(guard.includes('if (archivedFlag34(student) || goneFlag34(student))'),
    'S3 deleted student can still force-publish portal snapshot');
}


// --- Round 2 cross-review ---
import { allocateAdvancePaymentFifo } from '../utils/paymentUtils';
import { mergePurgedTombstones } from '../services/sync/mergeEngine';
import { isRecordSendableToPeer, calculatePendingOutbox, preloadSyncDeltaModules } from '../services/sync/deltaBuilder';
await preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { shouldShowLessonPaymentCollection } from '../utils/lessonUtils';

// M9: FIFO remaining debt uses the same clamped net (negative paid
// must not let FIFO allocate more than the record's gross).
{
  const rec: any = { id: 'p1', studentId: 's1', groupId: 'g1', status: 'pending', amountDue: 600, amountPaid: -300, bundleSize: 4, lessonIds: ['l1'], lessonDates: [], dueDate: '2026-11-01', createdAt: '2026-11-01' };
  const lessons = [lesson('l1', '2026-11-01', 1)];
  const res = allocateAdvancePaymentFifo(
    { studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 900 },
    [rec], [student], [group], lessons,
  );
  assert.ok(res.allocatedToDebtAmount <= 600, `M9 FIFO over-allocated ${res.allocatedToDebtAmount}`);
  assert.equal(res.allocatedToDebtAmount + res.excessAdvanceAmount, 900, 'M9 cash conserved');
}

// M10: Gruppenzahlungsstatus only on last cycle lesson (or per-lesson/quick).
{
  assert.equal(shouldShowLessonPaymentCollection({ currentSessionNumber: 2, cycleTotalSessions: 4 }), false);
  assert.equal(shouldShowLessonPaymentCollection({ currentSessionNumber: 4, cycleTotalSessions: 4 }), true);
  assert.equal(shouldShowLessonPaymentCollection({ currentSessionNumber: 1, cycleTotalSessions: 4, isPerLessonGroup: true }), true);
  assert.equal(shouldShowLessonPaymentCollection({ currentSessionNumber: 0, cycleTotalSessions: 0 }), true);
}

// S4: tombstone originRevision Infinity/NaN never poisons the merge.
{
  const merged = mergePurgedTombstones(
    [{ id: 'x1', type: 'lesson', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1, originRevision: Number.POSITIVE_INFINITY } as any],
    [{ id: 'x1', type: 'lesson', purgedAt: '2026-12-02T00:00:00Z', updatedAt: 2, originRevision: Number.NaN } as any],
  );
  assert.equal(merged.length, 1);
  assert.ok(Number.isSafeInteger(merged[0].originRevision), `S4 rev poisoned: ${merged[0].originRevision}`);
}

// S5: negative peerLastSynced (corrupt) must not make every record
// forever sendable/pending.
{
  const rec: any = { id: 'r1', originDeviceId: 'devA', originRevision: 3, updatedAt: 1000 };
  const table: any = { peer1: { devA: 5 } };
  // Negative = corrupt/never-synced: initial transfer (send) is the
  // safe direction; once a real sync stamps a positive time and the
  // watermark passed it, it must stop being pending.
  assert.equal(isRecordSendableToPeer(rec, { watermarkTable: table, targetPeerId: 'peer1', peerLastSynced: -999999 }), true, 'S5 negative = initial');
  // Integrator: a far-FUTURE lastSynced is corrupt too (round2: it
  // made timeNewer permanently false) and reads as never-synced;
  // a realistic recent stamp is the synced case.
  assert.equal(isRecordSendableToPeer(rec, { watermarkTable: table, targetPeerId: 'peer1', peerLastSynced: 9999999999999 }), true, 'S5 future stamp = corrupt/initial');
  assert.equal(isRecordSendableToPeer(rec, { watermarkTable: table, targetPeerId: 'peer1', peerLastSynced: Date.now() }), false, 'S5 synced not sendable');
  const outbox = calculatePendingOutbox(table, { lessons: [rec] }, [{ deviceId: 'peer1', lastSyncedTimestamp: Date.now() } as any], 'devA');
  assert.equal(outbox.totalCount, 0, 'S5 outbox forever pending');
}

// S6: pull-refresh never resurrects deliberate delete / purge /
// slot-tombstone; restores only automatic/pre-audit missing rows.
{
  const g: any = { id: 'g1', name: 'G', scheduleDays: ['Friday'], scheduleTime: '18:00' };
  // 2026-12-25 is a Friday.
  const base = { today: '2026-12-25', horizonDays: 0 };
  const deletedRow: any = { id: 'l_auto_g1_2026-12-25_1800', groupId: 'g1', date: '2026-12-25', time: '18:00', status: 'scheduled', deleted: true };
  assert.equal(findMissingStandingLessons([g], [deletedRow], { ...base, teacherDeletedIds: new Set([deletedRow.id]) }).length, 0, 'S6 teacher delete resurrected');
  assert.equal(findMissingStandingLessons([g], [deletedRow], { ...base, purgedLessonIds: new Set([deletedRow.id]) }).length, 0, 'S6 purge resurrected');
  assert.equal(findMissingStandingLessons([g], [], base).length, 0, 'S6 invented with no evidence');
  const slotTomb: any = { ...deletedRow, id: deletedRow.id + '__slot_tombstone' };
  assert.equal(findMissingStandingLessons([g], [slotTomb], { ...base, automaticDeletedIds: new Set([deletedRow.id]) }).length, 0, 'S6 slot tombstone resurrected');
  assert.equal(findMissingStandingLessons([g], [deletedRow], base).length, 1, 'S6 pre-audit missing not restored');
}


// S7: lesson-time move fails closed on an invalid new date/time
// BEFORE any Zoom inspect/PATCH (program+Zoom+Calendar stay together
// or nothing moves).
import { patchZoomMeetingForLessonReschedule } from '../services/zoomService';
{
  const session: any = { zoomMeetingId: '123456789', zoomJoinUrl: 'https://zoom.us/j/123456789', meetingSource: 'zoom_api', startTime: '18:00', durationMinutes: 60, weekday: 5 };
  for (const [newDate, newTime] of [['2026-02-30', '19:00'], ['not-a-date', '19:00'], ['2026-12-26', '25:99'], ['', '19:00']] as const) {
    const res = await patchZoomMeetingForLessonReschedule({ session, newDate, newTime, durationMinutes: 60, scope: 'series' });
    assert.equal(res.ok, false, `S7 invalid move accepted ${newDate} ${newTime}`);
    assert.ok(/invalid/i.test(res.error || ''), `S7 error should name invalid input: ${res.error}`);
  }
}

console.log('moneySyncAudit20261221 ok');


