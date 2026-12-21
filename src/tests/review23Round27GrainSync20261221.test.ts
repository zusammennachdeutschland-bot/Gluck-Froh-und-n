import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND27 — Grain/Zoom/Sync/OTA/Storage.
 * Lead from rounds 24-26 (mode/status tokens): RECURRENCE and
 * AUDIENCE tokens have the same synced/imported spelling variants.
 * scheduleUtils.normalizeScheduleRecurrence already trims/lowercases
 * (round14 fixed the core helpers), but Zoom session anchoring,
 * Zoom repeat intervals, Google/ICS RRULE intervals, the Grain
 * learning-rule sanitizer and the portal next-lesson shift compared
 * recurrence exactly — a synced ' Biweekly_A ' session anchored on
 * the wrong parity week and repeated WEEKLY in Zoom/Google/ICS
 * (off-week meetings/events), and its Grain rule lost recurrence.
 * Homework audienceMode compared exactly on client AND server:
 * ' Group ' without groupId downgraded to open (anyone submits,
 * roster stripped), ' Open ' with a stale groupId upgraded to
 * group (roster-locked), groupId ' ALL ' read as a real group.
 * Server verb-homework check used the SET token 'verbs' while
 * homework stores 'verb' (homeworkTypes), so verb-only creates
 * fell into published-set resolution and 404'd.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round27GrainSync20261221.test.ts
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
(globalThis as any).window = { localStorage: lsStub, addEventListener: () => {}, removeEventListener: () => {} };

const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);

const {
  computeNextSessionStartWallTime,
  computeSessionSeriesStartWallTime,
  computeFutureSeriesStartWallTime,
} = await import('../services/zoomSessionStandardizer');
const { sanitizeGrainGroupLearningRecord } = await import('../services/grainService');
const {
  resolveAssignmentAudienceMode,
  getAuthorizedGroupStudentsForAssignment,
} = await import('../shared/homeworkStorageSync');

// --- Zoom anchoring: variant recurrence = canonical parity ---
// Reference: Mon 2026-01-05 is the parity anchor week (A). A Saturday
// biweekly_b session must anchor +7d into week B, variant or not.
const ref = new Date('2026-01-05T08:00:00+02:00');
const canonNext = computeNextSessionStartWallTime(6, '17:00', 'Africa/Cairo', ref, 'biweekly_b' as any);
const variantNext = computeNextSessionStartWallTime(6, '17:00', 'Africa/Cairo', ref, ' Biweekly_B ' as any);
eq(variantNext.dateYmd, canonNext.dateYmd, 'computeNext: variant biweekly_b anchors same parity week');
const canonSeries = computeSessionSeriesStartWallTime({ weekday: 6, startTime: '17:00', timezone: 'Africa/Cairo', recurrence: 'biweekly_b' as any });
const variantSeries = computeSessionSeriesStartWallTime({ weekday: 6, startTime: '17:00', timezone: 'Africa/Cairo', recurrence: 'BIWEEKLY_B' as any });
eq(variantSeries.dateYmd, canonSeries.dateYmd, 'computeSeries: variant biweekly_b anchors same parity week');
const canonFuture = computeFutureSeriesStartWallTime({ weekday: 1, startTime: '17:00', timezone: 'Africa/Cairo', recurrence: 'biweekly_b' as any }, ref);
const variantFuture = computeFutureSeriesStartWallTime({ weekday: 1, startTime: '17:00', timezone: 'Africa/Cairo', recurrence: ' Biweekly_B ' as any }, ref);
eq(variantFuture.dateYmd, canonFuture.dateYmd, 'computeFuture: variant biweekly_b does not anchor on off-week today');

// --- Grain learning rule: variant recurrence survives sanitizing ---
const rule = sanitizeGrainGroupLearningRecord({
  id: 'r1', grainRecordingId: 'gr1', lessonId: 'l1', groupId: 'g1',
  scheduleRecurrence: ' Biweekly_A ',
});
eq(rule?.scheduleRecurrence, 'biweekly_a', 'grain rule: variant recurrence kept canonical');
const ruleWeekly = sanitizeGrainGroupLearningRecord({
  id: 'r1', grainRecordingId: 'gr1', lessonId: 'l1', groupId: 'g1',
  scheduleRecurrence: ' Weekly ',
});
eq(ruleWeekly?.scheduleRecurrence, 'weekly', 'grain rule: variant weekly kept canonical');
const ruleJunk = sanitizeGrainGroupLearningRecord({
  id: 'r1', grainRecordingId: 'gr1', lessonId: 'l1', groupId: 'g1',
  scheduleRecurrence: 'fortnightly',
});
eq(ruleJunk?.scheduleRecurrence, undefined, 'grain rule: junk recurrence still dropped');

// --- Homework audience: variant spellings classify canonically ---
eq(resolveAssignmentAudienceMode({ audienceMode: ' Group ' } as any), 'group', "' Group ' without gid stays group (no open downgrade)");
eq(resolveAssignmentAudienceMode({ audienceMode: ' Open ', groupId: 'g1' } as any), 'open', "' Open ' with stale gid stays open");
eq(resolveAssignmentAudienceMode({ groupId: ' ALL ' } as any), 'open', "groupId ' ALL ' is the open sentinel");
eq(resolveAssignmentAudienceMode({ audienceMode: 'group', groupId: 'g1' } as any), 'group', 'canonical group unchanged');
eq(resolveAssignmentAudienceMode({} as any), 'open', 'legacy empty stays open');
const roster = getAuthorizedGroupStudentsForAssignment({
  audienceMode: ' Group ', groupId: 'g1',
  assignedStudents: [
    { id: 's1', name: 'A', groupId: 'g1' },
    { id: 's2', name: 'B', groupId: 'g1', status: ' Archived ' },
    { id: 's3', name: 'C', groupId: 'g1', status: ' Deleted ' },
  ],
} as any);
eq(roster.map((s: any) => s.id).join(','), 's1', 'roster: variant audience + variant archived/deleted excluded');

// --- Unexported interval/server sites: source parity (no exact compare left) ---
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const zoomSvc = read('../services/zoomService.ts');
assert.ok(!/\.recurrence === 'biweekly/.test(zoomSvc), 'zoomService: no exact recurrence compare (repeat interval/phase)');
const calSvc = read('../services/calendarSyncService.ts');
assert.ok(!/\.recurrence === 'biweekly/.test(calSvc), 'calendarSync: no exact recurrence compare (RRULE interval)');
const stdSvc = read('../services/zoomSessionStandardizer.ts');
assert.ok(!/session\.recurrence === 'biweekly|session\.recurrence !== 'biweekly/.test(stdSvc), 'standardizer: no exact session recurrence compare (computeNext normalizes its param first)');
const portalPub = read('../services/parentPortalSnapshotPublisher.ts');
assert.ok(!/groupRecurrence === 'weekly'/.test(portalPub), 'portal publisher: no exact weekly compare');
const express = read('../api/expressApp.ts');
assert.ok(!/audienceMode === '(open|group)'/.test(express), 'expressApp: no exact audienceMode compare');
assert.ok(!/contentSource === 'verbs'/.test(express), "expressApp: verb homework token is 'verb', not set token 'verbs'");
assert.ok(/contentSource[^\n]*'verb'/.test(express), 'expressApp: checks canonical verb token');

console.log('review23Round27GrainSync: all passed');
