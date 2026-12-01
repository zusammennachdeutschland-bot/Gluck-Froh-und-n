import assert from 'node:assert/strict';
import { calculateMonthlyIncomeForecast, DuePaymentCycle } from '../utils/paymentUtils';

function makeCycle(overrides: Partial<DuePaymentCycle> & { id: string }): DuePaymentCycle {
  return {
    studentId: 'st_1',
    studentName: 'Student 1',
    groupId: 'g_1',
    groupName: 'Gruppe',
    cycleLength: 4,
    amountDue: 1000,
    lessonDates: ['01/12/2026 (Session 1/4)', '08/12/2026 (Session 2/4)', '15/12/2026 (Session 3/4)', '22/12/2026 (Session 4/4)'],
    lessonIds: ['l1', 'l2', 'l3', 'l4'],
    status: 'due',
    ...overrides,
  };
}

function runMonthlyIncomeForecastTests(): { passed: boolean; log: string[] } {
  const log: string[] = [];
  let passed = true;
  const check = (name: string, fn: () => void) => {
    try {
      fn();
      log.push(`[PASS] ${name}`);
    } catch (err) {
      passed = false;
      log.push(`[FAIL] ${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  check('I5: due cycles group by month of latest lesson date and sum amounts', () => {
    const cycles = [
      makeCycle({ id: 'c1', studentId: 'st_1', amountDue: 2400 }),
      makeCycle({ id: 'c2', studentId: 'st_2', amountDue: 1200, lessonDates: ['03/11/2026 (Session 1/4)', '24/11/2026 (Session 4/4)'] }),
      makeCycle({ id: 'c3', studentId: 'st_1', amountDue: 600, lessonDates: ['05/11/2026 (Session 1/4)', '10/11/2026 (Session 2/4)'] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 2, 'two months expected');
    assert.equal(result[0].monthKey, '2026-11');
    assert.equal(result[0].totalAmount, 1800, 'November sums both November cycles');
    assert.equal(result[0].cycleCount, 2);
    assert.equal(result[0].studentCount, 2, 'two distinct students in November');
    assert.equal(result[1].monthKey, '2026-12');
    assert.equal(result[1].totalAmount, 2400);
    assert.equal(result[1].cycleCount, 1);
    assert.equal(result[1].studentCount, 1);
  });

  check('I5: not_yet cycles are excluded (incomplete cycles are not yet owed)', () => {
    const cycles = [
      makeCycle({ id: 'c1', status: 'not_yet', amountDue: 2400 }),
      makeCycle({ id: 'c2', status: 'due', amountDue: 500 }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 1);
    assert.equal(result[0].totalAmount, 500);
    assert.equal(result[0].cycleCount, 1);
  });

  check('I5: zero/negative amounts are excluded', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 0 }),
      makeCycle({ id: 'c2', amountDue: -100 }),
    ];
    assert.deepEqual(calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1)), []);
  });

  check('I5: ISO lesson dates (YYYY-MM-DD) from raw payment records parse correctly', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 900, lessonDates: ['2026-10-05', '2026-10-26'] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 1);
    assert.equal(result[0].monthKey, '2026-10');
    assert.equal(result[0].totalAmount, 900);
  });

  check('I5: a cycle spanning two months is attributed to its latest lesson month', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 1500, lessonDates: ['28/11/2026 (Session 3/4)', '02/12/2026 (Session 4/4)'] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 1);
    assert.equal(result[0].monthKey, '2026-12');
  });

  check('I5: unparseable lesson dates fall back to the current month', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 700, lessonDates: ['no date here'] }),
      makeCycle({ id: 'c2', studentId: 'st_2', amountDue: 300, lessonDates: [] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 1);
    assert.equal(result[0].monthKey, '2026-12');
    assert.equal(result[0].totalAmount, 1000);
    assert.equal(result[0].cycleCount, 2);
  });

  check('I5: invalid calendar dates (31/02) fall back to the current month', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 400, lessonDates: ['31/02/2026 (Session 1/4)'] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result.length, 1);
    assert.equal(result[0].monthKey, '2026-12');
  });

  check('I5: empty input returns an empty forecast; input is not mutated', () => {
    assert.deepEqual(calculateMonthlyIncomeForecast([], new Date(2026, 11, 1)), []);
    assert.deepEqual(calculateMonthlyIncomeForecast(null as unknown as DuePaymentCycle[], new Date(2026, 11, 1)), []);
    const cycles = [makeCycle({ id: 'c1', amountDue: 2400 })];
    const snapshot = JSON.stringify(cycles);
    calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(JSON.stringify(cycles), snapshot, 'forecast must not mutate the cycles');
  });

  check('I5: amounts are rounded to 2 decimals', () => {
    const cycles = [
      makeCycle({ id: 'c1', amountDue: 100.005, lessonDates: ['01/12/2026 (Session 1/4)'] }),
      makeCycle({ id: 'c2', studentId: 'st_2', amountDue: 200.005, lessonDates: ['02/12/2026 (Session 1/4)'] }),
    ];
    const result = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 1));
    assert.equal(result[0].totalAmount, 300.01);
  });

  return { passed, log };
}

const result = runMonthlyIncomeForecastTests();
result.log.forEach(line => console.log(line));
process.exit(result.passed ? 0 : 1);
