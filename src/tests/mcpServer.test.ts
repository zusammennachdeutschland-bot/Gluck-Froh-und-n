/**
 * MCP server tests — POST /api/mcp (Streamable HTTP, stateless).
 * Mirrors the courseIdentity.test.ts pattern exactly (in-memory Admin
 * Firestore override + live HTTP server on port 0).
 *
 * The MCP endpoint answers Streamable HTTP: the client sends
 * Accept: application/json, text/event-stream and the JSON-RPC reply
 * arrives SSE-framed (`data: {...}`), so parseSseJson unwraps it.
 * Stateless: every POST is independent — tools/call works without a
 * prior initialize on the same request (each request builds a fresh
 * McpServer), though the suite still checks initialize once.
 *
 * Run: ./node_modules/.bin/tsx src/tests/mcpServer.test.ts
 */
import assert from 'node:assert/strict';
import expressApp from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { __resetMcpRateLimitForTesting, __setMcpRateLimitForTesting } from '../api/mcpServer';
import { TEACHER_COMMAND_TYPES } from '../shared/teacherCommands';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

// Obviously fake test tokens — never real credentials.
const TOKEN_MUSE = 'test-token-muse-aaaa1111';
const TOKEN_GEMINI = 'test-token-gemini-bbbb2222';
const TOKEN_INSTINCT = 'test-token-instinct-cccc3333';
const TEACHER_UID = 'teacher_1';

const READ_TOOLS = [
  'list_students',
  'get_student',
  'who_paid_for_lesson',
  'list_recordings',
  'get_next_lessons',
  'search_sets',
  'get_course_progress',
  'get_payments_overview',
  'get_pending_commands'
];

