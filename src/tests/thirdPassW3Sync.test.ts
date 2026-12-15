/**
 * Third-pass review (2026-12-07), worker W3 — sync / MCP / widget fixes:
 * N16 create_homework double-execution, N17 promote_students
 * double-execution, N18 add_set_words double-execution, N35 create_set id
 * collision check, N36 update_student phone normalization, N37 MCP finance
 * account resolver, N38 mergeLessonStudentPaymentsPreservingPaid max(),
 * N39 unbounded sync-event queue, N40 unbounded widget schedule sync,
 * N41 export_backup free-text phone leak.
 *
 * Run with:
 *   ./node_modules/.bin/tsx src/tests/thirdPassW3Sync.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof (globalThis as any).localStorage === 'undefined') {
  const memStore = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (key: string) => memStore.get(key) ?? null,
    setItem: (key: string, value: string) => { memStore.set(key, String(value)); },
    removeItem: (key: string) => { memStore.delete(key); },
    clear: () => { memStore.clear(); },
    get length() { return memStore.size; },
    key: (index: number) => Array.from(memStore.keys())[index] ?? null,
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}

import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import type { TeacherCommandContext, TeacherCommandDoc, TeacherCommandType } from '../shared/teacherCommands';
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import type { FinanceTransaction } from '../types';
import type { HomeworkAssignment } from '../shared/homeworkTypes';
import type { LernstudioSet } from '../types/lernstudio';
import { calculateTotalHomeworkQuestions, buildHomeworkShareUrl } from '../shared/homeworkStorageSync';
import { mergeLessonRecordMonotonically } from '../services/lessonPersistenceEngine';
import { Preferences } from '@capacitor/preferences';
import { syncInteractiveScheduleToWidget } from '../services/widgetService';
import { formatLocalDate } from '../utils/timeUtils';
import { storage } from '../services/storageService';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}

function makeCmd(type: TeacherCommandType, payload: Record<string, unknown>): TeacherCommandDoc {
  return {
    id: `cmd_${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdBy: 'mcp',
    ownerUid: 'teacher1',
  };
}

/**
 * Compact executor harness. The fakes mirror the real AppContext
 * persistence the M2 tests simulate by hand: updateStudent applies its
 * updates to the live student object, saveLernstudioSet upserts into the
 * live sets array, and saveLocalAssignment upserts into the live
 * assignments array — so a second run of the same command sees the first
 * run's stamps, exactly like production.
 */
