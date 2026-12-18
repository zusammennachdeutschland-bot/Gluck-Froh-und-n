// CROSS165 X4: neighbours of FIX165-G (portal/homework/mirror) and
// FIX165-I (Grain/AI-import). Run:
// TZ=Africa/Cairo npx tsx src/tests/review20Cross165X4.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k)
};
import {
  capPortalHomeworkRows,
  pickUpcomingPortalNextLessons,
  portalLessonYmd
} from '../api/expressApp';
import { isHomeworkFollowUpDismissed } from '../utils/homeworkFollowUpUtils';
import {
  detectGrainTwoPartRecordingPairs,
  evaluateRecordingMatchAgainstLessons
} from '../services/grainService';
import { buildLectureSummaryPrompt } from '../services/grainSummaryComposer';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };

// Portal: impossible dates rejected, earliest upcoming wins.
ok(portalLessonYmd('2026-99-99') === '', 'month 99 rejected');
ok(portalLessonYmd('31.02.2026') === '', 'Feb 31 rejected');
ok(portalLessonYmd('29.02.2028') === '2028-02-29', 'leap day kept');
ok(portalLessonYmd('29.02.2026') === '', 'non-leap Feb 29 rejected');
const picked = pickUpcomingPortalNextLessons(
  [{ date: '2026-99-99' }, { date: '2026-12-28', time: '09:00' }, { date: '2026-12-21', time: '15:00' }],
  { date: '2026-12-20', time: '10:00' },
  '2026-12-18'
);
ok(picked[0].date === '2026-12-20', 'earlier fallback beats later/out-of-order rows');
const sameDay = pickUpcomingPortalNextLessons(
  [{ date: '2026-12-21', time: '15:00' }, { date: '2026-12-21', time: '09:00' }],
  null,
  '2026-12-18'
);
ok((sameDay[0] as any).time === '09:00', 'same-day earliest time wins');

// Portal homework cap: parsed-date sort, invalid/undated last.
const capped = capPortalHomeworkRows([
  { date: '31.12.2025', id: 'old-dmy' },
  { date: '2026-01-05', id: 'new-iso' },
  { date: '2026-99-99', id: 'bogus' },
  { date: null, id: 'undated' }
] as any[]);
ok((capped[0] as any).id === 'new-iso', 'ISO newest beats lexicographically-larger DMY old row');
ok((capped[capped.length - 1] as any).id === 'undated' || (capped[capped.length - 1] as any).id === 'bogus', 'invalid/undated last');

// Homework dismissal: far-future stamp does not hide forever.
store.set('glueck_hw_followup_dismissed_v1', JSON.stringify({
  hwFuture: Date.now() + 365 * 24 * 3600 * 1000,
  hwNow: Date.now()
}));
ok(!isHomeworkFollowUpDismissed('hwFuture'), 'far-future dismissal ignored');
ok(isHomeworkFollowUpDismissed('hwNow'), 'fresh dismissal honoured');

// Grain: part-2 link only in report.grainMeta reports part2 slot.
const lesson: any = {
  id: 'lx', groupId: 'g1', groupName: 'G1', title: 'x', date: '2026-12-18', time: '09:00',
  durationMinutes: 60, type: 'online', status: 'scheduled', attendance: {},
  report: { grainMeta: { recordingIdPart2: 'r9' } }
};
const recording: any = {
  id: 'r9', title: 'Unterricht', startDatetime: '2026-12-18T07:00:00.000Z',
  durationSeconds: 3600, recordingUrl: 'https://grain.com/share/r9', sourcePlatform: 'zoom'
};
const active = evaluateRecordingMatchAgainstLessons(
  recording, [lesson], [{ id: 'g1', name: 'G1' } as any], [], []
);
ok(active.matchStatus === 'already_linked', 'report-meta part2 already linked');
ok((active.workflowStatuses || []).includes('part2_detected'), 'part2 slot, not part1');

// Grain pairing: existing part1 only in report.grainMeta pairs lone part2.
const pairLesson: any = {
  id: 'lp', groupId: 'g1', groupName: 'G1', title: 'x', date: '2026-12-18', time: '09:00',
  durationMinutes: 60, type: 'online', status: 'scheduled', attendance: {},
  report: { grainMeta: { recordingId: 'p1', startTimestamp: '2026-12-18T09:00:00' } }
};
const p2: any = {
  id: 'p2', suggestedLessonId: 'lp', matchStatus: 'strong_match', detectedPartSlot: 'part2',
  startDatetime: '2026-12-18T09:45:00', recordingUrl: 'https://grain.com/p2',
  candidates: [{ lessonId: 'lp', confidenceScore: 90 }], workflowStatuses: [], matchReasons: []
};
const out = detectGrainTwoPartRecordingPairs({
  recordings: [p2], lessons: [pairLesson],
  groups: [{ id: 'g1', name: 'G1' } as any], students: []
});
ok((out[0] as any).pairedRecordingId === 'p1', 'lone part2 pairs with report-meta part1');

// AI prompt: title/participants/evaluations/section titles capped.
const prompt = buildLectureSummaryPrompt({
  title: 'T'.repeat(5000),
  participants: Array.from({ length: 100 }, (_, i) => `Name${i}` + 'x'.repeat(200)),
  templateSections: [{ title: 'S'.repeat(5000), content: 'body' }],
  studentEvaluations: Array.from({ length: 100 }, (_, i) => ({
    name: `Stu${i}` + 'y'.repeat(200),
    evaluationAr: 'z'.repeat(5000)
  })),
  transcript: 'hello'
} as any);
ok(!prompt.includes('T'.repeat(301)), 'prompt title capped');
ok(!prompt.includes('S'.repeat(201)), 'section title capped');
ok(!prompt.includes('z'.repeat(1001)), 'evaluation capped');
ok(prompt.length < 60000, 'whole prompt bounded');

// Telegram parser parity guard (functional cases in python suite).
const py = readFileSync(join(process.cwd(), 'scripts/telegram-mirror.py'), 'utf8');
ok(py.includes('[–-]'), 'telegram strip accepts hyphen suffix like JS/client');

console.log(`review20Cross165X4: ${checks} checks passed`);
