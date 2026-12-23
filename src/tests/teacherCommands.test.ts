import assert from 'node:assert/strict';
import {
  TEACHER_COMMAND_TYPES,
  TYPE_LABELS_AR,
  getCreateLearningSetSummary,
  getSetCommandSummary,
  validateTeacherCommand,
  type TeacherCommandContext,
  type TeacherCommandDoc,
  type TeacherCommandResult,
  type TeacherCommandType,
} from '../shared/teacherCommands';
import { TeacherCommandInbox, type TeacherCommandStore, type DecidedCommandRecord } from '../services/teacherCommandListener';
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
  add_student: { name: 'أحمد', grade: 'Grade 5', groupId: 'g1', certificateName: 'Ahmed Ali', parentPhone: '01000000000' },
  prepare_parent_reports: {},
  generate_certificate: { studentId: 's1' },
  move_student_to_group: { studentId: 's1', toGroupId: 'g2' },
  extend_homework_deadline: { assignmentId: 'a1', newDueDate: '2026-12-15' },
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
  create_set: { name: 'Tiere', grade: 'Grade 5', lesson: 'Lektion 1' },
  update_set: { setId: 'set1', name: 'Tiere neu' },
  add_set_words: {
    setId: 'set1',
    words: [{ german: 'Hund', arabic: 'كلب', article: 'der' }],
  },
  update_set_word: { setId: 'set1', wordId: 'w1', german: 'Katze', article: 'die' },
  delete_set_word: { setId: 'set1', wordId: 'w1' },
  update_payment_record: { recordId: 'p1', amount: 1200 },
  delete_payment_record: { recordId: 'p1' },
  update_student: { studentId: 's1', name: 'أحمد' },
  cancel_pending_command: { targetCommandId: 'cmd-other' },
  complete_lesson: { lessonId: 'l1', attendance: { s1: 'present', s2: 'absent' } },
  publish_portal_snapshot: { studentId: 's1' },
  add_lesson: { groupId: 'g1', date: '2026-12-05', time: '17:00' },
  delete_lesson: { lessonId: 'l1' },
  edit_group: { groupId: 'g1', sessionCount: 8 },
  set_lesson_session_number: { lessonId: 'l1', sessionNumber: 3 },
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
    createdBy: 'muse',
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

    await check('all 30 whitelisted types have an Arabic label', () => {
      for (const type of TEACHER_COMMAND_TYPES) {
        assert.ok(TYPE_LABELS_AR[type], `missing label for ${type}`);
        assert.ok(TYPE_LABELS_AR[type].trim().length > 0);
      }
    });

    await check('valid command accepted for every one of the 30 types', () => {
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

    await check('add_student: groupId required (MCP8 A1)', () => {
      const v = validateTeacherCommand(
        makeDoc('add_student', { name: 'أحمد', grade: 'Grade 5', certificateName: 'Ahmed Ali', parentPhone: '01000000000' }),
      );
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:groupId');
    });

    await check('add_student: certificateName required (MCP8 A2)', () => {
      const v = validateTeacherCommand(
        makeDoc('add_student', { name: 'أحمد', grade: 'Grade 5', groupId: 'g1', parentPhone: '01000000000' }),
      );
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:certificateName');
    });

    await check('add_student: full payload with optional fields accepted; bad gender/recurrence rejected (MCP8 A4)', () => {
      assert.deepEqual(
        validateTeacherCommand(
          makeDoc('add_student', {
            ...VALID_PAYLOADS.add_student,
            parentName: 'أبو أحمد',
            gender: 'male',
            scheduleRecurrence: 'biweekly_a',
            notes: 'ملاحظة',
          }),
        ),
        { ok: true },
      );
      const badGender = validateTeacherCommand(
        makeDoc('add_student', { ...VALID_PAYLOADS.add_student, gender: 'other' }),
      );
      assert.equal(badGender.ok, false);
      assert.equal((badGender as { reason: string }).reason, 'missing_field:gender');
      const badRecurrence = validateTeacherCommand(
        makeDoc('add_student', { ...VALID_PAYLOADS.add_student, scheduleRecurrence: 'daily' }),
      );
      assert.equal(badRecurrence.ok, false);
      assert.equal((badRecurrence as { reason: string }).reason, 'missing_field:scheduleRecurrence');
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

    // ------------------------------------------------- sets commands (W3)
    await check('create_set: valid accepted; missing name/grade/lesson rejected', () => {
      assert.deepEqual(validateTeacherCommand(makeDoc('create_set', VALID_PAYLOADS.create_set)), { ok: true });
      for (const field of ['name', 'grade', 'lesson'] as const) {
        const bad = { ...VALID_PAYLOADS.create_set };
        delete (bad as Record<string, unknown>)[field];
        const v = validateTeacherCommand(makeDoc('create_set', bad));
        assert.equal(v.ok, false);
        assert.equal((v as { reason: string }).reason, `missing_field:${field}`, `field ${field}`);
      }
    });

    await check('update_set: one field accepted; no fields rejected; empty name rejected', () => {
      assert.deepEqual(validateTeacherCommand(makeDoc('update_set', { setId: 'set1', grade: 'Grade 6' })), {
        ok: true,
      });
      const v = validateTeacherCommand(makeDoc('update_set', { setId: 'set1' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:updates');
      const v2 = validateTeacherCommand(makeDoc('update_set', { setId: 'set1', name: '  ' }));
      assert.equal(v2.ok, false);
      assert.equal((v2 as { reason: string }).reason, 'missing_field:name');
    });

    await check('add_set_words: 0/201 words rejected; word without german rejected', () => {
      assert.deepEqual(validateTeacherCommand(makeDoc('add_set_words', VALID_PAYLOADS.add_set_words)), {
        ok: true,
      });
      const zero = validateTeacherCommand(makeDoc('add_set_words', { setId: 'set1', words: [] }));
      assert.equal(zero.ok, false);
      assert.equal((zero as { reason: string }).reason, 'missing_field:words');
      const many = Array.from({ length: 201 }, (_, i) => ({ german: `Wort${i}` }));
      assert.equal(validateTeacherCommand(makeDoc('add_set_words', { setId: 'set1', words: many })).ok, false);
      const noGerman = validateTeacherCommand(
        makeDoc('add_set_words', { setId: 'set1', words: [{ arabic: 'كلب' }] }),
      );
      assert.equal(noGerman.ok, false);
      assert.equal((noGerman as { reason: string }).reason, 'missing_field:words.german');
      const missingSet = validateTeacherCommand(makeDoc('add_set_words', { words: [{ german: 'Hund' }] }));
      assert.equal(missingSet.ok, false);
      assert.equal((missingSet as { reason: string }).reason, 'missing_field:setId');
    });

    await check('update_set_word: valid accepted; no fields rejected; empty german rejected', () => {
      assert.deepEqual(
        validateTeacherCommand(makeDoc('update_set_word', VALID_PAYLOADS.update_set_word)),
        { ok: true },
      );
      const v = validateTeacherCommand(makeDoc('update_set_word', { setId: 'set1', wordId: 'w1' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:updates');
      const v2 = validateTeacherCommand(
        makeDoc('update_set_word', { setId: 'set1', wordId: 'w1', german: ' ' }),
      );
      assert.equal(v2.ok, false);
      assert.equal((v2 as { reason: string }).reason, 'missing_field:german');
      // An arabic-only change is a valid update.
      assert.deepEqual(
        validateTeacherCommand(makeDoc('update_set_word', { setId: 'set1', wordId: 'w1', arabic: 'قطة' })),
        { ok: true },
      );
    });

    await check('delete_set_word: valid accepted; missing wordId rejected', () => {
      assert.deepEqual(
        validateTeacherCommand(makeDoc('delete_set_word', VALID_PAYLOADS.delete_set_word)),
        { ok: true },
      );
      const v = validateTeacherCommand(makeDoc('delete_set_word', { setId: 'set1' }));
      assert.equal(v.ok, false);
      assert.equal((v as { reason: string }).reason, 'missing_field:wordId');
    });

    // One device set for the summary resolver: title + 2 words.
    const resolveSet = (setId: string) => {
      if (setId !== 'set1') return undefined;
      return {
        title: 'Tiere',
        wordCount: 2,
        words: [
          { id: 'w1', german: 'Hund', article: 'der' },
          { id: 'w2', german: 'Katze', article: 'die' },
        ],
      };
    };

    await check('set summary: create_set shows name, 0 words, no first word', () => {
      const s = getSetCommandSummary('create_set', VALID_PAYLOADS.create_set);
      assert.ok(s);
      assert.equal(s.setName, 'Tiere');
      assert.equal(s.wordCount, 0);
      assert.equal(s.firstWord, undefined);
      assert.equal(s.resolved, true);
    });

    await check('set summary: update_set resolves name, count, first word', () => {
      const s = getSetCommandSummary('update_set', { setId: 'set1', name: 'Tiere neu' }, resolveSet);
      assert.ok(s);
      assert.equal(s.setName, 'Tiere');
      assert.equal(s.wordCount, 2);
      assert.equal(s.firstWord, 'der Hund');
      assert.equal(s.resolved, true);
      assert.deepEqual(s.updates, { name: 'Tiere neu' });
    });

    await check('set summary: add_set_words shows added count, first added word, resulting count', () => {
      const s = getSetCommandSummary(
        'add_set_words',
        { setId: 'set1', words: [{ german: 'Vogel', article: 'der' }, { german: 'Fisch' }] },
        resolveSet,
      );
      assert.ok(s);
      assert.equal(s.setName, 'Tiere');
      assert.equal(s.addedCount, 2);
      assert.equal(s.wordCount, 4);
      assert.equal(s.firstWord, 'der Vogel');
    });

    await check('set summary: update_set_word shows the new word article-prefixed', () => {
      const s = getSetCommandSummary(
        'update_set_word',
        { setId: 'set1', wordId: 'w1', german: 'Katze', article: 'die' },
        resolveSet,
      );
      assert.ok(s);
      assert.equal(s.word, 'die Katze');
      assert.equal(s.setName, 'Tiere');
      assert.equal(s.wordCount, 2);
      assert.equal(s.firstWord, 'der Hund');
    });

    await check('set summary: update_set_word without german falls back to the stored word', () => {
      const s = getSetCommandSummary(
        'update_set_word',
        { setId: 'set1', wordId: 'w2', arabic: 'قطة' },
        resolveSet,
      );
      assert.ok(s);
      assert.equal(s.word, 'die Katze');
    });

    await check('set summary: delete_set_word shows the word being deleted', () => {
      const s = getSetCommandSummary('delete_set_word', { setId: 'set1', wordId: 'w1' }, resolveSet);
      assert.ok(s);
      assert.equal(s.word, 'der Hund');
      assert.equal(s.setName, 'Tiere');
      assert.equal(s.wordCount, 2);
      assert.equal(s.firstWord, 'der Hund');
    });

    await check('set summary: unresolved set falls back to the raw setId', () => {
      const s = getSetCommandSummary('update_set', { setId: 'set-missing', name: 'X' }, resolveSet);
      assert.ok(s);
      assert.equal(s.setName, 'set-missing');
      assert.equal(s.wordCount, null);
      assert.equal(s.firstWord, undefined);
      assert.equal(s.resolved, false);
      const del = getSetCommandSummary('delete_set_word', { setId: 'set-missing', wordId: 'w1' }, resolveSet);
      assert.ok(del);
      assert.equal(del.setName, 'set-missing');
      assert.equal(del.word, undefined);
      assert.equal(del.resolved, false);
    });

    await check('set summary: null for wrong shapes', () => {
      assert.equal(getSetCommandSummary('create_set', null), null);
      assert.equal(getSetCommandSummary('create_set', []), null);
      assert.equal(getSetCommandSummary('create_set', {}), null);
      assert.equal(getSetCommandSummary('create_set', { name: '  ', grade: 'Grade 5', lesson: 'L1' }), null);
      assert.equal(getSetCommandSummary('update_set', { name: 'X' }), null);
      assert.equal(getSetCommandSummary('add_set_words', { setId: 'set1', words: [] }), null);
      assert.equal(getSetCommandSummary('add_set_words', { setId: 'set1', words: [{ arabic: 'كلب' }] }), null);
      assert.equal(getSetCommandSummary('update_set_word', { setId: 'set1' }), null);
      assert.equal(getSetCommandSummary('delete_set_word', { setId: 'set1' }), null);
      assert.equal(getSetCommandSummary('cancel_lesson' as any, { lessonId: 'l1' }), null);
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
          expiresAt: '2026-12-04T04:00:00.000Z',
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
        makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { id: 'cmd-1', createdAt: '2026-12-03T04:00:00.000Z', expiresAt: '2026-12-04T04:00:00.000Z' }),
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

    // ------------------------------------- decided cards never reappear
    console.log('\n[decided cards never reappear after restart/update]');
    await check('approved card with denied write-back does not reappear after restart', async () => {
      // Shared persisted registry across "app runs".
      let saved: Record<string, DecidedCommandRecord> = {};
      const decidedStore = {
        load: () => ({ ...saved }),
        save: (r: Record<string, DecidedCommandRecord>) => { saved = { ...r }; },
      };
      const doc = makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson, { idempotencyKey: 'auto:test' });
      // Run 1: write-back denied (the idempotencyKey rules bug).
      const store1 = new FakeStore();
      store1.updateStatus = async () => { throw new Error('PERMISSION_DENIED'); };
      const exec1 = fakeExecutor();
      const inbox1 = new TeacherCommandInbox(fakeCtx, { store: store1, executor: exec1.fn, decidedStore });
      inbox1.start();
      store1.emit([doc]);
      await flush();
      assert.equal(inbox1.pending?.id, doc.id);
      await inbox1.approve();
      assert.equal(exec1.calls.length, 1);
      assert.equal(saved[doc.id]?.status, 'applied', 'decision persisted before write-back');
      inbox1.stop();
      // Run 2 (after update): doc still 'pending' in Firestore.
      const store2 = new FakeStore();
      const exec2 = fakeExecutor();
      const inbox2 = new TeacherCommandInbox(fakeCtx, { store: store2, executor: exec2.fn, decidedStore });
      inbox2.start();
      store2.emit([doc]);
      await flush();
      assert.equal(inbox2.pending, null, 'decided card must not reappear');
      assert.equal(inbox2.queueCount, 0);
      assert.equal(exec2.calls.length, 0, 'never re-executed');
      assert.equal(store2.writes.length, 1, 'write-back retried so the doc drains');
      assert.equal(store2.writes[0].status, 'applied');
      inbox2.stop();
    });

    await check('rejected card does not reappear after restart', async () => {
      let saved: Record<string, DecidedCommandRecord> = {};
      const decidedStore = {
        load: () => ({ ...saved }),
        save: (r: Record<string, DecidedCommandRecord>) => { saved = { ...r }; },
      };
      const doc = makeDoc('edit_group', VALID_PAYLOADS.edit_group, { idempotencyKey: 'auto:test2' });
      const store1 = new FakeStore();
      store1.updateStatus = async () => { throw new Error('PERMISSION_DENIED'); };
      const inbox1 = new TeacherCommandInbox(fakeCtx, { store: store1, executor: fakeExecutor().fn, decidedStore });
      inbox1.start();
      store1.emit([doc]);
      await flush();
      await inbox1.reject();
      assert.equal(saved[doc.id]?.status, 'rejected');
      inbox1.stop();
      const store2 = new FakeStore();
      const inbox2 = new TeacherCommandInbox(fakeCtx, { store: store2, executor: fakeExecutor().fn, decidedStore });
      inbox2.start();
      store2.emit([doc]);
      await flush();
      assert.equal(inbox2.pending, null, 'rejected card must not reappear');
      assert.equal(store2.writes[0]?.status, 'rejected', 'rejected write-back retried');
      inbox2.stop();
    });

    await check('genuinely pending new command still shows', async () => {
      const store = new FakeStore();
      const inbox = new TeacherCommandInbox(fakeCtx, {
        store,
        executor: fakeExecutor().fn,
        decidedStore: { load: () => ({}), save: () => {} },
      });
      inbox.start();
      store.emit([makeDoc('cancel_lesson', VALID_PAYLOADS.cancel_lesson)]);
      await flush();
      assert.ok(inbox.pending, 'new pending command shows its card');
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

    // Same ctx plus the device's own sets (via ctx.app.lernstudioSets —
    // the modal reads the sets the AppContext already carries).
    const setsModalCtx = {
      ...modalCtx,
      app: {
        lernstudioSets: [
          {
            id: 'set1',
            title: 'Tiere',
            level: 'A1',
            topic: 'Tiere',
            difficulty: 'easy',
            items: [
              { id: 'w1', german: 'Hund', arabic: 'كلب', article: 'der' },
              { id: 'w2', german: 'Katze', arabic: 'قطة', article: 'die' },
            ],
            createdAt: '2026-12-01',
            updatedAt: 0,
          },
        ],
      },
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

    await check('modal: create_set shows name, grade, lesson, 0 words', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('create_set', VALID_PAYLOADS.create_set),
        modalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('Tiere'), 'set name shown');
      assert.ok(text.includes('Grade 5'), 'grade shown');
      assert.ok(text.includes('Lektion 1'), 'lesson shown');
      assert.ok(text.includes('0'), '0 words shown');
    });

    await check('modal: update_set shows resolved set name, count, first word, new name', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('update_set', { setId: 'set1', name: 'Tiere neu' }),
        setsModalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('Tiere'), 'resolved set name shown');
      assert.ok(text.includes('2'), 'current word count shown');
      assert.ok(text.includes('der Hund'), 'first word shown');
      assert.ok(text.includes('Tiere neu'), 'new name shown');
    });

    await check('modal: update_set with an unknown set falls back to the setId', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('update_set', { setId: 'set-gone', name: 'X' }),
        setsModalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('set-gone'), 'raw setId shown when the set is not on the device');
      assert.ok(text.includes('غير موجود'), 'missing-set note shown');
    });

    await check('modal: add_set_words shows set name, added + resulting count, first added word', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('add_set_words', {
          setId: 'set1',
          words: [
            { german: 'Vogel', article: 'der' },
            { german: 'Fisch', article: 'der' },
          ],
        }),
        setsModalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('Tiere'), 'resolved set name shown');
      assert.ok(text.includes('der Vogel'), 'first added word shown');
      assert.ok(text.includes('4'), 'resulting count 2 + 2 shown');
    });

    await check('modal: update_set_word shows the changed word article-prefixed', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('update_set_word', { setId: 'set1', wordId: 'w1', german: 'Katze', article: 'die' }),
        setsModalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('Tiere'), 'resolved set name shown');
      assert.ok(text.includes('die Katze'), 'new word article-prefixed shown');
      assert.ok(text.includes('der Hund'), 'first word of the set shown');
    });

    await check('modal: delete_set_word shows the word being deleted', () => {
      const lines = buildTeacherCommandDetailLines(
        makeDoc('delete_set_word', { setId: 'set1', wordId: 'w2' }),
        setsModalCtx,
      );
      const text = lines.map((l) => `${l.label}:${l.value}`).join(' | ');
      assert.ok(text.includes('Tiere'), 'resolved set name shown');
      assert.ok(text.includes('die Katze'), 'deleted word shown');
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
