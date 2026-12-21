import assert from 'node:assert/strict';

/**
 * Review23 ROUND22 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-21 deduped via grep): lowercase/multi-space
 * Bearer scheme rejected by expressApp + Grain/Zoom proxies (RFC 7235
 * scheme is case-insensitive; mcpServer already accepted it) while an
 * EMPTY "Bearer " passed the pre-parse large-body gate; pinned
 * production origin missing from the CORS allowlist (env-dependent
 * 403 for the PC web app); Zoom/Grain query-credential guard parity;
 * ICS UID U+2028/semicolon injection + TZID colon breakage for
 * offset timezones; Grain sync maxPages 0.5 -> full cap; mutation
 * version overflow resetting merge order; Dexie verified-put
 * throwing getter; peer-auth proof hex case.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round22GrainSync20261221.test.ts
 */
let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

async function main(): Promise<void> {
  const mod = await import('../api/expressApp.js');
  const app = (mod as any).default;
  const srv = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => srv.on('listening', r));
  const port = (srv.address() as any).port;
  const req = async (method: string, p: string, headers: Record<string, string> = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : '{}'
    });
    const text = await r.text();
    return { status: r.status, text };
  };
  try {
    await check('bearer: lowercase scheme reaches token verification, not scheme rejection', async () => {
      for (const scheme of ['bearer', 'BEARER', 'BeArEr']) {
        const r = await req('POST', '/api/homework/sets', { authorization: `${scheme} abc.def.ghi` });
        assert.equal(r.status, 401);
        assert.match(r.text, /Invalid Firebase ID token/, `${scheme} must be parsed as Bearer`);
      }
      const multi = await req('POST', '/api/homework/sets', { authorization: 'Bearer   abc.def.ghi' });
      assert.match(multi.text, /Invalid Firebase ID token/, 'RFC 7235 allows 1*SP');
    });
    await check('bearer: empty token fails the pre-parse gate like no header', async () => {
      const empty = await req('POST', '/api/homework/sets', { authorization: 'Bearer ' });
      assert.match(empty.text, /Bearer \S+ is required/, 'empty token must not unlock the 25mb parser');
      assert.doesNotMatch(empty.text, /Invalid Firebase ID token/);
      const spaces = await req('POST', '/api/homework/sets', { authorization: 'Bearer    ' });
      assert.match(spaces.text, /Bearer \S+ is required/);
    });
    await check('bearer: Grain/Zoom proxies parse lowercase scheme too', async () => {
      const grain = await req('GET', '/api/grain/status', { authorization: 'bearer abc.def.ghi' });
      assert.doesNotMatch(grain.text, /Authentication required|Empty Bearer/);
      const zoom = await req('GET', '/api/zoom/status', { authorization: 'bearer abc.def.ghi' });
      assert.doesNotMatch(zoom.text, /Authentication required|Empty Bearer/);
    });
    await check('origin: pinned production domain allowed without env config', () => {
      assert.equal((mod as any).isAllowedAppOrigin('https://gluck-froh-und-n-br5l.vercel.app'), true);
      assert.equal((mod as any).isAllowedAppOrigin('https://gluck-froh-und-n-br5l.vercel.app.evil.example.com'), false);
      assert.equal((mod as any).isAllowedAppOrigin('http://gluck-froh-und-n-br5l.vercel.app'), false);
    });
    await check('query credentials: Zoom/Grain guards reject the same names', async () => {
      for (const p of ['/api/zoom/status?token=x', '/api/zoom/status?sessionToken=x',
        '/api/zoom/status?client_secret=x', '/api/grain/status?clientSecret=x',
        '/api/grain/status?accessToken=x', '/api/grain/status?apiKey=x']) {
        const r = await req('GET', p);
        assert.equal(r.status, 400, `${p} must be rejected, got ${r.status} ${r.text.slice(0, 80)}`);
      }
    });
  } finally {
    srv.close();
  }

  await check('ics: UID line separators/semicolons escaped, offset TZID quoted', async () => {
    const cal = await import('../services/calendarSyncService');
    const ics = cal.generateSessionsIcsContent([{
      id: 's1', weekday: 6, startTime: '21:00', durationMinutes: 60,
      standardizedTitle: 'Saturday - 21:00 - Group', groupNameSnapshot: 'Group',
      timezone: '+02:00', sessionMode: 'online',
      calendarEventUid: 'evil\u2028BEGIN:VEVENT;X=1,2\\3',
    } as any], { referenceDate: new Date('2026-12-21T00:00:00Z') });
    assert.ok(!ics.includes('\u2028'), 'U+2028 must not survive raw in UID');
    assert.match(ics, /UID:evil\\nBEGIN:VEVENT\\;X=1\\,2\\\\3/);
    assert.match(ics, /DTSTART;TZID="\+02:00":/, 'colon in TZID param must be quoted');
    assert.equal(ics.split('\r\n').filter((l) => l === 'BEGIN:VEVENT').length, 1, 'no injected event line');
  });

  await check('grain sync: sub-1 maxPages floors to 1, never the full cap', async () => {
    const grain = await import('../services/grainService');
    assert.equal(grain.resolveGrainSyncMaxPages(false, 0.5), 1);
    assert.equal(grain.resolveGrainSyncMaxPages(true, 0.9), 1);
    assert.equal(grain.resolveGrainSyncMaxPages(false, 2.5), 2);
    assert.equal(grain.resolveGrainSyncMaxPages(false, undefined), grain.GRAIN_INCREMENTAL_MAX_PAGES);
  });

  await check('mutation: version at MAX_SAFE_INTEGER never resets merge order', async () => {
    const mt = await import('../services/sync/mutationTracker');
    const rec: any = { id: 'r1', version: Number.MAX_SAFE_INTEGER, originRevision: 1 };
    const once = mt.trackLocalMutation(rec, 'dev-a', 2);
    assert.ok(Number.isSafeInteger(once.version), `version stays safe, got ${once.version}`);
    const twice = mt.trackLocalMutation(once, 'dev-a', 3);
    assert.ok(twice.version >= once.version && twice.version > 1, 'no reset to 1');
    const del = mt.trackLocalDeletion(rec, 'dev-a', 2);
    assert.ok(Number.isSafeInteger(del.version));
  });

  await check('dexie: verified put with throwing getter resolves false, never throws', async () => {
    const dexie = await import('../services/dexieCacheDb');
    dexie.__setDexieCacheTestStore(new Map());
    try {
      const evil: any = {};
      Object.defineProperty(evil, 'boom', { enumerable: true, get() { throw new Error('getter'); } });
      assert.equal(await dexie.dexieCachePutVerified('k22', evil), false);
      assert.equal(await dexie.dexieCachePutVerified('k22', { ok: 1 }), true, 'store still usable');
    } finally {
      dexie.__setDexieCacheTestStore(null);
    }
  });

  await check('peerAuth: proof hex case does not fail verification', async () => {
    const pa = await import('../services/sync/peerAuth');
    const nonce = 'a'.repeat(64);
    const proof = await pa.computePeerAuthProof({
      pairingToken: 'tok', nonce, responderDeviceId: 'dev-b', initiatorDeviceId: 'dev-a'
    });
    assert.equal(await pa.verifyPeerAuthProof({
      pairingToken: 'tok', nonce, responderDeviceId: 'dev-b', initiatorDeviceId: 'dev-a',
      proof: proof.toUpperCase()
    }), true);
    assert.equal(pa.peerAuthProofMatches(proof, '0'.repeat(proof.length)), false);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}
main().catch((err) => { console.error(err); process.exit(1); });
