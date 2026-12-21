import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseInstaPaySms } from '../utils/instapaySmsParser';
import type { DuePaymentCycle } from '../utils/paymentUtils';
import {
  createMemoryDetectionStore,
  ingestParsedTransfers,
  suggestStudentForTransfer,
  learnSenderMapping,
  familyStudentsFor,
  findCycleCoverage,
  splitAmountAcrossCycles,
  cycleHasLessonOnDay,
} from '../services/autoPaymentDetectionService';

// Payment amount matching — siblings + learn-only + day filter
// (2026-12-11, Abdo: one transfer may pay for BOTH siblings at once,
// exact-amount matching missed it; a parent who sent money with nothing
// due still needs a learn-only button; the picker lists are crowded and
// need a filter by day).
// ALL fixtures below are ANONYMISED test values (invented names,
// references and account digits) in the real InstaPay message format —
// never real reference / account numbers.
// Run with:
//   npx tsx src/tests/paymentAmountMatching20261211.test.ts

console.log('--- Running Payment Amount Matching (siblings / learn-only / day filter) Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => unknown): Promise<void> | void {
  const out = fn();
  if (out && typeof (out as any).then === 'function') {
    return (out as Promise<unknown>).then(() => {
      process.stdout.write(`✓ ${name}\n`);
    });
  }
  process.stdout.write(`✓ ${name}\n`);
}

const NOW = new Date('2026-12-11T10:00:00+02:00').getTime();
const FAKE_NAME = 'أحمد محمد علي حسن';
const FAKE_REF = 'zz11yy22xx33';
const FAKE_LAST4 = '7788';
const sms = (over: Partial<{ amount: string; name: string; ref: string; date: string; last4: string }> = {}) => {
  const amount = over.amount ?? '2400.00';
  const name = over.name ?? FAKE_NAME;
  const ref = over.ref ?? FAKE_REF;
  const date = over.date ?? '11-12-2026 09:15';
  const last4 = over.last4 ?? FAKE_LAST4;
  return `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ${amount} جم إلى حسابك المنتهي بـ ${last4} من ${name} برقم مرجعي ${ref} بتاريخ ${date} للمزيد، برجاء الاتصال بـ 19666`;
};

// Two siblings, same parent (same parentPhone) — the family.
const students: any[] = [
  { id: 'st_sara', name: 'سارة أحمد', parentName: 'أحمد محمد علي حسن', parentPhone: '01001234567', deleted: false, status: 'active' },
  { id: 'st_omar', name: 'عمر أحمد', parentName: 'أحمد محمد علي حسن', parentPhone: '01001234567', deleted: false, status: 'active' },
  { id: 'st_other', name: 'ليلى سامي', parentName: 'سامي حسن علي', parentPhone: '01009998888', deleted: false, status: 'active' },
];

const cycle = (over: Partial<DuePaymentCycle>): DuePaymentCycle => ({
  id: 'cyc_x',
  studentId: 'st_sara',
  studentName: 'سارة أحمد',
  groupId: 'g1',
  groupName: 'Group 1',
  cycleLength: 4,
  amountDue: 1200,
  lessonDates: ['11/12/2026 (Session 2/4)'],
  lessonIds: ['les_1'],
  status: 'due',
  ...over,
} as DuePaymentCycle);

// ------------------------------------------------------- family
check('family: siblings share the parent phone; strangers do not', () => {
  assert.deepEqual(
    familyStudentsFor('st_sara', students).map((s) => s.id).sort(),
    ['st_omar', 'st_sara']
  );
  assert.deepEqual(familyStudentsFor('st_other', students).map((s) => s.id), ['st_other']);
  assert.deepEqual(familyStudentsFor('st_missing', students), []);
  const archived = [...students, { id: 'st_old', name: 'قديم', parentName: 'أحمد محمد علي حسن', parentPhone: '01001234567', deleted: false, status: 'archived' }];
  assert.deepEqual(
    familyStudentsFor('st_sara', archived).map((s) => s.id).sort(),
    ['st_omar', 'st_sara']
  );
});

