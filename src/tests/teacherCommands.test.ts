import assert from 'node:assert/strict';
import {
  TEACHER_COMMAND_TYPES,
  TYPE_LABELS_AR,
  getCreateLearningSetSummary,
  validateTeacherCommand,
  type TeacherCommandContext,
  type TeacherCommandDoc,
  type TeacherCommandResult,
  type TeacherCommandType,
} from '../shared/teacherCommands';
import { TeacherCommandInbox, type TeacherCommandStore } from '../services/teacherCommandListener';
import { buildTeacherCommandDetailLines } from '../components/TeacherCommandConfirmModal';

// Teacher command inbox — validator + listener state machine.
// Run with:
//   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/teacherCommands.test.ts
// No live Firestore: the inbox is driven with a fake store + fake executor.

console.log('--- Running Teacher Commands Unit Tests (MCP inbox) ---');

function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      process.stdout.write(`✓ ${name}\n`);
    });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const NOW = new Date('2026-12-03T06:00:00Z').getTime();
const RealDate = Date;
function freezeTime(): void {
  const Frozen = class extends RealDate {
    constructor(...args: any[]) {
      super(args.length > 0 ? args[0] : NOW);
    }
    static now(): number {
      return NOW;
    }
  } as unknown as typeof Date;
  (globalThis as any).Date = Frozen;
}
function unfreezeTime(): void {
  (globalThis as any).Date = RealDate;
}

type PayloadMap = Record<string, unknown>;

const VALID_PAYLOADS: Record<TeacherCommandType, PayloadMap> = {
  promote_students: {},
  change_group_time: { groupId: 'g1', weekday: 5, time: '15:00' },
  record_payment: { studentId: 's1', amount: 600 },
  create_homework: { setId: 'set1' },
  reschedule_lesson: { lessonId: 'l1', newDate: '2026-12-10' },
  cancel_lesson: { lessonId: 'l1' },
  add_student: { name: 'أحمد', grade: 'Grade 5', parentPhone: '01000000000' },
  prepare_parent_reports: {},
  generate_certificate: { studentId: 's1' },
  move_student_to_group: { studentId: 's1', toGroupId: 'g2' },
  assign_course_lesson: { lessonId: 'c1' },
  extend_homework_deadline: { assignmentId: 'a1', newDueDate: '2026-12-15' },
  open_level_for_student: { studentId: 's1', level: 'B1' },
  regenerate_portal_link: { studentId: 's1' },
  send_payment_reminder: { studentId: 's1' },
  block_date: { date: '2026-12-25' },
  create_learning_set: {
    title: 'Tiere',
    type: 'vocab',
    level: 'A1',
    words: [
      { de: 'Hund', ar: 'كلب', article: 'der' },
      { de: 'Katze', ar: 'قطة', article: 'die' },
      { de: 'Vogel', ar: 'طائر', article: 'der' },
      { de: 'Fisch', ar: 'سمكة', article: 'der' },
      { de: 'Pferd', ar: 'حصان', article: 'das' },
      { de: 'Maus', ar: 'فأر', article: 'die' },
    ],
  },
  update_payment_record: { recordId: 'p1', amount: 1200 },
  delete_payment_record: { recordId: 'p1' },
  update_student: { studentId: 's1', name: 'أحمد' },
  cancel_pending_command: { targetCommandId: 'cmd-other' },
};

function makeDoc(
  type: TeacherCommandType,
  payload: PayloadMap,
  overrides: Partial<TeacherCommandDoc> = {},
): TeacherCommandDoc {
  return {
    id: `cmd-${type}`,
    type,
    payload,
    status: 'pending',
    createdAt: '2026-12-03T05:00:00.000Z',
    expiresAt: '2026-12-04T05:00:00.000Z',
    createdBy: 'mcp-server',
    ownerUid: 'teacher-uid-1',
    ...overrides,
  };
}

const fakeCtx = {} as unknown as TeacherCommandContext;

class FakeStore implements TeacherCommandStore {
  onDocs: ((docs: TeacherCommandDoc[]) => void) | null = null;
  writes: { id: string; status: 'applied' | 'rejected' | 'failed'; result: TeacherCommandResult }[] = [];
  subscribeCalls = 0;
  /** Live docs by id — what getCommand() re-reads (push 19 G10). */
  private live = new Map<string, TeacherCommandDoc>();

