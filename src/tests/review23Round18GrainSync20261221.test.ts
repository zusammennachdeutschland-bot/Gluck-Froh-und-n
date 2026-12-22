import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Review23 ROUND18 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-17 deduped): parentPortalToken normalize/mutation/
 * merge/link/clock aspects (never in a round23 test), Dailymotion mirror
 * URL/budget/auth/poll/budget-state aspects, prune_android symlink/file
 * base, clipboard fallback cleanup, diagFlipLog line forgery + twin copy.
 * Unwired: TZ=Africa/Cairo tsx src/tests/review23Round18GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

const TOK = 'AbCdEfGhJkMn'; // 12 chars, alphabet-safe
const TOK2 = 'ZxYwVuTsRqPn';
const doc = (over: any = {}) => ({
  token: TOK, studentId: 's1', ownerUid: 'owner1',
  createdAt: '2026-12-01T00:00:00.000Z', revoked: false, lastSnapshotAt: null, ...over,
});

async function main(): Promise<void> {
  const p = await import('../shared/parentPortalToken');

  await check('portal normalize: non-boolean revoked never resurrects, junk stamps dropped', () => {
    // TEST-FIX2 stale pin: R38 parses variant spellings to their
    // boolean instead of dropping the doc (revoked:'false' made a
    // live link invisible/404). Truthy variants normalize to a
    // REVOKED doc — never resurrect to active; junk still rejects.
    for (const revoked of ['true', 1, 'yes']) {
      assert.equal(p.normalizeParentPortalTokenDoc(doc({ revoked }))?.revoked, true,
        `revoked=${String(revoked)} stays revoked, never active`);
      assert.equal(p.isLivePortalTokenDocForStudent(doc({ revoked: revoked as any }), 's1'), false);
    }
    for (const revoked of [null, undefined]) {
      assert.equal(p.normalizeParentPortalTokenDoc(doc({ revoked })), null,
        `revoked=${String(revoked)} is malformed, not active`);
    }
    assert.equal(p.normalizeParentPortalTokenDoc(doc({ revoked: 'false' as any }))?.revoked, false,
      "revoked:'false' is a live link, not invisible");
    const n = p.normalizeParentPortalTokenDoc(doc({
      studentIds: ['s1', 's2'],
      lastSnapshotAt: '  not-a-date  ',
      lastSnapshotAtByStudent: {
        ' s1 ': '2026-12-20T00:00:00.000Z',
        s2: 'garbage', stranger: '2026-12-20T00:00:00.000Z', '': '2026-12-20T00:00:00.000Z',
      },
    }))!;
    assert.equal(n.lastSnapshotAt, null, 'unparseable shared stamp is not freshness');
    assert.deepEqual(n.lastSnapshotAtByStudent, { s1: '2026-12-20T00:00:00.000Z' },
      'only parseable stamps for covered students survive');
    assert.equal(p.isParentPortalTokenDoc(doc({ lastSnapshotAt: 'garbage' })), false);
    assert.equal(p.isParentPortalTokenDoc(doc({ studentId: ' s1 ', studentIds: ['s1'] })), false,
      'untrimmed primary is not the canonical doc shape');
  });

  await check('portal mutation: merged never resurrects/empties, same-token merge is a no-op', () => {
    const revokedKeep = doc({ revoked: true });
    let out = p.applyPortalTokenMutation([revokedKeep],
      { kind: 'merged', keepToken: TOK, mergeToken: TOK2, studentIds: ['s1', 's2'] });
    assert.equal(out[0].revoked, true, 'a revoked keep doc stays revoked');
    out = p.applyPortalTokenMutation([doc()],
      { kind: 'merged', keepToken: TOK, studentIds: [] });
    assert.deepEqual(p.getFamilyStudentIds(out[0]), ['s1'], 'empty merge keeps coverage');
    out = p.applyPortalTokenMutation([doc()],
      { kind: 'merged', keepToken: TOK, mergeToken: TOK, studentIds: ['s1', 's2'] });
    assert.equal(out[0].revoked, false, 'keep===merge must not revoke the kept link');
    assert.deepEqual(p.getFamilyStudentIds(out[0]), ['s1', 's2']);
    // created reusing a REVOKED doc token must not duplicate the token.
    out = p.applyPortalTokenMutation([doc({ revoked: true })],
      { kind: 'created', studentId: 's1', token: TOK, ownerUid: 'owner1' });
    assert.equal(out.filter((d) => d.token === TOK).length, 1, 'one doc per token');
    assert.equal(out[0].revoked, true, 'revoked doc is not silently revived');
    // junk created mutation adds nothing.
    out = p.applyPortalTokenMutation([], { kind: 'created', studentId: '  ', token: 'bad', ownerUid: '' });
    assert.equal(out.length, 0);
    // verify: same doc both sides -> nothing to revoke.
    const v = p.verifyFamilyMergeTokens(doc(), doc(), 'owner1', ['s1']);
    assert.equal(v.revokeMerge, false, 'merging a link into itself revokes nothing');
  });

  await check('portal link/subpage/clock: origin+token validated, no cross-token page, NaN clock stale', () => {
    assert.equal(p.buildParentPortalLink('https://example.vercel.app/', TOK),
      `https://example.vercel.app/#/parent/${TOK}`);
    assert.equal(p.buildParentPortalLink('javascript:alert(1)//', TOK), '');
    assert.equal(p.buildParentPortalLink('https://user:pass@example.com', TOK), '',
      'userinfo origin never carries a parent link');
    assert.equal(p.buildParentPortalLink('https://example.com/some/path?x=1#frag', TOK),
      `https://example.com/#/parent/${TOK}`, 'only the origin is kept');
    assert.equal(p.buildParentPortalLink('https://example.com', 'bad/token'), '');
    // Hash token has no sub-page; pathname names ANOTHER token's page.
    assert.equal(p.extractParentPortalSubPage(`/parent/${TOK2}/grades`, `#/parent/${TOK}`), 'home',
      'sub-page must belong to the token actually resolved');
    assert.equal(p.extractParentPortalSubPage(`/parent/${TOK}/grades`, ''), 'grades');
    const now = Date.parse('2026-12-21T12:00:00.000Z');
    assert.equal(p.isPortalSnapshotStale('2026-12-21T11:00:00.000Z', Number.NaN), true,
      'NaN clock cannot prove freshness');
    assert.equal(p.isPortalSnapshotStale('2026-12-21T11:00:00.000Z', now), false);
    const a = doc({ token: TOK, createdAt: '2026-12-02T00:00:00.000Z' });
    const b = doc({ token: TOK2, createdAt: '2026-12-01T00:00:00.000Z' });
    assert.ok(Number.isFinite(p.comparePortalTokenDocsByCreatedDesc(a, b, Number.NaN)),
      'comparator never returns NaN');
    assert.ok(p.comparePortalTokenDocsByCreatedDesc(a, b, Number.NaN) < 0, 'newer first even with junk clock');
  });

  await check('portal siblings/stamp: archived spelling + blank ids never group, junk stamp ignored', () => {
    const phone = '01112345678';
    const groups = p.findSiblingGroups([
      { id: 's1', name: 'A', parentPhone: phone, status: ' Archived ' },
      { id: 's2', name: 'B', parentPhone: phone, status: 'active' },
      { id: '  ', name: 'C', parentPhone: phone, status: 'active' },
      { id: 's2', name: 'B2', parentPhone: phone, status: 'active' },
    ] as any);
    assert.equal(groups.length, 0, 'one live sibling + archived/blank/duplicate is not a family');
    const fam = doc({ studentIds: ['s1', 's2'], lastSnapshotAtByStudent: { s1: '  ' }, lastSnapshotAt: '2026-12-20T00:00:00.000Z' });
    assert.equal(p.portalSnapshotStampForStudent(fam, 's1'), null,
      'blank own stamp + family doc = no freshness claim');
    assert.equal(p.isLivePortalTokenDocForStudent(doc({ studentId: ' s1 ' }), 's1'), true,
      'trimmed primary still covers the student');
    assert.equal(p.isLivePortalTokenDocForStudent(doc({ revoked: 'true' as any }), 's1'), false,
      'non-boolean revoked is not live');
  });

  // @ts-ignore - plain .mjs runner module
  const dm = await import('../../scripts/dailymotionMirror.mjs');

  await check('dm urls: private id only from real DM host, builders reject injection, complete needs real url', () => {
    assert.equal(dm.parseDmPrivateId('https://evil.example/video/k7abc123'), '');
    assert.equal(dm.parseDmPrivateId('https://www.dailymotion.com.evil.example/video/k7abc123'), '');
    assert.equal(dm.parseDmPrivateId('https://www.dailymotion.com/video/k7abc123-slug'), 'k7abc123');
    assert.equal(dm.parseDmPrivateId('javascript://www.dailymotion.com/video/k7abc123'), '');
    assert.equal(dm.buildDmVideoUrl('k7abc123/../../evil'), '');
    assert.equal(dm.buildDmVideoUrl('x9abcde'), '', 'x-id is not a private watch id');
    assert.equal(dm.buildDmEmbedUrl('player1?video=evil', 'k7abc123'), '');
    assert.equal(dm.buildDmEmbedUrl('player1', 'k7abc123#frag'), '');
    assert.equal(dm.isCompleteDmMirror({ providers: { dailymotion: { status: 'complete', url: 'javascript:alert(1)' } } }), false);
    assert.equal(dm.isCompleteDmMirror({ providers: { dailymotion: { status: 'complete', url: 'https://evil.example/video/k7abc123' } } }), false);
    assert.deepEqual(dm.parseDmVideoResponse({ video_id: ' x9abcde ', video_url: 'https://evil.example/video/k7abc123' }),
      { videoId: 'x9abcde', videoUrl: '', privateId: '' }, 'foreign video_url is dropped, id trimmed');
  });

  await check('dm budgets: trailing junk rejected, unknown duration never fits, junk caps safe', () => {
    assert.throws(() => dm.parseDmDailyBudgets('10abc', undefined), /Invalid DM_DAILY_VIDEO_BUDGET/);
    assert.throws(() => dm.parseDmDailyBudgets('1.9', undefined), /Invalid DM_DAILY_VIDEO_BUDGET/);
    assert.throws(() => dm.parseDmProcessTimeoutMs('1abc'), /Invalid DM_PROCESS_TIMEOUT_MINUTES/);
    assert.throws(() => dm.parseDmProcessTimeoutMs('0.000001'), /Invalid DM_PROCESS_TIMEOUT_MINUTES/,
      'sub-millisecond timeout rounding to 0 is invalid');
    assert.equal(dm.dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: Number.NaN }), false,
      'unknown duration cannot be proven to fit the seconds cap');
    assert.equal(dm.dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: -5 }), false);
    const r = dm.dmBudgetRemaining({ usedCount: 0, usedSeconds: 0, countBudget: Number.NaN, secondsBudget: -1 });
    assert.ok(Number.isFinite(r.remainingCount) && r.remainingCount >= 0);
    assert.ok(Number.isFinite(r.remainingSeconds) && r.remainingSeconds >= 0);
  });

  await check('dm fetch: bearer never leaves DM origin, aborted caller signal not reused on 401 retry', async () => {
    let calls = 0;
    const client = {
      getToken: async () => 'secret-token',
      fetchImpl: async (url: string, opts: any) => {
        calls += 1;
        assert.ok(!String(url).includes('evil.example'), 'fetch must not be called for foreign host');
        return { status: 200, ok: true, text: async () => '' };
      },
    };
    await assert.rejects(() => dm.dmFetch(client, 'https://evil.example/steal', { method: 'GET' }));
    assert.equal(calls, 0);
    // 401 retry gets a fresh deadline signal even if caller's signal fired.
    const ac = new AbortController();
    const signals: any[] = [];
    let n = 0;
    const client2 = {
      getToken: async () => 'tok',
      fetchImpl: async (_url: string, opts: any) => {
        signals.push(opts.signal); n += 1;
        if (n === 1) { ac.abort(); return { status: 401, ok: false, text: async () => '' }; }
        return { status: 200, ok: true, text: async () => '' };
      },
    };
    const res = await dm.dmFetch(client2, 'https://api.dailymotion.com/v2/me', { method: 'GET', signal: ac.signal });
    assert.equal(res.status, 200);
    assert.equal(signals[1].aborted, false, 'retry signal is not the already-aborted caller signal');
    // upload session URL must be https.
    const client3 = {
      getToken: async () => 'tok',
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ upload_url: 'http://evil.example/up', progress_url: '' }), text: async () => '' }),
    };
    await assert.rejects(() => dm.createUploadSession(client3), /upload_url/);
  });

  await check('dm poll/budget-state: NaN interval/timeout bounded, NaN duration cannot reset budget', async () => {
    let polls = 0;
    const client = {
      getToken: async () => 'tok',
      fetchImpl: async () => {
        polls += 1;
        return { status: 200, ok: true, json: async () => ({ status: 'processing' }), text: async () => '' };
      },
    };
    const done = await dm.waitForDmProcessed(client, 'x1', { intervalMs: Number.NaN, timeoutMs: 30 });
    assert.equal(done, false);
    assert.ok(polls >= 1 && polls < 50, `bounded polling, got ${polls}`);
    // increment with junk duration / junk stored numbers stays numeric.
    let written: any = null;
    const db = {
      collection: () => ({ doc: () => ({}) }),
      runTransaction: async (fn: any) => fn({
        get: async () => ({ exists: true, data: () => ({ cairoDate: '2026-12-21', uploadedCount: Number.NaN, uploadedSeconds: -500 }) }),
        set: (_ref: any, data: any) => { written = data; },
      }),
    };
    await dm.incrementDmDailyUploadCount(db, { serverTimestamp: () => 'ts' }, '2026-12-21', Number.NaN);
    assert.ok(Number.isFinite(written.uploadedCount) && written.uploadedCount >= 1);
    assert.ok(Number.isFinite(written.uploadedSeconds) && written.uploadedSeconds >= 0,
      'negative stored seconds never mint extra budget');
    // player id: blank never overwrites a good id.
    let setCalled = false; let updateCalled = false;
    const db2 = {
      collection: () => ({ doc: () => ({
        get: async () => ({ exists: true, data: () => ({}) }),
        set: async () => { setCalled = true; },
        update: async () => { updateCalled = true; },
      }) }),
    };
    assert.equal(await dm.writeMirrorSettingsPlayerId(db2, '   '), false);
    assert.equal(setCalled, false);
    assert.equal(await dm.writeMirrorSettingsPlayerId(db2, 'player1'), true);
    assert.equal(setCalled, true, 'valid player id still writes (set-merge contract)');
    void updateCalled;
  });

  await check('prune android assets: file base + symlinked icons never delete outside target', () => {
    const require = createRequire(import.meta.url);
    const { pruneAndroidWebAssets } = require('../../scripts/prune_android_web_assets.cjs');
    const root = mkdtempSync(join(tmpdir(), 'prune18-'));
    const fileBase = join(root, 'afile');
    writeFileSync(fileBase, 'x');
    assert.deepEqual(pruneAndroidWebAssets(fileBase), { removedCount: 0, savedBytes: 0 });
    const base = join(root, 'public'); mkdirSync(base);
    const outside = join(root, 'outside'); mkdirSync(outside);
    writeFileSync(join(outside, 'keep.txt'), 'keep');
    symlinkSync(outside, join(base, 'icons'));
    writeFileSync(join(base, 'logo.svg'), 'logo');
    // Real icons dir containing a symlink loop must not stack-overflow.
    const base2 = join(root, 'public2'); mkdirSync(join(base2, 'icons'), { recursive: true });
    writeFileSync(join(base2, 'icons', 'a.png'), 'aa');
    symlinkSync(join(base2, 'icons'), join(base2, 'icons', 'loop'));
    symlinkSync(join(outside, 'keep.txt'), join(base2, 'icons', 'linked.txt'));
    const out2 = pruneAndroidWebAssets(base2);
    assert.equal(readFileSync(join(outside, 'keep.txt'), 'utf8'), 'keep');
    assert.equal(existsSync(join(base2, 'icons')), false);
    assert.ok(out2.savedBytes <= 2, `symlink targets not counted, got ${out2.savedBytes}`);
    const out = pruneAndroidWebAssets(base);
    assert.equal(readFileSync(join(outside, 'keep.txt'), 'utf8'), 'keep',
      'symlinked icons dir target survives');
    assert.equal(existsSync(join(base, 'logo.svg')), false, 'real prunable file still removed');
    assert.ok(out.savedBytes >= 4);
  });

  await check('clipboard fallback: textarea removed even when select/exec throws', async () => {
    const removed: string[] = [];
    const ta: any = {
      value: '', style: {},
      select: () => { throw new Error('no select'); },
      remove: () => { removed.push(ta.value); },
    };
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
    (globalThis as any).document = {
      ...((globalThis as any).document || {}),
      createElement: () => ta,
      body: { appendChild: () => {} },
      execCommand: () => true,
    };
    const { copyText } = await import('../shared/clipboard');
    assert.equal(await copyText('portal-link-secret'), false);
    assert.deepEqual(removed, ['portal-link-secret'], 'secret textarea never left in DOM');
  });

  await check('diag log: newline forgery flattened, twin completed copy not hidden by first', async () => {
    const d = await import('../utils/diagFlipLog');
    d.diagFlipClear();
    d.diagFlipLog('hello\n[diag-flip] +0ms FORGED');
    const lines = d.diagFlipGetLines();
    assert.equal(lines.length, 1);
    assert.ok(!lines[0].includes('\n'), 'one log call = one physical line');
    d.diagFlipClear();
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    d.diagFlipRefAssign('a', [
      { id: 'l1', date: key, time: '10:00', status: 'scheduled', groupName: 'G' },
      { id: 'l1', date: key, time: '10:00', status: 'completed', groupName: 'G' },
    ]);
    d.diagFlipRefAssign('b', [
      { id: 'l1', date: key, time: '10:00', status: 'scheduled', groupName: 'G' },
    ]);
    assert.ok(d.diagFlipGetLines().some((l) => l.includes('DROP')),
      'completed twin vanishing is logged even when a scheduled copy came first');
    d.diagFlipClear();
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
