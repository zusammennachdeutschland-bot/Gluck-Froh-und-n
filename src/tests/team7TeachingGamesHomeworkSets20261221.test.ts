// Team 7/10 (teaching/games/homework/sets) — 2026-12-21. Unwired on
// purpose: run directly with `tsx src/tests/team7TeachingGamesHomeworkSets20261221.test.ts`.
import assert from 'node:assert/strict';
import { COMPLETE_CURRICULUM_SETS } from '../data/curriculum/index';
import {
  buildDynamicQuestionPool,
  buildGrammarExerciseOptions,
  cleanGermanNoun,
  generateMemoryCards,
  isValidMissingLetterMask
} from '../shared/lernstudioQuestionAdapter';
import { normalizeGrammarExercise } from '../shared/grammarEngine';
import { matchesGradeFolder } from '../shared/seriesMeta';
import { validateCertificateForm } from '../utils/certificateUtils';
import {
  buildWorksheetData,
  createMissingLetterWord
} from '../shared/lernstudioWorksheetBuilder';
import {
  generateBalancedBonusDeck,
  restoreGamificationStateFromSnapshot
} from '../shared/homeworkGamification';
import { mergeLernstudioGameResults } from '../shared/lernstudioGameResults';
import { buildSeparatedHomeworkTrackingLists } from '../utils/homeworkFollowUpUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Builtin curriculum: every single-word item now carries a valid
// consonant mask (was 22/3587 valid), phrases carry none, and no
// sentence4 block is an invented piece.
check('curriculum masks valid, no invented sentence pieces', () => {
  let single = 0;
  let valid = 0;
  for (const set of COMPLETE_CURRICULUM_SETS as any[]) {
    for (const item of set.items || []) {
      const main = String(item.german).replace(/^(der|die|das)\s+/i, '');
      if (!/\s/.test(main) && main.length >= 3) {
        single += 1;
        if (item.missingLetterWord && isValidMissingLetterMask(item.german, item.missingLetterWord)) valid += 1;
      } else {
        assert.equal(item.missingLetterWord, undefined, `phrase mask leaked: ${item.german}`);
      }
      for (const piece of item.sentence4Elements || []) {
        assert.notEqual(piece.trim(), '✨');
      }
    }
  }
  assert.ok(single > 3000, `single=${single}`);
  // 122 single words have no internal consonant at all (Nein/Wer/rot)
  // and correctly get no mask instead of a vowel mask.
  assert.ok(valid / single > 0.95, `valid ${valid}/${single}`);
});

// 2. Missing-letter questions actually enter the dynamic pool now.
check('missing-letter question generated for builtin-style set', () => {
  const set: any = {
    id: 's1', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy',
    createdAt: '', updatedAt: 0, setKind: 'vocab',
    items: [
      { id: '1', german: 'der Hund', arabic: 'الكلب', article: 'der', missingLetterWord: 'der H_nd' },
      { id: '2', german: 'die Katze', arabic: 'القطة', article: 'die', missingLetterWord: 'die Ka_ze' },
      { id: '3', german: 'das Buch', arabic: 'الكتاب', article: 'das', missingLetterWord: 'das B_ch' }
    ]
  };
  // Stored vowel masks are invalid by design; the curriculum layer
  // regenerates them. Here the pool must at least accept consonant ones.
  set.items[0].missingLetterWord = 'der Hu_d';
  set.items[1].missingLetterWord = 'die Kat_e';
  set.items[2].missingLetterWord = 'das Bu_h';
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'team7' });
  assert.ok(pool.some((q) => q.type === 'missing_letter'));
});

// 3. Grammar options: accepted variant is never a distractor; case dupes collapse.
check('grammar options exclude accepted variants', () => {
  const opts = buildGrammarExerciseOptions(
    { id: '1', type: 'multiple_choice', question: 'q', correctAnswer: 'der', acceptedAnswers: ['die'] } as any,
    [{ id: '2', type: 'multiple_choice', question: 'q', correctAnswer: 'die' } as any],
    () => 0.5
  );
  assert.ok(!opts || !opts.includes('die'));
  const normalized = normalizeGrammarExercise({ question: 'q', correctAnswer: 'der', options: ['Der', 'der', 'die'] });
  assert.deepEqual(normalized?.options?.map((o) => o.toLowerCase()).sort(), ['der', 'die']);
});

// 4. Grade folders: digit boundary + Arabic-Indic digits.
check('grade folder boundaries', () => {
  assert.equal(matchesGradeFolder({ title: 'Klasse 100' } as any, 'grade_10'), false);
  assert.equal(matchesGradeFolder({ title: 'Klasse 110' } as any, 'klasse_11'), false);
  assert.equal(matchesGradeFolder({ title: 'Klasse 10' } as any, 'grade_10'), true);
  assert.equal(matchesGradeFolder({ title: 'جريد ١٠' } as any, 'grade_10'), true);
  assert.equal(matchesGradeFolder({ title: 'Klasse 11' } as any, 'klasse_11'), true);
});