  subscribe(onDocs: (docs: TeacherCommandDoc[]) => void): () => void {
    this.onDocs = onDocs;
    this.subscribeCalls += 1;
    return () => {
      this.onDocs = null;
    };
  }

  async updateStatus(
    id: string,
    status: 'applied' | 'rejected' | 'failed',
    result: TeacherCommandResult,
  ): Promise<void> {
    this.writes.push({ id, status, result });
  }

  async getCommand(id: string): Promise<TeacherCommandDoc | null> {
    return this.live.get(id) ?? null;
  }

  /** Change what the next getCommand() re-read returns for a doc. */
  setLiveDoc(doc: TeacherCommandDoc): void {
    this.live.set(doc.id, doc);
  }

  /** Make the next getCommand() re-read report the doc as missing. */
  removeLiveDoc(id: string): void {
    this.live.delete(id);
  }

  emit(docs: TeacherCommandDoc[]): void {
    for (const d of docs) this.live.set(d.id, d);
    assert.ok(this.onDocs, 'store not subscribed');
    this.onDocs(docs);
  }
}

function fakeExecutor(result: TeacherCommandResult = { ok: true, message: 'done' }) {
  const calls: TeacherCommandDoc[] = [];
  const fn = async (cmd: TeacherCommandDoc, _ctx: TeacherCommandContext): Promise<TeacherCommandResult> => {
    calls.push(cmd);
    return result;
  };
  return { fn, calls };
}

