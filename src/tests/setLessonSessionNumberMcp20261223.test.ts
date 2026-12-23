import assert from 'node:assert/strict';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import {
  TEACHER_COMMAND_TYPES,
  TYPE_LABELS_AR,
  isTeacherCommandType,
  validateTeacherCommand,
  type TeacherCommandContext,
  type TeacherCommandDoc,
} from '../shared/teacherCommands';
import { buildTeacherCommandDetailLines } from '../components/TeacherCommandConfirmModal';
import { __writeToolDefsForTesting } from '../api/mcpServer';

// set_lesson_session_number (Abdo 2026-12-23): MCP queues, teacher taps
// the confirmation card, executor anchors via setLessonSessionNumberAnchor.

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}

const now = Date.now();
const doc = (payload: unknown, over: Record<string, unknown> = {}): TeacherCommandDoc =>
  ({
    id: 'cmd-session-1',
    type: 'set_lesson_session_number',
    payload,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600_000).toISOString(),
    createdBy: 'muse',
    ownerUid: 'teacher_1',
    ...over,
  }) as TeacherCommandDoc;

const lesson = {
  id: 'lesson-taleen-20261223',
  groupId: 'group-taleen',
  groupName: 'Taleen Private',
  studentName: 'Taleen Ahmed',
  title: 'Taleen Private',
  date: '2026-12-23',
  time: '20:00',
  sessionNumber: 1,
  totalSessionsInPackage: 8,
  status: 'scheduled',
} as never;
const group = { id: 'group-taleen', name: 'Taleen Private', sessionCount: 8 } as never;

function makeCtx(over: Partial<TeacherCommandContext> = {}) {
  const calls: unknown[][] = [];
  const ctx = {
    students: [],
    groups: [group],
    lessons: [lesson],
    payments: [],
    app: {},
    setLessonSessionNumberAnchor: (...args: unknown[]) => calls.push(args),
    ...over,
  } as unknown as TeacherCommandContext;
  return { ctx, calls };
}

await check('whitelisted with Arabic label + MCP write tool', () => {
  assert.equal(isTeacherCommandType('set_lesson_session_number'), true);
  assert.ok(TEACHER_COMMAND_TYPES.includes('set_lesson_session_number'));
  assert.equal(TYPE_LABELS_AR.set_lesson_session_number, 'ضبط رقم الحصة في الدورة');
  const def = __writeToolDefsForTesting.find((d) => d.type === 'set_lesson_session_number');
  assert.ok(def, 'MCP tool registered');
  assert.ok(def.description.includes('confirmation'));
  assert.ok(def.description.includes('NEVER changes money'));
});

await check('validator: 3/8 ok; 0, 53, 2.5, missing lesson refused', () => {
  assert.equal(validateTeacherCommand(doc({ lessonId: 'l1', sessionNumber: 3 })).ok, true);
  assert.equal(validateTeacherCommand(doc({ lessonId: 'l1', sessionNumber: 0 })).ok, false);
  assert.equal(validateTeacherCommand(doc({ lessonId: 'l1', sessionNumber: 53 })).ok, false);
  assert.equal(validateTeacherCommand(doc({ lessonId: 'l1', sessionNumber: 2.5 })).ok, false);
  assert.equal(validateTeacherCommand(doc({ sessionNumber: 3 })).ok, false);
});

await check('card shows lesson, old 1/8 -> new 3/8, money untouched', () => {
  const { ctx } = makeCtx();
  const lines = buildTeacherCommandDetailLines(doc({ lessonId: 'lesson-taleen-20261223', sessionNumber: 3 }), ctx as never);
  const text = lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  assert.ok(text.includes('2026-12-23'), text);
  assert.ok(text.includes('من 1 من 8 إلى 3 من 8'), text);
  assert.ok(text.includes('الفلوس'), text);
});

await check('executor anchors 3/8 via setLessonSessionNumberAnchor', async () => {
  const { ctx, calls } = makeCtx();
  const res = await executeTeacherCommand(doc({ lessonId: 'lesson-taleen-20261223', sessionNumber: 3 }), ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(calls.length, 1);
  assert.equal((calls[0][0] as { id: string }).id, 'lesson-taleen-20261223');
  assert.equal(calls[0][1], 3);
  assert.ok(res.message.includes('3 من 8'), res.message);
  assert.ok(res.message.includes('الفلوس ما اتغيرتش'), res.message);
});

await check('executor refuses > cycle, cancelled, missing lesson, no anchor', async () => {
  const a = makeCtx();
  assert.equal((await executeTeacherCommand(doc({ lessonId: 'lesson-taleen-20261223', sessionNumber: 9 }), a.ctx)).ok, false);
  assert.equal(a.calls.length, 0);
  const b = makeCtx({ lessons: [{ ...(lesson as object), status: 'cancelled' } as never] });
  assert.equal((await executeTeacherCommand(doc({ lessonId: 'lesson-taleen-20261223', sessionNumber: 3 }), b.ctx)).ok, false);
  assert.equal(b.calls.length, 0);
  const c = makeCtx();
  assert.equal((await executeTeacherCommand(doc({ lessonId: 'nope', sessionNumber: 3 }), c.ctx)).ok, false);
  const d = makeCtx({ setLessonSessionNumberAnchor: undefined });
  assert.equal((await executeTeacherCommand(doc({ lessonId: 'lesson-taleen-20261223', sessionNumber: 3 }), d.ctx)).ok, false);
});

console.log(`setLessonSessionNumberMcp20261223: ${passed} checks passed`);
