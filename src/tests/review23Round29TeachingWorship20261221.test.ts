// Review23 ROUND29 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-28 deduped; leads were untouched exports of
// verbGroupSync / homeworkCheckpointSync pending-exit store /
// worshipSync master switch / homeworkGamification snapshot+deck+
// bonus-dismiss+timer / seriesMeta edition+folders): a B1 item with a
// padded verbId surviving hydration, tombstone spellings extracted as
// live verb groups, padded verb ids dropped, duplicate groups,
// fork/remove padded ids, deleted:'false' deleting a forked set,
// Arabic-digit checkpoint counts, pending checkpoint padded-id split,
// keepalive compaction trusting isCorrect:'false' + Arabic seconds,
// masterEnabled:'false' resurrecting worship alerts, gamification
// string/Arabic duration+deck+timer values, junk snapshot spread,
// padded bonus round re-applying double points, doubleNextCorrect:
// 'false' granting x2, and series edition/folder variant loss.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round29TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  createCustomVerbGroup, extractVerbGroupsFromLernstudioSets,
  forkBuiltinVerbGroup, hydrateVerbGroupSet, lernstudioSetToVerbGroup,
  updateCustomVerbGroup, verbGroupToLernstudioSet,
} from '../shared/verbGroupSync';
import { ALL_VERBS, BUILTIN_VERB_GROUPS } from '../shared/verbEngine';
import {
  buildInProgressCheckpointSubmission, clearPendingExitCheckpoint,
  clearPendingExitCheckpointIfUnchanged, serializeKeepaliveCheckpointBody,
  shouldSendProgressCheckpoint, storePendingExitCheckpoint,
} from '../shared/homeworkCheckpointSync';
import {
  isWorshipMasterEnabled, setWorshipMasterEnabled,
} from '../services/worship/worshipSync';
import {
  advanceGamificationTimerBySeconds, applyBonusCardSelection,
  computeDefaultQuizDurationSeconds,
  createInitialGamificationState, dismissPendingBonusRound,
  formatHudTimer, generateBalancedBonusDeck,
  tickGamificationTimer, toGamificationSnapshot,
} from '../shared/homeworkGamification';
import { getAzkar, getZikr } from '../services/worship/azkarData';
import {
  getSetEdition, sanitizeSeriesEdition, seriesExpectedInGrade,
  stagesForBookInGrade,
} from '../shared/seriesMeta';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

const installStorage = () => {
  const store = new Map<string, string>();
  (globalThis as any).window = { addEventListener: () => {}, dispatchEvent: () => {} };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  return store;
};
const uninstallStorage = () => {
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
};

check('verb groups: padded B1 item cannot survive hydration (A2 cap)', () => {
  const b1 = ALL_VERBS.find((v) => v.level === 'B1')!;
  const a1 = ALL_VERBS.find((v) => v.level === 'A1')!;
  assert.ok(b1 && a1, 'catalogue fixtures missing');
  const hydrated = hydrateVerbGroupSet({
    id: 'vgrp_x', setKind: 'verb_group', title: 'T', verbIds: [],
    items: [
      { id: 'i1', verbId: ` ${b1.id} `, german: b1.infinitive, arabic: 'x' },
      { id: 'i2', verbId: a1.id, german: a1.infinitive, arabic: 'y' },
      { id: 'i3', german: b1.infinitive, arabic: 'z', level: ' b1 ' },
    ],
  } as any);
  const ids = (hydrated.items || []).map((i: any) => String(i.verbId || i.id).trim());
  assert.ok(!ids.includes(b1.id), `B1 verb ${b1.id} playable past A2 cap: ${ids}`);
  assert.ok(!(hydrated.items || []).some((i: any) => i.id === 'i3'),
    'level-variant B1 item survived hydration');
});

check('verb groups: tombstones, padded verb ids, duplicates, deleted-false', () => {
  const a1 = ALL_VERBS.find((v) => v.level === 'A1')!;
  const base = {
    id: 'vgrp_a', setKind: 'verb_group', title: 'T',
    verbIds: [` ${a1.id} `], items: [], createdAt: '2026-01-01', updatedAt: '٢٠٢٦',
  };
  assert.deepEqual(lernstudioSetToVerbGroup(base as any)?.verbIds, [a1.id],
    'padded verbId dropped from extracted group');
  for (const tomb of [
    { isDeleted: true }, { isDeleted: 'true' }, { deletedAt: '2026-01-02' },
    { archivedAt: 123 }, { isArchived: 'yes' }, { status: ' Deleted ' },
  ]) {
    assert.equal(lernstudioSetToVerbGroup({ ...base, ...tomb } as any), null,
      `tombstone ${JSON.stringify(tomb)} extracted as live group`);
  }
  const dup = extractVerbGroupsFromLernstudioSets([
    base, { ...base, title: 'dup' }, { ...base, id: ' vgrp_a ' },
  ] as any);
  assert.equal(dup.length, 1, 'duplicate verb groups extracted twice');
  const set = verbGroupToLernstudioSet({
    id: 'vgrp_b', titleDe: 'T', titleAr: 'ت', category: 'custom',
    verbIds: [a1.id], isBuiltin: false, deleted: 'false',
    createdAt: '2026-01-01', updatedAt: '٥٠٠٠',
  } as any);
  assert.equal(set.deleted, false, "deleted:'false' deleted the set");
  assert.equal(set.updatedAt, 5000, 'Arabic-digit updatedAt lost');
});

