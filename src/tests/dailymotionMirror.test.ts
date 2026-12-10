/**
 * Unit tests for the Grain → Dailymotion mirror module
 * (scripts/dailymotionMirror.mjs). No secrets, no network, no deps —
 * every fetch is a mock.
 *
 * Covers: client_credentials auth payload + token caching, upload-session
 * flow, create-video payload (visibility private + is_for_kids true),
 * private-id parsing (x-id vs k-id), processing-poll shapes (defensive),
 * budget math (count + seconds, both caps), playlist ensure (mock
 * client, incl. the just-created propagation retry), provider
 * resolution, the log sanitizer (DM URLs stripped), the DM mirror-doc
 * shape, resume states, and DM error helpers.
 *
 * Run: npx tsx src/tests/dailymotionMirror.test.ts
 * (NOT registered in package.json — registration is the coordinator's call.)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DM_API_ORIGIN,
  DM_OAUTH_URL,
  DM_SCOPE,
  DM_DAILY_VIDEO_BUDGET,
  DM_DAILY_SECONDS_BUDGET,
  DM_PROCESS_TIMEOUT_MS,
  DM_PLAYLIST_PROPAGATION_ATTEMPTS,
  getDmToken,
  createDmClient,
  createUploadSession,
  uploadFileToSession,
  createDmVideo,
  parseDmVideoResponse,
  parseDmPrivateId,
  buildDmEmbedUrl,
  buildDmVideoUrl,
  checkDmProcessingOnce,
  waitForDmProcessed,
  resolveDmPlaylistId,
  createDmPlaylist,
  isDmVideoInPlaylist,
  addDmVideoToPlaylist,
  ensureDmVideoInPlaylist,
  dmBudgetRemaining,
  dmBudgetFits,
  parseDmDailyBudgets,
  parseDmProcessTimeoutMs,
  buildDmMirrorDoc,
  buildDmMirrorCompletionUpdate,
  isCompleteDmMirror,
  resolveMirrorProvider,
  isDmRateLimitError,
  isDmAuthError,
  isDmAuthOrConfigError,
  isDmNotFoundError,
  describeDmError,
  formatDmDeferralDetail,
  readDmDailyUploadState,
  incrementDmDailyUploadCount,
  deleteDmProviderEntry,
  deleteDmVideo,
  resolveDmVideoIdFromMirror,
  getDmProfileId,
  checkDmApiAccess,
  readMirrorSettings,
  writeMirrorSettingsPlayerId,
  dmFetch
} from '../../scripts/dailymotionMirror.mjs';
import { sanitizeLogText } from '../../scripts/grainMirrorCommon.mjs';

// Judy Mahmoud, Friday 22:00 — the proven recording (same fixture as the
// YouTube tests): 40:02 = 2,400 s, Grain id 5bc3cccf-6673-436d-b4a4-e97ddc657e49.
const JUDY = {
  id: '5bc3cccf-6673-436d-b4a4-e97ddc657e49',
  title: 'Freitag - 22:00 - Judy Mahmoud',
  startDatetime: '2026-12-04T22:00:00+02:00',
  durationSeconds: 2400,
  mediaType: 'video'
};

function jsonRes(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}

/** Mock fetch from a route table: [{test(url, opts), respond(url, opts)}]. */
function mockFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    for (const r of routes) {
      if (r.test(String(url), opts)) return r.respond(String(url), opts);
    }
    throw new Error(`mock fetch: no route for ${url}`);
  };
  return { fetchImpl, calls };
}

function tokenRoute(token = 'DM-TOKEN-TEST') {
  return {
    test: (url) => url === DM_OAUTH_URL,
    respond: () => jsonRes(200, { access_token: token, expires_in: 1800 })
  };
}

