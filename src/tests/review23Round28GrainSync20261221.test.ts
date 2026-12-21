import assert from 'node:assert/strict';

/**
 * Review23 ROUND28 — Grain/Zoom/Sync/OTA/Storage.
 * Timestamp-shape parity: mergeEngine.parseTimestampMs is the
 * canonical synced-stamp parser (numeric strings, seconds-epoch,
 * Firestore {seconds,nanoseconds}, far-future = no evidence), but
 * two consumers never got those shapes:
 * 1) hlcClock.toHlc legacy fallback — when ONE side of a merge
 *    carries an hlc stamp, ordering switches to HLC compare and
 *    the legacy side's numeric-string/seconds/Firestore updatedAt
 *    read as pt=1/1970, so a NEWER legacy edit lost to an older
 *    hlc-stamped copy (without the hlc it ordered correctly).
 *    A far-future legacy updatedAt (2099) likewise won forever
 *    through compare while parseTimestampMs rejects it.
 * 2) homeworkDeadline — R26 accepted epoch-ms deadlines for the
 *    close rule, but homeworkDeadlineToCairoDateInput still
 *    returned '' for numbers, so editing any field of such an
 *    assignment prefilled a blank deadline and saving cleared
 *    the hard close. Numeric-string / seconds / Firestore-shape
 *    deadlines never closed at all (or closed in 1970).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round28GrainSync20261221.test.ts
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

const { HybridLogicalClock } = await import('../services/sync/hlcClock');
const { parseTimestampMs } = await import('../services/sync/mergeEngine');
const {
  getHomeworkCloseAtMs,
  homeworkDeadlineToCairoDateInput,
  isHomeworkClosedByDate,
} = await import('../shared/homeworkDeadline');

// --- 1) HLC legacy fallback: same shapes as parseTimestampMs ---
const newerMs = Date.now() - 60_000;
const olderHlc = { hlc: { pt: newerMs - 3_600_000, c: 5, nodeId: 'dev-a' } };
for (const [label, updatedAt] of [
  ['numeric-string ms', String(newerMs)],
  ['seconds epoch number', Math.floor(newerMs / 1000)],
  ['seconds epoch string', String(Math.floor(newerMs / 1000))],
  ['firestore shape', { seconds: Math.floor(newerMs / 1000), nanoseconds: 0 }],
  ['firestore _seconds shape', { _seconds: Math.floor(newerMs / 1000), _nanoseconds: 0 }],
] as const) {
  const legacy = { updatedAt } as any;
  eq(
    HybridLogicalClock.compare(legacy, olderHlc as any), 1,
    `hlc compare: newer legacy ${label} beats older hlc stamp`,
  );
  // Parity with the canonical parser (seconds shapes truncate to s).
  const expected = parseTimestampMs(updatedAt);
  eq(HybridLogicalClock.toHlc(legacy).pt, expected, `toHlc pt parity: ${label}`);
}
// Far-future legacy stamp is not ordering evidence (parseTimestampMs
// rejects > now+5min); through compare it must not win forever.
const futureLegacy = { updatedAt: '2099-01-01T00:00:00.000Z' } as any;
eq(HybridLogicalClock.compare(futureLegacy, olderHlc as any), -1,
  'hlc compare: far-future legacy updatedAt does not beat real hlc stamp');
eq(parseTimestampMs(futureLegacy.updatedAt), 0, 'canonical parser rejects far-future');
// Canonical shapes unchanged.
eq(HybridLogicalClock.toHlc({ updatedAt: newerMs } as any).pt, newerMs, 'ms number unchanged');
eq(HybridLogicalClock.toHlc({ updatedAt: new Date(newerMs).toISOString() } as any).pt, newerMs, 'ISO unchanged');
eq(HybridLogicalClock.toHlc({} as any).pt, 1, 'missing stamp still pt=1');
eq(HybridLogicalClock.toHlc({ updatedAt: 'garbage' } as any).pt, 1, 'junk stamp still pt=1');

// --- 2) Homework deadline shapes + edit prefill ---
const deadlineMs = Date.parse('2026-12-20T10:00:00.000Z'); // 12:00 Cairo
eq(getHomeworkCloseAtMs({ deadline: String(deadlineMs) } as any), deadlineMs,
  'numeric-string deadline closes');
eq(getHomeworkCloseAtMs({ deadline: Math.floor(deadlineMs / 1000) } as any),
  Math.floor(deadlineMs / 1000) * 1000, 'seconds-epoch deadline is not 1970');
eq(getHomeworkCloseAtMs({ deadline: { seconds: Math.floor(deadlineMs / 1000), nanoseconds: 0 } } as any),
  Math.floor(deadlineMs / 1000) * 1000, 'firestore-shape deadline closes');
eq(isHomeworkClosedByDate({ deadline: String(deadlineMs) } as any, deadlineMs + 1000), true,
  'numeric-string deadline: closed after it');
eq(isHomeworkClosedByDate({ deadline: String(deadlineMs) } as any, deadlineMs - 1000), false,
  'numeric-string deadline: open before it');
// Edit prefill must show the epoch deadline's Cairo day, not blank
// (blank + save cleared the hard close).
eq(homeworkDeadlineToCairoDateInput(deadlineMs as any), '2026-12-20',
  'epoch-ms deadline prefills Cairo date');
eq(homeworkDeadlineToCairoDateInput(String(deadlineMs) as any), '2026-12-20',
  'numeric-string deadline prefills Cairo date');
eq(homeworkDeadlineToCairoDateInput({ seconds: Math.floor(deadlineMs / 1000), nanoseconds: 0 } as any),
  '2026-12-20', 'firestore-shape deadline prefills Cairo date');
// Canonical inputs unchanged.
eq(homeworkDeadlineToCairoDateInput('2026-12-20'), '2026-12-20', 'date-only unchanged');
eq(homeworkDeadlineToCairoDateInput('garbage'), '', 'junk still blank');
eq(homeworkDeadlineToCairoDateInput(''), '', 'empty still blank');
eq(getHomeworkCloseAtMs({ deadline: '2026-12-20' }), getHomeworkCloseAtMs({ deadline: '2026-12-20' }),
  'date-only close stable');

console.log('review23Round28GrainSync: all passed');