check('verb groups: fork/create/update variant ids and junk fields', () => {
  const builtin = BUILTIN_VERB_GROUPS[0];
  const fork = forkBuiltinVerbGroup({
    builtinGroupId: ` ${builtin.id} `, teacherName: ' Abdo ',
    removeVerbIds: [` ${builtin.verbIds[0]} `],
  } as any);
  assert.ok(!fork.verbIds.includes(builtin.verbIds[0]),
    'padded removeVerbId did not remove');
  assert.equal(fork.basedOnBuiltinGroupId, builtin.id);
  const a1 = ALL_VERBS.find((v) => v.level === 'A1')!;
  const created = createCustomVerbGroup({
    titleDe: 42, verbIds: a1.id, teacherName: null,
  } as any);
  assert.deepEqual(created.verbIds, [a1.id], 'bare-string verbIds crashed/lost');
  const updated = updateCustomVerbGroup(
    { ...created, isBuiltin: 'false' } as any,
    { titleDe: ' Neu ', verbIds: [` ${a1.id} `] } as any);
  assert.equal(updated.titleDe, 'Neu');
  assert.deepEqual(updated.verbIds, [a1.id]);
});

check('checkpoint: Arabic/string counts and totals honoured', () => {
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: '١٠', totalQuestions: '٢٠', lastSyncedAnsweredCount: '٠',
  } as any), true, 'Arabic-digit counts never checkpoint');
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: '20', totalQuestions: '20', lastSyncedAnsweredCount: 0,
  } as any), false);
  const built = buildInProgressCheckpointSubmission({
    id: 's1', assignmentId: 'a1', totalQuestions: '٥',
    responses: [{ questionId: 'q1', isCorrect: 'false' }, { questionId: 'q2', isCorrect: 'yes' }],
  } as any);
  assert.equal(built.totalQuestions, 5, 'Arabic-digit total collapsed to responses');
  assert.equal(built.correctAnswersCount, 1);
});

check('checkpoint: pending store padded/numeric id is one entry', () => {
  const store = installStorage();
  try {
    storePendingExitCheckpoint(' sub1 ', '{"a":1}');
    assert.equal(store.size, 1);
    clearPendingExitCheckpointIfUnchanged('sub1', '{"a":1}');
    assert.equal(store.size, 0, 'padded store / clean clear split the pending entry');
    storePendingExitCheckpoint(123 as any, '{"b":2}');
    clearPendingExitCheckpoint('123');
    assert.equal(store.size, 0, 'numeric submission id split the pending entry');
    storePendingExitCheckpoint('sub2', { body: true } as any);
    assert.equal(store.size, 0, 'non-string body stored for flush to choke on');
  } finally { uninstallStorage(); }
});

check('checkpoint: keepalive compaction distrusts false-string + Arabic seconds', () => {
  const big = 'x'.repeat(4000);
  const body = JSON.parse(serializeKeepaliveCheckpointBody({
    id: 's1', responses: Array.from({ length: 30 }, (_, i) => ({
      questionId: `q${i}`, germanWord: big, studentAnswer: big,
      correctAnswer: big, isCorrect: 'false', timeSpentSeconds: '٧',
    })),
  } as any));
  assert.equal(body.responses[0].isCorrect, false,
    "compacted isCorrect:'false' became true on the server");
  assert.equal(body.responses[0].timeSpentSeconds, 7,
    'Arabic-digit seconds became NaN/null');
});

check('worship: masterEnabled false-variants keep worship alerts off', () => {
  const store = installStorage();
  try {
    for (const v of ['false', 'off', 'no', 0, '٠']) {
      store.set('dl_notification_settings', JSON.stringify({ masterEnabled: v }));
      assert.equal(isWorshipMasterEnabled(), false,
        `masterEnabled=${JSON.stringify(v)} resurrected worship alerts`);
    }
    store.set('dl_notification_settings', JSON.stringify({ masterEnabled: 'true' }));
    assert.equal(isWorshipMasterEnabled(), true);
    setWorshipMasterEnabled('false' as any);
    assert.equal(isWorshipMasterEnabled(), false,
      "setWorshipMasterEnabled('false') enabled worship");
    setWorshipMasterEnabled(null);
  } finally {
    setWorshipMasterEnabled(null);
    uninstallStorage();
  }
});