function makeCtx() {
  const students: Student[] = [
    { id: 's1', name: 'علي', grade: 'Grade 6', groupId: 'g1', parentPhone: '+201000000001', studentPhone: '', documents: [], joinedDate: '2026-12-01' } as Student,
    { id: 's2', name: 'سارة', grade: 'Grade 12', groupId: 'g1', parentPhone: '+201000000002', studentPhone: '', documents: [], joinedDate: '2026-12-01' } as Student,
    { id: 's3', name: 'عمر', grade: 'A1', groupId: 'g1', parentPhone: '+201000000003', studentPhone: '', documents: [], joinedDate: '2026-12-01' } as Student,
    { id: 's4', name: 'ليلى', grade: 'Klasse 5', groupId: 'g1', parentPhone: '+201000000004', studentPhone: '', documents: [], joinedDate: '2026-12-01' } as Student,
    { id: 's5', name: 'يوسف', grade: 'Grade 11', groupId: 'g2', parentPhone: '+201000000005', studentPhone: '', documents: [], joinedDate: '2026-12-01' } as Student,
  ];
  const groups: Group[] = [
    { id: 'g1', name: 'Freitag', grade: 'Grade 6', type: 'online' } as Group,
    { id: 'g2', name: 'Samstag', grade: 'Grade 11', type: 'online' } as Group,
  ];
  const sets: LernstudioSet[] = [
    {
      id: 'set1', title: 'Katzen', level: 'A1', topic: 'Tiere', difficulty: 'easy',
      setKind: 'vocab', items: [
        { id: 'w1', german: 'die Katze', arabic: 'القطة', article: 'die' },
        { id: 'w2', german: 'der Hund', arabic: 'الكلب', article: 'der' },
      ],
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: 0,
    } as LernstudioSet,
  ];
  const assignments: HomeworkAssignment[] = [];
  let fullPayments: PaymentRecord[] = [
    { id: 'p1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag', amountDue: 1600, amountPaid: 100, status: 'pending', lessonIds: ['l1'], lessonDates: ['2026-12-04'] } as PaymentRecord,
  ];
  const financeTxs: FinanceTransaction[] = [];
  const financeAdded: FinanceTransaction[] = [];
  const spies = {
    updateStudent: [] as Array<{ id: string; updates: Partial<Student> }>,
    updateGroup: [] as Array<{ id: string; updates: Partial<Group> }>,
    saveLernstudioSet: [] as LernstudioSet[],
    saveAssignment: [] as HomeworkAssignment[],
    saveLocal: [] as HomeworkAssignment[],
    republish: 0,
  };
  let hwCounter = 0;
  const services = {
    saveLernstudioSet: (set: LernstudioSet) => {
      spies.saveLernstudioSet.push(set);
      const idx = sets.findIndex((s) => s.id === set.id);
      if (idx >= 0) sets[idx] = set;
      else sets.push(set);
    },
    getLernstudioSets: () => sets,
    getTeacherProfile: () => ({ displayNameAr: 'أ. عبد الرحمن', displayNameEn: 'Abdul-rahman' }) as never,
    createHomeworkIds: () => {
      hwCounter++;
      return { id: `hw_test_${hwCounter}`, shortId: 'ABC1234', shareToken: `token_${hwCounter}` };
    },
    saveAssignmentWithConfirmation: async (hw: HomeworkAssignment) => {
      spies.saveAssignment.push(hw);
      return { assignment: hw, cloudSynced: true };
    },
    saveLocalAssignment: (hw: HomeworkAssignment) => {
      spies.saveLocal.push(hw);
      const idx = assignments.findIndex((a) => a.id === hw.id);
      if (idx >= 0) assignments[idx] = hw;
      else assignments.push(hw);
      return true;
    },
    getLocalAssignments: () => assignments,
    getLocalSubmissions: () => [],
    calculateTotalHomeworkQuestions: (wordsCount: number, questionTypes?: never, questionTypeCounts?: never, verbCount?: never, grammarCount?: never) =>
      calculateTotalHomeworkQuestions(wordsCount, questionTypes, questionTypeCounts, verbCount, grammarCount),
    buildHomeworkShareUrl: (hw: HomeworkAssignment) => buildHomeworkShareUrl(hw),
    requestPortalRepublish: () => { spies.republish++; },
  };
  const ctx = {
    students,
    groups,
    lessons: [] as Lesson[],
    payments: fullPayments,
    addStudent: () => { throw new Error('not used'); },
    updateStudent: (id: string, updates: Partial<Student>) => {
      spies.updateStudent.push({ id, updates });
      const st = students.find((s) => s.id === id);
      if (st) Object.assign(st, updates);
    },
    moveStudent: () => {},
    addGroup: () => { throw new Error('not used'); },
    updateGroup: (id: string, updates: Partial<Group>) => {
      spies.updateGroup.push({ id, updates });
      const g = groups.find((x) => x.id === id);
      if (g) Object.assign(g, updates);
    },
    addLesson: () => [],
    updateLesson: () => {},
    deleteLesson: () => {},
    cancelLesson: () => {},
    deleteFutureGroupLessons: () => {},
    generateGroupScheduleLessons: () => {},
    recordPayment: () => {},
    addPaymentRecord: () => {},
    markCyclePaymentPaid: async () => ({ ok: true }),
    updateFullPaymentsStorage: async (updater: (all: PaymentRecord[]) => PaymentRecord[]) => {
      fullPayments = updater(fullPayments.map((p) => ({ ...p })));
      return fullPayments.map((p) => ({ ...p }));
    },
    app: {
      teacherCommandServices: services,
      saveLernstudioSet: services.saveLernstudioSet,
      lernstudioSets: sets,
      profile: { displayNameAr: 'أ. عبد الرحمن' },
      // N37: the default cash account is deliberately NOT first — the old
      // first-account fallback would pick acc_bank instead of acc_main_cash.
      financeAccounts: [{ id: 'acc_bank' }, { id: 'acc_main_cash' }],
      financeTransactions: financeTxs,
      addFinanceTransaction: (data: any) => {
        const created = { ...data, id: `tx_test_${financeAdded.length + 1}`, createdAt: '2026-12-04T00:00:00.000Z', updatedAt: Date.now(), deleted: false, version: 1 } as FinanceTransaction;
        financeTxs.push(created);
        financeAdded.push(created);
        return created;
      },
      updateFinanceTransaction: () => {},
      deleteFinanceTransaction: () => {},
    },
  } as unknown as TeacherCommandContext;
  return { ctx, spies, sets, assignments, financeAdded, paymentsStore: () => fullPayments };
}