// ------------------------------------------------------- coverage
check('coverage: 2x one cycle across siblings → siblings, both cycles', () => {
  const cycles = [
    cycle({ id: 'cyc_sara', studentId: 'st_sara' }),
    cycle({ id: 'cyc_omar', studentId: 'st_omar', studentName: 'عمر أحمد' }),
  ];
  const cov = findCycleCoverage(2400, cycles);
  assert.equal(cov.kind, 'siblings');
  assert.deepEqual(cov.cycles.map((c) => c.id), ['cyc_sara', 'cyc_omar']);
  assert.equal(cov.total, 2400);
  assert.equal(cov.leftover, 0);
});

check('coverage: exact single cycle stays exact; overpay leaves an advance; partial covers nothing', () => {
  const cycles = [
    cycle({ id: 'cyc_sara', studentId: 'st_sara' }),
    cycle({ id: 'cyc_omar', studentId: 'st_omar', studentName: 'عمر أحمد' }),
  ];
  const exact = findCycleCoverage(1200, cycles);
  assert.equal(exact.kind, 'exact');
  assert.equal(exact.cycles.length, 1);
  const over = findCycleCoverage(3000, cycles);
  assert.equal(over.kind, 'overpay');
  assert.equal(over.cycles.length, 2);
  assert.equal(over.total, 2400);
  assert.equal(over.leftover, 600);
  const partial = findCycleCoverage(500, cycles);
  assert.equal(partial.kind, 'partial');
  assert.equal(partial.cycles.length, 0);
  assert.equal(findCycleCoverage(0, cycles).kind, 'none');
  assert.equal(findCycleCoverage(1200, []).kind, 'none');
});

check('coverage: a cycle with no price (0) is never covered and never matches', () => {
  const cycles = [
    cycle({ id: 'cyc_free', studentId: 'st_sara', amountDue: 0 }),
    cycle({ id: 'cyc_paid', studentId: 'st_sara', amountDue: 1200 }),
  ];
  const cov = findCycleCoverage(1200, cycles);
  assert.equal(cov.kind, 'exact');
  assert.deepEqual(cov.cycles.map((c) => c.id), ['cyc_paid']);
  // 0 can never be a match on its own either.
  assert.equal(findCycleCoverage(0, cycles).kind, 'none');
});

check('split: amount splits across cycles oldest first, partial last cycle', () => {
  const cycles = [
    cycle({ id: 'cyc_a', studentId: 'st_sara' }),
    cycle({ id: 'cyc_b', studentId: 'st_omar', studentName: 'عمر أحمد' }),
  ];
  assert.deepEqual(
    splitAmountAcrossCycles(2400, cycles).map((a) => [a.cycle.id, a.amountPaid]),
    [['cyc_a', 1200], ['cyc_b', 1200]]
  );
  assert.deepEqual(
    splitAmountAcrossCycles(1500, cycles).map((a) => [a.cycle.id, a.amountPaid]),
    [['cyc_a', 1200], ['cyc_b', 300]]
  );
  assert.deepEqual(splitAmountAcrossCycles(0, cycles), []);
  assert.deepEqual(splitAmountAcrossCycles(1200, []), []);
});

// ------------------------------------------------------- day filter
check('day filter: cycle matches its lesson day in both label formats', () => {
  const labeled = cycle({ lessonDates: ['11/12/2026 (Session 2/4)', '18/12/2026 (Session 3/4)'] });
  assert.equal(cycleHasLessonOnDay(labeled, '2026-12-11'), true);
  assert.equal(cycleHasLessonOnDay(labeled, '2026-12-18'), true);
  assert.equal(cycleHasLessonOnDay(labeled, '2026-12-12'), false);
  const iso = cycle({ lessonDates: ['2026-12-11'] });
  assert.equal(cycleHasLessonOnDay(iso, '2026-12-11'), true);
  assert.equal(cycleHasLessonOnDay(cycle({ lessonDates: [] }), '2026-12-11'), false);
  assert.equal(cycleHasLessonOnDay(cycle({ lessonDates: ['no date here'] }), '2026-12-11'), false);
});

