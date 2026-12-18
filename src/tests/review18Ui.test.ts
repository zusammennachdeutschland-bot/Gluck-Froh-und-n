import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkOverlap, isSelectableGroup, filterSelectableGroups } from '../utils/lessonUtils';
import { resolveEffectiveStudentAttendance } from '../components/StartLessonNowModal';
import { resolveQuickLessonPayment } from '../components/AddQuickLessonModal';
import {
  tugOfWarAnswerCountsTowardAccuracy,
  computeTugOfWarAccuracy
} from '../shared/components/games/LernstudioTugOfWarGame';
import {
  resolveGrainPickerStatus,
  shouldShowGrainTitleOptions
} from '../components/GrainTitlePicker';
import {
  teachLetterTiles,
  normalizeTeachSyllables,
  pickTeachMissingSequenceIndices,
  splitGermanIntoSyllables
} from '../shared/components/LernstudioTeachPage';
import {
  sortSearchLessonsNewestFirst,
  sortSearchPaymentsNewestFirst
} from '../components/GlobalSearchModal';
import { topUpMcDistractors } from '../shared/components/LernstudioGameRunner';
import {
  sortingPerfectScore,
  sortingPointsForStreak
} from '../shared/components/games/LernstudioSortingGame';
import { deterministicShuffle, buildTrueFalsePattern } from '../pages/HomeworkPlayerPage';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
const ok = (label: string) => { passed++; console.log(`✓ ${label}`); };

// Merge conflicts: both batches survive.
{
  const sched = read('src/components/ScheduleView.tsx');
  assert.ok(!sched.includes('<<<<<<<') && !sched.includes('>>>>>>>'), 'ScheduleView markers gone');
  assert.ok(sched.includes('parseTimeForSort, parseTime, formatTime, icsDateTimeRange'), 'union import');
  const hw = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(!hw.includes('<<<<<<<') && !hw.includes('>>>>>>>'), 'HomeworkPlayer markers gone');
  assert.deepEqual([...deterministicShuffle([1, 2, 3, 4], 7)].sort(), [1, 2, 3, 4]);
  const pattern = buildTrueFalsePattern(10, 'assign:stage:items');
  assert.equal(pattern.length, 10);
  assert.ok(pattern.filter(Boolean).length >= 4 && pattern.filter(Boolean).length <= 6, 'balanced');
  ok('merge conflicts resolved keeping both batches');
}

// 12: pre-selected group recorded completed saves shown attendance.
{
  assert.deepEqual(
    resolveEffectiveStudentAttendance([{ id: 'a' }, { id: 'b' }], {}),
    { a: 'present', b: 'present' },
    'unmarked shown-present students save present (not empty map)'
  );
  assert.deepEqual(
    resolveEffectiveStudentAttendance([{ id: 'a' }, { id: 'b' }], { b: 'absent', stale: 'present' }),
    { a: 'present', b: 'absent' },
    'explicit absent wins, stale ids dropped'
  );
  const src = read('src/components/StartLessonNowModal.tsx');
  assert.ok(src.includes('studentAttendance: effectiveStudentAttendance'), 'both save paths use effective map');
  assert.ok(src.includes('Object.entries(effectiveStudentAttendance)'), 'offline paid entries from effective map');
  ok('12 preselected-group completed lesson attendance/payment');
}

// 13: quick-lesson conflict sees projections, ignores deleted.
{
  const base = { id: 'x', date: '2026-12-20', time: '17:00', durationMinutes: 60, status: 'scheduled' };
  assert.equal(checkOverlap({ ...base, id: 'dummy' }, { ...base, deleted: true }), false, 'deleted never conflicts');
  assert.equal(checkOverlap({ ...base, id: 'dummy', deleted: true }, base), false);
  assert.equal(checkOverlap({ ...base, id: 'dummy' }, base), true, 'live overlap still conflicts');
  const quick = read('src/components/AddQuickLessonModal.tsx');
  assert.ok(quick.includes('getLessonsForDate(date, getFullLessonsSnapshot(), groups, groupWeeklySessions'), 'quick uses projected source');
  const add = read('src/components/AddLessonModal.tsx');
  assert.ok(add.includes('getLessonsForDate'), 'add-lesson already projected (15/16/17)');
  ok('13 quick-lesson conflict projected + deleted');
}