check('gamification: string/Arabic duration, deck count, timer, HUD', () => {
  assert.equal(computeDefaultQuizDurationSeconds('١٠' as any), 300);
  assert.equal(computeDefaultQuizDurationSeconds(10, '٢' as any), 120);
  assert.equal(generateBalancedBonusDeck('٣' as any, () => 0).length, 3);
  assert.equal(generateBalancedBonusDeck(4, (() => { throw new Error('rng'); }) as any).length, 4,
    'throwing rng crashed the bonus deck');
  const state = createInitialGamificationState(10);
  assert.equal(formatHudTimer('٩٠' as any), '01:30');
  const ticked = tickGamificationTimer(state, 'false' as any);
  assert.equal(ticked.timeRemainingSeconds, state.timeRemainingSeconds - 1,
    "isPausedForOverlay:'false' froze the quiz timer");
  const advanced = advanceGamificationTimerBySeconds(state, '٥' as any, 'false' as any);
  assert.equal(advanced.timeRemainingSeconds, state.timeRemainingSeconds - 5,
    'Arabic-digit elapsed seconds ignored');
});

check('gamification: junk snapshot does not spread/crash', () => {
  const snap = toGamificationSnapshot({
    points: '٥٠', streak: '٣', maxStreak: NaN, doublePointsActive: 'false',
    timeRemainingSeconds: '٩٠', initialTimerSeconds: 300,
    freezeRemainingSeconds: Infinity, slowMotionRemainingSeconds: -5,
    slowMotionTickParity: '1', processedQuestionIds: 'q1',
    appliedBonusRoundIds: [' r1 ', 'r1', 7], bonusHistory: 'junk',
  } as any);
  assert.equal(snap.points, 50);
  assert.equal(snap.doublePointsActive, false);
  assert.equal(snap.timeRemainingSeconds, 90);
  assert.deepEqual(snap.processedQuestionIds, []);
  assert.deepEqual(snap.appliedBonusRoundIds, ['r1', '7']); // stale pin: R34 keeps numeric ids as strings
  assert.deepEqual(snap.bonusHistory, []);
  assert.ok(Number.isFinite(snap.freezeRemainingSeconds));
});

check('gamification: padded bonus round cannot re-apply; false x2 denied', () => {
  const base = createInitialGamificationState(10);
  const card = {
    instanceId: 'card_0', type: 'double_points', titleEn: 'x2', titleAr: 'x2',
    effectBadgeAr: 'x2', pointsDelta: '٣٠', timeDeltaSeconds: '٥',
    doubleNextCorrect: 'false', freezeSeconds: '٤',
  };
  const state = {
    ...base, points: 10, appliedBonusRoundIds: ['round1'],
    pendingBonusRound: {
      roundId: ' round1 ', triggerQuestionId: 'q1', triggerQuestionIndex: 0,
      cards: [card],
    },
  } as any;
  const replay = applyBonusCardSelection(state, 'card_0');
  assert.equal(replay.alreadyApplied, true, 'padded roundId re-applied the bonus');
  const fresh = applyBonusCardSelection(
    { ...state, appliedBonusRoundIds: [] }, ' card_0 ');
  assert.equal(fresh.alreadyApplied, false, 'padded cardInstanceId not found');
  assert.equal(fresh.nextState.points, 40, 'Arabic-digit pointsDelta dropped');
  assert.equal(fresh.nextState.doublePointsActive, false,
    "doubleNextCorrect:'false' granted double points");
  assert.equal(fresh.nextState.freezeRemainingSeconds, 4);
  const dismissed = dismissPendingBonusRound(state);
  assert.deepEqual(dismissed.appliedBonusRoundIds, ['round1'],
    'dismiss duplicated the padded round id');
});

check('azkar: Arabic period aliases and cased zikr id resolve', () => {
  assert.ok(getAzkar('صباح' as any).length > 0, 'Arabic morning period found no azkar');
  assert.ok(getAzkar('مساء' as any).length > 0, 'Arabic evening period found no azkar');
  const first = getAzkar('morning')[0];
  assert.equal(getZikr('morning', ` ${first.id.toUpperCase()} `)?.id, first.id,
    'cased/padded zikr id found nothing');
});

check('series: edition/folder variants resolve instead of orphaning', () => {
  assert.equal(getSetEdition({ edition: ' A1.1 ' } as any), 'A1.1');
  assert.equal(getSetEdition({ edition: 2 } as any), '2',
    'numeric edition orphaned the set from its stage folder');
  assert.deepEqual(
    sanitizeSeriesEdition(' Sonnenschein ', 'grade٣'),
    { series: 'sonnenschein', edition: 'grade3' });
  assert.deepEqual(
    sanitizeSeriesEdition('dabei', 'a١.١'),
    { series: 'dabei', edition: 'A1.1' });
  assert.equal(stagesForBookInGrade('sonnenschein', 'grade ٣').length, 1);
  assert.deepEqual(seriesExpectedInGrade('grade_٣'), ['sonnenschein']);
  assert.deepEqual(seriesExpectedInGrade(' Grade 10 '), ['schritte']);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (err) { failed += 1; console.error(`FAIL - ${name}\n  ${(err as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