// 5. Certificate validation: Arabic empty name + deleted student blocked.
check('certificate form guards', () => {
  assert.equal(
    validateCertificateForm({ language: 'ar', student: { status: 'active' }, recipientName: '  ', issueDate: '2026-12-01', today: '2026-12-21' }),
    'recipient_name_required'
  );
  assert.equal(
    validateCertificateForm({ language: 'de', student: { status: 'deleted' } as any, recipientName: 'Ali', issueDate: '2026-12-01', today: '2026-12-21' }),
    'student_archived'
  );
});

// 6. Worksheet matching: duplicate Arabic meaning cannot break the key;
// missing-letter gaps hide internal consonants only.
check('worksheet matching + missing letters', () => {
  const ws = buildWorksheetData({
    id: 's', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy', createdAt: '', updatedAt: 0,
    items: [
      { id: '1', german: 'der Hund', arabic: 'حيوان', article: 'der', emoji: '🐶', missingLetterWord: 'der H_nd' },
      { id: '2', german: 'die Katze', arabic: 'حيوان', article: 'die', emoji: '🐱', missingLetterWord: 'die K_tze' },
      { id: '3', german: 'das Buch', arabic: 'كتاب', article: 'das', emoji: '📖', missingLetterWord: 'das B_ch' },
      { id: '4', german: 'der Tisch', arabic: 'طاولة', article: 'der', emoji: '🪑', missingLetterWord: 'der T_sch' }
    ]
  } as any);
  const choices = ws.matching?.choices || [];
  assert.equal(new Set(choices.map((c) => c.arabic)).size, choices.length);
  for (const q of ws.matching?.questions || []) {
    assert.ok(choices.some((c) => c.letter === q.correctLetter));
  }
  for (const q of ws.missingLetters || []) {
    const main = q.fullWord.replace(/^(der|die|das)\s+/i, '');
    const masked = q.gappedWord.replace(/^(der|die|das)\s+/i, '');
    const at = masked.indexOf('_');
    assert.ok(at > 0 && at < main.length - 1, q.gappedWord);
    assert.match(main[at], /[bcdfghjklmnpqrstvwxyzß]/i);
  }
  for (let i = 0; i < 20; i++) {
    const gapped = createMissingLetterWord('Hund', () => i / 20).gappedWord;
    assert.equal(gapped, 'Hu_d');
  }
});

// 7. Gamification deck survives a NaN rng; snapshot parity sanitized.
check('gamification hardening', () => {
  const deck = generateBalancedBonusDeck(6, () => NaN);
  assert.equal(deck.length, 6);
  assert.ok(deck.every((c) => c && c.type));
  assert.equal(restoreGamificationStateFromSnapshot({ slowMotionTickParity: NaN } as any, 10).slowMotionTickParity, 0);
});

// 8. Memory board + noun cleaning + game-result merge validity.
check('memory / cleanGermanNoun / merge', () => {
  assert.equal(generateMemoryCards([{ id: '1', german: 'Hund', arabic: 'كلب' }] as any, NaN).length, 2);
  assert.equal(cleanGermanNoun('  der Hund '), 'Hund');
  const merged = mergeLernstudioGameResults(
    [{ id: 'a' } as any, { id: 'b', setId: 's', playedAt: 1 } as any],
    [{ id: 'b', setId: 's', playedAt: 2 } as any]
  );
  assert.deepEqual(merged.map((r) => r.id), ['b']);
});

// 9. Archived student's private lesson is not resurrected under a namesake.
check('follow-up archived namesake guard', () => {
  const now = new Date('2026-12-21T10:00:00');
  const lists = buildSeparatedHomeworkTrackingLists({
    lessons: [
      {
        id: 'l1', groupId: 'quick_group', studentId: 'archived-1', studentName: 'Ali',
        date: '2026-12-20', time: '10:00', status: 'completed',
        report: { onlineHomeworkAssignmentId: 'hw1' }
      } as any
    ],
    groups: [],
    students: [
      { id: 'archived-1', name: 'Ali', status: 'archived' } as any,
      { id: 'active-2', name: 'Ali', status: 'active' } as any
    ],
    assignments: [
      { id: 'hw1', title: 'HW', status: 'active', createdAt: '2026-12-20T10:00:00.000Z' } as any
    ],
    submissions: [],
    now
  });
  // The standalone-assignment path may still list hw1, but never as the
  // archived student's lesson scoped to the active namesake.
  for (const item of lists.onlineFollowUps) {
    assert.notEqual(item.studentId, 'active-2');
    assert.notEqual(item.latestCompletedLesson?.id, 'l1');
  }
});

console.log(`team7: ${passed} checks passed`);