// 14: archived/deleted groups not selectable anywhere.
{
  assert.equal(isSelectableGroup({ status: 'active' }), true);
  assert.equal(isSelectableGroup({}), true);
  assert.equal(isSelectableGroup({ status: 'archived' }), false);
  assert.equal(isSelectableGroup({ deleted: true }), false);
  assert.equal(isSelectableGroup(null), false);
  assert.deepEqual(
    filterSelectableGroups([{ id: '1' }, { id: '2', status: 'archived' }, { id: '3', deleted: true }]).map((g: any) => g.id),
    ['1']
  );
  for (const [file, needle] of [
    ['src/components/AddLessonModal.tsx', 'selectableGroups.map'],
    ['src/components/StartLessonNowModal.tsx', 'filterSelectableGroups(groups)'],
    ['src/shared/components/LernstudioHomeworkModal.tsx', 'selectableGroups.map'],
    ['src/shared/components/LernstudioSetEditorModal.tsx', 'selectableGroups.map']
  ] as const) {
    assert.ok(read(file).includes(needle), `${file} filters selectable groups`);
  }
  ok('14 archived/deleted groups unselectable');
}

// 15: tug-of-war vs bot counts only the student.
{
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('vs_bot', 1), true);
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('vs_bot', 2), false, 'bot excluded');
  assert.equal(tugOfWarAnswerCountsTowardAccuracy('teams', 2), true, 'both student teams count');
  // Student 7/10 = 70% passes regardless of bot; 3/10 fails.
  assert.equal(computeTugOfWarAccuracy(7, 10), 70);
  assert.ok(computeTugOfWarAccuracy(7, 10) >= 60);
  assert.ok(computeTugOfWarAccuracy(3, 10) < 60);
  assert.equal(computeTugOfWarAccuracy(0, 0), 0);
  const src = read('src/shared/components/games/LernstudioTugOfWarGame.tsx');
  assert.ok(src.includes('if (countsTowardAccuracy) totalRef.current += 1'));
  assert.ok(src.includes('if (countsTowardAccuracy) correctRef.current += 1'));
  ok('15 tug-of-war bot answers excluded from accuracy');
}

// 16: homework builder settings survive group/set sync while open.
{
  const src = read('src/shared/components/LernstudioHomeworkModal.tsx');
  assert.ok(src.includes('homeworkModalWasOpenRef'), 'open-transition guard');
  assert.ok(src.includes('if (homeworkModalWasOpenRef.current) return;'), 'no re-init while open');
  assert.ok(src.includes('reviewWordsEffectKeyRef'), 'review/recording picks survive sync');
  ok('16 homework builder not wiped by sync while open');
}

// 38: Grain ready options survive retry loading + transient error.
{
  assert.equal(resolveGrainPickerStatus(true, 'loading'), 'ready');
  assert.equal(resolveGrainPickerStatus(true, 'error'), 'ready');
  assert.equal(resolveGrainPickerStatus(true, 'waiting'), 'ready');
  assert.equal(resolveGrainPickerStatus(true, 'summary-not-ready'), 'ready');
  assert.equal(resolveGrainPickerStatus(false, 'loading'), 'loading');
  assert.equal(resolveGrainPickerStatus(false, 'error'), 'error');
  assert.equal(shouldShowGrainTitleOptions('ready', true), true);
  assert.equal(shouldShowGrainTitleOptions('error', true), true);
  assert.equal(shouldShowGrainTitleOptions('error', false), false);
  const src = read('src/components/GrainTitlePicker.tsx');
  assert.ok(src.includes('hasReadyDraftRef.current = true'));
  // FIX165-I: zero-option draft also must not overwrite a ready draft.
  assert.ok(src.includes('(res.draft.composedSummary && resHasOptions) || !hasReadyDraftRef.current'), 'ready draft not overwritten');
  ok('38 Grain options stay visible through retry/error');
}

// 39: quick-lesson partial has a real paid amount.
{
  assert.deepEqual(resolveQuickLessonPayment('partial', 250, 0), { amountPaid: 0, valid: false });
  assert.deepEqual(resolveQuickLessonPayment('partial', 250, 250), { amountPaid: 250, valid: false }, 'paid->partial full amount invalid until edited');
  assert.deepEqual(resolveQuickLessonPayment('partial', 250, 100), { amountPaid: 100, valid: true });
  assert.deepEqual(resolveQuickLessonPayment('paid', 250, 0), { amountPaid: 250, valid: true });
  assert.deepEqual(resolveQuickLessonPayment('pending', 250, 100), { amountPaid: 0, valid: true });
  const src = read('src/components/AddQuickLessonModal.tsx');
  assert.ok(src.includes("paymentStatus === 'partial' && ("), 'partial amount field rendered');
  assert.ok(src.includes('amountPaid: resolvedPayment.amountPaid'));
  ok('39 quick-lesson partial paid-amount field');
}

