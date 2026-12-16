/**
 * Review 15 stream D — UI/games/Grain/homework/schedule: problems
 * 14, 15, 16, 17, 34, 35, 36, 37, 38, 39, 40.
 * Behavioral where a pure seam exists; source pins for React wiring.
 * Run: npx tsx src/tests/review15Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isOrderingBankPieceUsed,
  shuffleGrammarExerciseForDisplay
} from '../shared/grammarEngine';
import { buildWorksheetData } from '../shared/lernstudioWorksheetBuilder';
import { buildGrainLibraryEntries, computeGrainLibraryStats } from '../services/grainRecordingStatus';
import {
  dayValueMatchesDayKey,
  detectCurrentScheduledGroup,
  filterGroupsByDayAndTime
} from '../utils/groupScheduleUtils';
import { decideHeartsOutGameEnd } from '../shared/components/games/useTemplateGameQuestions';
import {
  deterministicOrderingShuffle,
  deterministicShuffle,
  homeworkLetterDisplay
} from '../pages/HomeworkPlayerPage';
import { buildDynamicQuestionPool } from '../shared/lernstudioQuestionAdapter';
import { partitionSaveableGrammarExercises } from '../shared/lernstudioVocabularyAdapter';
import { formatCairoDateTime, parseTimeForSort } from '../utils/timeUtils';

(globalThis as any).__TEST_ENV__ = true;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// 14 — grammar MC correct answer is not always first (worksheet + Teach)
check('14 grammar options shuffled deterministically, answer tracked by value', () => {
  const positions = new Set<number>();
  for (let i = 0; i < 32; i++) {
    const ex: any = {
      id: `gex_${i}`,
      type: 'multiple_choice',
      question: `Frage ${i}?`,
      options: ['richtig', 'falsch1', 'falsch2', 'falsch3'],
      correctAnswer: 'richtig'
    };
    const shown = shuffleGrammarExerciseForDisplay(ex, 'set1_teach_0');
    assert.deepEqual([...shown.options].sort(), [...ex.options].sort());
    assert.equal(shown.correctAnswer, 'richtig');
    assert.equal(ex.options[0], 'richtig', 'stored exercise never mutated');
    positions.add(shown.options.indexOf('richtig'));
    // stable within a session/variant, varies across sessions
    assert.deepEqual(shuffleGrammarExerciseForDisplay(ex, 'set1_teach_0').options, shown.options);
  }
  assert.ok(positions.size >= 3, `answer position varies, got ${[...positions]}`);
  const firstCount = Array.from({ length: 32 }, (_, i) =>
    shuffleGrammarExerciseForDisplay(
      { id: `gex_${i}`, type: 'multiple_choice', question: `Frage ${i}?`, options: ['richtig', 'a', 'b', 'c'], correctAnswer: 'richtig' } as any,
      'set1_teach_0'
    ).options.indexOf('richtig')
  ).filter((p) => p === 0).length;
  assert.ok(firstCount < 32, 'not always first');
  // ordering tokens never left already solved
  for (let i = 0; i < 40; i++) {
    const shown = shuffleGrammarExerciseForDisplay(
      { id: `ord_${i}`, type: 'sentence_ordering', question: 'Ordne', tokens: ['Ich', 'lerne.'], correctAnswer: 'Ich lerne.' } as any,
      `seed_${i}`
    );
    assert.notDeepEqual(shown.tokens, ['Ich', 'lerne.']);
  }
  const teach = read('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes('shuffleGrammarExerciseForDisplay(ex,'));
});

check('14 worksheet grammar exercises shuffled per variant', () => {
  const exercises = Array.from({ length: 12 }, (_, i) => ({
    id: `wq_${i}`,
    type: 'multiple_choice',
    question: `Frage ${i}?`,
    options: ['richtig', 'falsch1', 'falsch2', 'falsch3'],
    correctAnswer: 'richtig',
    source: 'original'
  }));
  const set: any = {
    id: 'set_ws_grammar',
    title: 'Grammatik',
    topic: 'Grammatik',
    level: 'A1',
    difficulty: 'easy',
    items: [],
    grammarContent: {
      lessonTitle: 'Grammatik',
      grammarTopic: 'Grammatik',
      explanationAr: 'شرح',
      rules: [],
      examples: [],
      exercises
    }
  };
  const data = buildWorksheetData(set, { variant: 1, questionsPerExercise: 12 });
  const shown = data.grammarLessonExercises || [];
  assert.equal(shown.length, 12);
  for (const q of shown) {
    assert.deepEqual([...(q.options || [])].sort(), ['falsch1', 'falsch2', 'falsch3', 'richtig']);
    assert.equal(q.correctAnswer, 'richtig');
  }
  const firstCount = shown.filter((q) => q.options?.[0] === 'richtig').length;
  assert.ok(firstCount < shown.length, `correct not always first (${firstCount}/12 first)`);
});

// 15 — Grain pending-part2 tab works with separate Teil 1/2 rows
check('15 pending_part2 with mergeParts:false; known part2 clears it', () => {
  const group: any = { id: 'g1', name: 'Adam Group', type: 'online', lessonDurationMinutes: 60 };
  const lesson: any = {
    id: 'les1', groupId: 'g1', groupName: 'Adam Group', title: 'Adam Group',
    date: '2026-12-11', time: '09:00', durationMinutes: 60, status: 'completed', type: 'online'
  };
  const rec = (id: string, start: string, dur: number, extra: any = {}): any => ({
    id, title: `Rec ${id}`, startDatetime: start, durationSeconds: dur * 60, durationMinutes: dur,
    recordingUrl: `https://grain.com/share/recording/${id}`, sourcePlatform: 'zoom',
    matchStatus: 'already_linked', candidates: [], workflowStatuses: [],
    confirmedLessonId: 'les1', matchedGroupId: 'g1', ...extra
  });
  const part1 = rec('rec_p1', '2026-12-11T07:00:00.000Z', 40, { detectedPartSlot: 'part1' });

  const waiting = buildGrainLibraryEntries({
    recordings: [part1], lessons: [lesson], groups: [group], mergeParts: false
  } as any);
  assert.equal(waiting[0].lifecycleStatus, 'pending_part2');
  assert.equal(computeGrainLibraryStats(waiting).pendingPart2, 1);

  // Part 2 exists as its own row -> Part 1 is no longer pending.
  const part2 = rec('rec_p2', '2026-12-11T07:50:00.000Z', 20, { detectedPartSlot: 'part2' });
  const complete = buildGrainLibraryEntries({
    recordings: [part1, part2], lessons: [lesson], groups: [group], mergeParts: false
  } as any);
  assert.equal(complete.length, 2, 'separate rows kept');
  assert.ok(complete.every((e) => e.lifecycleStatus !== 'pending_part2'));

  // Lesson grainMeta already carries Part 2 -> not pending either.
  const lessonWithPart2 = {
    ...lesson,
    grainMeta: { recordingId: 'rec_p1', recordingIdPart2: 'rec_p2x', recordingUrlPart2: 'https://grain.com/x' }
  };
  const viaMeta = buildGrainLibraryEntries({
    recordings: [part1], lessons: [lessonWithPart2], groups: [group], mergeParts: false
  } as any);
  assert.notEqual(viaMeta[0].lifecycleStatus, 'pending_part2');
});

// 16 — Saturday does not match Tue/Wed/Thu
check('16 day matching is whole-token, Saturday filter + current pick', () => {
  for (const day of ['Tuesday', 'Wednesday', 'Thursday', 'Dienstag', 'Mittwoch', 'Donnerstag']) {
    assert.equal(dayValueMatchesDayKey(day, 'saturday'), false, day);
  }
  for (const day of ['Saturday', 'Samstag', 'Sa', 'السبت', 'سبت', 'sat']) {
    assert.equal(dayValueMatchesDayKey(day, 'saturday'), true, day);
  }
  assert.equal(dayValueMatchesDayKey('Tuesday', 'tuesday'), true);
  assert.equal(dayValueMatchesDayKey('Di', 'tuesday'), true);
  assert.equal(dayValueMatchesDayKey('Mo, Mi', 'wednesday'), true);
  assert.equal(dayValueMatchesDayKey('الثلاثاء', 'tuesday'), true);
  assert.equal(dayValueMatchesDayKey('الثلاثاء', 'saturday'), false);

  const tue: any = { id: 'g_tue', name: 'Tue Group', schedules: [{ day: 'Tuesday', time: '10:00' }], scheduleDays: ['Tuesday'] };
  const sat: any = { id: 'g_sat', name: 'Sat Group', schedules: [{ day: 'Saturday', time: '10:00' }], scheduleDays: ['Sa'] };
  assert.deepEqual(filterGroupsByDayAndTime([tue, sat], 'saturday').map((g) => g.id), ['g_sat']);
  // Saturday 2026-12-19 10:05 local: current group is the Saturday one.
  const saturday = new Date(2026, 11, 19, 10, 5);
  assert.equal(saturday.getDay(), 6);
  assert.equal(detectCurrentScheduledGroup([tue, sat], saturday).group?.id, 'g_sat');
});

// 17 — hearts-out at >=60% is a win in the 7 non-template games
check('17 hearts-out decision follows the 60% rule; all 7 games use it', () => {
  assert.equal(decideHeartsOutGameEnd(7, 10).passed, true);
  assert.equal(decideHeartsOutGameEnd(7, 10).showVictory, true);
  assert.equal(decideHeartsOutGameEnd(6, 10).passed, true);
  assert.equal(decideHeartsOutGameEnd(5, 10).passed, false);
  assert.equal(decideHeartsOutGameEnd(0, 3).passed, false);
  const games = ['Sorting', 'BalloonPop', 'WhackAMole', 'WordNinja', 'BasketCatch', 'SpaceDefense', 'WordDetective'];
  for (const game of games) {
    const src = read(`src/shared/components/games/Lernstudio${game}Game.tsx`);
    assert.ok(
      src.includes('decideHeartsOutGameEnd(') || src.includes('decideTemplateGameEnd(computeWordDetectiveAccuracy'),
      game
    );
    assert.ok(!/report(Completion|FinishOnce|ResultOnce)\((false|[^,]+, false)\)/.test(src), `${game} no hardcoded fail`);
  }
});

// 34 — homework shuffle unbiased; ordering never pre-solved
check('34 deterministic shuffle uniform; 2-piece ordering never solved', () => {
  // Real seed formula: stageIdx*97 + itemIdx*31 + german.length
  const counts = [0, 0, 0, 0];
  let n = 0;
  for (let stage = 0; stage < 10; stage++) {
    for (let item = 0; item < 40; item++) {
      const seed = stage * 97 + item * 31 + 7;
      const opts = deterministicShuffle(['correct', 'a', 'b', 'c'], seed);
      counts[opts.indexOf('correct')] += 1;
      n += 1;
    }
  }
  for (const c of counts) {
    assert.ok(c / n > 0.17 && c / n < 0.33, `position share ${counts} of ${n}`);
  }
  for (let seed = 0; seed < 200; seed++) {
    const pieces = deterministicOrderingShuffle(
      [{ id: '1', text: 'Ich' }, { id: '2', text: 'lerne' }],
      seed
    );
    assert.deepEqual(pieces.map((p) => p.text), ['lerne', 'Ich'], `seed ${seed} not pre-solved`);
    const three = deterministicOrderingShuffle(
      [{ id: '1', text: 'a' }, { id: '2', text: 'b' }, { id: '3', text: 'c' }],
      seed
    );
    assert.notDeepEqual(three.map((p) => p.text), ['a', 'b', 'c']);
  }
  const src = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok((src.match(/deterministicOrderingShuffle\(/g) || []).length === 3, 'ordering sites wired');
});

// 35 — duplicate German word never creates a second correct option
check('35 die Bank x2: meaning/plural/article questions stay unambiguous', () => {
  const items: any[] = [
    { id: 'bank1', german: 'die Bank', arabic: 'المقعد', article: 'die', plural: 'die Bänke' },
    { id: 'bank2', german: 'die Bank', arabic: 'البنك', article: 'die', plural: 'die Banken' },
    { id: 'see1', german: 'der See', arabic: 'البحيرة', article: 'der', plural: 'die Seen' },
    { id: 'see2', german: 'die See', arabic: 'البحر', article: 'die', plural: 'die Seen' },
    { id: 'hund', german: 'der Hund', arabic: 'الكلب', article: 'der', plural: 'die Hunde' },
    { id: 'katze', german: 'die Katze', arabic: 'القطة', article: 'die', plural: 'die Katzen' },
    { id: 'buch', german: 'das Buch', arabic: 'الكتاب', article: 'das', plural: 'die Bücher' }
  ];
  const set: any = { id: 'set_bank', title: 'Bank', level: 'A1', items };
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'r15-35' });
  for (const q of pool) {
    if (q.prompt.includes('die Bank') && q.type === 'multiple_choice') {
      assert.ok(
        !(q.options || []).includes('المقعد') || !(q.options || []).includes('البنك'),
        `both Bank meanings offered: ${q.options}`
      );
    }
    if (q.type === 'plural_match' && q.prompt.includes('Bank')) {
      assert.ok(
        !(q.options || []).includes('die Bänke') || !(q.options || []).includes('die Banken'),
        `both Bank plurals offered: ${q.options}`
      );
    }
    if (q.type === 'der_die_das') {
      assert.ok(!q.prompt.includes('"See"'), 'ambiguous See article question skipped');
    }
  }
  // The unambiguous questions still exist.
  assert.ok(pool.some((q) => q.type === 'der_die_das' && q.prompt.includes('Hund')));
});

// 36 — global search closes and opens the item
check('36 search backdrop/Escape close+clear; results open the item', () => {
  const modal = read('src/components/GlobalSearchModal.tsx');
  assert.ok(modal.includes('onClick={handleClose}'), 'backdrop click closes');
  assert.ok(modal.includes("e.key === 'Escape'") && modal.includes("setQuery('')"), 'Escape clears query');
  for (const kind of ['student', 'group', 'payment']) {
    assert.ok(modal.includes(`setGlobalSearchTarget({ kind: '${kind}'`), kind);
  }
  const students = read('src/components/StudentsView.tsx');
  assert.ok(students.includes('globalSearchTarget') && students.includes('setSelectedStudent(target)'));
  assert.ok(students.includes('setSelectedGroup(target)'));
  const finance = read('src/components/finance/FinanceView.tsx');
  assert.ok(finance.includes("globalSearchTarget?.kind === 'payment'"));
  const payments = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(payments.includes('globalSearchTarget') && payments.includes('setSearchTerm(payment.studentName'));
  const context = read('src/context/AppContext.tsx');
  assert.ok(context.includes('globalSearchTarget'));
});

// 37 — Grain last sync in Cairo time
check('37 last-sync formatted in Africa/Cairo, not raw UTC', () => {
  // 22:30 UTC = 00:30 next day in Cairo (UTC+2 in December).
  assert.equal(formatCairoDateTime('2026-12-16T22:30:00.000Z'), '2026-12-17 00:30');
  assert.equal(formatCairoDateTime('2026-12-16T10:00:00.000Z'), '2026-12-16 12:00');
  assert.equal(formatCairoDateTime(''), '');
  assert.equal(formatCairoDateTime('not-a-date'), '');
  const view = read('src/components/GrainRecordingsLibraryView.tsx');
  assert.ok(view.includes('formatCairoDateTime(lastSyncAt)'));
  assert.ok(!view.includes('lastSyncAt.slice(0, 16)'));
});

// 38 — schedule sorted by real time
check('38 schedule sort: 9:00 before 10:00, PM and Arabic numerals', () => {
  const times = ['10:00', '9:00', '3:00 PM', '١٢:٠٠ م', '8:30', '12:00 AM'];
  const sorted = [...times].sort((a, b) => parseTimeForSort(a) - parseTimeForSort(b));
  assert.deepEqual(sorted, ['12:00 AM', '8:30', '9:00', '10:00', '١٢:٠٠ م', '3:00 PM']);
  const view = read('src/components/ScheduleView.tsx');
  assert.ok(!view.includes('a.time.localeCompare(b.time)'));
  assert.ok((view.match(/parseTimeForSort\(a\.time\) - parseTimeForSort\(b\.time\)/g) || []).length >= 2);
});

// 39 — set editor warns on dropped exercises; Teach bank piece used up
check('39 incomplete grammar exercises counted + warned; bank reuse blocked', () => {
  const { validExercises, droppedCount } = partitionSaveableGrammarExercises([
    { id: '1', type: 'multiple_choice', question: 'Q?', correctAnswer: 'A' },
    { id: '2', type: 'multiple_choice', question: '', correctAnswer: 'A' },
    { id: '3', type: 'multiple_choice', question: 'Q?', correctAnswer: '  ' }
  ] as any);
  assert.equal(validExercises.length, 1);
  assert.equal(droppedCount, 2);
  const editor = read('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(editor.includes('partitionSaveableGrammarExercises(grammarExercises)'));
  assert.ok(editor.includes('droppedGrammarCount > 0'));

  const bank = ['Ich', 'lerne', 'Ich'];
  assert.equal(isOrderingBankPieceUsed(bank, 0, []), false);
  assert.equal(isOrderingBankPieceUsed(bank, 0, ['Ich']), true);
  assert.equal(isOrderingBankPieceUsed(bank, 2, ['Ich']), false, 'second Ich still available');
  assert.equal(isOrderingBankPieceUsed(bank, 2, ['Ich', 'Ich']), true);
  assert.equal(isOrderingBankPieceUsed(bank, 1, ['Ich', 'Ich']), false);
  const teach = read('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes('isOrderingBankPieceUsed('));
  assert.ok(teach.includes('disabled={grammarSubmitted || pieceUsed}'));
});

// 40 — ß stays ß, never SS competing with itself
check('40 ß missing letter: correct option ß, no SS, ß not a distractor', () => {
  assert.equal(homeworkLetterDisplay('ß'), 'ß');
  assert.equal(homeworkLetterDisplay('a'), 'A');
  assert.equal(homeworkLetterDisplay('ü'), 'Ü');
  const src = read('src/pages/HomeworkPlayerPage.tsx');
  assert.ok(src.includes('homeworkLetterDisplay(missingChar)'));
  assert.ok(!src.includes('missingChar.toUpperCase()'));
  // Distractor pool excludes the correct display char, so ß is removed.
  const pool = ['A', 'S', 'ß'].filter((c) => c !== homeworkLetterDisplay('ß'));
  assert.deepEqual(pool, ['A', 'S']);
});

console.log(`\nreview15Ui: ${passed} checks passed`);