async function main(): Promise<void> {
  freezeTime();
  try {
    // ------------------------------------------------------------ validator
    console.log('\n[validator]');

    await check('all 21 whitelisted types have an Arabic label', () => {
      for (const type of TEACHER_COMMAND_TYPES) {
        assert.ok(TYPE_LABELS_AR[type], `missing label for ${type}`);
        assert.ok(TYPE_LABELS_AR[type].trim().length > 0);
      }
    });

    await check('valid command accepted for every one of the 21 types', () => {
      for (const type of TEACHER_COMMAND_TYPES) {
        const v = validateTeacherCommand(makeDoc(type, VALID_PAYLOADS[type]));
        assert.deepEqual(v, { ok: true }, `type ${type} should validate: ${JSON.stringify(v)}`);
      }
    });

    await check('unknown type rejected', () => {
      const v = validateTeacherCommand(makeDoc('promote_students', {}, { type: 'delete_everything' as any }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'unknown_type');
    });

    await check('expired command rejected with reason expired', () => {
      const v = validateTeacherCommand(
        makeDoc('change_group_time', VALID_PAYLOADS.change_group_time, {
          expiresAt: '2026-12-02T05:00:00.000Z',
        }),
      );
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'expired');
    });

    await check('malformed payload (non-object) rejected', () => {
      const v = validateTeacherCommand(makeDoc('cancel_lesson', 'nope' as any));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'invalid_payload');
    });

    await check('missing required field rejected for every type that has one', () => {
      const noRequired: TeacherCommandType[] = ['promote_students', 'prepare_parent_reports'];
      for (const type of TEACHER_COMMAND_TYPES) {
        if (noRequired.includes(type)) continue;
        const v = validateTeacherCommand(makeDoc(type, {}));
        assert.equal(v.ok, false, `type ${type} with {} payload should fail`);
        const reason = (v as { reason: string }).reason;
        assert.ok(
          reason.startsWith('missing_field:') || reason === 'zero_amount_never_paid',
          `type ${type}: unexpected reason ${reason}`,
        );
      }
    });

    await check('record_payment with amount 0 rejected (never paid on 0)', () => {
      const v = validateTeacherCommand(makeDoc('record_payment', { studentId: 's1', amount: 0 }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'zero_amount_never_paid');
    });

    await check('create_learning_set above A2 rejected', () => {
      const v = validateTeacherCommand(
        makeDoc('create_learning_set', { ...VALID_PAYLOADS.create_learning_set, level: 'B1' }),
      );
      assert.equal(v.ok, false);
    });

    await check('create_learning_set with 201 words rejected', () => {
      const words = Array.from({ length: 201 }, (_, i) => ({ de: `Wort${i}` }));
      const v = validateTeacherCommand(makeDoc('create_learning_set', { ...VALID_PAYLOADS.create_learning_set, words }));
      assert.equal(v.ok, false);
    });

    await check('non-pending status rejected', () => {
      const v = validateTeacherCommand(makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { status: 'applied' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'not_pending');
    });

    await check('missing ownerUid rejected', () => {
      const v = validateTeacherCommand(makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { ownerUid: '' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_owner');
    });

    // ------------------------------------------------- push 19 validation
    await check('update_payment_record: neither amount nor paidDate rejected', () => {
      const v = validateTeacherCommand(makeDoc('update_payment_record', { recordId: 'p1' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:amount_or_paidDate');
    });

    await check('update_payment_record: negative amount rejected', () => {
      const v = validateTeacherCommand(makeDoc('update_payment_record', { recordId: 'p1', amount: -5 }));
      assert.equal(v.ok, false);
    });

    await check('update_student: no fields to change rejected', () => {
      const v = validateTeacherCommand(makeDoc('update_student', { studentId: 's1' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:updates');
    });

    await check('update_student: unknown paymentPlan rejected', () => {
      const v = validateTeacherCommand(
        makeDoc('update_student', { studentId: 's1', paymentPlan: 'yearly' }),
      );
      assert.equal(v.ok, false);
    });

    await check('cancel_pending_command: self-cancel rejected', () => {
      const doc = makeDoc('cancel_pending_command', { targetCommandId: 'cmd-other' });
      const v = validateTeacherCommand(
        makeDoc('cancel_pending_command', { targetCommandId: doc.id }, { id: doc.id }),
      );
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'self_cancel');
    });

    await check('create_learning_set summary: first 5 words, word count, shape', () => {
      const summary = getCreateLearningSetSummary(VALID_PAYLOADS.create_learning_set);
      assert.ok(summary);
      assert.equal(summary.title, 'Tiere');
      assert.equal(summary.type, 'vocab');
      assert.equal(summary.level, 'A1');
      assert.equal(summary.wordCount, 6);
      assert.deepEqual(summary.firstWords, ['der Hund', 'die Katze', 'der Vogel', 'der Fisch', 'das Pferd']);
    });

    // ------------------------------------------------- listener state machine
    console.log('\n[listener]');

    await check('oldest-first ordering: pending is the earliest createdAt', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, {
          id: 'cmd-new',
          createdAt: '2026-12-03T05:30:00.000Z',
        }),
        makeDoc('change_group_time', VALID_PAYLOADS.change_group_time, {
          id: 'cmd-old',
          createdAt: '2026-12-03T04:00:00.000Z',
        }),
      ]);
      await flush();
      assert.equal(inbox.queueCount, 2);
      assert.equal(inbox.pending?.id, 'cmd-old');
      inbox.stop();
    });

    await check('approve executes once and writes applied + result', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor({ ok: true, message: 'group time updated' });
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([makeDoc('change_group_time', VALID_PAYLOADS.change_group_time, { id: 'cmd-1' })]);
      await flush();
      await inbox.approve();
      assert.equal(exec.calls.length, 1);
      assert.equal(exec.calls[0].id, 'cmd-1');
      assert.deepEqual(store.writes, [
        { id: 'cmd-1', status: 'applied', result: { ok: true, message: 'group time updated' } },
      ]);
      assert.equal(inbox.pending, null);
      assert.equal(inbox.queueCount, 0);
      inbox.stop();
    });

    await check('approve advances to the next pending command', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-1', createdAt: '2026-12-03T04:00:00.000Z' }),
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-2', createdAt: '2026-12-03T05:00:00.000Z' }),
      ]);
      await flush();
      await inbox.approve();
      assert.equal(inbox.pending?.id, 'cmd-2');
      assert.equal(inbox.queueCount, 1);
      inbox.stop();
    });

    await check('reject writes rejected and never executes', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-1' })]);
      await flush();
      await inbox.reject();
      assert.equal(exec.calls.length, 0);
      assert.deepEqual(store.writes, [
        { id: 'cmd-1', status: 'rejected', result: { ok: false, message: 'rejected by teacher' } },
      ]);
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('expired doc marked failed without executing, never shown', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, {
          id: 'cmd-expired',
          expiresAt: '2026-12-02T05:00:00.000Z',
        }),
      ]);
      await flush();
      assert.equal(exec.calls.length, 0);
      assert.equal(inbox.pending, null);
      assert.equal(inbox.queueCount, 0);
      assert.deepEqual(store.writes, [
        { id: 'cmd-expired', status: 'failed', result: { ok: false, message: 'expired' } },
      ]);
      inbox.stop();
    });

    await check('invalid-type doc marked failed without executing', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-bad', type: 'nuke_all' as any })]);
      await flush();
      assert.equal(exec.calls.length, 0);
      assert.equal(inbox.pending, null);
      assert.equal(store.writes[0]?.status, 'failed');
      assert.ok(store.writes[0]?.result.message.includes('unknown_type'));
      inbox.stop();
    });

    await check('executor throwing → status failed, queue advances', async () => {
      const store = new FakeStore();
      const throwing = async (): Promise<TeacherCommandResult> => {
        throw new Error('boom');
      };
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: throwing });
      inbox.start();
      store.emit([makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-1' })]);
      await flush();
      await inbox.approve();
      assert.equal(store.writes.length, 1);
      assert.equal(store.writes[0].status, 'failed');
      assert.equal(store.writes[0].result.message, 'boom');
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('executor returning ok:false → status failed', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor({ ok: false, message: 'student not found' });
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      store.emit([makeDoc('record_payment', VALID_PAYLOADS.record_payment, { id: 'cmd-1' })]);
      await flush();
      await inbox.approve();
      assert.deepEqual(store.writes, [
        { id: 'cmd-1', status: 'failed', result: { ok: false, message: 'student not found' } },
      ]);
      inbox.stop();
    });

    await check('a doc already applied is never executed twice (stale re-delivery)', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      const doc = makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-1' });
      store.emit([doc]);
      await flush();
      await inbox.approve();
      assert.equal(exec.calls.length, 1);
      // Stale snapshot re-delivers the same doc still marked pending.
      store.emit([doc]);
      await flush();
      assert.equal(exec.calls.length, 1);
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('approve/reject with an empty queue are no-ops', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      await inbox.approve();
      await inbox.reject();
      assert.equal(exec.calls.length, 0);
      assert.equal(store.writes.length, 0);
      inbox.stop();
    });

    // ------------------------------------------------- push 19: G10 re-read
    await check('G10: already-applied doc is skipped without executing', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      const doc = makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson);
      store.emit([doc]);
      await flush();
      assert.equal(inbox.pending?.id, doc.id);
      // Another device applied it while the card was on screen.
      store.setLiveDoc({ ...doc, status: 'applied' });
      await inbox.approve();
      assert.equal(exec.calls.length, 0);
      assert.equal(store.writes.length, 0);
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('G10: missing doc is skipped without executing', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      const doc = makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson);
      store.emit([doc]);
      await flush();
      assert.equal(inbox.pending?.id, doc.id);
      store.removeLiveDoc(doc.id);
      await inbox.approve();
      assert.equal(exec.calls.length, 0);
      assert.equal(store.writes.length, 0);
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('G10: pending doc executes after the re-read confirms it', async () => {
      const store = new FakeStore();
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store, executor: exec.fn });
      inbox.start();
      const doc = makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson);
      store.emit([doc]);
      await flush();
      await inbox.approve();
      assert.equal(exec.calls.length, 1);
      assert.equal(store.writes.length, 1);
      assert.equal(store.writes[0].status, 'applied');
      assert.equal(inbox.pending, null);
      inbox.stop();
    });

    await check('G10: store without getCommand keeps the old behaviour (executes)', async () => {
      const writes: { id: string; status: string; result: TeacherCommandResult }[] = [];
      let onDocs: ((docs: TeacherCommandDoc[]) => void) | null = null;
      const legacyStore: TeacherCommandStore = {
        subscribe(fn) {
          onDocs = fn;
          return () => {
            onDocs = null;
          };
        },
        async updateStatus(id, status, result) {
          writes.push({ id, status, result });
        },
      };
      const exec = fakeExecutor();
      const inbox = new TeacherCommandInbox(fakeCtx, { store: legacyStore, executor: exec.fn });
      inbox.start();
      assert.ok(onDocs, 'legacy store not subscribed');
      (onDocs as (docs: TeacherCommandDoc[]) => void)([
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson),
      ]);
      await flush();
      await inbox.approve();
      assert.equal(exec.calls.length, 1);
      assert.equal(writes.length, 1);
      assert.equal(writes[0].status, 'applied');
      inbox.stop();
    });

    // ------------------------------------------------- push 19: modal cards
    console.log('\n[modal detail lines]');
    const modalCtx = {
      students: [
        { id: 's1', name: 'علي', parentPhone: '01000000001', customBundlePrice: 1600, paymentPlan: '4_lessons', bundleSize: 4 },
      ],
      groups: [{ id: 'g1', name: 'Freitag' }],
      lessons: [{ id: 'l1', date: '2026-12-04', time: '15:00', groupName: 'Freitag', title: 'حصة' }],
      payments: [
        {
          id: 'p1',
          studentId: 's1',
          studentName: 'علي',
          groupId: 'g1',
          groupName: 'Freitag',
          amountDue: 1600,
          amountPaid: 1600,
          status: 'paid',
          paidDate: '2026-11-30',
          dueDate: '2026-11-30',
          lessonIds: ['l1'],
        },
      ],
    } as unknown as Parameters<typeof buildTeacherCommandDetailLines>[1];

    await check('modal: update_payment_record shows facts, old → new + consequence', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('update_payment_record', { recordId: 'p1', amount: 1200 }),
        modalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('علي'), 'student name, not just the id');
      assert.ok(text.includes('1600'), 'old amount shown');
      assert.ok(text.includes('1200'), 'new amount shown');
      assert.ok(text.includes('جزئي'), 'partial consequence shown');
      assert.ok(!text.includes('p1'), 'no raw record id on the card');
    });

    await check('modal: delete_payment_record shows student, amount, lesson date + unpaid consequence', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('delete_payment_record', { recordId: 'p1' }),
        modalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('علي'));
      assert.ok(text.includes('1600'));
      assert.ok(text.includes('2026-12-04'), 'affected lesson date shown');
      assert.ok(text.includes('غير مدفوعة'));
    });

    await check('modal: update_student shows one old → new line per field', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('update_student', { studentId: 's1', name: 'علي أحمد', packagePrice: 1800 }),
        modalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('علي أحمد'), 'new name shown');
      assert.ok(text.includes('1600'), 'old price shown');
      assert.ok(text.includes('1800'), 'new price shown');
      assert.ok(text.includes('الدورات القادمة'), 'price line notes where it applies');
    });

    await check('modal: cancel_pending_command shows target facts, raw id only as fallback', () => {
      const withSummary = buildTeacherCommandDetailLines(
        makeDoc('cancel_pending_command', {
          targetCommandId: 'cmd_target_1',
          targetSummary: { type: 'record_payment', studentName: 'علي', createdAt: '2026-12-03T05:00:00.000Z' },
        }),
        modalCtx,
      );
      const withText = withSummary.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(withText.includes('تسجيل دفع'), 'target type label shown');
      assert.ok(withText.includes('علي'), 'target student shown');
      assert.ok(!withText.includes('cmd_target_1'), 'raw id hidden when the summary exists');
      const fallback = buildTeacherCommandDetailLines(
        makeDoc('cancel_pending_command', { targetCommandId: 'cmd_target_1' }),
        modalCtx,
      );
      const fallbackText = fallback.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(fallbackText.includes('cmd_target_1'), 'raw id shown when no summary was embedded');
    });
  } finally {
    unfreezeTime();
  }
}

main()
  .then(() => {
    console.log('\nAll teacher command tests passed.');
  })
  .catch((err) => {
    console.error('\nTeacher command tests FAILED:', err);
    process.exit(1);
  });
