/**
 * Team 38/40 (2026-12-21) — Gluck MCP commands / confirmation / security.
 * Fake tokens only; no real credentials anywhere in this file.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; }
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

const { validateTeacherCommand, isValidMeetingLink, isValidTeacherCommandDate } =
  await import('../shared/teacherCommands.js');
const {
  authenticateMcpRequest,
  handleMcpRequest,
  redactPendingCommandDetails,
  teacherCommandPayloadWithinDeviceCaps,
  __stripCredentialKeysForTesting,
  __resetMcpRateLimitForTesting
} = await import('../api/mcpServer.js');
const { TeacherCommandInbox, teacherCommandContentMatches } =
  await import('../services/teacherCommandListener.js');
const { buildTeacherCommandDetailLines } =
  await import('../components/TeacherCommandConfirmModal.js');

const now = Date.now();
const baseDoc = (type: string, payload: any, over: any = {}) => ({
  id: 'cmd_t38',
  type,
  payload,
  status: 'pending',
  createdAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 24 * 3600_000).toISOString(),
  createdBy: 'muse',
  ownerUid: 'teacher1',
  ...over
});

// 1. Envelope: createdBy whitelist + TTL window + future creation.
assert.equal(validateTeacherCommand(baseDoc('cancel_lesson', { lessonId: 'l1' })).ok, true);
assert.equal(
  validateTeacherCommand(baseDoc('cancel_lesson', { lessonId: 'l1' }, { createdBy: 'abdo' })).reason,
  'unknown_created_by'
);
assert.equal(
  validateTeacherCommand(baseDoc('cancel_lesson', { lessonId: 'l1' }, {
    expiresAt: new Date(now + 365 * 24 * 3600_000).toISOString()
  })).reason,
  'ttl_too_long'
);
assert.equal(
  validateTeacherCommand(baseDoc('cancel_lesson', { lessonId: 'l1' }, {
    createdAt: new Date(now + 3600_000).toISOString(),
    expiresAt: new Date(now + 25 * 3600_000).toISOString()
  })).reason,
  'created_in_future'
);
ok('envelope: createdBy whitelist, 24h TTL window, no future-dated commands');

// 2. Field formats/types that used to pass hidden.
assert.equal(validateTeacherCommand(baseDoc('change_group_time', { groupId: 'g', weekday: 1, time: '25:99' })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('change_group_time', { groupId: 'g', weekday: 1, time: '15:00' })).ok, true);
assert.equal(validateTeacherCommand(baseDoc('reschedule_lesson', { lessonId: 'l', newDate: '2026-02-30' })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('block_date', { date: 'tomorrow' })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('extend_homework_deadline', { assignmentId: 'a', newDueDate: '2026-13-01' })).ok, false);
assert.equal(isValidTeacherCommandDate('2024-02-29'), true);
assert.equal(isValidTeacherCommandDate('2026-02-29'), false);
assert.equal(validateTeacherCommand(baseDoc('update_set_word', { setId: 's', wordId: 'w', sentence: 123 })).ok, false,
  'non-string sentence must not silently delete the sentence');
assert.equal(validateTeacherCommand(baseDoc('update_set_word', { setId: 's', wordId: 'w', article: 'den' })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('update_set_word', { setId: 's', wordId: 'w', article: 'Die' })).ok, true);
assert.equal(validateTeacherCommand(baseDoc('promote_students', { exceptStudentIds: ['s1', 42] })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('create_homework', { setId: 's', studentIds: 's1' })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('record_payment', { studentId: 's', amount: 100, method: 5 })).ok, false);
assert.equal(validateTeacherCommand(baseDoc('add_student', {
  name: 'A', grade: 'Grade 5', groupId: 'g', certificateName: 'A', parentPhone: '0100', phone: 123
})).ok, false);
assert.equal(validateTeacherCommand(baseDoc('create_learning_set', {
  title: 'T', type: 'vocab', level: 'A1', words: [{ de: 'Hund', ar: 5 }]
})).ok, false);
assert.equal(validateTeacherCommand(baseDoc('add_set_words', {
  setId: 's', words: [{ german: 'Hund', sentence: { x: 1 } }]
})).ok, false);
ok('validator: real dates/times, optional-field types, article enum');

// 3. Payload caps count keys + depth (device + server mirror agree).
const hugeKey = { ['k'.repeat(20000)]: 'v' };
assert.equal(teacherCommandPayloadWithinDeviceCaps(hugeKey), false);
assert.equal(validateTeacherCommand(baseDoc('cancel_lesson', { lessonId: 'l', ...hugeKey })).reason, 'payload_too_large');
let deep: any = { leaf: 'x' };
for (let i = 0; i < 30; i++) deep = { a: deep };
assert.equal(teacherCommandPayloadWithinDeviceCaps(deep), false);
assert.equal(teacherCommandPayloadWithinDeviceCaps({ lessonId: 'l1', notes: 'ok' }), true);
ok('payload caps: object keys and depth bounded on both sides');

// 4. Meeting/recording links: no IP/localhost/non-standard port.
assert.equal(isValidMeetingLink('https://zoom.us/j/123', 'zoom'), true);
assert.equal(isValidMeetingLink('https://zoom.us:8443/j/123', 'zoom'), false);
assert.equal(isValidMeetingLink('https://127.0.0.1/rec', 'https'), false);
assert.equal(isValidMeetingLink('https://localhost/rec', 'https'), false);
assert.equal(isValidMeetingLink('https://nas.local/rec', 'https'), false);
assert.equal(isValidMeetingLink('https://www.youtube.com/watch?v=x', 'https'), true);
ok('links: public named hosts on standard https port only');

// 5. Auth: case-insensitive scheme, ambiguity fails closed, length cap.
process.env.MCP_TOKEN_MUSE = 'fake-t38-muse';
process.env.MCP_TOKEN_GEMINI = 'fake-t38-gemini';
delete process.env.MCP_TOKEN_INSTINCT;
const req = (auth?: string) => ({ headers: auth ? { authorization: auth } : {} });
assert.equal(authenticateMcpRequest(req('Bearer fake-t38-muse')), 'muse');
assert.equal(authenticateMcpRequest(req('bearer fake-t38-gemini')), 'gemini');
assert.equal(authenticateMcpRequest(req('Bearer wrong')), null);
assert.equal(authenticateMcpRequest(req(`Bearer ${'x'.repeat(2000)}`)), null);
process.env.MCP_TOKEN_GEMINI = 'fake-t38-muse'; // same value for two clients
assert.equal(authenticateMcpRequest(req('Bearer fake-t38-muse')), null, 'ambiguous token fails closed');
process.env.MCP_TOKEN_GEMINI = 'fake-t38-gemini';
ok('auth: scheme case, length cap, duplicate-token ambiguity fails closed');

// 6. Exact MCP path only.
__resetMcpRateLimitForTesting();
const mockRes = () => {
  const r: any = { statusCode: 0, body: null, headers: {} };
  r.setHeader = (k: string, v: string) => { r.headers[k] = v; };
  r.status = (c: number) => { r.statusCode = c; return r; };
  r.json = (b: any) => { r.body = b; return r; };
  r.send = (b: any) => { r.body = b; return r; };
  return r;
};
let res = mockRes();
await handleMcpRequest({ method: 'POST', originalUrl: '/api/mcp/extra', headers: {}, ip: '1.2.3.4' }, res);
assert.equal(res.statusCode, 404);
res = mockRes();
await handleMcpRequest({ method: 'GET', originalUrl: '/api/mcp', headers: {}, ip: '1.2.3.5' }, res);
assert.equal(res.statusCode, 405);
ok('handleMcpRequest: subpaths 404, non-POST 405');

// 7. Pending-command redaction: secret-shaped keys redacted too.
const redacted: any = redactPendingCommandDetails({
  '01001234567': 'x',
  studentId: 's1',
  note: 'call 0100 123 4567'
});
assert.ok(!JSON.stringify(redacted).includes('01001234567'), 'phone-shaped key must not survive');
assert.equal(redacted.studentId, 's1');
const exported: any = __stripCredentialKeysForTesting({ '01001234567': { name: 'x' }, '2026-12-21': 1 });
assert.ok(!JSON.stringify(exported).includes('01001234567'), 'export: phone-shaped key redacted');
assert.equal(exported['2026-12-21'], 1, 'export: ordinary date key untouched');
ok('get_pending_commands redaction covers secret-shaped object keys');

// 8. Confirmation card: article shown; unknown attendance warned.
const articleLines = buildTeacherCommandDetailLines(
  baseDoc('update_set_word', { setId: 's', wordId: 'w', article: 'die' }) as any,
  null
);
assert.ok(articleLines.some((l) => l.value === 'die'), 'article change must be on the card');
const completeLines = buildTeacherCommandDetailLines(
  baseDoc('complete_lesson', { lessonId: 'l1', attendance: { ghost: 'absent' } }) as any,
  {
    students: [{ id: 's1', name: 'Ali', groupId: 'g1' }],
    groups: [],
    lessons: [{ id: 'l1', groupId: 'g1', date: '2026-12-21' }],
    payments: [],
    app: {}
  } as any
);
assert.ok(completeLines.some((l) => l.label === 'تنبيه'), 'unknown attendance id must warn on the card');
const modalSrc = read('src/components/TeacherCommandConfirmModal.tsx');
assert.ok(modalSrc.includes('key={`${line.label}-${i}`}'), 'duplicate-label-safe keys');
assert.ok(modalSrc.includes("label: 'المصدر'"), 'card shows which assistant queued the command');
ok('confirmation card: article, unknown-attendance warning, source, safe keys');

// 9. Shown-vs-live mismatch never executes.
assert.equal(
  teacherCommandContentMatches(baseDoc('cancel_lesson', { lessonId: 'l1' }) as any,
    baseDoc('cancel_lesson', { lessonId: 'l1' }) as any),
  true
);
assert.equal(
  teacherCommandContentMatches(baseDoc('cancel_lesson', { lessonId: 'l1' }) as any,
    baseDoc('cancel_lesson', { lessonId: 'l2' }) as any),
  false
);
{
  let executed = 0;
  const writes: string[] = [];
  const shown = baseDoc('record_payment', { studentId: 's1', amount: 100 });
  const tampered = baseDoc('record_payment', { studentId: 's1', amount: 99999 });
  const inbox = new TeacherCommandInbox({} as any, {
    store: {
      subscribe: () => () => {},
      updateStatus: async (_id: string, status: string) => { writes.push(status); },
      getCommand: async () => tampered as any
    } as any,
    executor: async () => { executed++; return { ok: true, message: 'done' }; },
    decidedStore: { load: () => ({}), save: () => {} }
  });
  (inbox as any).queue = [shown];
  await inbox.approve();
  assert.equal(executed, 0, 'changed command must not execute');
  assert.deepEqual(writes, ['failed']);
}
ok('approve: payload changed after display fails closed, never executes');

// 10. Destructive hints are honest (source pin; registration is per-tool).
const mcpSrc = read('src/api/mcpServer.ts');
for (const t of ['delete_lesson', 'delete_payment_record', 'delete_set_word', 'cancel_lesson', 'regenerate_portal_link']) {
  assert.ok(mcpSrc.includes(`'${t}'`), `${t} in destructive set`);
}
assert.ok(mcpSrc.includes('destructiveHint: DESTRUCTIVE_COMMAND_TYPES.has(def.type)'));
ok('write tools: destructiveHint honest for deletes/cancels/link regen');

console.log(`team38Mcp20261221: ${passed} checks passed`);
