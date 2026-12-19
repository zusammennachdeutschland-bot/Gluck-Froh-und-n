/**
 * Review21 team 6 — Lernstudio / homework / games.
 * Real bugs fixed:
 * 1. B1 verbs selectable under "all levels" in verb library + homework
 *    modal (A2 cap), incl. B1-only verb groups and mixed-group homework.
 * 2. clampLernstudioLevel demoted sub-levels A2.1/B1.1 to A1.
 * 3. Missing-letter game distractors: masked consonant outside the old
 *    11-letter pool was the only non-pool option (giveaway).
 * 4. Article sorting offered conflicting twins (der See/die See) and
 *    duplicates; support check counted them as two items.
 * 5. Sentence scramble could present the solved order (palindrome /
 *    stored scrambled tokens); stale tokens made rounds unwinnable.
 * 6. Follow-up window: far-future createdAt kept badge alive for ages.
 * 7. Gamification: NaN bonus deck (timer paused forever), timer
 *    advance capped at 1h under-deducted long background absences.
 * 8. Worksheet: B1 badge on legacy sets, teacher branding vanished
 *    when caller passed no name, English-only items dropped.
 * 9. Set editor: old verb's preposition rode onto the new verb;
 *    switching noun->verb kept the article.
 * 10. Save partition kept exact duplicate items (ambiguous choices).
 * 11. Homework player: invalid deadline printed, ordering tiles could
 *     present the solved sentence / stale tokens, English-only items
 *     had blank prompts, stale syllables drilled a different word,
 *     article field contradicted the printed article.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clampLernstudioLevel } from '../shared/lernstudioAiUtils';
import {
  buildDynamicQuestionPool,
  buildSentenceGameQuestions,
  extractSortingItems,
  isArticleGameSupported
} from '../shared/lernstudioQuestionAdapter';
import { partitionSaveableSetItems } from '../shared/lernstudioVocabularyAdapter';
import { isHomeworkAssignmentWithinFollowUpWindow } from '../utils/homeworkFollowUpUtils';
import {
  advanceGamificationTimerBySeconds,
  createInitialGamificationState,
  generateBalancedBonusDeck
} from '../shared/homeworkGamification';
import { buildWorksheetData } from '../shared/lernstudioWorksheetBuilder';
import { applySetItemGermanEdit } from '../shared/components/LernstudioSetEditorModal';
import {
  deterministicOrderingShuffle,
  formatHomeworkDeadlineAr
} from '../pages/HomeworkPlayerPage';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => fs.readFileSync(path.join(rootDir, p), 'utf8');

// 1. B1 browse leak (component logic — source pins)
const view = read('src/shared/components/LernstudioView.tsx');
assert.ok(
  view.includes("levels: verbLevelFilter === 'all' ? (['A1', 'A2'] as VerbLevel[])"),
  'verb library "all" must cap at A2'
);
assert.ok(!view.includes('CEFR (A1-B1)'), 'no A1-B1 group label');
const hwModal = read('src/shared/components/LernstudioHomeworkModal.tsx');
assert.ok(!hwModal.includes("verbLevelFilter === 'all' ? undefined"), 'homework verb browse must cap at A2');
assert.ok(!hwModal.includes('A1–B1'), 'no A1-B1 homework label');
assert.ok(
  hwModal.includes("verbs.filter((v) => v.level === 'A1' || v.level === 'A2')"),
  'resolved homework verbs capped at A2'
);

// 2. Level clamp sub-levels
assert.equal(clampLernstudioLevel('A1.1'), 'A1');
assert.equal(clampLernstudioLevel('A1.2'), 'A1');
assert.equal(clampLernstudioLevel('A2.1'), 'A2');
assert.equal(clampLernstudioLevel('a2.2'), 'A2');
assert.equal(clampLernstudioLevel('B1.1'), 'A2');
assert.equal(clampLernstudioLevel('C2'), 'A2');
assert.equal(clampLernstudioLevel(''), 'A1');
assert.equal(clampLernstudioLevel('XYZ'), 'A1');

// 3. Missing-letter distractors are consonants
{
  const set: any = {
    id: 's1', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy',
    items: [
      // mask of Kakao hides the middle k — outside the old pool
      { id: 'i1', german: 'der Kakao', arabic: 'الكاكاو', article: 'der', missingLetterWord: 'Ka_ao', wordType: 'noun' },
      { id: 'i2', german: 'die Katze', arabic: 'القطة', article: 'die', wordType: 'noun' },
      { id: 'i3', german: 'das Haus', arabic: 'المنزل', article: 'das', wordType: 'noun' },
      { id: 'i4', german: 'der Hund', arabic: 'الكلب', article: 'der', wordType: 'noun' }
    ]
  };
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'r21' });
  const miss = pool.find((q) => q.type === 'missing_letter');
  assert.ok(miss, 'missing-letter question built');
  assert.equal(miss!.correctAnswer, 'k');
  for (const opt of miss!.options || []) {
    assert.ok(!'aeiou'.includes(opt), `distractor ${opt} must be a consonant like the masked letter`);
  }
}

// 4. Sorting conflicts / duplicates
{
  const items: any[] = [
    { id: 'a', german: 'der See', arabic: 'البحيرة', article: 'der', wordType: 'noun' },
    { id: 'b', german: 'die See', arabic: 'البحر', article: 'die', wordType: 'noun' },
    { id: 'c', german: 'der Hund', arabic: 'الكلب', article: 'die', wordType: 'noun' },
    { id: 'd', german: 'der Hund', arabic: 'الكلب', article: 'der', wordType: 'noun' },
    { id: 'e', german: 'die Katze', arabic: 'القطة', article: 'die', wordType: 'noun' }
  ];
  const sorting = extractSortingItems(items, () => 0.5);
  assert.deepEqual(
    sorting.map((i) => i.nounOnly).sort(),
    ['Hund', 'Katze'],
    'conflicting twins dropped, duplicate collapsed'
  );
  // printed article wins over contradicting field
  assert.equal(sorting.find((i) => i.nounOnly === 'Hund')!.article, 'der');
  assert.equal(
    isArticleGameSupported({ id: 'x', hasArticles: true, items: items.slice(0, 2) } as any),
    false,
    'der See + die See alone do not support sorting'
  );
}

// 5. Sentence scramble / stale tokens
{
  const set: any = {
    id: 's2', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy', items: [],
    grammarContent: {
      lessonTitle: 'T', grammarTopic: 'T', explanationAr: 'x', rules: [], examples: [],
      exercises: [
        {
          id: 'e1', type: 'sentence_ordering', question: 'رتب:',
          correctAnswer: 'Anna und Anna', tokens: ['Anna', 'und', 'Anna']
        },
        {
          id: 'e2', type: 'sentence_ordering', question: 'رتب:',
          correctAnswer: 'Ich gehe heute', tokens: ['Du', 'kommst', 'morgen']
        }
      ]
    }
  };
  for (let seed = 0; seed < 20; seed++) {
    const qs = buildSentenceGameQuestions(set, 'ar', () => (seed % 10) / 10);
    for (const q of qs) {
      assert.notEqual(
        q.scrambledWords.join(' '),
        q.germanFull,
        'scramble must never present the solved sentence'
      );
      assert.deepEqual(
        [...q.scrambledWords].sort(),
        q.germanFull.split(' ').sort(),
        'pieces must be able to form the correct answer'
      );
    }
  }
}

// 6. Follow-up future createdAt
{
  const now = Date.parse('2026-12-19T12:00:00Z');
  assert.equal(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: '2026-12-19T10:00:00Z' }, now), true);
  assert.equal(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: '2026-12-10T12:00:00Z' }, now), false);
  assert.equal(
    isHomeworkAssignmentWithinFollowUpWindow({ createdAt: '2027-06-01T00:00:00Z' }, now),
    false,
    'far-future createdAt must not pin the follow-up badge'
  );
}

// 7. Gamification deck NaN + timer advance > 1h
assert.ok(generateBalancedBonusDeck(Number.NaN).length >= 3, 'NaN cardCount still deals a deck');
{
  const state = { ...createInitialGamificationState(10, 120), timeRemainingSeconds: 7200, initialTimerSeconds: 7200 };
  const after = advanceGamificationTimerBySeconds(state, 7200);
  assert.equal(after.timeRemainingSeconds, 0, '2h absence deducts the full 2h');
  const afterHalf = advanceGamificationTimerBySeconds(state, 5400);
  assert.equal(afterHalf.timeRemainingSeconds, 1800);
}

// 8. Worksheet level / branding / English-only
{
  const set: any = {
    id: 'ws1', title: 'Tiere', topic: 'Tiere', level: 'B1', difficulty: 'easy',
    createdByTeacherName: 'Herr Abdul-rahman',
    items: [
      { id: '1', german: 'die Katze', english: 'cat', article: 'die', wordType: 'noun' },
      { id: '2', german: 'der Hund', english: 'dog', article: 'der', wordType: 'noun' },
      { id: '3', german: 'das Pferd', english: 'horse', article: 'das', wordType: 'noun' }
    ]
  };
  const data = buildWorksheetData(set, {});
  assert.equal(data.level, 'A2', 'legacy B1 badge clamps to A2');
  assert.equal(data.teacherName, 'Herr Abdul-rahman', 'branding falls back to set creator');
  const table = (data as any).vocabularyTable || (data as any).vocabTable;
  assert.ok(JSON.stringify(data).includes('cat'), 'English-only items appear on the worksheet');
  void table;
}

// 9. Editor stale preposition / article
{
  const warten: any = {
    id: 'v1', german: 'warten', arabic: 'ينتظر', wordType: 'verb',
    preposition: 'auf', prepositionCase: 'Akkusativ'
  };
  const edited = applySetItemGermanEdit(warten, { german: 'gehen' });
  assert.notEqual(edited.preposition, 'auf', "old verb's preposition must not ride onto gehen");
  const noun: any = { id: 'n1', german: 'die Katze', arabic: 'القطة', article: 'die', wordType: 'noun' };
  const asVerb = applySetItemGermanEdit(noun, { wordType: 'verb' });
  assert.equal(asVerb.article, undefined, 'noun->verb drops the article');
}

// 10. Duplicate items on save
{
  const items: any[] = [
    { id: '1', german: 'die Katze', arabic: 'القطة', article: 'die' },
    { id: '2', german: 'die Katze', arabic: 'القطة', article: 'die' },
    { id: '3', german: 'der See', arabic: 'البحيرة', article: 'der' },
    { id: '4', german: 'die See', arabic: 'البحر', article: 'die' }
  ];
  const { validItems, droppedCount } = partitionSaveableSetItems(items);
  assert.equal(validItems.length, 3, 'exact duplicate collapsed, homonyms kept');
  assert.equal(droppedCount, 1);
}

// 11. Player helpers
assert.equal(formatHomeworkDeadlineAr('2026-02-31'), '', 'overflow date prints nothing');
assert.equal(formatHomeworkDeadlineAr('garbage'), '');
assert.ok(formatHomeworkDeadlineAr('2026-12-20').length > 0);
{
  const pieces = [{ text: 'Ich' }, { text: 'gehe' }, { text: 'heute' }];
  for (let seed = 0; seed < 30; seed++) {
    const shuffled = deterministicOrderingShuffle(pieces, seed, 'Ich gehe heute');
    assert.notEqual(shuffled.map((p) => p.text).join(' '), 'Ich gehe heute');
  }
}
const player = read('src/pages/HomeworkPlayerPage.tsx');
assert.ok(player.includes('const actualArticle = parsed.article || item.article'));
assert.ok(player.includes("item.syllables.join('').toLowerCase() === wordOnly.trim().toLowerCase()"));

// --- CrossC neighbours ---
// Worksheet: sub-level badge + whitespace-arabic english fallback.
{
  const set: any = {
    id: 'ws2', title: 'Tiere', topic: 'Tiere', level: 'A2.1', difficulty: 'easy',
    createdByTeacherName: 'Herr Abdul-rahman',
    items: [
      { id: '1', german: 'die Katze', arabic: '  ', english: 'cat', article: 'die', wordType: 'noun' },
      { id: '2', german: 'der Hund', arabic: 'الكلب', article: 'der', wordType: 'noun' },
      { id: '3', german: 'das Pferd', arabic: 'الحصان', article: 'das', wordType: 'noun' }
    ]
  };
  const data = buildWorksheetData(set, {});
  assert.equal(data.level, 'A2', 'A2.1 worksheet badge is A2, not A1');
  assert.ok(JSON.stringify(data).includes('cat'), 'whitespace arabic falls back to english');
  assert.equal(buildWorksheetData({ ...set, level: 'b1.1' }, {}).level, 'A2');
}

// Player: overflow datetime deadline prints nothing.
assert.equal(formatHomeworkDeadlineAr('2026-02-31T10:00:00'), '');
assert.ok(formatHomeworkDeadlineAr('2026-12-20T10:00:00').length > 0);

// Dynamic pool: blank tokens are not pieces.
{
  const set: any = {
    id: 's3', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy', items: [],
    grammarContent: {
      lessonTitle: 'T', grammarTopic: 'T', explanationAr: 'x', rules: [], examples: [],
      exercises: [{
        id: 'e9', type: 'sentence_ordering', question: 'رتب:',
        correctAnswer: 'Ich gehe heute', tokens: ['Ich', '', 'gehe', 'heute']
      }]
    }
  };
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'crossc' });
  const q = pool.find((x: any) => x.id === 'e9') as any;
  assert.ok(q, 'ordering question built');
  assert.ok(q.sentencePieces.every((p: string) => p.trim()), 'no blank sentence piece');
}

// Save partition: article-in-text vs article-field duplicate collapses;
// arabic+english item is not collapsed into english-only twin.
{
  const items: any[] = [
    { id: '1', german: 'die Katze', arabic: 'القطة', article: 'die' },
    { id: '2', german: 'Katze', arabic: 'القطة', article: 'die' },
    { id: '3', german: 'der Hund', english: 'dog', article: 'der' },
    { id: '4', german: 'der Hund', arabic: 'الكلب', english: 'dog', article: 'der' }
  ];
  const { validItems, droppedCount } = partitionSaveableSetItems(items);
  assert.equal(validItems.length, 3, 'bare/article duplicate collapsed, richer twin kept');
  assert.equal(droppedCount, 1);
}

// Gamification: NaN timer fields sanitize instead of freezing.
{
  const state: any = { ...createInitialGamificationState(10, 120), timeRemainingSeconds: Number.NaN, freezeRemainingSeconds: Number.NaN };
  const after = advanceGamificationTimerBySeconds(state, 10);
  assert.equal(after.timeRemainingSeconds, 0);
  assert.equal(after.freezeRemainingSeconds, 0);
  const inf: any = { ...createInitialGamificationState(10, 120), freezeRemainingSeconds: Number.POSITIVE_INFINITY };
  assert.equal(advanceGamificationTimerBySeconds(inf, 5).freezeRemainingSeconds, 0);
}

console.log('review21Learning: all assertions passed');