// 40: no empty space tile / missing space in teach stages.
{
  assert.deepEqual(teachLetterTiles('guten Morgen'), 'gutenMorgen'.split(''));
  assert.ok(!teachLetterTiles('guten Morgen').includes(' '));
  assert.deepEqual(normalizeTeachSyllables(['gu', 'ten', ' ', 'Mor', 'gen']), ['gu', 'ten', 'Mor', 'gen']);
  assert.deepEqual(normalizeTeachSyllables(['guten Morgen']), ['guten', 'Morgen']);
  for (let i = 0; i < 50; i++) {
    const idx = pickTeachMissingSequenceIndices('guten Morgen', 3, () => i / 50);
    assert.equal(idx.length, 3);
    for (const k of idx) assert.notEqual('guten Morgen'[k], ' ', 'missing never the space');
    assert.ok(idx[2] - idx[0] === 2, 'consecutive');
  }
  const syl = splitGermanIntoSyllables('guten Morgen');
  assert.ok(syl.length >= 2 && syl.every((s) => s.trim() === s && s.length > 0), `no blank syllable: ${syl}`);
  ok('40 teach phrase space tiles removed');
}

// 41: global search newest five.
{
  const lessons = Array.from({ length: 10 }, (_, i) => ({
    id: String(i), date: `2026-12-${String(i + 1).padStart(2, '0')}`, time: '17:00'
  }));
  assert.deepEqual(sortSearchLessonsNewestFirst(lessons).slice(0, 5).map((l) => l.id), ['9', '8', '7', '6', '5']);
  const payments = Array.from({ length: 10 }, (_, i) => ({
    id: String(i), dueDate: `2026-11-${String(i + 1).padStart(2, '0')}`
  }));
  assert.deepEqual(sortSearchPaymentsNewestFirst(payments).slice(0, 5).map((p) => p.id), ['9', '8', '7', '6', '5']);
  assert.equal(lessons[0].id, '0', 'input not mutated');
  ok('41 global search newest first');
}

// 42: single-option MC topped up with real distractors.
{
  const pool = [
    { german: 'der Hund', arabic: 'الكلب' },
    { german: 'die Katze', arabic: 'القطة' },
    { german: 'das Buch', arabic: 'الكتاب' },
    { german: 'gehen', arabic: 'يذهب' }
  ];
  const topped = topUpMcDistractors('der Hund', [], 'الكلب', pool);
  assert.equal(topped.length, 3, 'three real alternatives');
  assert.ok(!topped.includes('der Hund'), 'target excluded');
  const synonymGuard = topUpMcDistractors('Hund', [], 'الكلب', pool);
  assert.ok(!synonymGuard.includes('der Hund'), 'article-less target still excluded');
  assert.deepEqual(topUpMcDistractors('der Hund', ['die Katze', 'das Buch', 'gehen'], 'الكلب', pool),
    ['die Katze', 'das Buch', 'gehen'], 'full pool unchanged');
  const src = read('src/shared/components/LernstudioGameRunner.tsx');
  assert.ok(src.includes('topUpMcDistractors('), 'runner tops up mcOptions');
  ok('42 game runner MC never single-option');
}

// 43: sorting declared max is reachable; perfection = 100%.
{
  assert.equal(sortingPointsForStreak(1), 50);
  assert.equal(sortingPointsForStreak(3), 100);
  assert.equal(sortingPointsForStreak(5), 150);
  assert.equal(sortingPerfectScore(10), 1200, 'perfect 10 = 1200, declared max matches');
  assert.equal(Math.round((1200 / sortingPerfectScore(10)) * 100), 100);
  assert.equal(sortingPerfectScore(0), 1);
  const src = read('src/shared/components/games/LernstudioSortingGame.tsx');
  assert.ok(src.includes('maxScore: sortingPerfectScore(itemsPool.length)'));
  ok('43 sorting max score reachable');
}

console.log(`\nreview18Ui: ${passed} groups passed`);
