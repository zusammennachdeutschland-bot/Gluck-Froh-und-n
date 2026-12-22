// Review23 ROUND6 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round6TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  getHomeworkCloseAtMs,
  homeworkDeadlineToCairoDateInput,
  isHomeworkClosedByDate
} from '../shared/homeworkDeadline';
import {
  collectWrongWordsFromSubmissions,
  pruneLearnedReviewWords
} from '../utils/homeworkIdeas';
import {
  isFridayKey,
  shiftDateKey,
  validateBoardResponse
} from '../services/worship/raceTracker';
import { addDaysToDateStr } from '../services/worship/prayerTimes';
import {
  isWorshipNotificationId,
  worshipNotificationId
} from '../services/worship/worshipNotifications';
import { computeDefaultQuizDurationSeconds } from '../shared/homeworkGamification';
import { getSchoolSettings, pdfImageSliceOffsets } from '../utils/schoolUtils';
import { pickLatestStudentCertificate } from '../utils/certificateUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Impossible ISO deadline rolled to Mar 3; loose strings parsed in
//    server timezone; NaN/Infinity reopen held homework open forever.
check('homework deadline strict ISO + reopen junk', () => {
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026-02-31T10:00:00Z' }), null);
  assert.equal(getHomeworkCloseAtMs({ deadline: '2026-01-01T25:00:00Z' }), null);
  // R45 supersedes: month-name dates parse as Cairo end-of-day, never server-local.
  assert.equal(getHomeworkCloseAtMs({ deadline: 'March 3 2026' }), getHomeworkCloseAtMs({ deadline: '2026-03-03' }));
  assert.equal(homeworkDeadlineToCairoDateInput('2026-02-31T10:00:00Z'), '');
  const iso = getHomeworkCloseAtMs({ deadline: '2026-12-21T10:00:00Z' });
  assert.equal(iso, Date.parse('2026-12-21T10:00:00Z'));
  assert.ok(getHomeworkCloseAtMs({ deadline: '2026-12-21' }) !== null);
  const now = Date.now();
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2020-01-01', manualReopenedAt: NaN }, now), true);
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2020-01-01', manualReopenedAt: Infinity }, now), true);
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2020-01-01', manualReopenedAt: now }, now), false);
});

// 2. Out-of-range submission timestamp threw in toISOString; null
//    submission crashed prune.
check('review list junk timestamps + null rows', () => {
  const words = collectWrongWordsFromSubmissions([{
    studentId: 's', updatedAt: 1e16,
    responses: [{ germanWord: 'Hund', isCorrect: false }]
  } as any]);
  assert.equal(words.length, 1);
  assert.ok(Date.parse(words[0].lastWrongAt || '') <= Date.now());
  const stored = [{ key: 'hund', germanWord: 'Hund', incorrectCount: 1, studentIds: ['s'] }];
  assert.deepEqual(pruneLearnedReviewWords(stored as any, [null] as any), stored);
});

// 3. Future board days evicted real days from the 16 kept; junk-first
//    scan cap hid real days; impossible key scored as Friday; huge
//    date shifts threw.
check('race board future days + date helpers bounded', () => {
  const days: Record<string, number> = {};
  for (let i = 0; i < 200; i++) days[`junk-${i}`] = 9;
  for (let i = 0; i < 16; i++) days[`2099-01-${String(i + 1).padStart(2, '0')}`] = 9;
  days['2026-12-20'] = 7;
  const board = validateBoardResponse({
    me: 'me',
    players: [{ pid: 'me', name: 'بودا', today: 0, week: 0, total: 0, days }]
  });
  assert.equal(board.players[0].days?.['2026-12-20'], 7);
  assert.ok(!Object.keys(board.players[0].days || {}).some((k) => k.startsWith('2099')));
  assert.equal(isFridayKey('2026-02-31'), false);
  assert.match(shiftDateKey('2026-01-01', 1e12), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(addDaysToDateStr('2026-01-01', -1e12), /^\d{4}-\d{2}-\d{2}$/);
});

// 4. Pre-1970 notification ids escaped the worship band (negative %).
check('worship notification id always in band', () => {
  for (const kind of ['adhan', 'beforePrayer', 'sahoor', 'azkar'] as const) {
    for (const date of ['1900-01-01', '1969-12-31', '2026-12-21', '2099-12-31']) {
      assert.ok(isWorshipNotificationId(worshipNotificationId(kind, date, 0)),
        `${kind} ${date}`);
    }
  }
});

// 5. Infinity question count / huge time limit = never-ending timer.
check('quiz duration bounded', () => {
  assert.equal(computeDefaultQuizDurationSeconds(Infinity), 120);
  assert.equal(computeDefaultQuizDurationSeconds(10, 1e9), 86400);
  assert.equal(computeDefaultQuizDurationSeconds(10), 300);
  assert.equal(computeDefaultQuizDurationSeconds(10, 5), 300);
});

// 6. Non-array schedule rows crashed every school screen; Infinity
//    PDF height threw in Array.from.
check('school settings junk shapes + pdf offsets bounded', () => {
  const settings = getSchoolSettings({
    schoolSettings: { schedule: { '0': 'junk' }, customTimedSessions: 'junk' }
  } as any);
  assert.deepEqual(settings.schedule['0'], []);
  assert.deepEqual(settings.customTimedSessions, []);
  assert.deepEqual(pdfImageSliceOffsets(Infinity, 100), [0]);
  assert.equal(pdfImageSliceOffsets(1e9, 100).length, 200);
  assert.deepEqual(pdfImageSliceOffsets(250, 100), [0, -100, -200]);
});

// 7. Junk far-future certificate pinned as latest shared with parent.
check('latest certificate ignores junk timestamps', () => {
  const real = { studentId: 's', createdAt: Date.now() - 1000, id: 'real' };
  const junk = { studentId: 's', createdAt: 1e16, id: 'junk' };
  const nan = { studentId: 's', createdAt: NaN, id: 'nan' };
  assert.equal((pickLatestStudentCertificate([junk, real, nan] as any, 's') as any)?.id, 'real');
});

console.log(`\n${passed} checks passed`);
