/**
 * Eighth-review W9 (recordings/mirrors S8-52..56, S8-127..131) tests.
 * Run: ./node_modules/.bin/tsx src/tests/eighthW9.test.ts
 * Python behaviour (S8-55/56/127/129/130) is exercised in
 * scripts/test_telegram_mirror.py; source pins here guard the wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  OWNER_UID,
  buildVideoTitle,
  partSuffix,
  rolloverDailyBudget,
  partitionYoutubeUploadRequests,
  listGrainRecordings
} from '../../scripts/grain-youtube-mirror.mjs';
import {
  resolveMirrorProvider,
  dmFetch,
  getDmToken,
  uploadFileToSession,
  DM_API_TIMEOUT_MS,
  DM_UPLOAD_TIMEOUT_MS
} from '../../scripts/dailymotionMirror.mjs';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');
const NOW = Date.parse('2026-12-09T12:00:00+02:00');

async function main() {
  // S8-52: re-tap after a recorded failure = new generation (attempts
  // reset); without a newer requestedAt the cap still expires it.
  const req = (over: Record<string, unknown>) => [{
    id: 'g1',
    data: {
      ownerUid: OWNER_UID, grainRecordingId: 'g1', provider: 'youtube',
      status: 'pending', title: 'Friday - 15:00 - G',
      startDatetime: '2026-12-08T13:00:00Z', durationSeconds: 2400,
      attempts: 5, lastAttemptAt: '2026-12-09T10:00:00Z',
      requestedAt: '2026-12-09T09:00:00Z', ...over
    }
  }];
  let part = partitionYoutubeUploadRequests(req({}), { nowMs: NOW });
  assert.equal(part.live.length, 0, 'exhausted attempts expire');
  assert.equal(part.expired[0]?.reason, 'attempts-exhausted');
  part = partitionYoutubeUploadRequests(
    req({ requestedAt: '2026-12-09T11:00:00Z' }), { nowMs: NOW });
  assert.equal(part.live.length, 1, 're-request after failure revives');
  assert.equal(part.live[0].attempts, 0, 'new generation resets attempts');
  const rules = read('firestore.rules');
  const reqBlock = rules.slice(
    rules.indexOf('match /mirror_upload_requests/{grainId}'),
    rules.indexOf('match /telegram_channels/{groupKey}'));
  assert.ok(reqBlock.includes("'attempts', 'lastAttemptAt'"),
    'S8-52: runner-owned attempt fields may exist in post-write doc');
  assert.ok(!/affectedKeys\(\)\.hasOnly\(\[[^\]]*'attempts'/.test(reqBlock),
    'S8-52: client still cannot change attempts (diff guard)');

  // S8-53: only the teacher's doc pins the provider.
  assert.equal(resolveMirrorProvider(
    { provider: 'dailymotion', ownerUid: OWNER_UID }), 'dailymotion');
  assert.equal(resolveMirrorProvider(
    { provider: 'dailymotion', ownerUid: 'someone-else' },
    { dmEnvPresent: false }), 'youtube', 'foreign owner ignored');
  assert.equal(resolveMirrorProvider(
    { provider: 'dailymotion' }, { dmEnvPresent: false }), 'youtube',
    'ownerless provider ignored');
  const settingsBlock = rules.slice(
    rules.indexOf('match /mirror_settings/{docId}'),
    rules.indexOf('match /finance_snapshots/{ownerUid}'));
  assert.equal(
    (settingsBlock.match(/request\.auth\.uid == 'oGDnAuh9HMYRklNcfTmlGpkyT3r1'/g) || []).length,
    3, 'S8-53: get/create/update all teacher-pinned');

  // S8-54: single-recording mode skips the seed (source pin; main()
  // is not unit-callable without Firestore/Grain).
  const ytSrc = read('scripts/grain-youtube-mirror.mjs');
  assert.ok(ytSrc.includes('args.recordingId\n      ? { seeded: [], throttled: true }'),
    'S8-54: seed skipped in single-recording mode');

  // S8-55/56/127/129/130 python wiring pins (behaviour in py tests).
  const tg = read('scripts/telegram-mirror.py');
  assert.ok(tg.includes('fields: dict = {"ownerUid": OWNER_UID}'),
    'S8-55: seed/intermediate writes carry ownerUid');
  assert.ok(tg.includes('doc = {"ownerUid": OWNER_UID, **(doc or {})}'),
    'S8-55: MirrorStore.write_mirror injects ownerUid');
  assert.ok(tg.includes('return part_by_marker_or_offset(recording)'),
    'S8-56: lone part uses shared offset rule, not duration');
  assert.ok(tg.includes('list_recent_mirrors(limit=1000)'),
    'S8-127: sibling cache pages 1000');
  assert.ok(!tg.includes('list_recent_mirrors(limit=200)'),
    'S8-127: no 200-doc mirror window left');
  assert.ok(tg.includes('find_lesson_summary(snapshot, date, rec.id)'),
    'S8-130: summary bound to recording id');

  // S8-128: budget rollover pure helper + wiring in both flows.
  assert.deepEqual(
    rolloverDailyBudget({ budgetDay: '2026-12-09', used: 10, today: '2026-12-09' }),
    { budgetDay: '2026-12-09', used: 10, rolledOver: false });
  assert.deepEqual(
    rolloverDailyBudget({ budgetDay: '2026-12-09', used: 10, today: '2026-12-10' }),
    { budgetDay: '2026-12-10', used: 0, rolledOver: true });
  assert.deepEqual(
    rolloverDailyBudget({
      budgetDay: '2026-12-09', used: 10, today: '2026-12-10',
      storedDay: '2026-12-10', storedUsed: 3
    }),
    { budgetDay: '2026-12-10', used: 3, rolledOver: true },
    'stored new-day count adopted');
  assert.ok(ytSrc.includes('await refreshBudgetDay();'),
    'S8-128: YT recomputes budget day per upload');
  const dmSrc = read('scripts/dailymotionMirror.mjs');
  assert.ok(dmSrc.includes('await refreshBudgetDay();'),
    'S8-128: DM recomputes budget day per upload');

  // S8-129: part 4+ keeps its own suffix, never relabelled part 1.
  assert.equal(partSuffix(1), ' — الجزء الأول');
  assert.equal(partSuffix(3), ' — الجزء الثالث');
  assert.equal(partSuffix(4), ' — الجزء 4');
  assert.equal(partSuffix(12), ' — الجزء 12');
  assert.equal(
    buildVideoTitle(
      { title: 'Friday - 15:00 - G', startDatetime: '2026-12-04T13:00:00Z' }, 4),
    'Friday - 15:00 - G — 2026-12-04 — الجزء 4');

  // S8-131: every Grain/DM call carries an AbortSignal deadline.
  let grainSignal: unknown = null;
  const grainFetch = async (_url: string, opts: any) => {
    grainSignal = opts.signal;
    return { ok: true, status: 200, json: async () => ({ recordings: [] }) };
  };
  await listGrainRecordings('tok', {
    afterDatetime: '2026-12-09T00:00:00Z', fetchImpl: grainFetch, timeoutMs: 60000
  });
  assert.ok(grainSignal instanceof AbortSignal, 'S8-131: Grain list has signal');

  const signals: unknown[] = [];
  const dmClient = {
    fetchImpl: async (_url: string, opts: any) => {
      signals.push(opts.signal);
      return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
    },
    getToken: async () => 'tok'
  };
  await dmFetch(dmClient, 'https://api.dailymotion.com/v2/me', { method: 'GET' });
  assert.ok(signals[0] instanceof AbortSignal, 'S8-131: DM API has signal');

  let tokenSignal: unknown = null;
  await getDmToken({
    clientId: 'id', clientSecret: 'secret',
    fetchImpl: async (_url: string, opts: any) => {
      tokenSignal = opts.signal;
      return {
        ok: true, status: 200,
        json: async () => ({ access_token: 'tok', expires_in: 1800 })
      };
    }
  });
  assert.ok(tokenSignal instanceof AbortSignal, 'S8-131: DM token has signal');
  assert.ok(DM_API_TIMEOUT_MS > 0 && DM_UPLOAD_TIMEOUT_MS > DM_API_TIMEOUT_MS);
  assert.ok(dmSrc.includes('signal: AbortSignal.timeout(DM_UPLOAD_TIMEOUT_MS)'),
    'S8-131: DM file upload has its (larger) deadline');
  void uploadFileToSession;

  console.log('eighthW9: all checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
