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
process.env.TRUST_PROXY = '1'; // R14-30 simulate Vercel proxy hop
const { default: expressApp } = await import('../api/expressApp');
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { __resetMcpRateLimitForTesting, __setMcpRateLimitForTesting, __setMcpRateLimitBucketCapForTesting, __getMcpRateLimitBucketCountForTesting } from '../api/mcpServer';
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
  'get_sets',
  'get_set_words',
  'get_payments_overview',
  'get_pending_commands',
  'get_finance_summary',
  'get_finance_accounts',
  'get_homework_status',
  'get_debts',
  'get_attendance_summary',
  'export_backup',
  'list_portal_links'
];

// DISABLED 2026-12-04 (mcp-parity-audit §11/§12, fix-order item 5): these
// two command types stay in TEACHER_COMMAND_TYPES (the on-device whitelist
// is owned elsewhere) but are NOT registered as MCP tools, so list-tools
// must not offer them and tools/call must reject them as unknown tools.
// extend_homework_deadline returns when the deadline construction (00:00
// on the due date) is fixed; block_date returns when the app gains a real
// holidays store (MCP8, audit G8/G9 — until then "record a holiday" was a
// mass-cancel that recorded nothing). assign_course_lesson was removed
// entirely on 2026-12-04 (Abdo's decision: the in-app course is gone),
// so it is no longer in TEACHER_COMMAND_TYPES at all.
const DISABLED_WRITE_TOOLS = ['extend_homework_deadline', 'block_date'] as const;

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

  // Query-count spy (push 19): every Firestore query starts with a
  // db.collection(name) call on the override instance, so counting those
  // calls proves each read tool does ONE query per collection. Doc reads
  // (collection().doc().get()) count too — they are named in the tests
  // that use them.
  const collectionQueryCounts = new Map<string, number>();
  const origCollection = inMemDb.collection.bind(inMemDb);
  (inMemDb as any).collection = (name: string) => {
    collectionQueryCounts.set(name, (collectionQueryCounts.get(name) || 0) + 1);
    return origCollection(name);
  };
  const resetQueryCounts = () => collectionQueryCounts.clear();
  const queryCount = (name: string) => collectionQueryCounts.get(name) || 0;

  let rpcId = 0;
  const postMcp = async (body: any, token?: string, method = 'POST', extraHeaders: Record<string, string> = {}) => {
    const res = await fetch(`${baseUrl}/api/mcp`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...extraHeaders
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
        // Attendance with a dated recent-lessons list (for
        // get_attendance_summary from/to filtering): present 5, absent 1,
        // late 1 → total 7, rate (5+1)/7 = 0.8571.
        attendance: {
          present: 5,
          absent: 1,
          late: 1,
          cancelled: 0,
          last: [
            { date: '2026-12-01', status: 'present' },
            { date: '2026-11-24', status: 'absent' },
            { date: '2026-11-17', status: 'late' }
          ]
        },
        paymentHistory: [
          {
            date: '2026-11-01',
            amount: 500,
            id: 'pay_rec_1',
            lessonIds: ['les_1', 'les_2'],
            createdAt: '2026-11-01T09:00:00.000Z'
          }
        ],
        // Note texts for the export_backup summary test (MCP-24b): the
        // summary default must strip these, full: true must restore them.
        feedback: { text: 'NOTE-TEXT-JUDY' },
        taught: 'NOTE-TEXT-TAUGHT'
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
    // Payload carries grade / topic / items / createdAt so get_sets and
    // get_set_words can filter and return words. set_mcp_4 is the teacher's
    // own UNPUBLISHED set (visible to get_sets / get_set_words via
    // requesterUid, invisible to search_sets and export_backup, which pass
    // no requesterUid). set_mcp_5 is ANOTHER teacher's unpublished set
    // (invisible to every read tool).
    const seedSet = (
      id: string,
      title: string,
      updatedAtIso: string,
      extra: {
        grade?: string;
        topic?: string;
        items?: any[];
        createdAt?: string;
        published?: boolean;
        createdByUid?: string;
      } = {}
    ) =>
      inMemDb.getSetsMap().set(id, {
        id,
        title,
        published: extra.published !== false,
        createdByUid: extra.createdByUid ?? TEACHER_UID,
        updatedAtIso,
        payloadJson: JSON.stringify({
          id,
          title,
          ...(extra.grade ? { grade: extra.grade } : {}),
          ...(extra.topic ? { topic: extra.topic } : {}),
          ...(extra.items ? { items: extra.items } : {}),
          ...(extra.createdAt ? { createdAt: extra.createdAt } : {}),
          published: extra.published !== false
        })
      });
    seedSet('set_mcp_1', 'Deutsch Verben A1', '2026-12-01T10:00:00.000Z', {
      grade: 'Grade 4',
      topic: 'Verben',
      createdAt: '2026-11-30T10:00:00.000Z',
      items: [
        { german: 'laufen', arabic: 'يجري', exampleSentenceGerman: 'Ich laufe schnell.', emoji: '🏃' },
        { german: 'das Buch', arabic: 'الكتاب', article: 'das', example: 'Das Buch ist neu.', emoji: '📖' },
        { german: 'Haus', arabic: 'بيت', article: 'das' }
      ]
    });
    seedSet('set_mcp_2', 'Obst und Gemüse', '2026-12-02T10:00:00.000Z', {
      grade: 'Grade 5',
      topic: 'Obst und Gemüse',
      createdAt: '2026-12-01T10:00:00.000Z',
      items: [
        { german: 'der Apfel', arabic: 'تفاحة', article: 'der', exampleSentenceGerman: 'Der Apfel ist rot.', emoji: '🍎' },
        { german: 'die Banane', arabic: 'موزة', article: 'die', exampleSentenceGerman: 'Die Banane ist gelb.' }
      ]
    });
    seedSet('set_mcp_3', 'Zahlen und Farben', '2026-12-03T10:00:00.000Z', {
      grade: 'Grade 4',
      topic: 'Zahlen',
      createdAt: '2026-12-02T10:00:00.000Z',
      items: [{ german: 'eins', arabic: 'واحد', exampleSentenceGerman: 'Eins, zwei, drei.' }]
    });
    seedSet('set_mcp_4', 'Familie A1', '2026-12-04T10:00:00.000Z', {
      grade: 'Grade 5',
      topic: 'Familie',
      createdAt: '2026-12-03T10:00:00.000Z',
      published: false,
      items: [{ german: 'die Mutter', arabic: 'الأم', article: 'die', exampleSentenceGerman: 'Die Mutter kocht.' }]
    });
    seedSet('set_mcp_5', 'Geheim A1', '2026-12-04T11:00:00.000Z', {
      grade: 'Grade 6',
      topic: 'Geheim',
      createdAt: '2026-12-03T10:00:00.000Z',
      published: false,
      createdByUid: 'teacher_2',
      items: [{ german: 'geheim', arabic: 'سري', exampleSentenceGerman: 'Das ist geheim.' }]
    });

    // --- Seed: homework assignments + submissions (push 19) -------------
    inMemDb.getAssignmentsMap().set('hw_1', {
      id: 'hw_1',
      ownerUid: TEACHER_UID,
      title: 'Wörter lernen',
      groupId: 'grp_1',
      groupName: 'Kinda and Judy',
      dueDate: '2026-12-05',
      assignedStudents: [
        { id: 'stu_1', name: 'Judy Hossam', groupId: 'grp_1' },
        { id: 'stu_2', name: 'Adam Ramy', groupId: 'grp_1' }
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
      isActive: true
    });
    // Open-mode assignment: no assignedStudents roster, no due date.
    inMemDb.getAssignmentsMap().set('hw_2', {
      id: 'hw_2',
      ownerUid: TEACHER_UID,
      title: 'Offene Übung',
      groupId: 'grp_2',
      groupName: 'Freitag um 3 Uhr',
      createdAt: '2026-12-02T10:00:00.000Z',
      isActive: true
    });
    inMemDb.getSubmissionsMap().set('sub_1', {
      id: 'sub_1',
      assignmentId: 'hw_1',
      ownerUid: TEACHER_UID,
      studentId: 'stu_1',
      studentName: 'Judy Hossam',
      status: 'completed',
      completedAt: '2026-12-04T10:00:00.000Z',
      scorePercentage: 80
    });
    // In-progress only — stu_2 stays pending.
    inMemDb.getSubmissionsMap().set('sub_2', {
      id: 'sub_2',
      assignmentId: 'hw_1',
      ownerUid: TEACHER_UID,
      studentId: 'stu_2',
      studentName: 'Adam Ramy',
      status: 'in_progress',
      completedAt: '',
      scorePercentage: 0
    });
    // Open-mode submission (no studentId) — unmatched by definition.
    inMemDb.getSubmissionsMap().set('sub_open', {
      id: 'sub_open',
      assignmentId: 'hw_1',
      ownerUid: TEACHER_UID,
      studentName: 'Open Kid',
      status: 'completed',
      completedAt: '2026-12-04T11:00:00.000Z',
      scorePercentage: 90
    });
    // Another teacher's submission for the same assignment — must be
    // filtered out by the ownerUid query.
    inMemDb.getSubmissionsMap().set('sub_other_owner', {
      id: 'sub_other_owner',
      assignmentId: 'hw_1',
      ownerUid: 'teacher_2',
      studentId: 'stu_1',
      studentName: 'Judy Hossam',
      status: 'completed',
      completedAt: '2026-12-04T12:00:00.000Z',
      scorePercentage: 100
    });

    // --- Seed: portal tokens (push 19) -----------------------------------
    // Token strings are deliberately recognisable: no read output may
    // ever contain them.
    inMemDb.getPortalTokensMap().set('tok_active_aaa', {
      token: 'tok_active_aaa',
      studentId: 'stu_1',
      ownerUid: TEACHER_UID,
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: '2026-12-03T10:00:00.000Z'
    });
    inMemDb.getPortalTokensMap().set('tok_revoked_bbb', {
      token: 'tok_revoked_bbb',
      studentId: 'stu_2',
      ownerUid: TEACHER_UID,
      createdAt: '2026-11-28T10:00:00.000Z',
      revoked: true,
      lastSnapshotAt: null
    });
    // No snapshot exists for stu_9 — tests hasSnapshot false + null name.
    inMemDb.getPortalTokensMap().set('tok_ghost_ccc', {
      token: 'tok_ghost_ccc',
      studentId: 'stu_9',
      ownerUid: TEACHER_UID,
      createdAt: '2026-11-29T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: null
    });
    // Family token: one link covering two children (one row per child).
    inMemDb.getPortalTokensMap().set('tok_family_ddd', {
      token: 'tok_family_ddd',
      studentId: 'stu_3',
      studentIds: ['stu_3', 'stu_1'],
      ownerUid: TEACHER_UID,
      createdAt: '2026-11-30T10:00:00.000Z',
      revoked: false,
      lastSnapshotAt: '2026-12-03T11:00:00.000Z'
    });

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

    // Test 5: initialize handshake + tools/list exposes exactly 44 tools
    // (17 read + 27 write), read tools readOnly, write tools not.
    // (29 write types exist in TEACHER_COMMAND_TYPES; the 2 disabled ones
    // in DISABLED_WRITE_TOOLS are not registered as MCP tools.)
    console.log('Testing [MCP-05] initialize + tools/list exposes 17 read + 27 write tools...');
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
      assert.equal(tools.length, 44, `tools/list must expose exactly 44 tools, got ${tools.length}`);
      const expected = [
        ...READ_TOOLS,
        ...TEACHER_COMMAND_TYPES.filter((t) => !(DISABLED_WRITE_TOOLS as readonly string[]).includes(t))
      ].sort();
      assert.deepEqual(names, expected);
      for (const disabled of DISABLED_WRITE_TOOLS) {
        assert.equal(names.includes(disabled), false, `${disabled} is disabled and must not be listed`);
      }
      for (const tool of tools) {
        if (READ_TOOLS.includes(tool.name)) {
          assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} must be readOnlyHint`);
          assert.equal(tool.annotations?.openWorldHint, false, `${tool.name} must be openWorldHint false`);
        } else {
          assert.equal(tool.annotations?.readOnlyHint, false, `${tool.name} must NOT be readOnlyHint`);
          // Team38: destructiveHint is honest about the queued
          // command's effect (deletes/cancels/link regen/bulk promote),
          // so MCP clients do not auto-approve queueing them; the
          // on-device confirmation remains the execution gate.
          const DESTRUCTIVE = ['promote_students','cancel_lesson','delete_lesson','delete_payment_record','delete_set_word','regenerate_portal_link','cancel_pending_command','update_payment_record','move_student_to_group'];
          assert.equal(tool.annotations?.destructiveHint, DESTRUCTIVE.includes(tool.name), `${tool.name} destructiveHint`);
        }
      }
      console.log('✅ [MCP-05] initialize + tools/list exposes 17 read + 27 write tools');
    }

    // Test 5b: the two disabled write tools are rejected as unknown tools
    // (same SDK behaviour as MCP-13: HTTP 200 + JSON-RPC error, nothing
    // queued) — they must not queue a command doc.
    console.log('Testing [MCP-05b] Disabled tools extend_homework_deadline / block_date are rejected as unknown...');
    {
      const before = inMemDb.getTeacherCommandsMap().size;
      for (const name of DISABLED_WRITE_TOOLS) {
        const { status, text } = await postMcp(
          { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: { lessonId: 'l351', groupId: 'grp_1' } } },
          TOKEN_MUSE
        );
        assert.equal(status, 200);
        const rpc = parseSseJson(text);
        assert.ok(rpc.error, `expected a JSON-RPC error for disabled tool ${name}, got: ${text.slice(0, 300)}`);
        assert.equal(inMemDb.getTeacherCommandsMap().size, before, `disabled tool ${name} must not queue anything`);
      }
      console.log('✅ [MCP-05b] Disabled tools extend_homework_deadline / block_date are rejected as unknown');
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

    // Test 17b (F21, fourth pass): bucket-map eviction — requests from
    // distinct IPs past the cap evict the oldest bucket instead of
    // growing the map forever (same L22 root cause as expressApp).
    console.log('Testing [MCP-17b] F21 rate-limit buckets evicted past the cap...');
    {
      __resetMcpRateLimitForTesting();
      __setMcpRateLimitBucketCapForTesting(2);
      try {
        for (const ip of ['10.0.0.1', '10.0.0.2', '10.0.0.3']) {
          const res = await postMcp({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} }, TOKEN_MUSE, 'POST', { 'X-Forwarded-For': ip });
          assert.equal(res.status, 200, `request from ${ip} should be 200, got ${res.status}`);
        }
        assert.equal(__getMcpRateLimitBucketCountForTesting(), 2, 'bucket map must stay bounded at the cap after 3 distinct IPs');
      } finally {
        __resetMcpRateLimitForTesting();
      }
      console.log('✅ [MCP-17b] F21 rate-limit buckets evicted past the cap');
    }

    // Test 18: get_payments_overview (push 19 rework) — enriched +
    // old-style records, recordId + id alias + status, cycle block,
    // totalRecords, reads + scope, no phones.
    console.log('Testing [MCP-18] get_payments_overview rework: recordId/status/cycle/totalReads...');
    {
      const data = toolJson(await callTool('get_payments_overview', {}));
      assert.equal(data.count, 3);
      assert.equal(data.totalRecords, 3);
      assert.deepEqual(data.reads, { parent_portal_snapshots: 3 });
      assert.ok(data.scope.includes('last 5 payment-history entries'));
      assert.ok(data.scope.includes('recordId null'));
      const byId = new Map(data.students.map((s: any) => [s.studentId, s]));
      // stu_1: ENRICHED snapshot — the record keeps its real id/lessonIds/createdAt.
      assert.deepEqual(byId.get('stu_1'), {
        studentId: 'stu_1',
        name: 'Judy Hossam',
        group: 'Kinda and Judy',
        paid: false,
        amount: 500,
        lastPaymentDate: '2026-11-01',
        cycle: null,
        records: [
          {
            recordId: 'pay_rec_1',
            id: 'pay_rec_1',
            studentId: 'stu_1',
            studentName: 'Judy Hossam',
            amount: 500,
            status: 'paid',
            paidDate: '2026-11-01',
            createdAt: '2026-11-01T09:00:00.000Z',
            lessonIds: ['les_1', 'les_2']
          }
        ]
      });
      // stu_2: OLD-STYLE snapshot ({date, amount} only) — recordId null,
      // lessonIds [], createdAt null, status defaults to 'paid'.
      assert.deepEqual(byId.get('stu_2'), {
        studentId: 'stu_2',
        name: 'Adam Ramy',
        group: 'Kinda and Judy',
        paid: true,
        amount: 0,
        lastPaymentDate: '2026-11-01',
        cycle: null,
        records: [
          {
            recordId: null,
            id: null,
            studentId: 'stu_2',
            studentName: 'Adam Ramy',
            amount: 500,
            status: 'paid',
            paidDate: '2026-11-01',
            createdAt: null,
            lessonIds: []
          }
        ]
      });
      // stu_3: old-style too.
      assert.equal((byId.get('stu_3') as any).records[0].recordId, null);
      assert.equal((byId.get('stu_3') as any).records[0].id, null);
      assert.equal((byId.get('stu_3') as any).records[0].status, 'paid');
      assert.deepEqual((byId.get('stu_3') as any).records[0].lessonIds, []);
      // No phone number anywhere in the output (stu_1's raw snapshot
      // carries parentPhone 01001234567 on purpose).
      const raw = JSON.stringify(data);
      for (const forbidden of ['01001234567', 'parentPhone', 'phone']) {
        assert.equal(raw.includes(forbidden), false, `get_payments_overview must not contain ${forbidden}`);
      }
      console.log('✅ [MCP-18] get_payments_overview rework: recordId/status/cycle/totalReads');
    }

    // Test 18b: get_payments_overview filters — studentId, from/to,
    // unknown student, invalid dates.
    console.log('Testing [MCP-18b] get_payments_overview filters (studentId/from/to)...');
    {
      const one = toolJson(await callTool('get_payments_overview', { studentId: 'stu_1' }));
      assert.equal(one.count, 1);
      assert.equal(one.totalRecords, 1);
      assert.equal(one.students[0].studentId, 'stu_1');

      const inRange = toolJson(await callTool('get_payments_overview', { from: '2026-11-01', to: '2026-11-01' }));
      assert.equal(inRange.count, 3);
      assert.equal(inRange.totalRecords, 3);

      const none = toolJson(await callTool('get_payments_overview', { from: '2026-12-01' }));
      assert.equal(none.count, 3);
      assert.equal(none.totalRecords, 0);
      assert.deepEqual(none.students[0].records, []);

      const combo = toolJson(
        await callTool('get_payments_overview', { studentId: 'stu_2', from: '2026-11-01', to: '2026-11-30' })
      );
      assert.equal(combo.count, 1);
      assert.equal(combo.totalRecords, 1);

      assertToolError(await callTool('get_payments_overview', { studentId: 'stu_9' }), 'list_students');
      assertToolError(await callTool('get_payments_overview', { from: '2026-02-30' }), 'real YYYY-MM-DD');
      assertToolError(await callTool('get_payments_overview', { to: '2026-13-01' }), 'real YYYY-MM-DD');
      console.log('✅ [MCP-18b] get_payments_overview filters (studentId/from/to)');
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
            createdBy: 'muse',
            student: { id: 'stu_1', name: 'Judy Hossam' },
            details: { studentId: 'stu_1', amount: 500 },
            createdAt: '2026-12-03T10:00:00.000Z'
          },
          {
            commandId: 'cmd_phone',
            type: 'add_student',
            createdBy: 'muse',
            student: null,
            details: { name: 'New Kid', grade: 'Grade 1', extra: {} },
            createdAt: '2026-12-03T11:00:00.000Z'
          },
          {
            commandId: 'cmd_name_only',
            type: 'send_payment_reminder',
            createdBy: 'muse',
            student: { id: null, name: 'Ghost Kid' },
            details: { studentName: 'Ghost Kid' },
            createdAt: '2026-12-03T12:00:00.000Z'
          }
        ],
        // army22 #9: snapshot-cap truncation is signalled, never silent.
        snapshotsTruncated: false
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

    // Test 20: get_finance_summary — month revenue, previous month,
    // expenses null, net = revenue, scope note, single snapshot read.
    // Fix #3: sums EVERY available record and declares the 5-cap honestly
    // (truncated flag + studentsAtCap + recordsCounted).
    console.log('Testing [MCP-20] get_finance_summary monthly revenue + scope...');
    {
      resetQueryCounts();
      const nov = toolJson(await callTool('get_finance_summary', { month: '2026-11' }));
      assert.equal(nov.month, '2026-11');
      assert.equal(nov.revenue, 1500);
      assert.equal(nov.expenses, null);
      assert.equal(nov.net, 1500);
      assert.deepEqual(nov.previousMonth, { month: '2026-10', revenue: 0 });
      assert.equal(nov.revenueChange, 1500);
      assert.deepEqual(nov.reads, { parent_portal_snapshots: 3 });
      assert.ok(nov.scope.includes('last-5-per-student'));
      assert.ok(nov.scope.includes('Expenses are'));
      // Fix #3: no fixture student is at the 5-record cap, so nothing in
      // these months can be hidden — truncated is false, not just absent.
      assert.equal(nov.truncated, false);
      assert.equal(nov.studentsAtCap, 0);
      assert.equal(nov.recordsCounted, 3);
      assert.ok(nov.scope.includes('no payment in these months is hidden'));

      const dec = toolJson(await callTool('get_finance_summary', { month: '2026-12' }));
      assert.equal(dec.revenue, 0);
      assert.deepEqual(dec.previousMonth, { month: '2026-11', revenue: 1500 });
      assert.equal(dec.revenueChange, -1500);
      assert.equal(dec.truncated, false);
      assert.equal(dec.studentsAtCap, 0);
      assert.equal(dec.recordsCounted, 3);

      assertToolError(await callTool('get_finance_summary', { month: '2026-13' }), 'Invalid "month"');
      assertToolError(await callTool('get_finance_summary', { month: '2026-1' }));
      console.log('✅ [MCP-20] get_finance_summary monthly revenue + scope');
    }

    // Test 20b (Fix #3): get_finance_summary sums EVERY available record
    // and declares the 5-per-student cap honestly. stu_cap holds exactly
    // the publisher cap (5 newest entries); stu_over holds 6 entries — a
    // real snapshot never does, but the server must sum all it is given,
    // never slice to 5 itself. Both are seeded inside this block and
    // removed afterwards so no other test's snapshot counts move.
    console.log('Testing [MCP-20b] get_finance_summary truncation flag + full available sum...');
    {
      const capHistory = (dates: string[], amount: number) => dates.map((date) => ({ date, amount }));
      inMemDb.getPortalSnapshotsMap().set(
        'stu_cap',
        snapshot('stu_cap', { name: 'Cap Student', groupName: 'Kinda and Judy', grade: 'Grade 4' }, {
          paymentHistory: capHistory(['2026-11-28', '2026-11-15', '2026-11-02', '2026-10-20', '2026-10-05'], 400)
        })
      );
      inMemDb.getPortalSnapshotsMap().set(
        'stu_over',
        snapshot('stu_over', { name: 'Over Student', groupName: 'Kinda and Judy', grade: 'Grade 4' }, {
          paymentHistory: capHistory(['2026-11-25', '2026-11-18', '2026-11-10', '2026-11-03', '2026-10-25', '2026-10-12'], 100)
        })
      );
      try {
        const nov = toolJson(await callTool('get_finance_summary', { month: '2026-11' }));
        // 1500 (fixtures) + 3x400 (stu_cap Nov) + 4x100 (stu_over Nov) = 3100
        assert.equal(nov.revenue, 3100);
        // Previous month Oct: 0 + 2x400 + 2x100 = 1000
        assert.equal(nov.previousMonth.revenue, 1000);
        assert.equal(nov.revenueChange, 2100);
        // All 14 records in the window are summed — including stu_over's
        // 6th entry, which a server-side 5-slice would have dropped.
        assert.equal(nov.recordsCounted, 14);
        assert.equal(nov.studentsAtCap, 2);
        // Both capped students' oldest kept entry is inside the window's
        // reach, so older rolled-off payments could fall in these months.
        assert.equal(nov.truncated, true);
        assert.ok(nov.scope.includes('lower bound'));

        // Month 2026-12: the cap cannot hide a payment here — both capped
        // students' oldest kept entry (2026-10-05 / 2026-10-12) predates
        // the Nov–Dec window, so anything rolled off is older than it.
        const dec = toolJson(await callTool('get_finance_summary', { month: '2026-12' }));
        assert.equal(dec.revenue, 0);
        assert.equal(dec.previousMonth.revenue, 3100);
        assert.equal(dec.recordsCounted, 10);
        assert.equal(dec.studentsAtCap, 2);
        assert.equal(dec.truncated, false);
      } finally {
        inMemDb.getPortalSnapshotsMap().delete('stu_cap');
        inMemDb.getPortalSnapshotsMap().delete('stu_over');
      }
      console.log('✅ [MCP-20b] get_finance_summary truncation flag + full available sum');
    }

    // Test 21: get_homework_status — roster join, submitted/pending,
    // unmatched open-mode submissions, filters, fail-closed, 1+1 reads.
    console.log('Testing [MCP-21] get_homework_status roster join + unmatched + fail-closed...');
    {
      // Fail closed first: MCP_TEACHER_UID unset -> error, nothing listed.
      delete process.env.MCP_TEACHER_UID;
      try {
        assertToolError(await callTool('get_homework_status', {}), 'MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }

      resetQueryCounts();
      const all = toolJson(await callTool('get_homework_status', {}));
      assert.equal(all.assignments.length, 2);
      assert.equal(all.unmatchedSubmissions, 1);
      assert.equal(all.truncated, false);
      assert.deepEqual(all.reads, { homework_assignments: 2, homework_submissions: 3 });
      assert.ok(all.scope.includes('completed submission'));
      assert.equal(queryCount('homework_assignments'), 1);
      assert.equal(queryCount('homework_submissions'), 1);

      const hw1 = all.assignments.find((a: any) => a.assignmentId === 'hw_1');
      assert.equal(hw1.title, 'Wörter lernen');
      assert.equal(hw1.groupId, 'grp_1');
      assert.equal(hw1.groupName, 'Kinda and Judy');
      assert.equal(hw1.dueDate, '2026-12-05');
      assert.equal(hw1.submittedCount, 1);
      assert.equal(hw1.pendingCount, 1);
      assert.deepEqual(hw1.assigned, [
        {
          studentId: 'stu_1',
          studentName: 'Judy Hossam',
          submitted: true,
          submittedDate: '2026-12-04T10:00:00.000Z',
          score: 80
        },
        { studentId: 'stu_2', studentName: 'Adam Ramy', submitted: false, submittedDate: null, score: null }
      ]);

      // Open-mode assignment: no roster, counts 0/0, dueDate null.
      const hw2 = all.assignments.find((a: any) => a.assignmentId === 'hw_2');
      assert.deepEqual(hw2.assigned, []);
      assert.equal(hw2.submittedCount, 0);
      assert.equal(hw2.pendingCount, 0);
      assert.equal(hw2.dueDate, null);

      // assignmentId filter: 1 assignment; the open-mode submission is
      // still unmatched, the in-progress one is matched to the roster.
      const one = toolJson(await callTool('get_homework_status', { assignmentId: 'hw_1' }));
      assert.equal(one.assignments.length, 1);
      assert.equal(one.unmatchedSubmissions, 1);

      // groupId filter: hw_2 only; all hw_1 submissions are unmatched
      // against this filtered view.
      const grp = toolJson(await callTool('get_homework_status', { groupId: 'grp_2' }));
      assert.equal(grp.assignments.length, 1);
      assert.equal(grp.assignments[0].assignmentId, 'hw_2');
      assert.equal(grp.unmatchedSubmissions, 3);
      console.log('✅ [MCP-21] get_homework_status roster join + unmatched + fail-closed');
    }

    // Test 22: get_debts — only unpaid with amountDue > 0, desc, totals.
    console.log('Testing [MCP-22] get_debts current-cycle debts only...');
    {
      resetQueryCounts();
      const data = toolJson(await callTool('get_debts', {}));
      assert.equal(data.count, 2);
      assert.equal(data.totalOwed, 1000);
      assert.deepEqual(data.reads, { parent_portal_snapshots: 3 });
      assert.ok(data.scope.includes('Current cycle only'));
      // stu_2 is paid with amountDue 0 — never listed.
      assert.deepEqual(
        data.debts.map((d: any) => d.studentId),
        ['stu_1', 'stu_3']
      );
      assert.deepEqual(data.debts[0], {
        studentId: 'stu_1',
        name: 'Judy Hossam',
        group: 'Kinda and Judy',
        amountDue: 500,
        lastPaymentDate: '2026-11-01',
        cycle: null
      });
      assert.equal(queryCount('parent_portal_snapshots'), 1);
      console.log('✅ [MCP-22] get_debts current-cycle debts only');
    }

    // Test 23: get_attendance_summary — totals/rates, group aggregates,
    // from/to filters only the recent list, invalid dates error.
    console.log('Testing [MCP-23] get_attendance_summary totals + group rates + recent filter...');
    {
      resetQueryCounts();
      const data = toolJson(await callTool('get_attendance_summary', {}));
      assert.deepEqual(data.reads, { parent_portal_snapshots: 3 });
      assert.ok(data.scope.includes('(present+late)/total'));
      const byId = new Map(data.students.map((s: any) => [s.studentId, s]));
      // stu_1: present 5, absent 1, late 1 → total 7, rate 6/7 = 0.8571.
      assert.equal((byId.get('stu_1') as any).total, 7);
      assert.equal((byId.get('stu_1') as any).rate, 0.8571);
      assert.equal((byId.get('stu_1') as any).recent.length, 3);
      // stu_2/stu_3: present 5, absent 1, late 0 → total 6, rate 5/6.
      assert.equal((byId.get('stu_2') as any).total, 6);
      assert.equal((byId.get('stu_2') as any).rate, 0.8333);
      assert.deepEqual((byId.get('stu_2') as any).recent, []);
      // Groups sorted by groupName: grp_2 = 5/6 = 0.8333 over 1 student;
      // grp_1 = (6+5)/(7+6) = 11/13 = 0.8462 over 2 students.
      assert.deepEqual(data.groups, [
        { groupId: 'grp_2', groupName: 'Freitag um 3 Uhr', students: 1, rate: 0.8333 },
        { groupId: 'grp_1', groupName: 'Kinda and Judy', students: 2, rate: 0.8462 }
      ]);
      assert.equal(queryCount('parent_portal_snapshots'), 1);

      // from/to filter the recent list only — totals stay cumulative.
      const filtered = toolJson(await callTool('get_attendance_summary', { from: '2026-11-20' }));
      const stu1 = filtered.students.find((s: any) => s.studentId === 'stu_1');
      assert.equal(stu1.total, 7);
      assert.equal(stu1.rate, 0.8571);
      assert.deepEqual(
        stu1.recent.map((r: any) => r.date),
        ['2026-12-01', '2026-11-24']
      );
      const toOnly = toolJson(await callTool('get_attendance_summary', { to: '2026-11-20' }));
      assert.deepEqual(
        toOnly.students.find((s: any) => s.studentId === 'stu_1').recent.map((r: any) => r.date),
        ['2026-11-17']
      );

      assertToolError(await callTool('get_attendance_summary', { from: '2026-02-30' }), 'real YYYY-MM-DD');
      console.log('✅ [MCP-23] get_attendance_summary totals + group rates + recent filter');
    }

    // Test 24: export_backup — all six collections, tokens redacted,
    // phones stripped, truncated flags, fail-closed, one query each.
    console.log('Testing [MCP-24] export_backup collections + redaction + fail-closed...');
    {
      delete process.env.MCP_TEACHER_UID;
      try {
        assertToolError(await callTool('export_backup', {}), 'MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }

      resetQueryCounts();
      const data = toolJson(await callTool('export_backup', {}));
      assert.ok(typeof data.exportedAt === 'string' && data.exportedAt.length > 0);
      assert.deepEqual(data.collections, {
        snapshots: { count: 3, reads: 3 },
        tokens: { count: 4, reads: 4 },
        assignments: { count: 2, reads: 2 },
        submissions: { count: 3, reads: 3 },
        commands: { count: 7, reads: 7 },
        sets: { count: 3, reads: 3 }
      });
      // S8-110 assignments capped+reported; Review18 #26 tokens joined
      // the truncation map too (a partial token list must say so).
      assert.deepEqual(data.truncated, { snapshots: false, submissions: false, commands: false, sets: false, assignments: false, tokens: false }); // army22 #9 snapshots joined the map
      assert.deepEqual(data.reads, {
        parent_portal_snapshots: 3,
        parent_portal_tokens: 4,
        homework_assignments: 2,
        homework_submissions: 3,
        teacher_commands: 7,
        lernstudio_sets: 3
      });
      assert.ok(data.scope.includes('device-local'));
      assert.ok(data.scope.includes('Token values are redacted'));
      // One query per collection.
      for (const name of [
        'parent_portal_snapshots',
        'parent_portal_tokens',
        'homework_assignments',
        'homework_submissions',
        'teacher_commands',
        'lernstudio_sets'
      ]) {
        assert.equal(queryCount(name), 1, `export_backup must query ${name} exactly once`);
      }
      // Tokens: metadata only — no token string, no token key at all.
      assert.equal(data.data.tokens.length, 4);
      for (const t of data.data.tokens) {
        assert.equal('token' in t, false, 'exported token rows must not carry the token value');
      }
      // No phone number and no token string anywhere in the whole export.
      const raw = JSON.stringify(data);
      for (const forbidden of [
        '01001234567',
        '01009998888',
        '01005554444',
        '01001112222',
        'parentPhone',
        'tok_active_aaa',
        'tok_revoked_bbb',
        'tok_ghost_ccc',
        'tok_family_ddd'
      ]) {
        assert.equal(raw.includes(forbidden), false, `export_backup must not contain ${forbidden}`);
      }
      console.log('✅ [MCP-24] export_backup collections + redaction + fail-closed');
    }

    // Test 24b: export_backup filters + summary default + full flag +
    // logging (fix #4). Default is SUMMARY: no teacher note texts, no
    // recording links. studentId / groupId / section narrow the export;
    // full: true restores the complete data. Every call is logged with
    // caller, time, filter and mode.
    console.log('Testing [MCP-24b] export_backup filters + summary default + full flag + logging...');
    {
      __resetMcpRateLimitForTesting();
      // Temp docs carrying note texts, present only inside this block
      // (deleted in finally so later tests see the original fixtures).
      inMemDb.getAssignmentsMap().set('hw_note', {
        id: 'hw_note',
        ownerUid: TEACHER_UID,
        title: 'Notiz-Hausaufgabe',
        groupId: 'grp_2',
        groupName: 'Freitag um 3 Uhr',
        writtenText: 'NOTE-TEXT-HW1',
        assignedStudents: [{ id: 'stu_3', name: 'Omar Adel', groupId: 'grp_2' }],
        createdAt: '2026-12-02T11:00:00.000Z',
        isActive: true
      });
      inMemDb.getSubmissionsMap().set('sub_note', {
        id: 'sub_note',
        assignmentId: 'hw_note',
        ownerUid: TEACHER_UID,
        studentId: 'stu_3',
        studentName: 'Omar Adel',
        status: 'completed',
        completedAt: '2026-12-04T12:00:00.000Z',
        scorePercentage: 100,
        responses: [{ questionId: 'q1', studentAnswer: 'NOTE-TEXT-ANSWER' }]
      });
      try {
        // (a) Default = summary: counts include the temp docs, but no
        // note text and no recording link anywhere in the output.
        const summary = toolJson(await callTool('export_backup', {}));
        assert.equal(summary.mode, 'summary');
        assert.deepEqual(summary.filter, {});
        assert.deepEqual(summary.collections, {
          snapshots: { count: 3, reads: 3 },
          tokens: { count: 4, reads: 4 },
          assignments: { count: 3, reads: 3 },
          submissions: { count: 4, reads: 4 },
          commands: { count: 7, reads: 7 },
          sets: { count: 3, reads: 3 }
        });
        const summaryRaw = JSON.stringify(summary);
        for (const forbidden of [
          'NOTE-TEXT-JUDY',
          'NOTE-TEXT-TAUGHT',
          'NOTE-TEXT-HW1',
          'NOTE-TEXT-ANSWER',
          'https://example.com/rec1',
          'https://example.com/rec2'
        ]) {
          assert.equal(summaryRaw.includes(forbidden), false, `summary export must not contain ${forbidden}`);
        }
        const stu1Snap = summary.data.snapshots.find((s: any) => s.studentId === 'stu_1');
        assert.equal('feedback' in stu1Snap, false, 'summary snapshots must not carry the teacher note');
        assert.equal('taught' in stu1Snap, false, 'summary snapshots must not carry the taught text');
        assert.equal('recordings' in stu1Snap, false, 'summary snapshots must not carry recording links');
        assert.equal(stu1Snap.recordingsCount, 1);
        assert.equal(stu1Snap.hasTeacherNote, true);
        assert.equal(stu1Snap.payment.status, 'pending');
        // (b) full: true restores note texts; recording links stay stripped
        // in BOTH modes (review 2026-12-14 #35).
        const full = toolJson(await callTool('export_backup', { full: true }));
        assert.equal(full.mode, 'full');
        const fullRaw = JSON.stringify(full);
        for (const present of ['NOTE-TEXT-JUDY', 'NOTE-TEXT-TAUGHT', 'NOTE-TEXT-HW1', 'NOTE-TEXT-ANSWER']) {
          assert.equal(fullRaw.includes(present), true, `full export must contain ${present}`);
        }
        const fullStu1 = full.data.snapshots.find((s: any) => s.studentId === 'stu_1');
        assert.equal(fullStu1.feedback.text, 'NOTE-TEXT-JUDY');
        assert.equal('recordings' in fullStu1, false, 'full export must not carry recording links');
        assert.equal(fullRaw.includes('https://example.com/rec1'), false, 'full export must not contain recording urls');
        // (c) studentId filter: only stu_1's data (sets are shared content).
        const stu = toolJson(await callTool('export_backup', { studentId: 'stu_1' }));
        assert.equal(stu.mode, 'summary');
        assert.deepEqual(stu.filter, { studentId: 'stu_1' });
        assert.deepEqual(stu.collections, {
          snapshots: { count: 1, reads: 3 },
          tokens: { count: 2, reads: 4 },
          assignments: { count: 1, reads: 3 },
          submissions: { count: 1, reads: 4 },
          commands: { count: 1, reads: 7 },
          sets: { count: 3, reads: 3 }
        });
        assert.deepEqual(stu.data.snapshots.map((s: any) => s.studentId), ['stu_1']);
        // (d) groupId filter: only grp_1's data.
        const grp = toolJson(await callTool('export_backup', { groupId: 'grp_1' }));
        assert.deepEqual(grp.filter, { groupId: 'grp_1' });
        assert.deepEqual(grp.collections, {
          snapshots: { count: 2, reads: 3 },
          tokens: { count: 3, reads: 4 },
          assignments: { count: 1, reads: 3 },
          submissions: { count: 3, reads: 4 },
          commands: { count: 0, reads: 7 },
          sets: { count: 3, reads: 3 }
        });
        assert.deepEqual(grp.data.snapshots.map((s: any) => s.studentId).sort(), ['stu_1', 'stu_2']);
        // (e) section filter: only the tokens section is included, and
        // only that collection is read.
        const sec = toolJson(await callTool('export_backup', { section: 'tokens' }));
        assert.deepEqual(sec.filter, { section: 'tokens' });
        assert.deepEqual(sec.collections, {
          snapshots: { count: 0, reads: 0 },
          tokens: { count: 4, reads: 4 },
          assignments: { count: 0, reads: 0 },
          submissions: { count: 0, reads: 0 },
          commands: { count: 0, reads: 0 },
          sets: { count: 0, reads: 0 }
        });
        assert.deepEqual(sec.reads, {
          parent_portal_snapshots: 0,
          parent_portal_tokens: 4,
          homework_assignments: 0,
          homework_submissions: 0,
          teacher_commands: 0,
          lernstudio_sets: 0
        });
        assert.equal(sec.data.tokens.length, 4);
        assert.equal(sec.data.snapshots.length, 0);
        // (f) Unknown student: empty student-scoped sections, sets stay.
        const ghost = toolJson(await callTool('export_backup', { studentId: 'ghost' }));
        assert.equal(ghost.collections.snapshots.count, 0);
        assert.equal(ghost.collections.tokens.count, 0);
        assert.equal(ghost.collections.sets.count, 3);
        assert.ok(ghost.scope.includes('No data matched'));
        // (g) Every call is logged: caller, time, filter, mode.
        const logged: string[] = [];
        const origLog = console.log;
        (console as any).log = (...args: any[]) => {
          logged.push(args.map((a) => String(a)).join(' '));
        };
        try {
          toolJson(await callTool('export_backup', { studentId: 'stu_1' }));
        } finally {
          (console as any).log = origLog;
        }
        const line = logged.find((l) => l.includes('export_backup'));
        assert.ok(line, 'export_backup must log every call');
        assert.ok(line!.includes('muse'), 'log must name the caller');
        assert.ok(line!.includes('stu_1'), 'log must name the filter');
        assert.ok(line!.includes('summary'), 'log must name the mode');
        console.log('✅ [MCP-24b] export_backup filters + summary default + full flag + logging');
      } finally {
        inMemDb.getAssignmentsMap().delete('hw_note');
        inMemDb.getSubmissionsMap().delete('sub_note');
      }
    }

    // Test 24c (N9-C1): export_backup strips homework credentials and
    // answer keys in BOTH modes. A leaked shareToken lets anyone submit
    // as any student; a leaked attemptSecret lets anyone overwrite an
    // in-progress submission; answer keys must never reach an MCP client
    // (the public short-link DTO strips exactly these).
    console.log('Testing [MCP-24c] export_backup strips shareToken/attemptSecret/answer keys in both modes...');
    {
      __resetMcpRateLimitForTesting();
      inMemDb.getAssignmentsMap().set('hw_n9c1', {
        id: 'hw_n9c1',
        ownerUid: TEACHER_UID,
        title: 'N9C1-Hausaufgabe',
        groupId: 'grp_1',
        groupName: 'Kinda and Judy',
        shareToken: 'SECRET-SHARETOKEN-N9C1',
        ownerEmail: 'owner-n9c1@example.com',
        setSnapshot: {
          id: 'set_n9c1',
          title: 'N9C1 Set',
          customExercises: [
            {
              id: 'ex1',
              question: 'Was ist das?',
              correctAnswer: 'ANSWER-CORRECT-N9C1',
              acceptedAnswers: ['ANSWER-ACCEPTED-N9C1'],
              explanationAr: 'ANSWER-EXPL-N9C1',
              answerKey: 'ANSWER-KEY-N9C1',
              teacherNotes: 'ANSWER-NOTES-N9C1'
            }
          ]
        },
        assignedStudents: [{ id: 'stu_1', name: 'Judy Hossam', groupId: 'grp_1' }],
        createdAt: '2026-12-03T10:00:00.000Z',
        isActive: true
      });
      inMemDb.getSubmissionsMap().set('sub_n9c1', {
        id: 'sub_n9c1',
        assignmentId: 'hw_n9c1',
        ownerUid: TEACHER_UID,
        studentId: 'stu_1',
        studentName: 'Judy Hossam',
        status: 'in_progress',
        attemptSecret: 'SECRET-ATTEMPT-N9C1',
        ownerEmail: 'owner-n9c1@example.com',
        completedAt: '',
        scorePercentage: 0
      });
      const forbidden = [
        'SECRET-SHARETOKEN-N9C1',
        'SECRET-ATTEMPT-N9C1',
        'owner-n9c1@example.com',
        'ANSWER-CORRECT-N9C1',
        'ANSWER-ACCEPTED-N9C1',
        'ANSWER-EXPL-N9C1',
        'ANSWER-KEY-N9C1',
        'ANSWER-NOTES-N9C1'
      ];
      try {
        for (const mode of ['summary', 'full'] as const) {
          const data = toolJson(
            await callTool('export_backup', mode === 'full' ? { full: true } : {})
          );
          assert.equal(data.mode, mode);
          // The docs themselves are exported (title present) — only the
          // credential/answer-key fields are stripped.
          const raw = JSON.stringify(data);
          assert.ok(raw.includes('N9C1-Hausaufgabe'), `${mode} export must still contain the assignment`);
          for (const secret of forbidden) {
            assert.equal(raw.includes(secret), false, `${mode} export must not contain ${secret}`);
          }
          const hw = data.data.assignments.find((a: any) => a.id === 'hw_n9c1');
          assert.ok(hw, `${mode} export must include hw_n9c1`);
          assert.equal('shareToken' in hw, false, `${mode}: assignment must not carry shareToken`);
          assert.equal('ownerEmail' in hw, false, `${mode}: assignment must not carry ownerEmail`);
          const ex = hw.setSnapshot?.customExercises?.[0] ?? {};
          assert.equal('correctAnswer' in ex, false, `${mode}: exercise must not carry correctAnswer`);
          assert.equal('answerKey' in ex, false, `${mode}: exercise must not carry answerKey`);
          const sub = data.data.submissions.find((s: any) => s.id === 'sub_n9c1');
          assert.ok(sub, `${mode} export must include sub_n9c1`);
          assert.equal('attemptSecret' in sub, false, `${mode}: submission must not carry attemptSecret`);
        }
        console.log('✅ [MCP-24c] export_backup strips shareToken/attemptSecret/answer keys in both modes');
      } finally {
        inMemDb.getAssignmentsMap().delete('hw_n9c1');
        inMemDb.getSubmissionsMap().delete('sub_n9c1');
      }
    }

    // Test 25: list_portal_links — metadata only, family token = one row
    // per child, revoked/ghost handling, fail-closed, lazy snapshot read.
    console.log('Testing [MCP-25] list_portal_links metadata only + family rows...');
    {
      delete process.env.MCP_TEACHER_UID;
      try {
        assertToolError(await callTool('list_portal_links', {}), 'MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }

      resetQueryCounts();
      const data = toolJson(await callTool('list_portal_links', {}));
      assert.equal(data.count, 5);
      assert.equal(data.activeCount, 4);
      assert.deepEqual(data.reads, { parent_portal_tokens: 4, parent_portal_snapshots: 3 });
      assert.ok(data.scope.includes('never returned'));
      assert.equal(queryCount('parent_portal_tokens'), 1);
      assert.equal(queryCount('parent_portal_snapshots'), 1);
      const byId = new Map<string, any[]>();
      for (const link of data.links) {
        const rows = byId.get(link.studentId) ?? [];
        rows.push(link);
        byId.set(link.studentId, rows);
      }
      // stu_1: two rows (own active token + family token), both active.
      assert.equal(byId.get('stu_1')!.length, 2);
      assert.ok(byId.get('stu_1')!.every((l: any) => l.studentName === 'Judy Hossam' && l.revoked === false && l.hasSnapshot === true));
      // stu_2: one revoked row.
      assert.deepEqual(byId.get('stu_2'), [
        {
          studentId: 'stu_2',
          studentName: 'Adam Ramy',
          createdAt: '2026-11-28T10:00:00.000Z',
          revoked: true,
          lastSnapshotAt: null,
          hasSnapshot: true
        }
      ]);
      // stu_3: family token row.
      assert.equal(byId.get('stu_3')![0].studentName, 'Omar Adel');
      assert.equal(byId.get('stu_3')![0].hasSnapshot, true);
      // stu_9: no snapshot — null name, hasSnapshot false, still listed.
      assert.deepEqual(byId.get('stu_9'), [
        {
          studentId: 'stu_9',
          studentName: null,
          createdAt: '2026-11-29T10:00:00.000Z',
          revoked: false,
          lastSnapshotAt: null,
          hasSnapshot: false
        }
      ]);
      // No token VALUE anywhere (the word "token" legitimately appears
      // in the scope note: "the token/link itself is never returned").
      const raw = JSON.stringify(data);
      for (const forbidden of ['tok_active_aaa', 'tok_revoked_bbb', 'tok_ghost_ccc', 'tok_family_ddd']) {
        assert.equal(raw.includes(forbidden), false, `list_portal_links must not contain ${forbidden}`);
      }
      console.log('✅ [MCP-25] list_portal_links metadata only + family rows');
    }

    // Test 26: the 4 new write tools queue pending docs with exact
    // payloads; schema refines reject empty/invalid payloads (nothing
    // queued).
    console.log('Testing [MCP-26] New write tools queue + schema refines...');
    {
      const commandsMap = inMemDb.getTeacherCommandsMap();
      const queueOne = async (name: string, args: any) => {
        const before = commandsMap.size;
        const data = toolJson(await callTool(name, args));
        assert.equal(data.status, 'pending');
        assert.equal(commandsMap.size, before + 1);
        const doc = commandsMap.get(data.commandId);
        assert.equal(doc.type, name);
        assert.equal(doc.status, 'pending');
        assert.equal(doc.ownerUid, TEACHER_UID);
        assert.equal(doc.createdBy, 'muse');
        return doc;
      };

      // update_payment_record: recordId required; amount or paidDate required.
      assertToolError(await callTool('update_payment_record', {}));
      assertToolError(await callTool('update_payment_record', { recordId: 'pay_1' }));
      assertToolError(await callTool('update_payment_record', { recordId: 'pay_1', amount: -5 }));
      assertToolError(await callTool('update_payment_record', { recordId: 'pay_1', paidDate: '2026-13-01' }));
      assert.deepEqual((await queueOne('update_payment_record', { recordId: 'pay_1', amount: 100 })).payload, {
        recordId: 'pay_1',
        amount: 100
      });
      assert.deepEqual(
        (await queueOne('update_payment_record', { recordId: 'pay_1', paidDate: '2026-11-02' })).payload,
        { recordId: 'pay_1', paidDate: '2026-11-02' }
      );

      // delete_payment_record: recordId required.
      assertToolError(await callTool('delete_payment_record', {}));
      assert.deepEqual((await queueOne('delete_payment_record', { recordId: 'pay_1' })).payload, {
        recordId: 'pay_1'
      });

      // update_student: studentId required; at least one field; enum + ranges.
      assertToolError(await callTool('update_student', { studentId: 'stu_1' }));
      assertToolError(await callTool('update_student', { studentId: 'stu_1', paymentPlan: 'bogus' }));
      assertToolError(await callTool('update_student', { studentId: 'stu_1', bundleSize: 0 }));
      assertToolError(await callTool('update_student', { studentId: 'stu_1', packagePrice: -1 }));
      assert.deepEqual((await queueOne('update_student', { studentId: 'stu_1', packagePrice: 600 })).payload, {
        studentId: 'stu_1',
        packagePrice: 600
      });
      assert.deepEqual(
        (await queueOne('update_student', { studentId: 'stu_1', bundleSize: 8, notes: 'x' })).payload,
        { studentId: 'stu_1', bundleSize: 8, notes: 'x' }
      );
      console.log('✅ [MCP-26] New write tools queue + schema refines');
    }

    // Test 27: cancel_pending_command embeds a best-effort targetSummary
    // (live pending target only); missing/expired/applied targets queue
    // with targetSummary null.
    console.log('Testing [MCP-27] cancel_pending_command targetSummary embedding...');
    {
      const commandsMap = inMemDb.getTeacherCommandsMap();
      const seedTarget = (id: string, doc: any) => commandsMap.set(id, doc);
      seedTarget('cmd_target', {
        id: 'cmd_target',
        type: 'record_payment',
        payload: { studentId: 'stu_1', amount: 500 },
        status: 'pending',
        createdAt: '2026-12-03T10:00:00.000Z',
        expiresAt: '2027-12-03T10:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      seedTarget('cmd_target_expired', {
        id: 'cmd_target_expired',
        type: 'record_payment',
        payload: { studentId: 'stu_2', amount: 400 },
        status: 'pending',
        createdAt: '2026-12-01T10:00:00.000Z',
        expiresAt: '2020-01-01T00:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      seedTarget('cmd_target_applied', {
        id: 'cmd_target_applied',
        type: 'cancel_lesson',
        payload: { lessonId: 'les_9' },
        status: 'applied',
        createdAt: '2026-12-03T09:00:00.000Z',
        expiresAt: '2027-12-03T09:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      seedTarget('cmd_target_name_only', {
        id: 'cmd_target_name_only',
        type: 'send_payment_reminder',
        payload: { studentName: 'Ghost Kid' },
        status: 'pending',
        createdAt: '2026-12-03T12:00:00.000Z',
        expiresAt: '2027-12-03T12:00:00.000Z',
        createdBy: 'muse',
        ownerUid: TEACHER_UID
      });
      const cancelOne = async (targetCommandId: string) => {
        const data = toolJson(await callTool('cancel_pending_command', { targetCommandId }));
        assert.equal(data.status, 'pending');
        const doc = commandsMap.get(data.commandId);
        assert.equal(doc.type, 'cancel_pending_command');
        assert.equal(doc.payload.targetCommandId, targetCommandId);
        return doc.payload.targetSummary;
      };

      // Live pending target with a studentId → resolved student name.
      assert.deepEqual(await cancelOne('cmd_target'), {
        type: 'record_payment',
        studentName: 'Judy Hossam',
        createdAt: '2026-12-03T10:00:00.000Z'
      });
      // Live pending target with a bare studentName → carried through.
      assert.deepEqual(await cancelOne('cmd_target_name_only'), {
        type: 'send_payment_reminder',
        studentName: 'Ghost Kid',
        createdAt: '2026-12-03T12:00:00.000Z'
      });
      // Expired / applied / missing targets → queued anyway, summary null.
      assert.equal(await cancelOne('cmd_target_expired'), null);
      assert.equal(await cancelOne('cmd_target_applied'), null);
      assert.equal(await cancelOne('cmd_does_not_exist'), null);

      // Missing targetCommandId is rejected by the schema (nothing queued).
      const before = commandsMap.size;
      assertToolError(await callTool('cancel_pending_command', {}));
      assert.equal(commandsMap.size, before);
      console.log('✅ [MCP-27] cancel_pending_command targetSummary embedding');
    }

    // Test 28: read-only proof + single-read proof for ALL new read
    // tools: no map grows, and each tool issues exactly one query per
    // collection it reads.
    console.log('Testing [MCP-28] New read tools are read-only + one query per collection...');
    {
      const sizesBefore = {
        snapshots: inMemDb.getPortalSnapshotsMap().size,
        assignments: inMemDb.getAssignmentsMap().size,
        submissions: inMemDb.getSubmissionsMap().size,
        tokens: inMemDb.getPortalTokensMap().size,
        sets: inMemDb.getSetsMap().size,
        commands: inMemDb.getTeacherCommandsMap().size,
        financeSnapshots: inMemDb.getFinanceSnapshotsMap().size
      };
      const expectOneQuery = async (tool: string, args: any, expected: Record<string, number>) => {
        resetQueryCounts();
        toolJson(await callTool(tool, args));
        for (const [collection, count] of Object.entries(expected)) {
          assert.equal(queryCount(collection), count, `${tool} must query ${collection} exactly ${count}x`);
        }
      };
      await expectOneQuery('get_payments_overview', {}, { parent_portal_snapshots: 1 });
      await expectOneQuery('get_finance_summary', { month: '2026-11' }, { parent_portal_snapshots: 1 });
      await expectOneQuery('get_finance_accounts', {}, { finance_snapshots: 1 });
      await expectOneQuery('get_homework_status', {}, { homework_assignments: 1, homework_submissions: 1 });
      await expectOneQuery('get_debts', {}, { parent_portal_snapshots: 1 });
      await expectOneQuery('get_attendance_summary', {}, { parent_portal_snapshots: 1 });
      await expectOneQuery('list_portal_links', {}, { parent_portal_tokens: 1, parent_portal_snapshots: 1 });
      await expectOneQuery('export_backup', {}, {
        parent_portal_snapshots: 1,
        parent_portal_tokens: 1,
        homework_assignments: 1,
        homework_submissions: 1,
        teacher_commands: 1,
        lernstudio_sets: 1
      });
      assert.deepEqual(
        {
          snapshots: inMemDb.getPortalSnapshotsMap().size,
          assignments: inMemDb.getAssignmentsMap().size,
          submissions: inMemDb.getSubmissionsMap().size,
          tokens: inMemDb.getPortalTokensMap().size,
          sets: inMemDb.getSetsMap().size,
          commands: inMemDb.getTeacherCommandsMap().size,
          financeSnapshots: inMemDb.getFinanceSnapshotsMap().size
        },
        sizesBefore,
        'new read tools must not write anything'
      );
      console.log('✅ [MCP-28] New read tools are read-only + one query per collection');
    }

    // Test 29: get_sets + get_set_words — filters, words opt-in, scope, one query.
    console.log('Testing [MCP-29] get_sets / get_set_words...');
    {
      // Fresh rate-limit budget: the suite's default is 60 requests/minute
      // and tests 18-28 have nearly spent it by now.
      __resetMcpRateLimitForTesting();
      // No filter: 3 published + the teacher's own unpublished set, newest
      // first. The other teacher's unpublished set stays invisible.
      const all = toolJson(await callTool('get_sets', {}));
      assert.equal(all.count, 4);
      assert.equal(all.searchedNewest, 100);
      assert.equal(all.hasMoreSetsBeyondSearch, false);
      assert.deepEqual(
        all.sets.map((s: any) => s.id),
        ['set_mcp_4', 'set_mcp_3', 'set_mcp_2', 'set_mcp_1']
      );
      assert.equal(all.sets[0].name, 'Familie A1');
      assert.equal(all.sets[0].grade, 'Grade 5');
      assert.equal(all.sets[0].lesson, 'Familie');
      assert.equal(all.sets[0].wordCount, 1);
      assert.equal(all.sets[0].createdAt, '2026-12-03T10:00:00.000Z');
      assert.equal('words' in all.sets[0], false, 'get_sets must not return words by default');
      assert.equal(
        all.sets.some((s: any) => s.id === 'set_mcp_5'),
        false,
        'another teacher\'s unpublished set must stay invisible'
      );

      const grade4 = toolJson(await callTool('get_sets', { grade: 'Grade 4' }));
      assert.deepEqual(
        grade4.sets.map((s: any) => s.id),
        ['set_mcp_3', 'set_mcp_1']
      );

      const lesson = toolJson(await callTool('get_sets', { lesson: 'VERBEN' }));
      assert.equal(lesson.count, 1);
      assert.equal(lesson.sets[0].id, 'set_mcp_1');

      const limited = toolJson(await callTool('get_sets', { limit: 2 }));
      assert.equal(limited.count, 2);
      assert.deepEqual(
        limited.sets.map((s: any) => s.id),
        ['set_mcp_4', 'set_mcp_3']
      );

      // includeWords=true: words only on the returned sets (limit 1 => the
      // teacher's own unpublished set).
      const withWords = toolJson(await callTool('get_sets', { includeWords: true, limit: 1 }));
      assert.equal(withWords.sets[0].id, 'set_mcp_4');
      assert.deepEqual(withWords.sets[0].words, [
        { german: 'die Mutter', arabic: 'الأم', article: 'die', sentence: 'Die Mutter kocht.', emoji: null, order: 1 }
      ]);

      // get_set_words happy path: fields incl. 1-based order, sentence
      // fallback (exampleSentenceGerman, then legacy `example`, then ''),
      // article/emoji null when the item has none.
      const words = toolJson(await callTool('get_set_words', { setId: 'set_mcp_1' }));
      assert.equal(words.setId, 'set_mcp_1');
      assert.equal(words.name, 'Deutsch Verben A1');
      assert.equal(words.wordCount, 3);
      assert.deepEqual(words.words, [
        { german: 'laufen', arabic: 'يجري', article: null, sentence: 'Ich laufe schnell.', emoji: '🏃', order: 1 },
        { german: 'das Buch', arabic: 'الكتاب', article: 'das', sentence: 'Das Buch ist neu.', emoji: '📖', order: 2 },
        { german: 'Haus', arabic: 'بيت', article: 'das', sentence: '', emoji: null, order: 3 }
      ]);

      // Own unpublished set is readable by id too.
      const ownUnpub = toolJson(await callTool('get_set_words', { setId: 'set_mcp_4' }));
      assert.equal(ownUnpub.wordCount, 1);
      assert.equal(ownUnpub.words[0].german, 'die Mutter');

      // Missing id, and another teacher's unpublished set, both read as
      // "not found".
      assertToolError(await callTool('get_set_words', { setId: 'set_nope' }), 'check the id from get_sets');
      assertToolError(await callTool('get_set_words', { setId: 'set_mcp_5' }), 'check the id from get_sets');

      // Bounded targeted queries per call. Review15 #6: get_sets runs
      // two filtered queries (published + own) instead of one
      // whole-collection scan that stranger drafts could crowd out.
      resetQueryCounts();
      toolJson(await callTool('get_sets', {}));
      assert.equal(queryCount('lernstudio_sets'), 2, 'get_sets must run the two targeted lernstudio_sets queries');
      resetQueryCounts();
      toolJson(await callTool('get_set_words', { setId: 'set_mcp_2' }));
      assert.equal(queryCount('lernstudio_sets'), 1, 'get_set_words must query lernstudio_sets exactly once');
      console.log('✅ [MCP-29] get_sets / get_set_words');
    }
    // Test 30: the 5 new set write tools queue pending docs with exact
    // payloads; schema refines reject empty updates and >200 words
    // (nothing queued).
    console.log('Testing [MCP-30] New set write tools queue + schema refines...');
    {
      // Fresh rate-limit bucket: the suite is past the 60/min cap by now
      // (same helper Test 17 uses); the tools under test queue via
      // Firestore, the limiter is not what is being tested here.
      __resetMcpRateLimitForTesting();
      const commandsMap = inMemDb.getTeacherCommandsMap();
      const queueOne = async (name: string, args: any) => {
        const before = commandsMap.size;
        const data = toolJson(await callTool(name, args));
        assert.equal(data.status, 'pending');
        assert.equal(typeof data.commandId, 'string');
        assert.equal(commandsMap.size, before + 1);
        const doc = commandsMap.get(data.commandId);
        assert.equal(doc.type, name);
        assert.equal(doc.status, 'pending');
        assert.equal(doc.ownerUid, TEACHER_UID);
        assert.equal(doc.createdBy, 'muse');
        return doc;
      };
      const assertQueuesNothing = async (name: string, args: any) => {
        const before = commandsMap.size;
        assertToolError(await callTool(name, args));
        assert.equal(commandsMap.size, before, `${name} rejected call must not queue anything`);
      };

      // create_set: name + grade + lesson required.
      await assertQueuesNothing('create_set', {});
      await assertQueuesNothing('create_set', { name: 'Familie', grade: 'Grade 5' });
      await assertQueuesNothing('create_set', { name: 'Familie', lesson: 'Lektion 5' });
      assert.deepEqual(
        (await queueOne('create_set', { name: 'Familie', grade: 'Grade 5', lesson: 'Lektion 5' })).payload,
        { name: 'Familie', grade: 'Grade 5', lesson: 'Lektion 5' }
      );

      // update_set: setId required; at least one of name/grade/lesson.
      await assertQueuesNothing('update_set', {});
      await assertQueuesNothing('update_set', { setId: 'set_1' });
      assert.deepEqual((await queueOne('update_set', { setId: 'set_1', name: 'Familie neu' })).payload, {
        setId: 'set_1',
        name: 'Familie neu'
      });
      assert.deepEqual(
        (await queueOne('update_set', { setId: 'set_1', grade: 'Grade 6', lesson: 'Lektion 6' })).payload,
        { setId: 'set_1', grade: 'Grade 6', lesson: 'Lektion 6' }
      );

      // add_set_words: setId + 1..200 words required.
      const words = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ german: `Wort${i + 1}`, arabic: `كلمة${i + 1}` }));
      await assertQueuesNothing('add_set_words', {});
      await assertQueuesNothing('add_set_words', { setId: 'set_1', words: [] });
      await assertQueuesNothing('add_set_words', { setId: 'set_1', words: words(201) });
      await assertQueuesNothing('add_set_words', { setId: 'set_1', words: [{ german: '' }] });
      assert.deepEqual(
        (
          await queueOne('add_set_words', {
            setId: 'set_1',
            words: [{ german: 'Haus', article: 'das', arabic: 'بيت', sentence: 'Das Haus ist groß.' }]
          })
        ).payload,
        {
          setId: 'set_1',
          words: [{ german: 'Haus', article: 'das', arabic: 'بيت', sentence: 'Das Haus ist groß.' }]
        }
      );
      assert.equal(
        (await queueOne('add_set_words', { setId: 'set_1', words: words(200) })).payload.words.length,
        200
      );

      // update_set_word: setId + wordId required; at least one word field.
      await assertQueuesNothing('update_set_word', {});
      await assertQueuesNothing('update_set_word', { setId: 'set_1', wordId: 'w_1' });
      assert.deepEqual(
        (await queueOne('update_set_word', { setId: 'set_1', wordId: 'w_1', german: 'Häuser' })).payload,
        { setId: 'set_1', wordId: 'w_1', german: 'Häuser' }
      );
      assert.deepEqual(
        (
          await queueOne('update_set_word', {
            setId: 'set_1',
            wordId: 'w_1',
            arabic: 'منزل',
            article: 'das',
            sentence: 'Das Haus ist neu.',
            emoji: '🏠'
          })
        ).payload,
        {
          setId: 'set_1',
          wordId: 'w_1',
          arabic: 'منزل',
          article: 'das',
          sentence: 'Das Haus ist neu.',
          emoji: '🏠'
        }
      );

      // delete_set_word: setId + wordId required.
      await assertQueuesNothing('delete_set_word', {});
      await assertQueuesNothing('delete_set_word', { setId: 'set_1' });
      assert.deepEqual((await queueOne('delete_set_word', { setId: 'set_1', wordId: 'w_1' })).payload, {
        setId: 'set_1',
        wordId: 'w_1'
      });
      console.log('✅ [MCP-30] New set write tools queue + schema refines');
    }

    // Test 31 (N9-C2): queued commands are idempotent — a retried tool
    // call (same type + payload) reuses the first command doc instead
    // of queueing a second pending card the teacher could approve twice.
    console.log('Testing [MCP-31] Retried write tool call dedupes to one pending command...');
    {
      __resetMcpRateLimitForTesting();
      const before = inMemDb.getTeacherCommandsMap().size;
      const first = toolJson(await callTool('record_payment', { studentId: 'stu_2', amount: 300, method: 'cash' }));
      assert.equal(first.status, 'pending');
      assert.equal(first.duplicate, undefined);
      assert.equal(typeof first.commandId, 'string');
      assert.equal(inMemDb.getTeacherCommandsMap().size, before + 1);
      const doc = inMemDb.getTeacherCommandsMap().get(first.commandId);
      assert.equal(doc.type, 'record_payment');
      assert.equal(typeof doc.idempotencyKey, 'string');
      assert.ok(doc.id.startsWith('cmd_'), 'idempotent doc id is deterministic (cmd_<hash>)');

      // Same call again: same commandId, flagged duplicate, no new doc.
      const retry = toolJson(await callTool('record_payment', { studentId: 'stu_2', amount: 300, method: 'cash' }));
      assert.equal(retry.commandId, first.commandId);
      assert.equal(retry.status, 'pending');
      assert.equal(retry.duplicate, true);
      assert.equal(inMemDb.getTeacherCommandsMap().size, before + 1, 'retry must not queue a second command');

      // A different payload is a different command.
      const other = toolJson(await callTool('record_payment', { studentId: 'stu_2', amount: 301, method: 'cash' }));
      assert.notEqual(other.commandId, first.commandId);
      assert.equal(other.duplicate, undefined);
      assert.equal(inMemDb.getTeacherCommandsMap().size, before + 2);
      console.log('✅ [MCP-31] Retried write tool call dedupes to one pending command');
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