async function runTests() {
  console.log('--- Running Third-Pass W3 (N16–N18, N35–N41) Tests ---');

  // N16: create_homework executed twice with the same command id mints one assignment.
  await check('N16: create_homework re-run reuses the stamped assignment, no second homework', async () => {
    const { ctx, spies, assignments } = makeCtx();
    const cmd = makeCmd('create_homework', { groupId: 'g1', setId: 'set1', title: 'واجب الكلمات' });
    const res1 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res1.ok, true);
    assert.equal(spies.saveAssignment.length, 1);
    assert.equal(assignments.length, 1);
    assert.equal((assignments[0] as any).createdByCommandId, 'cmd_create_homework');
    const res2 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res2.ok, true);
    assert.equal(spies.saveAssignment.length, 1, 'N16: re-run must not mint a second assignment');
    assert.equal(assignments.length, 1);
    assert.equal(spies.saveAssignment[0].id, assignments[0].id);
    assert.match(res2.message, /من قبل/);
    assert.match(res2.message, /Herr-Abdul-rahman\/ABC1234/);
  });

  // N17: promote_students executed twice with the same command id promotes once.
  await check('N17: promote_students re-run refuses honestly, grades stay put, pre-grades snapshotted', async () => {
    const { ctx, spies } = makeCtx();
    const cmd = makeCmd('promote_students', {});
    const res1 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res1.ok, true);
    assert.deepEqual(
      spies.updateStudent.map((c) => [c.id, c.updates.grade]).sort(),
      [['s1', 'Grade 7'], ['s5', 'Grade 12']].sort(),
    );
    assert.match(res1.message, /تم ترقية 2/);
    assert.match(res1.message, /قبل الترقية: علي Grade 6 → Grade 7/);
    assert.equal((ctx.students.find((s) => s.id === 's1') as any).promotedByCommandId, 'cmd_promote_students');
    const callsAfterFirst = spies.updateStudent.length;
    const res2 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res2.ok, false, 'N17: a full re-run must fail honestly, not promote again');
    assert.match(res2.message || '', /نُفِّذ من قبل/);
    assert.equal(spies.updateStudent.length, callsAfterFirst, 'N17: re-run must not promote anyone again');
    assert.equal(ctx.students.find((s) => s.id === 's1')?.grade, 'Grade 7');
    assert.equal(ctx.students.find((s) => s.id === 's5')?.grade, 'Grade 12');
  });

  // N18: add_set_words executed twice with the same command id appends once.
  await check('N18: add_set_words re-run adds nothing, and a pre-existing word is deduped', async () => {
    const { ctx, spies, sets } = makeCtx();
    const cmd = makeCmd('add_set_words', {
      setId: 'set1',
      words: [
        { german: 'der Vogel', arabic: 'الطائر' },
        { german: 'Apfel', arabic: 'تفاحة', article: 'der' },
      ],
    });
    const res1 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res1.ok, true);
    assert.equal(spies.saveLernstudioSet.length, 1);
    assert.equal(sets[0].items.length, 4);
    assert.equal((sets[0].items[2] as any).createdByCommandId, 'cmd_add_set_words');
    const res2 = await executeTeacherCommand(cmd, ctx);
    assert.equal(res2.ok, true);
    assert.equal(spies.saveLernstudioSet.length, 1, 'N18: re-run must not append the words again');
    assert.equal(sets[0].items.length, 4);
    assert.match(res2.message, /موجودة بالفعل/);
    // Dedup against a word that was already in the set before this command.
    const dup = await executeTeacherCommand(
      makeCmd('add_set_words', { setId: 'set1', words: [{ german: 'die Katze', arabic: 'القطة' }] }),
      ctx,
    );
    assert.equal(dup.ok, true);
    assert.equal(spies.saveLernstudioSet.length, 1, 'N18: an already-present word must not be appended');
    assert.equal(sets[0].items.length, 4);
  });

  // N35: create_set with every id candidate colliding fails honestly after 5 attempts.
  await check('N35: create_set refuses honestly when all 5 id candidates collide', async () => {
    const { ctx, spies, sets } = makeCtx();
    const origRandom = Math.random;
    const origNow = Date.now;
    try {
      Math.random = () => 0.123456789;
      Date.now = () => 1790000000000;
      const collidingId = `set_mcp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      sets.push({ id: collidingId, title: 'محجوز', level: 'A1', topic: 'X', difficulty: 'easy', setKind: 'vocab', items: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: 0 } as LernstudioSet);
      const res = await executeTeacherCommand(
        makeCmd('create_set', { name: 'جديد', lesson: 'Neu', grade: 'A1' }),
        ctx,
      );
      assert.equal(res.ok, false, 'N35: 5 collisions must fail, never overwrite the existing set');
      assert.match(res.message || '', /متصادم/);
      assert.equal(spies.saveLernstudioSet.length, 0);
      assert.equal(sets.find((s) => s.id === collidingId)?.title, 'محجوز');
    } finally {
      Math.random = origRandom;
      Date.now = origNow;
    }
    // And the happy path still mints a fresh, non-colliding id.
    const ok = await executeTeacherCommand(
      makeCmd('create_set', { name: 'ألوان', lesson: 'Farben', grade: 'A2' }),
      ctx,
    );
    assert.equal(ok.ok, true);
    assert.equal(spies.saveLernstudioSet.length, 1);
    assert.ok(spies.saveLernstudioSet[0].id.startsWith('set_mcp_'));
  });

  // N36: update_student normalizes the parent phone like add_student does.
  await check('N36: update_student stores +20… not the raw 010… / 00201… phone, garbage refused', async () => {
    const { ctx, spies } = makeCtx();
    const res = await executeTeacherCommand(
      makeCmd('update_student', { studentId: 's1', parentPhone: '01012345678' }),
      ctx,
    );
    assert.equal(res.ok, true);
    assert.equal(spies.updateStudent[0].updates.parentPhone, '+201012345678');
    const res2 = await executeTeacherCommand(
      makeCmd('update_student', { studentId: 's1', parentPhone: '00201012345678' }),
      ctx,
    );
    assert.equal(res2.ok, true);
    assert.equal(spies.updateStudent[1].updates.parentPhone, '+201012345678');
    // '!!!' has no digits and no letters, so it normalizes to empty (a
    // letter string would be a WhatsApp username, like in execAddStudent).
    const bad = await executeTeacherCommand(
      makeCmd('update_student', { studentId: 's1', parentPhone: '!!!' }),
      ctx,
    );
    assert.equal(bad.ok, false, 'N36: a value that normalizes to empty must be refused');
    assert.equal(spies.updateStudent.length, 2);
  });

  // N37: update_payment_record income lands on the default cash account, not the first account.
  await check('N37: new Finance income uses acc_main_cash even when another account is listed first', async () => {
    const { ctx, financeAdded } = makeCtx();
    const res = await executeTeacherCommand(
      makeCmd('update_payment_record', { recordId: 'p1', amount: 200 }),
      ctx,
    );
    assert.equal(res.ok, true);
    assert.equal(financeAdded.length, 1, 'N37: the increase must create one income transaction');
    assert.equal(financeAdded[0].accountId, 'acc_main_cash', 'N37: default cash wins over the first-listed account');
  });

  // N38: a newer downward correction wins; a newer zero-amount copy does not zero a recorded payment; ties keep max.
  await check('N38: newer downward correction (1600→1200) survives the merge; tie keeps max; newer 0 keeps the recorded amount', async () => {
    const base = (overrides: Record<string, any>): any => ({
      id: 'les_n38', groupId: 'g1', date: '2026-12-05', time: '21:00',
      status: 'scheduled', updatedAt: 1000, ...overrides,
    });
    // Newer incoming corrects 1600 → 1200.
    const corrected = mergeLessonRecordMonotonically(
      base({ status: 'completed', updatedAt: 5000, paymentStatus: 'paid', amountPaid: 1600, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600 } } }),
      base({ status: 'scheduled', updatedAt: 9000, amountPaid: 1200, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1200 } } }),
      'cloud_sync',
    );
    assert.equal(corrected.studentPayments?.s1?.amountPaid, 1200, 'N38: the newer correction must win over the stale max');
    assert.equal(corrected.amountPaid, 1200, 'N38: lesson-level amount follows the newer correction too');
    assert.equal(corrected.studentPayments?.s1?.paymentStatus, 'paid');
    // Same per-entry timestamps (equal paidAt on both sides): max is the
    // tie-break. (Equal lesson timestamps alone would hit the pre-existing
    // completed-vs-scheduled guard and return the existing lesson wholesale,
    // so the tie is set up through paidAt, which is the field timestamp.)
    const tied = mergeLessonRecordMonotonically(
      base({ status: 'completed', updatedAt: 5000, paymentStatus: 'paid', amountPaid: 1200, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1200, paidAt: '2026-12-05T10:00:00.000Z' } } }),
      base({ status: 'scheduled', updatedAt: 9000, amountPaid: 1600, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600, paidAt: '2026-12-05T10:00:00.000Z' } } }),
      'cloud_sync',
    );
    assert.equal(tied.studentPayments?.s1?.amountPaid, 1600, 'N38: equal timestamps keep max() as the tie-break');
    // Newer copy with amount 0 must not zero the recorded payment.
    const zeroed = mergeLessonRecordMonotonically(
      base({ status: 'completed', updatedAt: 5000, paymentStatus: 'paid', amountPaid: 1600, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600 } } }),
      base({ status: 'scheduled', updatedAt: 9000, amountPaid: 0, studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 0 } } }),
      'cloud_sync',
    );
    assert.equal(zeroed.studentPayments?.s1?.amountPaid, 1600, 'N38: a newer 0-amount copy must not erase a recorded payment');
    assert.equal(zeroed.amountPaid, 1600);
  });

  // N39: queue expiry (30d), cap (newest 200), session_cancelled dedup.
  await check('N39: queue drops >30d events on load, caps at newest 200, dedups session_cancelled by lessonId', async () => {
    const now = Date.now();
    const seeded: any[] = [];
    for (let i = 0; i < 240; i++) {
      seeded.push({ id: `evt_seed_${i}`, type: 'lesson_updated', payload: { n: i }, timestamp: now - 60 * 60 * 1000, deviceId: 'local' });
    }
    for (let i = 0; i < 10; i++) {
      seeded.push({ id: `evt_old_${i}`, type: 'lesson_updated', payload: { n: i }, timestamp: now - 40 * 24 * 60 * 60 * 1000, deviceId: 'local' });
    }
    await storage.setItem('dl_sync_outgoing_events', seeded);
    const { syncEventQueue } = await import('../services/sync/syncEventQueue');
    const loaded = await syncEventQueue.getPendingEvents();
    assert.equal(loaded.length, 200, 'N39: 250 seeded events (10 expired) must load as the newest 200');
    assert.equal(loaded.some((e) => e.id.startsWith('evt_old_')), false, 'N39: events older than 30 days must be dropped');
    assert.equal(loaded.some((e) => e.id === 'evt_seed_239'), true, 'N39: the newest event must survive the cap');
    assert.equal(loaded.some((e) => e.id === 'evt_seed_0'), false, 'N39: the oldest fresh events must be capped off');
    await syncEventQueue.enqueue('session_cancelled', { lessonId: 'les_dup' }, 'local');
    await syncEventQueue.enqueue('session_cancelled', { lessonId: 'les_dup' }, 'local');
    const after = await syncEventQueue.getPendingEvents();
    assert.equal(after.filter((e) => e.type === 'session_cancelled' && e.payload?.lessonId === 'les_dup').length, 1, 'N39: cancelling the same lesson twice enqueues one event');
    assert.ok(after.length <= 200, 'N39: the queue must stay capped after enqueue');
  });

  // N40: widget schedule sync keeps only today ± 60 days, at most 300 entries.
  await check('N40: widget schedule sync drops old/future lessons and caps at 300', async () => {
    const fmt = (d: Date) => formatLocalDate(d);
    const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return fmt(d); };
    const mkLesson = (id: string, date: string): Lesson => ({
      id, date, time: '15:00', title: 'حصة', status: 'scheduled', groupId: 'g1', groupName: 'Freitag',
    } as Lesson);
    const inWindow = Array.from({ length: 200 }, (_, i) => mkLesson(`w${i}`, addDays(-30 + (i % 61))));
    const old = Array.from({ length: 100 }, (_, i) => mkLesson(`old${i}`, addDays(-200 - i)));
    const future = Array.from({ length: 100 }, (_, i) => mkLesson(`fut${i}`, addDays(200 + i)));
    await syncInteractiveScheduleToWidget([...inWindow, ...old, ...future], [], []);
    const stored = await Preferences.get({ key: 'widget_all_schedule_lessons' });
    const items = JSON.parse(stored.value || '[]');
    assert.equal(items.length, 200, 'N40: only the 200 in-window lessons are written');
    assert.equal(items.some((it: any) => it.id.startsWith('old')), false, 'N40: old lessons must not be written');
    assert.equal(items.some((it: any) => it.id.startsWith('fut')), false, 'N40: far-future lessons must not be written');
    const over = Array.from({ length: 400 }, (_, i) => mkLesson(`cap${i}`, addDays(i % 61)));
    await syncInteractiveScheduleToWidget(over, [], []);
    const capped = JSON.parse((await Preferences.get({ key: 'widget_all_schedule_lessons' })).value || '[]');
    assert.equal(capped.length, 300, 'N40: the schedule is capped at 300 entries');
  });

  // N41: free-text phone redaction is wired into stripPhoneKeys (source pin —
  // the function is internal to createMcpServer, so the behavioural check
  // lives in mcpServer.test.ts's export_backup runs, which this file does
  // not duplicate; the pin proves the redaction exists and is applied to
  // string values, not just phone-named keys).
  await check('N41: stripPhoneKeys redacts Egyptian phones + wa.me URLs in free-text string values', async () => {
    const src = readFileSync(join(root, 'src/api/mcpServer.ts'), 'utf8');
    assert.ok(src.includes('redactPhonesFromText'), 'N41: a free-text phone redactor must exist');
    assert.ok(src.includes('wa\\.me'), 'N41: wa.me URLs must be redacted');
    // P3-40: spaced/dashed/Arabic-Indic spellings too — the pattern is
    // built from digit/separator classes now, not one contiguous regex.
    assert.ok(src.includes('phonePattern'), 'N41: the Egyptian phone pattern must be used');
    assert.ok(
      src.includes("if (typeof value === 'string') return redactPhonesFromText(value);"),
      'N41: string values must pass through the redactor inside stripPhoneKeys',
    );
  });

  console.log(`✅ All Third-Pass W3 Tests Passed Successfully! (${passed} checks)`);
}

runTests().catch((err) => {
  console.error('Third-Pass W3 Test Failed:', err);
  process.exit(1);
});
