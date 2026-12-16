/**
 * get_finance_accounts MCP tool tests — POST /api/mcp (Streamable HTTP,
 * stateless). Mirrors the mcpServer.test.ts pattern (in-memory Admin
 * Firestore override + live HTTP server on port 0).
 *
 * Fixture: one mismatched account (true opening 1000 + transactions 500
 * = 1500, but the app displays 1900 — the N15 legacy-doubled-balance
 * signal, caught even though displayed == computed), one clean account,
 * one inconclusive account (no true opening recorded), and the
 * missing-doc case. Also covers a legacy pre-P1 snapshot doc, fail-closed
 * without MCP_TEACHER_UID, the read-only proof, and the single-doc-read
 * proof.
 *
 * Run: ./node_modules/.bin/tsx src/tests/financeSnapshotMcp.test.ts
 */
import assert from 'node:assert/strict';
import expressApp from '../api/expressApp';
import {
  getInMemoryAdminFirestore,
  resetAdminFirestoreForTesting,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { __resetMcpRateLimitForTesting } from '../api/mcpServer';

// Set test environment flag for the test runner
(globalThis as any).__TEST_ENV__ = true;

// Obviously fake test tokens — never real credentials.
const TOKEN_MUSE = 'test-token-muse-aaaa1111';
const TEACHER_UID = 'teacher_1';

const FINANCE_SNAPSHOT = {
  ownerUid: TEACHER_UID,
  // P1 (fifth-pass 2026-12-07): acc_cash is the N15 signal in the shape
  // the old flag could never see — initialBalance was seeded doubled
  // (true opening 1000 + 400 already counted = 1400), transactions 500,
  // so computed (1400 + 500 = 1900) EQUALS displayed (1900) while the
  // true-opening check (1000 + 500 = 1500 != 1900) is a mismatch.
  // acc_bank is clean (true opening on file, agrees). acc_wallet has no
  // true opening recorded, so its N15 check is inconclusive, never clean.
  accounts: [
    {
      id: 'acc_cash',
      name: 'Cash',
      initialBalance: 1400,
      openingBalance: 1000,
      transactionSum: 500,
      transactionCount: 3,
      computedBalance: 1900,
      displayedBalance: 1900,
      balanceCheck: 'mismatch'
    },
    {
      id: 'acc_bank',
      name: 'Bank',
      type: 'credit',
      currency: 'USD',
      initialBalance: 200,
      openingBalance: 200,
      transactionSum: 50,
      transactionCount: 1,
      computedBalance: 250,
      displayedBalance: 250,
      balanceCheck: 'clean'
    },
    {
      id: 'acc_wallet',
      name: 'Wallet',
      initialBalance: 70,
      openingBalance: null,
      transactionSum: 70,
      transactionCount: 1,
      computedBalance: 140,
      displayedBalance: 140,
      balanceCheck: 'inconclusive'
    }
  ],
  updatedAt: '2026-12-07T10:00:00.000Z'
};

async function runFinanceSnapshotMcpTests() {
  console.log('================================================================================');
  console.log('FINANCE SNAPSHOT MCP TEST SUITE: get_finance_accounts');
  console.log('================================================================================');

  const savedEnv: Record<string, string | undefined> = {
    MCP_TOKEN_MUSE: process.env.MCP_TOKEN_MUSE,
    MCP_TEACHER_UID: process.env.MCP_TEACHER_UID
  };
  process.env.MCP_TOKEN_MUSE = TOKEN_MUSE;
  process.env.MCP_TEACHER_UID = TEACHER_UID;

  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const inMemDb = getInMemoryAdminFirestore();
  inMemDb.clear();
  setAdminFirestoreOverrideForTesting(inMemDb as any);

  // Query-count spy (same pattern as mcpServer.test.ts push 19): every
  // Firestore read starts with a db.collection(name) call, so counting
  // those proves the tool does exactly one doc read.
  const collectionQueryCounts = new Map<string, number>();
  const origCollection = inMemDb.collection.bind(inMemDb);
  (inMemDb as any).collection = (name: string) => {
    collectionQueryCounts.set(name, (collectionQueryCounts.get(name) || 0) + 1);
    return origCollection(name);
  };
  const resetQueryCounts = () => collectionQueryCounts.clear();
  const queryCount = (name: string) => collectionQueryCounts.get(name) || 0;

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

  const seedSnapshot = async () => {
    await inMemDb.collection('finance_snapshots').doc(TEACHER_UID).set(FINANCE_SNAPSHOT);
  };

  try {
    // --- tools/list offers the tool, read-only ---------------------------
    console.log('Testing [FIN-01] tools/list offers get_finance_accounts as read-only...');
    {
      const list = await postMcp(
        { jsonrpc: '2.0', id: ++rpcId, method: 'tools/list', params: {} },
        TOKEN_MUSE
      );
      assert.equal(list.status, 200, `tools/list should be HTTP 200, got ${list.status}`);
      const tools = parseSseJson(list.text).result.tools;
      const tool = tools.find((t: any) => t.name === 'get_finance_accounts');
      assert.ok(tool, 'get_finance_accounts must be listed');
      assert.equal(tool.annotations?.readOnlyHint, true, 'get_finance_accounts must be read-only');
      assert.equal(tool.annotations?.destructiveHint, false);
      console.log('✅ [FIN-01] tools/list offers get_finance_accounts as read-only');
    }

    // --- Mismatched + clean + inconclusive accounts -----------------------
    console.log('Testing [FIN-02] mismatched account flagged, clean account not, inconclusive listed...');
    {
      await seedSnapshot();
      resetQueryCounts();
      const out = toolJson(await callTool('get_finance_accounts', {}));
      assert.equal(out.snapshotMissing, false);
      assert.equal(out.updatedAt, '2026-12-07T10:00:00.000Z');
      assert.deepEqual(out.reads, { finance_snapshots: 1 });
      assert.equal(queryCount('finance_snapshots'), 1, 'must do exactly one doc read');
      assert.ok(out.scope.includes('mismatch=true'), 'scope must explain the mismatch flag');
      assert.ok(out.scope.includes('inconclusive'), 'scope must explain the inconclusive state');
      assert.deepEqual(out.accounts, [
        {
          id: 'acc_cash',
          name: 'Cash',
          type: 'bank',
          currency: 'EGP',
          initialBalance: 1400,
          openingBalance: 1000,
          transactionSum: 500,
          transactionCount: 3,
          computedBalance: 1900,
          displayedBalance: 1900,
          balanceCheck: 'mismatch',
          mismatch: true
        },
        {
          id: 'acc_bank',
          name: 'Bank',
          type: 'credit',
          currency: 'USD',
          initialBalance: 200,
          openingBalance: 200,
          transactionSum: 50,
          transactionCount: 1,
          computedBalance: 250,
          displayedBalance: 250,
          balanceCheck: 'clean',
          mismatch: false
        },
        {
          id: 'acc_wallet',
          name: 'Wallet',
          type: 'bank',
          currency: 'EGP',
          initialBalance: 70,
          openingBalance: null,
          transactionSum: 70,
          transactionCount: 1,
          computedBalance: 140,
          displayedBalance: 140,
          balanceCheck: 'inconclusive',
          mismatch: false
        }
      ]);
      assert.deepEqual(out.mismatchedAccounts, ['acc_cash']);
      assert.deepEqual(out.inconclusiveAccounts, ['acc_wallet']);
      console.log('✅ [FIN-02] mismatched account flagged (displayed == computed — the old flag would have missed it), clean account not, inconclusive listed');
    }

    // --- Read-only: the tool writes nothing -------------------------------
    console.log('Testing [FIN-03] get_finance_accounts writes nothing...');
    {
      const sizeBefore = inMemDb.getFinanceSnapshotsMap().size;
      toolJson(await callTool('get_finance_accounts', {}));
      assert.equal(inMemDb.getFinanceSnapshotsMap().size, sizeBefore, 'snapshot map must not grow');
      assert.deepEqual(inMemDb.getFinanceSnapshotsMap().get(TEACHER_UID), FINANCE_SNAPSHOT, 'snapshot doc must be untouched');
      console.log('✅ [FIN-03] get_finance_accounts writes nothing');
    }

    // --- Missing doc: explicit snapshotMissing, never invented data ------
    console.log('Testing [FIN-04] missing snapshot doc returns snapshotMissing:true...');
    {
      inMemDb.getFinanceSnapshotsMap().delete(TEACHER_UID);
      const out = toolJson(await callTool('get_finance_accounts', {}));
      assert.equal(out.snapshotMissing, true);
      assert.deepEqual(out.accounts, []);
      assert.deepEqual(out.mismatchedAccounts, []);
      assert.deepEqual(out.inconclusiveAccounts, []);
      assert.deepEqual(out.reads, { finance_snapshots: 1 });
      assert.ok(out.scope.includes('No finance snapshot has been published'), 'scope must say no snapshot exists yet');
      console.log('✅ [FIN-04] missing snapshot doc returns snapshotMissing:true');
    }

    // --- Fail closed without MCP_TEACHER_UID ------------------------------
    console.log('Testing [FIN-05] MCP_TEACHER_UID unset fails closed...');
    {
      delete process.env.MCP_TEACHER_UID;
      try {
        assertToolError(await callTool('get_finance_accounts', {}), 'MCP_TEACHER_UID');
      } finally {
        process.env.MCP_TEACHER_UID = TEACHER_UID;
      }
      console.log('✅ [FIN-05] MCP_TEACHER_UID unset fails closed');
    }

    // --- A snapshot for another teacher is never returned -----------------
    console.log('Testing [FIN-06] another teacher\'s snapshot stays invisible...');
    {
      await inMemDb.collection('finance_snapshots').doc('teacher_2').set({
        ownerUid: 'teacher_2',
        accounts: [
          {
            id: 'acc_other',
            name: 'Other',
            openingBalance: 1,
            transactionSum: 0,
            transactionCount: 0,
            computedBalance: 1,
            displayedBalance: 1
          }
        ],
        updatedAt: '2026-12-07T11:00:00.000Z'
      });
      try {
        // No doc for teacher_1 exists right now (deleted in FIN-04), so
        // the tool must report missing — not leak teacher_2's doc.
        const out = toolJson(await callTool('get_finance_accounts', {}));
        assert.equal(out.snapshotMissing, true);
        assert.deepEqual(out.accounts, []);
      } finally {
        inMemDb.getFinanceSnapshotsMap().delete('teacher_2');
      }
      console.log('✅ [FIN-06] another teacher\'s snapshot stays invisible');
    }

    // --- Legacy pre-P1 snapshot doc: no initialBalance/balanceCheck ------
    console.log('Testing [FIN-07] legacy pre-P1 snapshot doc falls back honestly...');
    {
      // Old publisher wrote the baseline under `openingBalance` and no
      // balanceCheck. A real displayed != computed discrepancy is still
      // a mismatch; an agreeing account is inconclusive (its opening is
      // really the baseline, so no true opening is on file to prove it
      // clean) — never clean.
      await inMemDb.collection('finance_snapshots').doc(TEACHER_UID).set({
        ownerUid: TEACHER_UID,
        accounts: [
          {
            id: 'acc_old_bad',
            name: 'Old Bad',
            openingBalance: 1000,
            transactionSum: 500,
            transactionCount: 3,
            computedBalance: 1500,
            displayedBalance: 3000
          },
          {
            id: 'acc_old_ok',
            name: 'Old Ok',
            openingBalance: 200,
            transactionSum: 50,
            transactionCount: 1,
            computedBalance: 250,
            displayedBalance: 250
          }
        ],
        updatedAt: '2026-12-07T09:00:00.000Z'
      });
      try {
        const out = toolJson(await callTool('get_finance_accounts', {}));
        assert.equal(out.snapshotMissing, false);
        assert.deepEqual(out.accounts, [
          {
            id: 'acc_old_bad',
            name: 'Old Bad',
            type: 'bank',
            currency: 'EGP',
            initialBalance: 1000,
            openingBalance: null,
            transactionSum: 500,
            transactionCount: 3,
            computedBalance: 1500,
            displayedBalance: 3000,
            balanceCheck: 'mismatch',
            mismatch: true
          },
          {
            id: 'acc_old_ok',
            name: 'Old Ok',
            type: 'bank',
            currency: 'EGP',
            initialBalance: 200,
            openingBalance: null,
            transactionSum: 50,
            transactionCount: 1,
            computedBalance: 250,
            displayedBalance: 250,
            balanceCheck: 'inconclusive',
            mismatch: false
          }
        ]);
        assert.deepEqual(out.mismatchedAccounts, ['acc_old_bad']);
        assert.deepEqual(out.inconclusiveAccounts, ['acc_old_ok']);
      } finally {
        inMemDb.getFinanceSnapshotsMap().delete(TEACHER_UID);
      }
      console.log('✅ [FIN-07] legacy pre-P1 snapshot doc falls back honestly');
    }

    console.log('\n🎉 ALL FINANCE SNAPSHOT MCP TESTS PASSED!');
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

runFinanceSnapshotMcpTests().catch((err) => {
  console.error('❌ Finance Snapshot MCP Test Failed:', err);
  process.exit(1);
});