// ------------------------------------------------------- ingest
await check('ingest: 2400 transfer stores both sibling cycles as the suggested coverage', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms(), NOW) as { ok: true; transfer: any };
  assert.equal(parsed.transfer.amount, 2400);
  const suggestion = suggestStudentForTransfer(parsed.transfer, students, []);
  assert.equal(suggestion.studentId, 'st_sara');
  const cycles = [
    cycle({ id: 'cyc_sara', studentId: 'st_sara' }),
    cycle({ id: 'cyc_omar', studentId: 'st_omar', studentName: 'عمر أحمد' }),
  ];
  const summary = await ingestParsedTransfers(store, [parsed.transfer], students, cycles, NOW);
  assert.equal(summary.added, 1);
  const kept = await store.loadDetected();
  assert.equal(kept[0].coverageKind, 'siblings');
  assert.deepEqual(kept[0].matchedCycleIds, ['cyc_sara', 'cyc_omar']);
  assert.equal(kept[0].matchedCycleId, 'cyc_sara');
});

await check('ingest: partial transfer stores with no coverage (teacher picks manually)', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms({ amount: '500.00', ref: 'pp11qq22rr33' }), NOW) as { ok: true; transfer: any };
  const cycles = [cycle({ id: 'cyc_sara', studentId: 'st_sara' })];
  await ingestParsedTransfers(store, [parsed.transfer], students, cycles, NOW);
  const kept = await store.loadDetected();
  assert.equal(kept[0].status, 'pending');
  assert.equal(kept[0].matchedCycleIds, undefined);
  assert.equal(kept[0].matchedCycleId, undefined);
});

await check('ingest + learn-only: nothing due, card still stores the transfer and learning works', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms({ amount: '1200.00', ref: 'll44mm55nn66' }), NOW) as { ok: true; transfer: any };
  // No due cycles at all — the parent still sent money.
  const summary = await ingestParsedTransfers(store, [parsed.transfer], students, [], NOW);
  assert.equal(summary.added, 1);
  const kept = await store.loadDetected();
  assert.equal(kept[0].status, 'pending');
  assert.equal(kept[0].suggestedStudentId, 'st_sara');
  // Learn-only: no payment recorded, just the sender→student link.
  const mapping = await learnSenderMapping(store, parsed.transfer, 'st_sara', NOW);
  assert.equal(mapping.studentId, 'st_sara');
  assert.equal(mapping.confirmCount, 1);
  const next = suggestStudentForTransfer(
    { ...parsed.transfer, amount: 1200, reference: 'next-ref-77' } as any,
    students,
    await store.loadMappings()
  );
  assert.equal(next.studentId, 'st_sara');
  assert.equal(next.confidence, 'learned');
  // The service never records a payment on its own.
  const service = read('src/services/autoPaymentDetectionService.ts');
  assert.ok(!service.includes('markCyclePaymentPaid'), 'service must never record payments');
  assert.ok(!service.includes('firestore'), 'service must never touch Firestore');
});

// ------------------------------------------------------- card pins
// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
check('card: siblings checkboxes, learn-only button, day filter, multi-cycle confirm', () => {
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('الدورات التي يغطيها التحويل'), 'cycle checkboxes heading');
  assert.ok(card.includes('تعلّم المرسل فقط'), 'learn-only button');
  assert.ok(card.includes('فلترة باليوم'), 'day filter label');
  assert.ok(card.includes('handleLearn'), 'learn handler exists');
  assert.ok(card.includes('splitAmountAcrossCycles'), 'confirm splits across cycles');
  assert.ok(card.includes('يغطي دورتي الأخوين'), 'siblings explanation');
  assert.ok(
    card.includes('if (money21(transfer.amount) <= 0 || money21(cycle.amountDue) <= 0) return;'),
    '0-amount guard pin kept'
  );
  assert.ok(card.includes('type="date"'), 'day filter is a date input');
  assert.ok(card.includes('type="checkbox"'), 'cycle picker uses checkboxes');
});

console.log('--- All Payment Amount Matching Tests Passed ---');
