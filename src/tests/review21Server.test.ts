/**
 * Review21 team11 (MCP/API/SECURITY/FIREBASE).
 * Covers:
 *  - CORS: loopback Origin allowed in production too (bundled
 *    self-hosted server serves its own page from localhost; the old
 *    NODE_ENV gate 403'd every browser API call there), remote
 *    origins still rejected.
 *  - Unknown /api/* answers JSON 404 instead of falling through to
 *    the SPA catch-all (HTTP 200 index.html) / Express HTML 404.
 *  - Teacher-command approve re-validates the CLAIMED doc (expiry
 *    between re-read and claim must not execute).
 *  - Teacher-command reject with an unknown-outcome claim failure
 *    must not mark the command rejected (it could flip another
 *    device's 'claimed' doc); permission-denied still falls through.
 *  - MCP write-tool parity pin: every TEACHER_COMMAND_TYPES entry
 *    has a tool except the two deliberately disabled types.
 * NOTE: not registered in package.json (integrator owns it).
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
const src = (rel: string) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

function pendingDoc(overrides: Record<string, unknown> = {}): any {
  const now = Date.now();
  return {
    id: 'cmd_r21_1',
    type: 'cancel_lesson',
    payload: { lessonId: 'lesson_1' },
    status: 'pending',
    createdAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60 * 60 * 1000).toISOString(),
    createdBy: 'muse',
    ownerUid: 'teacher_r21',
    ...overrides
  };
}

async function main() {
  // Production runtime: the loopback-Origin bug only bit there.
  process.env.NODE_ENV = 'production';
  const expressAppMod = await import('../api/expressApp.js');
  const expressApp = expressAppMod.default;
  const { isAllowedAppOrigin } = expressAppMod;
  const listener = await import('../services/teacherCommandListener.js');
  const shared = await import('../shared/teacherCommands.js');

  // --- CORS loopback in production -------------------------------------
  assert.equal(isAllowedAppOrigin('http://localhost:3000'), true);
  // CrossD: production trusts only this server's own port — another
  // local page must not mint loopback Grain/Zoom session tokens.
  assert.equal(isAllowedAppOrigin('http://127.0.0.1:5173'), false,
    'other local port rejected in production');
  assert.equal(isAllowedAppOrigin('http://localhost'), false,
    'portless loopback is not the own origin in production');
  process.env.PORT = '5173';
  assert.equal(isAllowedAppOrigin('http://127.0.0.1:5173'), true,
    'PORT env moves the trusted own port');
  delete process.env.PORT;
  process.env.NODE_ENV = 'development';
  assert.equal(isAllowedAppOrigin('http://127.0.0.1:5173'), true,
    'dev keeps any loopback port (Vite preview)');
  process.env.NODE_ENV = 'production';
  assert.equal(isAllowedAppOrigin('http://[::1]:3000'), true);
  assert.equal(isAllowedAppOrigin('https://localhost'), true);
  assert.equal(isAllowedAppOrigin('capacitor://localhost'), true);
  assert.equal(isAllowedAppOrigin(''), true, 'no Origin (curl/native) unchanged');
  assert.equal(isAllowedAppOrigin('https://evil.example'), false);
  assert.equal(isAllowedAppOrigin('http://localhost.evil.example'), false);
  assert.equal(isAllowedAppOrigin('http://127.0.0.1.evil.example'), false);
  ok('loopback Origin allowed in production; remote origins still rejected');

  // --- HTTP: CORS + unknown /api 404 ------------------------------------
  const server = expressApp.listen(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    const health = await fetch(`${base}/api/health`, {
      headers: { Origin: 'http://localhost:3000' }
    });
    assert.equal(health.status, 200, 'own localhost page reaches the API in production');
    const evil = await fetch(`${base}/api/health`, {
      headers: { Origin: 'https://evil.example' }
    });
    assert.equal(evil.status, 403, 'remote Origin still blocked');

    const unknown = await fetch(`${base}/api/definitely-not-a-route`);
    assert.equal(unknown.status, 404);
    const unknownBody: any = await unknown.json();
    assert.equal(unknownBody.success, false);
    const unknownPost = await fetch(`${base}/api/nope/nope`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    assert.equal(unknownPost.status, 404);
    // Real routes still win over the 404 handler.
    const tts = await fetch(`${base}/api/tts?text=Hallo`);
    assert.equal(tts.status, 401, 'known route keeps its own auth answer');
    ok('unknown /api/* is JSON 404; known routes unchanged');
  } finally {
    server.close();
  }

  // --- Approve re-validates the claimed doc ------------------------------
  {
    const doc = pendingDoc();
    const expiredClaim = pendingDoc({
      expiresAt: new Date(Date.now() - 1000).toISOString()
    });
    let executed = 0;
    const writes: Array<[string, string]> = [];
    const inbox = new listener.TeacherCommandInbox({} as any, {
      store: {
        subscribe(onDocs: any) { onDocs([doc]); return () => {}; },
        async updateStatus(id: string, status: string) { writes.push([id, status]); },
        async getCommand() { return doc; },
        async claimCommand() { return expiredClaim; }
      } as any,
      executor: async () => { executed++; return { ok: true, message: 'done' }; },
      decidedStore: { load: () => ({}), save: () => {} }
    });
    inbox.start();
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(inbox.pending?.id, doc.id);
    await inbox.approve();
    assert.equal(executed, 0, 'expired-at-claim command never executes');
    assert.deepEqual(writes, [[doc.id, 'failed']]);
    inbox.stop();
    ok('approve re-validates claimed doc (expiry at claim blocks execution)');
  }

  // --- Reject: unknown claim outcome must not mark rejected --------------
  {
    const doc = pendingDoc();
    const writes: Array<[string, string]> = [];
    let claimMode: 'unknown' | 'ok' = 'unknown';
    const inbox = new listener.TeacherCommandInbox({} as any, {
      store: {
        subscribe(onDocs: any) { onDocs([doc]); return () => {}; },
        async updateStatus(id: string, status: string) { writes.push([id, status]); },
        async getCommand() { return doc; },
        async claimCommand() {
          if (claimMode === 'unknown') {
            const err: any = new Error('unavailable');
            err.code = 'unavailable';
            throw err;
          }
          return doc;
        }
      } as any,
      executor: async () => ({ ok: true, message: 'done' }),
      decidedStore: { load: () => ({}), save: () => {} }
    });
    inbox.start();
    await new Promise((r) => setTimeout(r, 10));
    await inbox.reject();
    assert.deepEqual(writes, [], 'no rejected write-back on unknown claim outcome');
    assert.equal(inbox.pending?.id, doc.id, 'card stays for a later decision');
    claimMode = 'ok';
    await inbox.reject();
    assert.deepEqual(writes, [[doc.id, 'rejected']], 'retry rejects cleanly');
    inbox.stop();
    ok('reject aborts on unknown claim outcome, retries cleanly');
  }

  // --- Reject: permission-denied (old rules) still falls through ---------
  {
    const doc = pendingDoc();
    const writes: Array<[string, string]> = [];
    const inbox = new listener.TeacherCommandInbox({} as any, {
      store: {
        subscribe(onDocs: any) { onDocs([doc]); return () => {}; },
        async updateStatus(id: string, status: string) { writes.push([id, status]); },
        async getCommand() { return doc; },
        async claimCommand() {
          const err: any = new Error('denied');
          err.code = 'permission-denied';
          throw err;
        }
      } as any,
      executor: async () => ({ ok: true, message: 'done' }),
      decidedStore: { load: () => ({}), save: () => {} }
    });
    inbox.start();
    await new Promise((r) => setTimeout(r, 10));
    await inbox.reject();
    assert.deepEqual(writes, [[doc.id, 'rejected']]);
    inbox.stop();
    ok('reject falls through on rules denial (pre-claim rules keep working)');
  }

  // --- MCP write-tool parity pin ------------------------------------------
  {
    const mcpSrc = src('api/mcpServer.ts');
    const defTypes = [...mcpSrc.matchAll(/^\s+type: '([a-z_]+)',/gm)].map((m) => m[1]);
    const disabled = ['extend_homework_deadline', 'block_date'];
    const expected = shared.TEACHER_COMMAND_TYPES.filter((t: string) => !disabled.includes(t));
    assert.deepEqual(
      [...defTypes].sort(),
      [...expected].sort(),
      'one MCP write tool per enabled command type; disabled two stay tool-less'
    );
    ok('MCP write tools = enabled command types (disabled two excluded)');
  }

  // --- Firestore rules pins (source-level; publish is Abdo's paste) -------
  {
    const rules = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'firestore.rules'),
      'utf8'
    );
    assert.ok(rules.includes('match /{document=**}'), 'default-deny catch-all present');
    const tc = rules.slice(rules.indexOf('match /teacher_commands/'));
    const tcBlock = tc.slice(0, tc.indexOf('\n    }'));
    assert.ok(!/allow create/.test(tcBlock), 'teacher_commands: no client create');
    assert.ok(!/allow delete/.test(tcBlock), 'teacher_commands: no client delete');
    ok('firestore.rules: default deny + teacher_commands client create/delete denied');
  }

  console.log(`\nreview21Server: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