async function runMcpServerTests() {
  console.log('================================================================================');
  console.log('MCP SERVER TEST SUITE: POST /api/mcp');
  console.log('================================================================================');

  const savedEnv: Record<string, string | undefined> = {
    MCP_TOKEN_MUSE: process.env.MCP_TOKEN_MUSE,
    MCP_TOKEN_GEMINI: process.env.MCP_TOKEN_GEMINI,
    MCP_TOKEN_INSTINCT: process.env.MCP_TOKEN_INSTINCT,
    MCP_TEACHER_UID: process.env.MCP_TEACHER_UID
  };
  process.env.MCP_TOKEN_MUSE = TOKEN_MUSE;
  process.env.MCP_TOKEN_GEMINI = TOKEN_GEMINI;
  process.env.MCP_TOKEN_INSTINCT = TOKEN_INSTINCT;
  process.env.MCP_TEACHER_UID = TEACHER_UID;

  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  inMemDb.clear();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  let rpcId = 0;
  const postMcp = async (body: any, token?: string, method = 'POST') => {
    const res = await fetch(`${baseUrl}/api/mcp`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(method === 'POST' ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, headers: res.headers, text: await res.text() };
  };
  // Unwrap an SSE-framed JSON-RPC reply (`data: {...}`), or plain JSON.
  const parseSseJson = (text: string): any => {
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data: ')) return JSON.parse(trimmed.slice('data: '.length));
    }
    return JSON.parse(text);
  };
  const callTool = async (name: string, args: any, token: string = TOKEN_MUSE) => {
    const { status, text } = await postMcp(
      { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } },
      token
    );
    assert.equal(status, 200, `tools/call ${name} should be HTTP 200, got ${status}: ${text.slice(0, 200)}`);
    return parseSseJson(text);
  };
  const toolJson = (rpc: any): any => {
    assert.ok(rpc.result, `expected a result, got: ${JSON.stringify(rpc).slice(0, 300)}`);
    assert.ok(Array.isArray(rpc.result.content) && rpc.result.content.length > 0, 'expected text content');
    return JSON.parse(rpc.result.content[0].text);
  };
  const assertToolError = (rpc: any, contains?: string) => {
    assert.equal(rpc.result?.isError, true, `expected isError, got: ${JSON.stringify(rpc).slice(0, 300)}`);
    const text = rpc.result.content[0].text as string;
    if (contains) assert.ok(text.includes(contains), `error should mention "${contains}", got: ${text}`);
    return text;
  };

  try {
    // --- Seed: snapshots --------------------------------------------------
    const snapshot = (studentId: string, student: any, extra: any = {}) => ({
      studentId,
      ownerUid: TEACHER_UID,
      groupId: 'grp_1',
      student,
      openHomework: [],
      attendance: { present: 5, absent: 1, late: 0, cancelled: 0, last: [] },
      nextLesson: { date: '2026-12-04', time: '15:00', type: 'online', title: 'Lektion 5' },
      nextLessons: [
        { date: '2026-12-04', time: '15:00', type: 'online', title: 'Lektion 5' },
        { date: '2026-12-11', time: '15:00', type: 'online', title: 'Lektion 6' }
      ],
      payment: { status: 'pending', amountDue: 500 },
      feedback: null,
      lastUpdatedAt: '2026-12-03T00:00:00.000Z',
      level: { current: 'A1', date: '2026-12-03', trend: [3, 4, 4, 5] },
      recordings: [{ date: '2026-12-01', title: 'Lektion 4', url: 'https://example.com/rec1' }],
      paymentHistory: [{ date: '2026-11-01', amount: 500 }],
      lastPayment: { date: '2026-11-01', amount: 500 },
      ...extra
    });
    // stu_1 carries a parentPhone in the RAW snapshot on purpose: the
    // list_students allowlist must never surface it. Its paymentHistory is
    // ENRICHED (Push 17 publisher shape: record id + lessonIds + createdAt)
    // while stu_2/stu_3 keep the old-style {date, amount} only, so
    // get_payments_overview must handle both shapes.
    inMemDb.getPortalSnapshotsMap().set(
      'stu_1',
      snapshot('stu_1', { name: 'Judy Hossam', groupName: 'Kinda and Judy', grade: 'Grade 3', parentPhone: '01001234567' }, {
        paymentHistory: [
          {
            date: '2026-11-01',
            amount: 500,
            id: 'pay_rec_1',
            lessonIds: ['les_1', 'les_2'],
            createdAt: '2026-11-01T09:00:00.000Z'
          }
        ]
      })
    );
    inMemDb.getPortalSnapshotsMap().set(
      'stu_2',
      snapshot(
        'stu_2',
        { name: 'Adam Ramy', groupName: 'Kinda and Judy', grade: 'Grade 4' },
        {
          payment: { status: 'paid', amountDue: 0 },
          recordings: [],
          level: { current: 'A2', date: '2026-12-03', trend: [4, 4, 5, 5] }
        }
      )
    );
    inMemDb.getPortalSnapshotsMap().set(
      'stu_3',
      snapshot(
        'stu_3',
        { name: 'Omar Adel', groupName: 'Freitag um 3 Uhr', grade: 'Grade 5' },
        { groupId: 'grp_2', recordings: [{ date: '2026-11-28', title: 'Lektion 2', url: 'https://example.com/rec2' }] }
      )
    );

    // --- Seed: published sets ----------------------------------------------
    const seedSet = (id: string, title: string, updatedAtIso: string) =>
      inMemDb.getSetsMap().set(id, {
        id,
        title,
        published: true,
        createdByUid: TEACHER_UID,
        updatedAtIso,
        payloadJson: JSON.stringify({ id, title })
      });
    seedSet('set_mcp_1', 'Deutsch Verben A1', '2026-12-01T10:00:00.000Z');
    seedSet('set_mcp_2', 'Obst und Gemüse', '2026-12-02T10:00:00.000Z');
    seedSet('set_mcp_3', 'Zahlen und Farben', '2026-12-03T10:00:00.000Z');

    // Test 1: GET -> 405 (POST only).
    console.log('Testing [MCP-01] GET /api/mcp returns 405...');
    {
      const res = await fetch(`${baseUrl}/api/mcp`, {
        headers: { Authorization: `Bearer ${TOKEN_MUSE}` }
      });
      assert.equal(res.status, 405);
      console.log('✅ [MCP-01] GET /api/mcp returns 405');
    }

    // Test 2: auth matrix — no token -> 401, wrong token -> 401.
    console.log('Testing [MCP-02] Missing / wrong token returns 401...');
    {
      const noToken = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} });
      assert.equal(noToken.status, 401);
      assert.equal(JSON.parse(noToken.text).error, 'Unauthorized.');
      const wrongToken = await postMcp(
        { jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} },
        'test-token-wrong-dddd4444'
      );
      assert.equal(wrongToken.status, 401);
      console.log('✅ [MCP-02] Missing / wrong token returns 401');
    }

    // Test 3: each of the 3 client tokens -> 200.
    console.log('Testing [MCP-03] Each client token (muse/gemini/instinct) returns 200...');
    for (const token of [TOKEN_MUSE, TOKEN_GEMINI, TOKEN_INSTINCT]) {
      const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, token);
      assert.equal(res.status, 200, `token ${token.slice(0, 20)}... should get 200, got ${res.status}`);
    }
    console.log('✅ [MCP-03] Each client token (muse/gemini/instinct) returns 200');

    // Test 4: no tokens configured at all -> 401 (fail closed).
    console.log('Testing [MCP-04] No tokens configured returns 401 for every request...');
    {
      delete process.env.MCP_TOKEN_MUSE;
      delete process.env.MCP_TOKEN_GEMINI;
      delete process.env.MCP_TOKEN_INSTINCT;
      try {
        const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
        assert.equal(res.status, 401);
      } finally {
        process.env.MCP_TOKEN_MUSE = TOKEN_MUSE;
        process.env.MCP_TOKEN_GEMINI = TOKEN_GEMINI;
        process.env.MCP_TOKEN_INSTINCT = TOKEN_INSTINCT;
      }
      // Tokens restored: the same call works again.
      const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
      assert.equal(res.status, 200);
      console.log('✅ [MCP-04] No tokens configured returns 401 for every request');
    }

    // Test 5: initialize handshake + tools/list exposes exactly 26 tools
    // (9 read + 17 write), read tools readOnly, write tools not.
    console.log('Testing [MCP-05] initialize + tools/list exposes 9 read + 17 write tools...');
    {
      const init = await postMcp(
        {
          jsonrpc: '2.0',
          id: ++rpcId,
          method: 'initialize',
          params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'mcp-test', version: '1' } }
        },
        TOKEN_MUSE
      );
      assert.equal(init.status, 200);
      const initRpc = parseSseJson(init.text);
      assert.equal(initRpc.result.serverInfo.name, 'gluck-teacher-mcp');

      const list = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
      assert.equal(list.status, 200);
      const tools = parseSseJson(list.text).result.tools as any[];
      const names = tools.map((t) => t.name).sort();
      const expected = [...READ_TOOLS, ...TEACHER_COMMAND_TYPES].sort();
      assert.deepEqual(names, expected);
      for (const tool of tools) {
        if (READ_TOOLS.includes(tool.name)) {
          assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} must be readOnlyHint`);
          assert.equal(tool.annotations?.openWorldHint, false, `${tool.name} must be openWorldHint false`);
        } else {
          assert.equal(tool.annotations?.readOnlyHint, false, `${tool.name} must NOT be readOnlyHint`);
          assert.equal(tool.annotations?.destructiveHint, false, `${tool.name} only queues, never destructive`);
        }
      }
      console.log('✅ [MCP-05] initialize + tools/list exposes 9 read + 17 write tools');
    }

    // Test 6: list_students — exact allowlist shape, no phones/tokens.
    console.log('Testing [MCP-06] list_students returns only id/name/grade/level/group...');
    {
      const data = toolJson(await callTool('list_students', {}));
      assert.equal(data.count, 3);
      assert.deepEqual(data.students[0], {
        id: 'stu_2',
        name: 'Adam Ramy',
        grade: 'Grade 4',
        level: 'A2',
        group: 'Kinda and Judy'
      });
      const raw = JSON.stringify(data);
      for (const forbidden of ['01001234567', 'parentPhone', 'token', 'amountDue', 'payment']) {
        assert.equal(raw.includes(forbidden), false, `list_students must not contain ${forbidden}`);
      }
      console.log('✅ [MCP-06] list_students returns only id/name/grade/level/group');
    }

    // Test 7: get_student — known id returns the snapshot; unknown id errors.
    console.log('Testing [MCP-07] get_student known/unknown...');
    {
      const data = toolJson(await callTool('get_student', { studentId: 'stu_1' }));
      assert.equal(data.student.name, 'Judy Hossam');
      assert.equal(data.payment.amountDue, 500);
      assert.equal(data.nextLesson.title, 'Lektion 5');
      assertToolError(await callTool('get_student', { studentId: 'stu_9' }), 'list_students');
      console.log('✅ [MCP-07] get_student known/unknown');
    }

    // Test 8: who_paid_for_lesson — student + group modes, unknown group.
    console.log('Testing [MCP-08] who_paid_for_lesson by student and by group...');
    {
      const one = toolJson(await callTool('who_paid_for_lesson', { studentId: 'stu_1' }));
      assert.equal(one.student.paid, false);
      assert.equal(one.student.payment.amountDue, 500);
      assert.equal(one.student.paymentHistory.length, 1);

      const group = toolJson(await callTool('who_paid_for_lesson', { groupId: 'grp_1', lessonDate: '2026-12-04' }));
      assert.equal(group.students.length, 2);
      assert.equal(group.lessonDate, '2026-12-04');
      const byId = new Map(group.students.map((s: any) => [s.studentId, s]));
      assert.equal((byId.get('stu_1') as any).paid, false);
      assert.equal((byId.get('stu_2') as any).paid, true);
      assert.ok(group.note.includes('current cycle'));

      assertToolError(await callTool('who_paid_for_lesson', { groupId: 'grp_9' }), 'list_students');
      assertToolError(await callTool('who_paid_for_lesson', { studentId: 'stu_9' }), 'list_students');
      console.log('✅ [MCP-08] who_paid_for_lesson by student and by group');
    }

    // Test 9: list_recordings + get_next_lessons — student and group modes.
    console.log('Testing [MCP-09] list_recordings / get_next_lessons...');
    {
      const recs = toolJson(await callTool('list_recordings', { studentId: 'stu_1' }));
      assert.equal(recs.students.length, 1);
      assert.equal(recs.students[0].recordings[0].url, 'https://example.com/rec1');

      const groupRecs = toolJson(await callTool('list_recordings', { groupId: 'grp_1' }));
      assert.equal(groupRecs.students.length, 2);
      assert.equal(groupRecs.students.find((s: any) => s.studentId === 'stu_2').recordings.length, 0);

      const lessons = toolJson(await callTool('get_next_lessons', { studentId: 'stu_1' }));
      assert.equal(lessons.students[0].nextLessons.length, 2);
      assert.equal(lessons.students[0].nextLessons[0].title, 'Lektion 5');

      const groupLessons = toolJson(await callTool('get_next_lessons', { groupId: 'grp_2' }));
      assert.equal(groupLessons.students.length, 1);
      assert.equal(groupLessons.students[0].studentId, 'stu_3');
      console.log('✅ [MCP-09] list_recordings / get_next_lessons');
    }

    // Test 10: search_sets — title substring (case-insensitive) + limit.
    console.log('Testing [MCP-10] search_sets filters by title substring...');
    {
      const verben = toolJson(await callTool('search_sets', { query: 'VERBEN' }));
      assert.equal(verben.count, 1);
      assert.equal(verben.sets[0].id, 'set_mcp_1');
      assert.equal(verben.sets[0].title, 'Deutsch Verben A1');
      assert.equal('words' in verben.sets[0], false, 'search_sets must not return set contents');

      const und = toolJson(await callTool('search_sets', { query: 'und' }));
      assert.equal(und.count, 2);
      const limited = toolJson(await callTool('search_sets', { query: 'und', limit: 1 }));
      assert.equal(limited.count, 1);
      assert.equal(limited.sets.length, 1);

      const none = toolJson(await callTool('search_sets', { query: 'zzz-no-match' }));
      assert.equal(none.count, 0);
      console.log('✅ [MCP-10] search_sets filters by title substring');
    }

    // Test 11: get_course_progress — unavailable, never invented.
    console.log('Testing [MCP-11] get_course_progress reports unavailable (Phase 2 unbuilt)...');
    {
      const data = toolJson(await callTool('get_course_progress', { studentId: 'stu_1' }));
      assert.equal(data.available, false);
      assert.ok(data.note.includes('not live yet'));
      assert.ok(data.note.includes('local-only'));
      assertToolError(await callTool('get_course_progress', { studentId: 'stu_9' }), 'list_students');
      console.log('✅ [MCP-11] get_course_progress reports unavailable (Phase 2 unbuilt)');
    }

    // Test 12: valid write tool queues ONE pending doc with the right fields.
    console.log('Testing [MCP-12] record_payment queues a pending command doc...');
    {
      const before = inMemDb.getTeacherCommandsMap().size;
      const data = toolJson(
        await callTool('record_payment', { studentId: 'stu_1', amount: 500, method: 'cash' }, TOKEN_GEMINI)
      );
      assert.equal(data.status, 'pending');
      assert.equal(typeof data.commandId, 'string');
      assert.ok(data.note.includes('confirmation on the device'));
      assert.equal(inMemDb.getTeacherCommandsMap().size, before + 1);
      const doc = inMemDb.getTeacherCommandsMap().get(data.commandId);
      assert.equal(doc.type, 'record_payment');
      assert.deepEqual(doc.payload, { studentId: 'stu_1', amount: 500, method: 'cash' });
      assert.equal(doc.status, 'pending');
      assert.equal(doc.createdBy, 'gemini');
      assert.equal(doc.ownerUid, TEACHER_UID);
      const ttlMs = Date.parse(doc.expiresAt) - Date.parse(doc.createdAt);
      assert.ok(Math.abs(ttlMs - 24 * 60 * 60 * 1000) < 5000, `expiresAt must be ~+24h, got ${ttlMs}ms`);
      console.log('✅ [MCP-12] record_payment queues a pending command doc');
    }

    // Test 13: unknown tool (not in the whitelist) is rejected.
    console.log('Testing [MCP-13] Unknown tool name is rejected...');
    {
      const { status, text } = await postMcp(
        { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name: 'delete_everything', arguments: {} } },
        TOKEN_MUSE
      );
      assert.equal(status, 200);
      const rpc = parseSseJson(text);
      assert.ok(rpc.error, `expected a JSON-RPC error, got: ${text.slice(0, 300)}`);
      assert.equal(inMemDb.getTeacherCommandsMap().size, 1, 'rejected call must not queue anything');
      console.log('✅ [MCP-13] Unknown tool name is rejected');
    }

    // Test 14: record_payment amount 0 is rejected (never mark paid on 0).
    console.log('Testing [MCP-14] record_payment amount 0 is rejected...');
    {
      const before = inMemDb.getTeacherCommandsMap().size;
      assertToolError(await callTool('record_payment', { studentId: 'stu_1', amount: 0 }));
      assertToolError(await callTool('record_payment', { studentId: 'stu_1', amount: -50 }));
      assert.equal(inMemDb.getTeacherCommandsMap().size, before, 'rejected payment must not queue anything');
      console.log('✅ [MCP-14] record_payment amount 0 is rejected');
    }

    // Test 15: create_learning_set — 201 words rejected, 200 accepted.
    console.log('Testing [MCP-15] create_learning_set word-count guard (1..200)...');
    {
      const words = (n: number) => Array.from({ length: n }, (_, i) => ({ de: `Wort${i + 1}` }));
      const before = inMemDb.getTeacherCommandsMap().size;
      assertToolError(
        await callTool('create_learning_set', {
          title: 'Too Big',
          type: 'vocab',
          level: 'A1',
          words: words(201)
        })
      );
      assert.equal(inMemDb.getTeacherCommandsMap().size, before);
      const ok = toolJson(
        await callTool('create_learning_set', { title: 'Max Size', type: 'vocab', level: 'A1', words: words(200) })
      );
      assert.equal(ok.status, 'pending');
      const doc = inMemDb.getTeacherCommandsMap().get(ok.commandId);
      assert.equal(doc.payload.words.length, 200);
      console.log('✅ [MCP-15] create_learning_set word-count guard (1..200)');
    }

    // Test 16: MCP_TEACHER_UID unset -> error, nothing written (fail closed).
    console.log('Testing [MCP-16] MCP_TEACHER_UID unset queues nothing...');
    {
      delete process.env.MCP_TEACHER_UID;
      try {
        const before = inMemDb.getTeacherCommandsMap().size;
        const rpc = await callTool('promote_students', {});
        assertToolError(rpc, 'MCP_TEACHER_UID');
        assert.equal(inMemDb.getTeacherCommandsMap().size, before, 'nothing may be written without MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }
      // Restored: the same call queues again.
      const ok = toolJson(await callTool('promote_students', { exceptStudentIds: ['stu_2'] }));
      assert.equal(ok.status, 'pending');
      const doc = inMemDb.getTeacherCommandsMap().get(ok.commandId);
      assert.deepEqual(doc.payload, { exceptStudentIds: ['stu_2'] });
      assert.equal(doc.createdBy, 'muse');
      console.log('✅ [MCP-16] MCP_TEACHER_UID unset queues nothing');
    }

    // Test 17: rate limit — burst past the cap -> 429 with Retry-After.
    console.log('Testing [MCP-17] Rate limit burst returns 429 with Retry-After...');
    {
      __setMcpRateLimitForTesting(3, 60000);
      try {
        for (let i = 0; i < 3; i++) {
          const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
          assert.equal(res.status, 200, `request ${i + 1} within the cap should be 200, got ${res.status}`);
        }
        const over = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
        assert.equal(over.status, 429);
        assert.ok(over.headers.get('retry-after'), '429 must carry a Retry-After header');
        assert.equal(JSON.parse(over.text).error.includes('Too many requests'), true);
      } finally {
        __resetMcpRateLimitForTesting();
      }
      // Limiter restored: requests work again.
      const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE);
      assert.equal(res.status, 200);
      console.log('✅ [MCP-17] Rate limit burst returns 429 with Retry-After');
    }

    // Test 18: get_payments_overview — enriched + old-style records, no phones.
    console.log('Testing [MCP-18] get_payments_overview returns record-level detail...');
    {
      const data = toolJson(await callTool('get_payments_overview', {}));
      assert.equal(data.count, 3);
      const byId = new Map(data.students.map((s: any) => [s.studentId, s]));
      // stu_1: ENRICHED snapshot — the record keeps its real id/lessonIds/createdAt.
      assert.deepEqual(byId.get('stu_1'), {
        studentId: 'stu_1',
        name: 'Judy Hossam',
        group: 'Kinda and Judy',
        paid: false,
        amount: 500,
        lastPaymentDate: '2026-11-01',
        records: [
          {
            id: 'pay_rec_1',
            lessonIds: ['les_1', 'les_2'],
            amount: 500,
            paidDate: '2026-11-01',
            createdAt: '2026-11-01T09:00:00.000Z'
          }
        ]
      });
      // stu_2: OLD-STYLE snapshot ({date, amount} only) — id null, lessonIds [].
      assert.deepEqual(byId.get('stu_2'), {
        studentId: 'stu_2',
        name: 'Adam Ramy',
        group: 'Kinda and Judy',
        paid: true,
        amount: 0,
        lastPaymentDate: '2026-11-01',
        records: [{ id: null, lessonIds: [], amount: 500, paidDate: '2026-11-01', createdAt: null }]
      });
      // stu_3: old-style too.
      assert.equal((byId.get('stu_3') as any).records[0].id, null);
      assert.deepEqual((byId.get('stu_3') as any).records[0].lessonIds, []);
      // No phone number anywhere in the output (stu_1's raw snapshot
      // carries parentPhone 01001234567 on purpose).
      const raw = JSON.stringify(data);
      for (const forbidden of ['01001234567', 'parentPhone', 'phone']) {
        assert.equal(raw.includes(forbidden), false, `get_payments_overview must not contain ${forbidden}`);
      }
      console.log('✅ [MCP-18] get_payments_overview returns record-level detail');
    }

    // Test 19: get_pending_commands — only live pending, phones stripped, read-only.
    console.log('Testing [MCP-19] get_pending_commands returns only live pending, phones stripped...');
    {
      // Fail closed first: MCP_TEACHER_UID unset -> error, nothing listed.
      delete process.env.MCP_TEACHER_UID;
      try {
        assertToolError(await callTool('get_pending_commands', {}), 'MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }

      // Clean inbox: earlier write tests (MCP-12/15/16) queued live pending
      // docs, so exact-set assertions need a known starting state.
      const commandsMap = inMemDb.getTeacherCommandsMap();
      commandsMap.clear();
      const seedCommand = (doc: any) => commandsMap.set(doc.id, doc);
      seedCommand({
        id: 'cmd_live',
        type: 'record_payment',
        payload: { studentId: 'stu_1', amount: 500 },
        status: 'pending',
        createdAt: '2026-12-03T10:00:00.000Z',
        expiresAt: '2027-12-03T10:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Live pending whose payload carries phone numbers (top-level and
      // nested) — must be returned with every phone key stripped.
      seedCommand({
        id: 'cmd_phone',
        type: 'add_student',
        payload: {
          name: 'New Kid',
          grade: 'Grade 1',
          parentPhone: '01009998888',
          phone: '01005554444',
          extra: { emergencyPhone: '01001112222' }
        },
        status: 'pending',
        createdAt: '2026-12-03T11:00:00.000Z',
        expiresAt: '2027-12-03T11:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Live pending resolved via payload.studentName (no studentId).
      seedCommand({
        id: 'cmd_name_only',
        type: 'send_payment_reminder',
        payload: { studentName: 'Ghost Kid' },
        status: 'pending',
        createdAt: '2026-12-03T12:00:00.000Z',
        expiresAt: '2027-12-03T12:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Expired but still status pending — must be excluded.
      seedCommand({
        id: 'cmd_expired',
        type: 'record_payment',
        payload: { studentId: 'stu_2', amount: 400 },
        status: 'pending',
        createdAt: '2026-12-01T10:00:00.000Z',
        expiresAt: '2020-01-01T00:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Unparsable expiresAt — must be skipped, not crash the tool.
      seedCommand({
        id: 'cmd_bad_expiry',
        type: 'record_payment',
        payload: { studentId: 'stu_2', amount: 400 },
        status: 'pending',
        createdAt: '2026-12-03T10:00:00.000Z',
        expiresAt: 'not-a-date',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Applied / rejected — not pending, must be excluded.
      seedCommand({
        id: 'cmd_applied',
        type: 'cancel_lesson',
        payload: { lessonId: 'les_9' },
        status: 'applied',
        createdAt: '2026-12-03T09:00:00.000Z',
        expiresAt: '2027-12-03T09:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      seedCommand({
        id: 'cmd_rejected',
        type: 'cancel_lesson',
        payload: { lessonId: 'les_8' },
        status: 'rejected',
        createdAt: '2026-12-03T09:00:00.000Z',
        expiresAt: '2027-12-03T09:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      // Live pending but another teacher's inbox — must be excluded.
      seedCommand({
        id: 'cmd_other_owner',
        type: 'record_payment',
        payload: { studentId: 'stu_1', amount: 100 },
        status: 'pending',
        createdAt: '2026-12-03T10:00:00.000Z',
        expiresAt: '2027-12-03T10:00:00.000Z',
        createdBy: 'muse',
        ownerUid: 'teacher_2'
      });

      // Read-only proof: doc counts before the calls must be unchanged after.
      const commandsBefore = commandsMap.size;
      const snapshotsBefore = inMemDb.getPortalSnapshotsMap().size;
      assert.equal(commandsBefore, 8);
      assert.equal(snapshotsBefore, 3);

      const data = toolJson(await callTool('get_pending_commands', {}));
      assert.deepEqual(data, {
        commands: [
          {
            commandId: 'cmd_live',
            type: 'record_payment',
            student: { id: 'stu_1', name: 'Judy Hossam' },
            details: { studentId: 'stu_1', amount: 500 },
            createdAt: '2026-12-03T10:00:00.000Z'
          },
          {
            commandId: 'cmd_phone',
            type: 'add_student',
            student: null,
            details: { name: 'New Kid', grade: 'Grade 1', extra: {} },
            createdAt: '2026-12-03T11:00:00.000Z'
          },
          {
            commandId: 'cmd_name_only',
            type: 'send_payment_reminder',
            student: { id: null, name: 'Ghost Kid' },
            details: { studentName: 'Ghost Kid' },
            createdAt: '2026-12-03T12:00:00.000Z'
          }
        ]
      });
      // No phone number string anywhere in the output.
      const raw = JSON.stringify(data);
      for (const forbidden of ['01009998888', '01005554444', '01001112222', 'parentPhone', '01001234567']) {
        assert.equal(raw.includes(forbidden), false, `get_pending_commands must not contain ${forbidden}`);
      }
      // A second read of both new tools must not write anything either.
      toolJson(await callTool('get_pending_commands', {}));
      toolJson(await callTool('get_payments_overview', {}));
      assert.equal(commandsMap.size, commandsBefore, 'get_pending_commands / get_payments_overview must not write commands');
      assert.equal(
        inMemDb.getPortalSnapshotsMap().size,
        snapshotsBefore,
        'get_pending_commands / get_payments_overview must not write snapshots'
      );
      console.log('✅ [MCP-19] get_pending_commands returns only live pending, phones stripped');
    }

    console.log('\n🎉 ALL MCP SERVER TESTS PASSED!');
  } finally {
    __resetMcpRateLimitForTesting();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetAdminFirestoreForTesting();
    inMemDb.clear();
    server.close();
  }
}

runMcpServerTests().catch((err) => {
  console.error('❌ MCP Server Test Failed:', err);
  process.exit(1);
});