async function runDailymotionMirrorTests(): Promise<void> {
  // --- Auth: client_credentials payload + token caching ---
  {
    const { fetchImpl, calls } = mockFetch([tokenRoute()]);
    const cache = { token: '', expiresAtMs: 0 };
    const token = await getDmToken({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl, cache });
    assert.equal(token, 'DM-TOKEN-TEST');
    assert.equal(calls.length, 1, 'one token fetch');
    const call = calls[0];
    assert.equal(call.opts.method, 'POST');
    assert.ok(String(call.opts.headers['Content-Type']).includes('application/x-www-form-urlencoded'));
    const body = new URLSearchParams(String(call.opts.body));
    assert.equal(body.get('grant_type'), 'client_credentials');
    assert.equal(body.get('client_id'), 'KEY123');
    assert.equal(body.get('client_secret'), 'SECRET123');
    assert.equal(body.get('scope'), DM_SCOPE);
    assert.equal(DM_SCOPE, 'video.manage video.upload playlist.manage profile.read player.manage');
    // Cached: a second call must not hit the network again.
    assert.equal(await getDmToken({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl, cache }), 'DM-TOKEN-TEST');
    assert.equal(calls.length, 1, 'cached token is reused');
    // Expired cache re-fetches.
    cache.expiresAtMs = Date.now() - 1000;
    assert.equal(await getDmToken({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl, cache }), 'DM-TOKEN-TEST');
    assert.equal(calls.length, 2, 'expired cache re-fetches');
    // No access_token → throw.
    const bad = mockFetch([{ test: () => true, respond: () => jsonRes(200, {}) }]);
    await assert.rejects(
      () => getDmToken({ clientId: 'K', clientSecret: 'S', fetchImpl: bad.fetchImpl }),
      /no access_token/
    );
    // HTTP error carries the status.
    const denied = mockFetch([{ test: () => true, respond: () => jsonRes(400, { error: 'invalid_client' }) }]);
    await assert.rejects(
      () => getDmToken({ clientId: 'K', clientSecret: 'S', fetchImpl: denied.fetchImpl }),
      /HTTP 400/
    );
  }

  // --- getDmProfileId: DM_PROFILE_ID wins, /v2/me is only the fallback ---
  // Live 2026-12-05: /v2/me → 403 MISSING_PERMISSIONS (needs `account:read`,
  // which a Private API key cannot get), so the env var is required in practice.
  {
    const prev = process.env.DM_PROFILE_ID;
    try {
      const throwingFetch = async () => { throw new Error('fetch must not run when DM_PROFILE_ID is set'); };
      const client = { fetchImpl: throwingFetch, getToken: async () => 'TOK' };
      process.env.DM_PROFILE_ID = 'x6t3bze';
      assert.equal(await getDmProfileId(client), 'x6t3bze', 'env var wins, no fetch');
      process.env.DM_PROFILE_ID = '  x6t3bze  ';
      assert.equal(await getDmProfileId(client), 'x6t3bze', 'env var is trimmed');
      delete process.env.DM_PROFILE_ID;
      const { fetchImpl, calls } = mockFetch([
        { test: (url) => url.includes('/v2/me'), respond: () => jsonRes(200, { id: 'xprofile1' }) }
      ]);
      assert.equal(await getDmProfileId({ fetchImpl, getToken: async () => 'TOK' }), 'xprofile1', 'falls back to /v2/me');
      assert.equal(calls.length, 1, 'fallback fetches /v2/me once');
    } finally {
      if (prev === undefined) delete process.env.DM_PROFILE_ID;
      else process.env.DM_PROFILE_ID = prev;
    }
  }

  // --- readMirrorSettings / writeMirrorSettingsPlayerId (fake db) ---
  // Regression 2026-12-05: live run #14 failed with
  // "MIRROR_SETTINGS_COLLECTION is not defined" — both constants were used
  // by readMirrorSettings/writeMirrorSettingsPlayerId but never imported.
  // These tests fail without the import.
  {
    const calls: any[] = [];
    const fakeDb: any = {
      collection: (name) => ({
        doc: (id) => ({
          get: async () => {
            calls.push(['get', name, id]);
            return { exists: true, data: () => ({ provider: 'dailymotion' }) };
          },
          set: async (doc, opts) => {
            calls.push(['set', name, id, doc, opts]);
            return undefined;
          }
        })
      })
    };
    assert.deepEqual(await readMirrorSettings(fakeDb), { provider: 'dailymotion' });
    assert.deepEqual(calls[0], ['get', 'mirror_settings', 'provider']);
    await writeMirrorSettingsPlayerId(fakeDb, 'x1p0cu');
    // Existence check first (orphan guard), then the merge set.
    assert.deepEqual(calls[1], ['get', 'mirror_settings', 'provider']);
    assert.equal(calls[2][0], 'set');
    assert.equal(calls[2][1], 'mirror_settings');
    assert.equal(calls[2][2], 'provider');
    assert.equal(calls[2][3].dailymotionPlayerId, 'x1p0cu');
    assert.deepEqual(calls[2][4], { merge: true });
    const missing = await readMirrorSettings({
      collection: () => ({ doc: () => ({ get: async () => ({ exists: false, data: () => null }) }) })
    });
    assert.equal(missing, null, 'missing doc returns null');
    // Orphan-doc guard (2026-12-09): writing the player id must NOT
    // create mirror_settings/provider when it does not exist yet — a
    // doc with only { dailymotionPlayerId, updatedAt } has no ownerUid,
    // so the rules deny every later client get/update and the Settings
    // provider switch can never save.
    const orphanCalls: any[] = [];
    const orphanDb: any = {
      collection: (name) => ({
        doc: (id) => ({
          get: async () => {
            orphanCalls.push(['get', name, id]);
            return { exists: false, data: () => null };
          },
          set: async (doc, opts) => {
            orphanCalls.push(['set', name, id, doc, opts]);
            return undefined;
          }
        })
      })
    };
    await writeMirrorSettingsPlayerId(orphanDb, 'x1p0cu');
    assert.equal(
      orphanCalls.some((c) => c[0] === 'set'),
      false,
      'writeMirrorSettingsPlayerId must not create the settings doc when missing'
    );
  }

  // --- createDmClient: one token fetch serves many calls ---
  {
    const { fetchImpl, calls } = mockFetch([
      tokenRoute(),
      { test: (url) => url.includes('/v2/me'), respond: () => jsonRes(200, { id: 'xprofile1' }) }
    ]);
    const client = createDmClient({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl });
    assert.equal(await client.getToken(), 'DM-TOKEN-TEST');
    assert.equal(await client.getToken(), 'DM-TOKEN-TEST');
    assert.equal(calls.filter((c) => c.url === DM_OAUTH_URL).length, 1, 'client caches the token across calls');
  }

  // --- checkDmApiAccess preflight (run #15 diagnosis) ---
  // Run #15 failed on POST /v2/files/upload_sessions with a plain-text
  // 403; this GET separates a host-level block from an endpoint denial.
  {
    const { fetchImpl, calls } = mockFetch([
      tokenRoute(),
      { test: (url) => url.includes('/v2/profiles/x6t3bze'), respond: () => jsonRes(200, { id: 'x6t3bze' }) }
    ]);
    const client = createDmClient({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl });
    await checkDmApiAccess(client, 'x6t3bze');
    const apiCall = calls.find((c) => String(c.url).includes('/v2/profiles/'));
    assert.equal(apiCall.opts.headers['User-Agent'], 'Glueck-Recording-Mirror/1.0', 'dmFetch sends a descriptive User-Agent');
    assert.ok(String(apiCall.opts.headers.Authorization).startsWith('Bearer '), 'preflight sends the token');
    const denied = mockFetch([
      tokenRoute(),
      { test: (url) => url.includes('/v2/profiles/x6t3bze'), respond: () => jsonRes(403, 'Access to the resource was denied by an upstream service.') }
    ]);
    const deniedClient = createDmClient({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl: denied.fetchImpl });
    await assert.rejects(
      () => checkDmApiAccess(deniedClient, 'x6t3bze'),
      /Dailymotion API preflight failed: Dailymotion API request failed: HTTP 403/,
      'a denied preflight fails loudly with a preflight label'
    );
  }

  // --- F14: the wrapped preflight error keeps .status, and the
  // auth/config detector reads it (or the preflight message) ---
  {
    const denied = mockFetch([
      tokenRoute(),
      { test: (url) => url.includes('/v2/profiles/x6t3bze'), respond: () => jsonRes(403, 'Access denied') }
    ]);
    const deniedClient = createDmClient({ clientId: 'KEY123', clientSecret: 'SECRET123', fetchImpl: denied.fetchImpl });
    let caught = null;
    try {
      await checkDmApiAccess(deniedClient, 'x6t3bze');
    } catch (e) {
      caught = e;
    }
    assert.ok(caught, 'denied preflight throws');
    assert.equal(caught.status, 403, 'wrapped preflight error keeps .status so the loop break check can read it');
    assert.equal(isDmAuthOrConfigError(caught), true);
    assert.equal(isDmAuthOrConfigError({ status: 401 }), true);
    assert.equal(isDmAuthOrConfigError({ status: 403, dmMessage: 'MISSING_PERMISSIONS' }), true);
    assert.equal(isDmAuthOrConfigError({ status: 429 }), false, 'rate limit is a different break path');
    assert.equal(isDmAuthOrConfigError(new Error('boom')), false);
    assert.equal(
      isDmAuthOrConfigError(new Error('Dailymotion API preflight failed: something')),
      true,
      'wrapped preflight failure breaks even when .status was lost upstream'
    );
  }

  // --- dmFetch: 401 refreshes the token once and retries ---
  {
    let tokenCalls = 0;
    const tokens = ['TOK-OLD', 'TOK-NEW'];
    const client = {
      fetchImpl: async (url, opts) => {
        if (String(opts?.headers?.Authorization) === 'Bearer TOK-OLD') return jsonRes(401, { error: 'invalid_token' });
        return jsonRes(200, { id: 'x123' });
      },
      getToken: async () => tokens[Math.min(tokenCalls++, 1)]
    };
    const res = await dmFetch(client, `${DM_API_ORIGIN}/v2/me`);
    assert.equal(res.status, 200);
    assert.equal(tokenCalls, 2, '401 triggers exactly one token refresh + retry');
  }

  // --- Upload session flow ---
  {
    const client = {
      fetchImpl: async (url, opts) => {
        if (String(url).includes('/v2/files/upload_sessions')) {
          assert.equal(opts.method, 'POST');
          assert.equal(opts.headers.Authorization, 'Bearer TOK');
          return jsonRes(200, { upload_url: 'https://upload.dailymotion.com/session/abc', progress_url: 'https://upload.dailymotion.com/progress/abc' });
        }
        throw new Error(`unexpected ${url}`);
      },
      getToken: async () => 'TOK'
    };
    const session = await createUploadSession(client);
    assert.equal(session.uploadUrl, 'https://upload.dailymotion.com/session/abc');
    assert.equal(session.progressUrl, 'https://upload.dailymotion.com/progress/abc');
    await assert.rejects(
      () => createUploadSession({
        fetchImpl: async () => jsonRes(200, {}),
        getToken: async () => 'TOK'
      }),
      /no upload_url/
    );
  }

  // --- uploadFileToSession: multipart 'file', NO Authorization header ---
  {
    const tmp = path.join(os.tmpdir(), 'dm-test-upload.mp4');
    fs.writeFileSync(tmp, Buffer.from('fake-mp4-bytes'));
    try {
      let sawAuth = false;
      let sawFile = false;
      const client = {
        fetchImpl: async (url, opts) => {
          assert.equal(url, 'https://upload.dailymotion.com/session/abc');
          assert.equal(opts.method, 'POST');
          sawAuth = !!opts.headers?.Authorization;
          const form = opts.body;
          assert.ok(form instanceof FormData, 'body must be multipart FormData');
          sawFile = form.has('file');
          return jsonRes(200, { url: 'https://cdn.dailymotion.com/file/xyz.mp4' });
        },
        getToken: async () => 'TOK'
      };
      const out = await uploadFileToSession(client, 'https://upload.dailymotion.com/session/abc', tmp);
      assert.equal(out.fileUrl, 'https://cdn.dailymotion.com/file/xyz.mp4');
      assert.equal(sawAuth, false, 'the signed session URL must NOT receive the Bearer token');
      assert.equal(sawFile, true, 'the file must be sent as the multipart field "file"');
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  // --- Create-video payload: ONLY documented mandatory fields ---
  // Run #31 (2026-12-08) isolated the upstream 403 to create-video after
  // session + transfer succeeded, so no optional/unverified field
  // (description, embedding) may ride along.
  {
    let capturedBody = null;
    const client = {
      fetchImpl: async (url, opts) => {
        capturedBody = JSON.parse(String(opts.body));
        assert.ok(String(url).endsWith('/v2/profiles/xprofile1/videos'));
        assert.equal(opts.method, 'POST');
        return jsonRes(201, { video_id: 'x9abcde', video_url: 'https://www.dailymotion.com/video/k7abc123' });
      },
      getToken: async () => 'TOK'
    };
    const created = await createDmVideo(client, 'xprofile1', {
      title: 'Freitag - 22:00 - Judy Mahmoud — 2026-12-04 — الجزء الأول',
      fileUrl: 'https://cdn.dailymotion.com/file/xyz.mp4'
    });
    assert.equal(capturedBody.visibility, 'private', 'DM has no "unlisted" — private IS the Unlisted equivalent');
    assert.equal(capturedBody.is_for_kids, true, 'is_for_kids is mandatory for lesson recordings');
    assert.equal(capturedBody.source.file_url, 'https://cdn.dailymotion.com/file/xyz.mp4');
    assert.deepEqual(
      Object.keys(capturedBody).sort(),
      ['is_for_kids', 'source', 'title', 'visibility'],
      'create-video body must carry only the documented mandatory fields'
    );
    assert.equal(created.videoId, 'x9abcde', 'video_id is the x-id');
    assert.equal(created.videoUrl, 'https://www.dailymotion.com/video/k7abc123');
    assert.equal(created.privateId, 'k7abc123', 'privateId is the k-id parsed from video_url');
  }

  // --- F28: create-video with no video_url and no parseable private id
  // throws — a video with no URL can never become a portal link, and
  // writing it as 'complete' with an empty url re-uploads every run ---
  {
    const client = {
      fetchImpl: async () => jsonRes(201, { video_id: 'x9abcde' }),
      getToken: async () => 'TOK'
    };
    await assert.rejects(
      () => createDmVideo(client, 'xprofile1', {
        title: 't',
        fileUrl: 'https://cdn.dailymotion.com/file/xyz.mp4'
      }),
      /no video_url and no parseable private id/
    );
  }

  // --- Private-id parsing: x-id vs k-id ---
  assert.deepEqual(parseDmVideoResponse({ video_id: 'x9abcde', video_url: 'https://www.dailymotion.com/video/k7abc123' }),
    { videoId: 'x9abcde', videoUrl: 'https://www.dailymotion.com/video/k7abc123', privateId: 'k7abc123' });
  assert.deepEqual(parseDmVideoResponse({ video_id: 'x9abcde', video_url: '' }),
    { videoId: 'x9abcde', videoUrl: '', privateId: '' });
  assert.deepEqual(parseDmVideoResponse({}), { videoId: '', videoUrl: '', privateId: '' });
  assert.deepEqual(parseDmVideoResponse(null), { videoId: '', videoUrl: '', privateId: '' });
  assert.equal(parseDmPrivateId('https://www.dailymotion.com/video/k7abc123'), 'k7abc123');
  assert.equal(parseDmPrivateId('https://www.dailymotion.com/video/x9abcde'), '', 'the x-id is NOT the private id');
  assert.equal(parseDmPrivateId('https://www.dailymotion.com/video/k7abc123?playlist=x1'), 'k7abc123');
  assert.equal(parseDmPrivateId(''), '');
  assert.equal(buildDmVideoUrl('k7abc123'), 'https://www.dailymotion.com/video/k7abc123');
  assert.equal(buildDmVideoUrl(''), '');
  assert.equal(buildDmEmbedUrl('xplayer1', 'k7abc123'), 'https://geo.dailymotion.com/player/xplayer1.html?video=k7abc123');
  assert.equal(buildDmEmbedUrl('', 'k7abc123'), '', 'no player id → no embed URL (uploads still work)');
  assert.equal(buildDmEmbedUrl('xplayer1', ''), '');

  // --- Processing poll: defensive on both documented shapes ---
  {
    const clientFor = (body, status = 200) => ({
      fetchImpl: async () => jsonRes(status, body),
      getToken: async () => 'TOK'
    });
    assert.equal(await checkDmProcessingOnce(clientFor({ published: true }), 'x1'), 'processed', 'published:true → processed');
    assert.equal(await checkDmProcessingOnce(clientFor({ status: 'published' }), 'x1'), 'processed', "status 'published' → processed");
    assert.equal(await checkDmProcessingOnce(clientFor({ status: 'failed' }), 'x1'), 'failed');
    assert.equal(await checkDmProcessingOnce(clientFor({ status: 'rejected' }), 'x1'), 'failed');
    assert.equal(await checkDmProcessingOnce(clientFor({ status: 'error' }), 'x1'), 'failed');
    assert.equal(await checkDmProcessingOnce(clientFor({ status: 'processing' }), 'x1'), 'processing');
    assert.equal(await checkDmProcessingOnce(clientFor({}), 'x1'), 'processing', 'unknown shape defers — never lies');
    assert.equal(await checkDmProcessingOnce(clientFor({ error: { message: 'not found' } }, 404), 'x1'), 'missing', '404 → missing');
    // waitForDmProcessed: processing then processed.
    let polls = 0;
    const polling = {
      fetchImpl: async () => {
        polls++;
        return jsonRes(200, polls < 3 ? { status: 'processing' } : { published: true });
      },
      getToken: async () => 'TOK'
    };
    assert.equal(await waitForDmProcessed(polling, 'x1', { intervalMs: 1, timeoutMs: 5000 }), true);
    assert.equal(polls, 3);
    // Timeout → false (mirror stays 'uploaded', next run resumes).
    const stuck = {
      fetchImpl: async () => jsonRes(200, { status: 'processing' }),
      getToken: async () => 'TOK'
    };
    assert.equal(await waitForDmProcessed(stuck, 'x1', { intervalMs: 1, timeoutMs: 5 }), false);
    // Failed → throw.
    await assert.rejects(
      () => waitForDmProcessed(clientFor({ status: 'failed' }), 'x1', { intervalMs: 1, timeoutMs: 5000 }),
      /processing failed/
    );
  }

  // --- Budget math: BOTH caps (15 videos AND 10h per Cairo day) ---
  assert.equal(DM_DAILY_VIDEO_BUDGET, 15);
  assert.equal(DM_DAILY_SECONDS_BUDGET, 36000, '10 hours = 36000 s');
  assert.equal(DM_PROCESS_TIMEOUT_MS, 30 * 60_000);
  assert.deepEqual(dmBudgetRemaining({ usedCount: 0, usedSeconds: 0 }), { remainingCount: 15, remainingSeconds: 36000 });
  assert.deepEqual(dmBudgetRemaining({ usedCount: 14, usedSeconds: 35000 }), { remainingCount: 1, remainingSeconds: 1000 });
  assert.deepEqual(dmBudgetRemaining({ usedCount: 20, usedSeconds: 40000 }), { remainingCount: 0, remainingSeconds: 0 }, 'never negative');
  assert.equal(dmBudgetFits({ usedCount: 14, usedSeconds: 0, durationSeconds: 2400 }), true, 'last video fits');
  assert.equal(dmBudgetFits({ usedCount: 15, usedSeconds: 0, durationSeconds: 60 }), false, 'count cap hit → no fit');
  assert.equal(dmBudgetFits({ usedCount: 0, usedSeconds: 35000, durationSeconds: 2400 }), false, 'seconds cap hit → no fit even with videos left');
  assert.equal(dmBudgetFits({ usedCount: 0, usedSeconds: 33600, durationSeconds: 2400 }), true, 'exactly 10h total fits');
  assert.deepEqual(parseDmDailyBudgets(undefined, undefined), { count: 15, seconds: 36000 });
  assert.deepEqual(parseDmDailyBudgets('10', '18000'), { count: 10, seconds: 18000 });
  assert.throws(() => parseDmDailyBudgets('0', undefined), /Invalid DM_DAILY_VIDEO_BUDGET/);
  assert.throws(() => parseDmDailyBudgets(undefined, 'abc'), /Invalid DM_DAILY_SECONDS_BUDGET/);
  assert.equal(parseDmProcessTimeoutMs(undefined), DM_PROCESS_TIMEOUT_MS);
  assert.equal(parseDmProcessTimeoutMs('45'), 45 * 60_000);
  assert.throws(() => parseDmProcessTimeoutMs('0'), /Invalid DM_PROCESS_TIMEOUT_MINUTES/);

  // --- Playlist ensure (mock client) ---
  {
    const calls = [];
    const client = {
      fetchImpl: async (url, opts: any = {}) => {
        calls.push({ url: String(url), method: opts.method, body: opts.body ? JSON.parse(String(opts.body)) : null });
        const u = String(url);
        if (u.includes('/playlists?fields=id,name')) return jsonRes(200, { list: [] });
        if (u.includes('/profiles/xprofile1/playlists') && opts.method === 'POST') return jsonRes(201, { id: 'xplaylist1' });
        if (u.includes('/playlists/xplaylist1/videos') && opts.method === 'GET') return jsonRes(200, { list: [], has_more: false });
        if (u.includes('/playlists/xplaylist1/videos') && opts.method === 'POST') return jsonRes(201, { id: 'x9abcde' });
        throw new Error(`unexpected ${u}`);
      },
      getToken: async () => 'TOK'
    };
    const result = await ensureDmVideoInPlaylist(client, 'xprofile1', 'Nour und Linda', 'x9abcde');
    assert.deepEqual(result, { added: true, alreadyPresent: false, skipped: false });
    const createCall = calls.find((c) => c.method === 'POST' && c.url.includes('/profiles/xprofile1/playlists'));
    assert.deepEqual(createCall.body, { name: 'Nour und Linda', private: true }, 'create body: legacy shape {name, private:true}');
    const addCall = calls.find((c) => c.method === 'POST' && c.url.includes('/videos'));
    assert.deepEqual(addCall.body, { video_id: 'x9abcde' }, 'add-video body: {video_id}');
    // Idempotent: already in the playlist → no add call.
    const calls2 = [];
    const client2 = {
      fetchImpl: async (url, opts = {}) => {
        calls2.push(String(url));
        const u = String(url);
        if (u.includes('/playlists?fields=id,name')) return jsonRes(200, { list: [{ id: 'xplaylist1', name: 'Nour und Linda' }] });
        if (u.includes('/playlists/xplaylist1/videos')) return jsonRes(200, { list: [{ id: 'x9abcde' }], has_more: false });
        throw new Error(`unexpected ${u}`);
      },
      getToken: async () => 'TOK'
    };
    assert.deepEqual(await ensureDmVideoInPlaylist(client2, 'xprofile1', 'Nour und Linda', 'x9abcde'),
      { added: false, alreadyPresent: true, skipped: false });
    assert.equal(calls2.filter((u) => u.includes('/videos') && !u.includes('?fields')).length, 0, 'no POST add when already present');
    // No group name → skipped, never guessed.
    assert.deepEqual(await ensureDmVideoInPlaylist(client2, 'xprofile1', '', 'x9abcde'),
      { added: false, alreadyPresent: false, skipped: true });
    // Just-created playlist 404s once, then the retry succeeds (~15 s wait).
    let listCalls = 0;
    const raceClient = {
      fetchImpl: async (url, opts: any = {}) => {
        const u = String(url);
        if (u.includes('/playlists?fields=id,name')) return jsonRes(200, { list: [] });
        if (u.includes('/profiles/xprofile1/playlists') && opts.method === 'POST') return jsonRes(201, { id: 'xplaylist1' });
        if (u.includes('/playlists/xplaylist1/videos') && opts.method === 'GET') {
          listCalls++;
          if (listCalls === 1) return jsonRes(404, { error: { message: 'playlist not found' } });
          return jsonRes(200, { list: [], has_more: false });
        }
        if (u.includes('/playlists/xplaylist1/videos') && opts.method === 'POST') return jsonRes(201, {});
        throw new Error(`unexpected ${u}`);
      },
      getToken: async () => 'TOK'
    };
    assert.deepEqual(await ensureDmVideoInPlaylist(raceClient, 'xprofile1', 'Nour und Linda', 'x9abcde'),
      { added: true, alreadyPresent: false, skipped: false });
    assert.equal(listCalls, 2, 'the 404 must be retried once, then succeed');
    assert.equal(DM_PLAYLIST_PROPAGATION_ATTEMPTS, 3);
  }

  // --- resolveDmPlaylistId / isDmVideoInPlaylist directly ---
  {
    const client = {
      fetchImpl: async (url) => {
        const u = String(url);
        if (u.includes('/playlists?fields=id,name')) {
          return jsonRes(200, { list: [{ id: 'xpl1', name: 'Jungen 5C' }, { id: 'xpl2', name: 'Nour und Linda' }] });
        }
        if (u.includes('/playlists/xpl2/videos')) return jsonRes(200, { list: [{ id: 'x9abcde' }], has_more: false });
        throw new Error(`unexpected ${u}`);
      },
      getToken: async () => 'TOK'
    };
    assert.equal(await resolveDmPlaylistId(client, 'xprofile1', 'Nour und Linda'), 'xpl2');
    assert.equal(await resolveDmPlaylistId(client, 'xprofile1', 'Missing Group'), null);
    assert.equal(await isDmVideoInPlaylist(client, 'xpl2', 'x9abcde'), true);
    assert.equal(await isDmVideoInPlaylist(client, 'xpl2', 'xother'), false);
  }

  // --- DM mirror-doc shape (nested doc v2) ---
  {
    const doc = buildDmMirrorDoc({
      ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1',
      recording: JUDY,
      dmVideo: { videoId: 'x9abcde', videoUrl: 'https://www.dailymotion.com/video/k7abc123', privateId: 'k7abc123' },
      part: 1,
      playlistTitle: 'Judy Mahmoud'
    });
    assert.equal(doc.ownerUid, 'oGDnAuh9HMYRklNcfTmlGpkyT3r1');
    assert.equal(doc.grainRecordingId, '5bc3cccf-6673-436d-b4a4-e97ddc657e49');
    assert.equal(doc.title, 'Freitag - 22:00 - Judy Mahmoud — 2026-12-04 — الجزء الأول');
    assert.equal(doc.part, 1);
    assert.equal(doc.durationSeconds, 2400);
    assert.equal(doc.mediaType, 'video');
    assert.deepEqual(doc.providers.dailymotion, {
      videoId: 'x9abcde',
      url: 'https://www.dailymotion.com/video/k7abc123',
      privateId: 'k7abc123',
      playlistTitle: 'Judy Mahmoud',
      status: 'complete',
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    });
    assert.equal(doc.youtubeVideoId, undefined, 'DM doc writes NO legacy flat YouTube fields');
    // URL falls back to the k-id form when video_url is missing.
    const noUrl = buildDmMirrorDoc({
      ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1',
      recording: JUDY,
      dmVideo: { videoId: 'x9abcde', videoUrl: '', privateId: 'k7abc123' },
      part: 1,
      playlistTitle: 'Judy Mahmoud',
      status: 'uploaded'
    });
    assert.equal(noUrl.providers.dailymotion.url, 'https://www.dailymotion.com/video/k7abc123');
    assert.equal(noUrl.providers.dailymotion.status, 'uploaded');
    const completion = buildDmMirrorCompletionUpdate({ playlistTitle: 'Judy Mahmoud', updatedAt: '2026-12-05T00:00:00.000Z' });
    assert.deepEqual(completion, {
      providers: { dailymotion: { status: 'complete', playlistTitle: 'Judy Mahmoud' } },
      updatedAt: '2026-12-05T00:00:00.000Z'
    });
  }

  // --- Resume states: complete ONLY when status==='complete' AND url non-empty ---
  assert.equal(isCompleteDmMirror({ providers: { dailymotion: { status: 'complete', url: 'https://www.dailymotion.com/video/k7abc123' } } }), true);
  assert.equal(isCompleteDmMirror({ providers: { dailymotion: { status: 'uploaded', url: 'https://www.dailymotion.com/video/k7abc123' } } }), false,
    "'uploaded' is not complete — portal must not use it yet");
  assert.equal(isCompleteDmMirror({ providers: { dailymotion: { status: 'complete', url: '' } } }), false,
    'complete with an empty url is not complete');
  assert.equal(isCompleteDmMirror({ providers: { dailymotion: { status: 'complete' } } }), false);
  assert.equal(isCompleteDmMirror({ providers: { youtube: { status: 'complete', url: 'https://www.youtube.com/watch?v=VID123' } } }), false,
    'a complete YouTube entry does not make the DM mirror complete');
  assert.equal(isCompleteDmMirror({ providers: {} }), false);
  assert.equal(isCompleteDmMirror(null), false);
  assert.equal(isCompleteDmMirror({ status: 'complete', youtubeVideoId: 'VID123' }), false,
    'legacy flat YouTube fields do not complete the DM mirror');

  // --- Provider resolution (same rules as the dispatcher) ---
  assert.equal(resolveMirrorProvider(null, { dmEnvPresent: true }), 'dailymotion');
  assert.equal(resolveMirrorProvider(null, { dmEnvPresent: false }), 'youtube');
  assert.equal(resolveMirrorProvider({ provider: 'both', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), 'both');
  assert.throws(() => resolveMirrorProvider({ provider: 'vimeo', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), /Unknown mirror provider/);

  // --- Error helpers ---
  {
    const rate: any = new Error('slow down');
    rate.status = 429;
    assert.equal(isDmRateLimitError(rate), true);
    assert.equal(isDmRateLimitError(new Error('rate limit exceeded')), true);
    assert.equal(isDmRateLimitError({ status: 403 }), false);
    const auth: any = new Error('unauthorized');
    auth.status = 401;
    assert.equal(isDmAuthError(auth), true);
    assert.equal(isDmAuthError({ status: 429 }), false);
    const nf: any = new Error('not found');
    nf.status = 404;
    assert.equal(isDmNotFoundError(nf), true);
    assert.equal(isDmNotFoundError({ status: 500 }), false);
    assert.equal(describeDmError(rate), 'status=429 text=slow down');
    assert.equal(describeDmError({ status: 500, dmMessage: 'internal error' }), 'status=500 text=internal error');
    assert.equal(describeDmError(new Error('boom')), 'text=boom');
    // Diagnostics never leak DM urls/ids.
    assert.equal(
      describeDmError(new Error('failed https://www.dailymotion.com/video/k7abc123')),
      'text=failed [dailymotion-url]'
    );
    // Deferral diagnostics name the failing step + HTTP status, but never
    // echo upload locations, tokens, full URLs, or private k-ids.
    const upload403: any = new Error(
      'denied upload_url=https://upload.example.test/secret-path file_url=https://files.example.test/x.mp4 token=abc123 https://www.dailymotion.com/video/k7abc123'
    );
    upload403.status = 403;
    const detail = formatDmDeferralDetail('create-upload-session', upload403);
    assert.match(detail, /^step=create-upload-session status=403 text=denied /);
    assert.equal(detail.includes('https://'), false);
    assert.equal(detail.includes('secret-path'), false);
    assert.equal(detail.includes('abc123'), false);
    assert.equal(detail.includes('k7abc123'), false);
    assert.match(detail, /upload_url=\[redacted\]/);
    assert.match(detail, /file_url=\[redacted\]/);
    assert.equal(
      formatDmDeferralDetail('playlist', rate),
      'step=playlist status=429 text=slow down'
    );
  }

  // --- Sanitizer: DM URLs / k-ids stripped, ordinary words kept ---
  assert.equal(
    sanitizeLogText('see https://www.dailymotion.com/video/k7abc123 now'),
    'see [dailymotion-url] now'
  );
  assert.equal(
    sanitizeLogText('embed https://geo.dailymotion.com/player/x9abc.html?video=k7abc123 here'),
    'embed [dailymotion-url] here'
  );
  assert.equal(sanitizeLogText('plain kinder words stay'), 'plain kinder words stay');

  // --- Firestore budget state (fake db) ---
  {
    const fakeFieldValue = {
      serverTimestamp: () => 'TS-SENTINEL',
      delete: () => 'DELETE-SENTINEL'
    };
    const fakeDb: any = {
      collection: (name) => ({
        doc: (id) => ({
          get: async () => {
            assert.equal(name, 'mirror_state');
            assert.equal(id, 'daily_uploads_dm');
            return { exists: true, data: () => ({ cairoDate: '2026-12-05', uploadedCount: 2, uploadedSeconds: 3600 }) };
          },
          update: async (fields) => {
            assert.equal(name, 'recording_mirrors');
            assert.deepEqual(fields, { 'providers.dailymotion': 'DELETE-SENTINEL' });
            return undefined;
          }
        })
      }),
      runTransaction: async (fn) => {
        const tx: any = {
          get: async () => ({ exists: true, data: () => ({ cairoDate: '2026-12-05', uploadedCount: 2, uploadedSeconds: 3600 }) }),
          set: (ref, doc, opts) => {
            tx.captured = { doc, opts };
          }
        };
        await fn(tx);
        fakeDb.lastTxWrite = tx.captured;
      }
    };
    const state = await readDmDailyUploadState(fakeDb);
    assert.deepEqual(state, { cairoDate: '2026-12-05', uploadedCount: 2, uploadedSeconds: 3600 });
    const empty = await readDmDailyUploadState({
      collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) })
    });
    assert.deepEqual(empty, { cairoDate: '', uploadedCount: 0, uploadedSeconds: 0 });
    await incrementDmDailyUploadCount(fakeDb, fakeFieldValue, '2026-12-05', 2400);
    const captured = fakeDb.lastTxWrite;
    assert.equal(captured.doc.cairoDate, '2026-12-05');
    assert.equal(captured.doc.uploadedCount, 3, 'same Cairo day → count increments');
    assert.equal(captured.doc.uploadedSeconds, 6000, 'same Cairo day → seconds accumulate');
    assert.equal(captured.doc.updatedAt, 'TS-SENTINEL');
    // New day resets both counters.
    const newDayTx: any = {
      get: async () => ({ exists: true, data: () => ({ cairoDate: '2026-12-04', uploadedCount: 9, uploadedSeconds: 30000 }) }),
      set: (ref, doc) => { newDayTx.captured = doc; }
    };
    await incrementDmDailyUploadCount(
      { ...fakeDb, runTransaction: async (fn) => { await fn(newDayTx); } },
      fakeFieldValue, '2026-12-05', 1200
    );
    assert.equal(newDayTx.captured.uploadedCount, 1, 'new Cairo day → count resets to 1');
    assert.equal(newDayTx.captured.uploadedSeconds, 1200, 'new Cairo day → seconds reset to this video');
    // Stale/failed resume path deletes ONLY the dailymotion entry.
    await deleteDmProviderEntry(fakeDb, fakeFieldValue, '5bc3cccf-6673-436d-b4a4-e97ddc657e49');
  }

  // --- P9: Dailymotion video delete (retraction) ---
  assert.equal(resolveDmVideoIdFromMirror({ providers: { dailymotion: { videoId: 'x123' } } }), 'x123');
  assert.equal(resolveDmVideoIdFromMirror({}), '');
  assert.equal(resolveDmVideoIdFromMirror({ providers: { youtube: { videoId: 'AAAAAAAAAAA' } } }), '', 'a YouTube id is not a DM id');
  {
    const { fetchImpl, calls } = mockFetch([
      tokenRoute(),
      {
        test: (url, opts) => url === `${DM_API_ORIGIN}/v2/videos/x123` && opts?.method === 'DELETE',
        respond: () => jsonRes(200, {})
      }
    ]);
    const client = createDmClient({ clientId: 'K', clientSecret: 'S', fetchImpl });
    assert.equal(await deleteDmVideo(client, 'x123'), 'deleted');
    const delCall = calls.find((c) => String(c.url).includes('/v2/videos/'));
    assert.ok(delCall, 'delete hits the video endpoint');
    assert.equal(delCall.opts.method, 'DELETE');
    assert.ok(String(delCall.opts.headers.Authorization).startsWith('Bearer '), 'delete is authenticated');
    assert.ok(!String(delCall.url).includes('x123'.repeat(2)), 'no id duplication in the URL');
  }
  {
    // 404 = already deleted by hand, not an error.
    const { fetchImpl } = mockFetch([
      tokenRoute(),
      {
        test: (url) => url === `${DM_API_ORIGIN}/v2/videos/xgone`,
        respond: () => jsonRes(404, { error: { message: 'video not found' } })
      }
    ]);
    const client = createDmClient({ clientId: 'K', clientSecret: 'S', fetchImpl });
    assert.equal(await deleteDmVideo(client, 'xgone'), 'already-gone');
  }
  {
    // A non-404 failure throws so the run retries the retraction.
    const { fetchImpl } = mockFetch([
      tokenRoute(),
      {
        test: (url) => url === `${DM_API_ORIGIN}/v2/videos/x403`,
        respond: () => jsonRes(403, { error: { message: 'forbidden' } })
      }
    ]);
    const client = createDmClient({ clientId: 'K', clientSecret: 'S', fetchImpl });
    await assert.rejects(deleteDmVideo(client, 'x403'), /403/);
  }

  console.log('=== All Grain → Dailymotion Mirror Tests Passed Successfully! ===');
}

runDailymotionMirrorTests().catch((err) => {
  console.error('Grain Dailymotion Mirror Test Failed:', err);
  process.exit(1);
});
