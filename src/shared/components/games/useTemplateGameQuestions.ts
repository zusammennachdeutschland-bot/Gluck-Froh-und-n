import { useMemo, useRef, useEffect, useCallback, useState } from 'react';
import {
  LernstudioGameCompletionPayload,
  LernstudioGameMode,
  LernstudioSet
} from '../../../types/lernstudio';
import {
  getDistractorChoices,
  getSetPlayableItems,
  getSetVocabularyItems,
  getVocabPromptText,
  createSeededRandom,
  seededShuffle
} from '../../../utils/lernstudioVocabularyAdapter';
import {
  buildDynamicQuestionPool,
  GameQuestionModeFilter
} from '../../../utils/lernstudioQuestionAdapter';
import {
  playGermanVoiceFeedback,
  playLernstudioSound
} from '../../../utils/lernstudioAudioUtils';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';

export interface TemplateChoice {
  id: string;
  label: string;
  emoji?: string;
  isCorrect: boolean;
}

/**
 * Pass threshold shared by every template game (solo + team), mirroring
 * GameRunner's `accuracy >= 60`. `passed` in a completion payload must come
 * from first-attempt accuracy — never from "the last answer was right" and
 * never from "some team scored > 0". (Audit BUG-11/12, 2026-11-29.)
 */
export const TEMPLATE_GAME_PASS_THRESHOLD = 60;

/**
 * Pure first-attempt accuracy (0–100) from attempt counts — the same
 * arithmetic the hook's getAccuracy() applies to its refs. Extracted so
 * the pass rule is testable without a React/DOM harness (2026-11-30 P1-14:
 * the win logic had only string pins guarding it).
 */
export function computeTemplateGameAccuracy(correctAttempts: number, totalAttempts: number): number {
  const attempts = Math.max(1, totalAttempts);
  return Math.min(100, Math.round((correctAttempts / attempts) * 100));
}

/** Pure pass rule: first-attempt accuracy >= TEMPLATE_GAME_PASS_THRESHOLD. */
export function isTemplateGamePassed(correctAttempts: number, totalAttempts: number): boolean {
  return computeTemplateGameAccuracy(correctAttempts, totalAttempts) >= TEMPLATE_GAME_PASS_THRESHOLD;
}

/**
 * First-attempt recorder shared by every template game. One question
 * counts ONCE: team games recorded a wrong tap in handleSelectChoice
 * AND again in handleAdvanceWrong (the isAnswerSubmitted state guard
 * had not re-rendered yet), so 6 correct + 4 wrong scored 6/14 = 43%
 * and failed the >=60% rule. Callers pass the question index as
 * attemptKey; a repeat key is ignored. Pure/testable.
 */
export function createTemplateAttemptRecorder() {
  let correct = 0;
  let total = 0;
  // Review 13 #67: remember EVERY counted key, not just the last —
  // a non-consecutive repeat (wrong tap, other question, same key
  // again) counted as a new first attempt and skewed accuracy.
  const seenKeys = new Set<string | number>();
  return {
    record(isCorrect: boolean, attemptKey?: string | number): boolean {
      if (attemptKey !== undefined) {
        if (seenKeys.has(attemptKey)) return false;
        seenKeys.add(attemptKey);
      }
      total += 1;
      if (isCorrect) correct += 1;
      return true;
    },
    /**
     * Review16 #24: accuracy is correct / TOTAL questions in the session,
     * not correct / answered-so-far. Losing all lives halfway with 3/5
     * correct used to report 60% and passed:true under a lose screen;
     * unanswered questions count as not correct. Without a total (unit
     * tests, legacy callers) it falls back to answered.
     */
    accuracy: (totalQuestions?: number) =>
      computeTemplateGameAccuracy(correct, Math.max(total, totalQuestions || 0)),
    counts: () => ({ correct, total }),
    reset() {
      correct = 0;
      total = 0;
      seenKeys.clear();
    }
  };
}

/**
 * Review16 #23: team count for template team games. In 'individual'
 * roster mode every student is their own team, so the count is the
 * provided teamNames length (student names from setup) — the old
 * gameMode-only count (2-4) silently truncated the class. Other modes
 * keep the pvp_2/3/4teams count.
 */
export function resolveTemplateTeamCount(gameConfig?: GameSetupConfig): number {
  if (gameConfig?.rosterMode === 'individual' && (gameConfig.teamNames?.length || 0) > 0) {
    return gameConfig.teamNames!.length;
  }
  return gameConfig?.gameMode === 'pvp_4teams' ? 4 : gameConfig?.gameMode === 'pvp_3teams' ? 3 : 2;
}

export interface TemplateGameEndOutcome {
  /** First-attempt accuracy >= 60%: the player genuinely passed. */
  passed: boolean;
  /** The victory screen may show only when `passed` is true. */
  showVictory: boolean;
}

/**
 * Shared end-of-game decision (OLD-12, 2026-12-01): the victory screen is
 * gated on first-attempt accuracy >= TEMPLATE_GAME_PASS_THRESHOLD — a correct
 * last answer alone never shows victory below 60%. `showVictory` is always
 * identical to `passed`, so the screen and the completion payload can never
 * disagree. Pure: the whole win rule is testable without a React/DOM harness
 * (F-P2-19 / P1-14: replaces the old `.includes()` source pins).
 */
export function decideTemplateGameEnd(accuracy: number): TemplateGameEndOutcome {
  const passed = accuracy >= TEMPLATE_GAME_PASS_THRESHOLD;
  return { passed, showVictory: passed };
}

/**
 * R15-17: running out of hearts/shields/mistakes ends the game, but it is
 * NOT an automatic failure — the >=60% victory rule applies to every
 * ending. Seven non-template games hardcoded passed:false on hearts-out,
 * so 7 correct + 3 wrong (70%) still failed. Same decision as finishing
 * the set, from the attempts made so far.
 */
export function decideHeartsOutGameEnd(
  correctAttempts: number,
  totalAttempts: number
): TemplateGameEndOutcome {
  return decideTemplateGameEnd(computeTemplateGameAccuracy(correctAttempts, totalAttempts));
}

/**
 * S7-60: true maximum score for the streak arcade games (BalloonPop,
 * WhackAMole), where the k-th consecutive correct answer earns
 * 100 + 25k points. The old fixed cap (items * 150) was exceeded by any
 * streak above 2, so best-score stats could pass 100%.
 */
export function computeStreakArcadeMaxScore(questionCount: number): number {
  const n = Math.max(0, Math.floor(questionCount) || 0);
  return n * 100 + 25 * ((n * (n + 1)) / 2);
}

/**
 * S7-60: true maximum score for WordNinja, where the k-th consecutive
 * correct slice earns 20 * min(4, k) points (old cap items * 40 was
 * exceeded from the third combo slice on).
 */
export function computeWordNinjaMaxScore(questionCount: number): number {
  const n = Math.max(0, Math.floor(questionCount) || 0);
  let total = 0;
  for (let k = 1; k <= n; k++) total += 20 * Math.min(4, k);
  return total;
}

/**
 * Review 14 #56: Space Defense pays 100 + 30k for the k-th consecutive
 * correct shot, so the old declared max (items * 150) was exceeded from
 * the second streak shot on. True attainable maximum for n targets.
 */
export function computeSpaceDefenseMaxScore(questionCount: number): number {
  const n = Math.max(0, Math.floor(questionCount) || 0);
  return n * 100 + 15 * n * (n + 1);
}

/** Review 14 #56: Ultimate TicTacToe's declared max score. */
export const ULTIMATE_TICTACTOE_MAX_SCORE = 400;

/**
 * Review 14 #56: the raw Ultimate score (win 200 / draw 100 / loss 50,
 * +20 per correct vocab answer) passed the declared 400 max once more
 * than 10 vocab answers were correct. Cap at the declared maximum.
 */
export function capUltimateTicTacToeScore(rawScore: number): number {
  return Math.min(ULTIMATE_TICTACTOE_MAX_SCORE, Math.max(0, Math.floor(rawScore) || 0));
}

/**
 * Review 14 #57: Memory pairs follow the setup question count (one pair
 * per question). The old code ignored every count above 4 and fell back
 * to the difficulty size. Board cap 20 pairs (40 cards); without a count
 * the difficulty sizes (4/6/8) still apply.
 */
export function resolveMemoryPairCount(
  questionCount: number | undefined | null,
  difficulty: string | undefined | null
): number {
  const q = Math.floor(questionCount || 0);
  if (q > 0) return Math.min(20, Math.max(2, q));
  return difficulty === 'easy' ? 4 : difficulty === 'hard' ? 8 : 6;
}

/** Review 14 #67: pick UI text by app language (ar / de / en fallback). */
export function pickGameText(language: string | undefined, ar: string, en: string, de: string): string {
  return language === 'ar' ? ar : language === 'de' ? de : en;
}

/**
 * Review 14 #66: Enter/Space activation for clickable game elements that
 * are not native buttons (balloons, cards, ships, moles, fruit).
 */
export function handleGameKeyActivate(
  event: { key: string; preventDefault: () => void },
  activate: () => void
): void {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    activate();
  }
}

/** A question is playable only with >=2 choices and a correct one. */
export function isPlayableTemplateQuestion(q: {
  choices: Array<{ isCorrect: boolean }>;
}): boolean {
  return q.choices.length >= 2 && q.choices.some((c) => c.isCorrect);
}

export interface TemplateQuestion {
  id: string;
  prompt: string;
  subPrompt?: string;
  speakText: string;
  emoji: string;
  article?: string;
  choices: TemplateChoice[];
}

/**
 * N9-S1: pure vocab-question builder for the 'de_to_ar' / 'audio' / fallback
 * path. A question whose choice list has fewer than 2 entries is dropped:
 * with a 1-item pool `getDistractorChoices` returns only the target, so the
 * single choice is always correct and the question is a free point towards
 * the >=60% victory rule. Dropping it here (instead of counting it) keeps
 * accuracy / `passed` honest no matter which entry point built the session.
 * Exported so the rule is unit-testable without a React harness.
 */
export function buildVocabTemplateQuestions(
  set: LernstudioSet,
  language: string,
  questionType: string,
  targetCount: number,
  sessionSeed: number | string
): TemplateQuestion[] {
  // Items with no real meaning are excluded: their adapted `translation`
  // falls back to the German word, so the correct choice would repeat the
  // German prompt verbatim (2026-12-08 audit, TicTacToe giveaway class).
  const deck = getSetVocabularyItems(set, language, targetCount, sessionSeed).filter(
    (item) => getVocabPromptText(item, language)
  );
  const distractorPool = getSetVocabularyItems(set, language, undefined, sessionSeed).filter(
    (item) => getVocabPromptText(item, language)
  );

  return deck
    .map((item, idx) => {
      // S7-59: target + 3 distractors = 4 options, matching the dynamic
      // pool questions (was 5 options here, 4 there).
      const choiceItems = getDistractorChoices(
        item,
        distractorPool.length >= deck.length ? distractorPool : deck,
        3,
        createSeededRandom(`${sessionSeed}-q${idx}`)
      );
      return {
        id: item.id,
        prompt: item.german,
        subPrompt:
          questionType === 'audio'
            ? language === 'ar'
              ? 'استمع ثم اختر الترجمة الصحيحة'
              : 'Listen & choose'
            : undefined,
        speakText: item.german,
        emoji: item.emoji,
        article: item.article,
        choices: choiceItems.map((c) => ({
          id: c.id,
          label: getVocabPromptText(c, language),
          emoji: c.emoji,
          isCorrect: c.id === item.id
        }))
      };
    })
    .filter(isPlayableTemplateQuestion);
}

export function useTemplateGameSession(
  gameMode: LernstudioGameMode,
  set: LernstudioSet,
  language: string,
  gameConfig?: GameSetupConfig,
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void
) {
  const difficulty = gameConfig?.difficulty || set.difficulty || 'medium';
  const enableAudio = gameConfig?.enableAudio ?? true;
  const enableSoundFx = gameConfig?.enableSoundFx ?? true;
  const baseTimerSeconds = gameConfig?.timerSeconds || 0;
  const effectiveTimerSeconds = useMemo(() => {
    if (!baseTimerSeconds || baseTimerSeconds <= 0) return 0;
    if (difficulty === 'hard') return Math.max(5, Math.round(baseTimerSeconds * 0.75));
    if (difficulty === 'easy') return Math.round(baseTimerSeconds * 1.25);
    return baseTimerSeconds;
  }, [baseTimerSeconds, difficulty]);

  const maxLives = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 2 : 3;

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());

  // Freeze the set/config the session started with: a sync that hands
  // the parent a new set object (same id, edited items) mid-game used
  // to regenerate the questions under the current index, so recorded
  // attempts no longer matched the questions on screen. A different
  // set id (or a set that only just gained playable items) re-freezes.
  const frozenRef = useRef<{ key: string; set: LernstudioSet; language: string; questionType?: string; questionCount?: number } | null>(null);
  const freezeKey = `${gameMode}:${set.id}`;
  if (
    !frozenRef.current ||
    frozenRef.current.key !== freezeKey ||
    (getSetPlayableItems(frozenRef.current.set).length === 0 && getSetPlayableItems(set).length > 0)
  ) {
    frozenRef.current = {
      key: freezeKey,
      set,
      language,
      questionType: gameConfig?.questionType,
      questionCount: gameConfig?.questionCount
    };
  }
  const frozen = frozenRef.current;

  const questions: TemplateQuestion[] = useMemo(() => {
    const set = frozen.set;
    const language = frozen.language;
    const questionType = frozen.questionType || 'de_to_ar';
    const fullPlayable = getSetPlayableItems(set);
    const requestedCount = frozen.questionCount;
    const targetCount =
      requestedCount && requestedCount > 0
        ? Math.min(requestedCount, Math.max(1, fullPlayable.length || requestedCount))
        : fullPlayable.length || 10;

    const useDynamicPool =
      questionType === 'article' ||
      questionType === 'ar_to_de' ||
      questionType === 'verb_conjugation' ||
      questionType === 'verb_sentence' ||
      questionType === 'grammar' ||
      questionType === 'mixed';

    if (useDynamicPool) {
      const pool = buildDynamicQuestionPool(set, language, {
        questionModeFilter: questionType as GameQuestionModeFilter,
        seed: `${sessionSeed}-${questionType}`
        // N9-S8: drop questions with no correct answer — with
        // `correctAnswer === ''` every choice maps to `isCorrect: false`
        // and the question can never be answered correctly.
      }).filter(
        (q) =>
          Array.isArray(q.options) &&
          q.options.length >= 2 &&
          String(q.correctAnswer || '').trim() !== ''
      );

      if (pool.length > 0) {
        const rng = createSeededRandom(`${sessionSeed}-select`);
        const picked = seededShuffle(pool, rng).slice(0, targetCount);
        return picked
          .map((q, idx) => {
          const seen = new Set<string>();
          const uniqueOpts = (q.options || []).filter((opt) => {
            const key = String(opt || '').trim().toLowerCase();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
          // Keep the correct answer inside the 4 shown options: slicing
          // the raw option list could drop it when a grammar exercise
          // carries more than 4 options, leaving no correct choice.
          const correctKey = String(q.correctAnswer || '').trim().toLowerCase();
          const correctOpt = correctKey
            ? uniqueOpts.find((opt) => opt.trim().toLowerCase() === correctKey) ||
              q.correctAnswer
            : undefined;
          const cappedOpts = correctOpt
            ? [
                correctOpt,
                ...uniqueOpts.filter(
                  (opt) => opt.trim().toLowerCase() !== correctKey
                )
              ].slice(0, 4)
            : uniqueOpts.slice(0, 4);
          const finalOpts = seededShuffle(
            cappedOpts,
            createSeededRandom(`${sessionSeed}-opts-${idx}`)
          );

          return {
            id: q.id || `tpl_dyn_${idx}`,
            prompt: q.prompt,
            subPrompt: q.subPrompt,
            speakText: q.itemRef?.german || q.verbRef?.infinitive || q.prompt,
            emoji: q.emoji || q.itemRef?.emoji || '🎯',
            article: q.itemRef?.article,
            choices: finalOpts.map((opt, optIdx) => ({
              id: `${q.id || idx}_opt_${optIdx}`,
              label: opt,
              isCorrect:
                opt.trim().toLowerCase() ===
                String(q.correctAnswer || '').trim().toLowerCase()
            }))
          };
          })
          // Dedupe above can collapse a >=2-option pool question to a
          // single choice (e.g. options ['der','der']): that one choice
          // is always correct — a free point towards the >=60% rule,
          // same class as the vocab-path N9-S1 drop. Also drop any
          // question left with no correct choice.
          .filter(isPlayableTemplateQuestion);
      }
    }

    // Review20 #14: an explicit dynamic type with an empty pool stays
    // empty — falling back to vocab questions served a different type
    // than the teacher chose. Setup blocks starting such a game.
    if (useDynamicPool) return [];

    // Default vocab mode ('de_to_ar' / 'audio' / fallback) — see
    // buildVocabTemplateQuestions below (N9-S1: 1-choice questions are
    // dropped so they can never feed accuracy / `passed`).
    return buildVocabTemplateQuestions(set, language, questionType, targetCount, sessionSeed);
  }, [frozen, sessionSeed]);

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const completedRef = useRef(false);
  const startedAtRef = useRef(Date.now());
  const attemptRecorderRef = useRef(createTemplateAttemptRecorder());

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimeouts();
      stopGermanSpeech();
    };
  }, [clearAllTimeouts]);

  const safePlaySound = useCallback(
    (name: Parameters<typeof playLernstudioSound>[0]) => {
      if (enableSoundFx) playLernstudioSound(name);
    },
    [enableSoundFx]
  );

  const safePlayVoiceFeedback = useCallback(
    (kind: Parameters<typeof playGermanVoiceFeedback>[0]) => {
      if (enableAudio) playGermanVoiceFeedback(kind);
    },
    [enableAudio]
  );

  const safeSpeak = useCallback(
    (text: string) => {
      if (enableAudio && text) speakGermanText(text);
    },
    [enableAudio]
  );

  const recordAttempt = useCallback((isCorrect: boolean, attemptKey?: string | number) => {
    attemptRecorderRef.current.record(isCorrect, attemptKey);
  }, []);

  /**
   * First-attempt accuracy (0–100) from the attempts recorded so far.
   * Retry-round answers must NOT call recordAttempt, so this stays the
   * first-attempt accuracy GameRunner's `passed` rule is based on.
   * Pure arithmetic lives in computeTemplateGameAccuracy (same file).
   */
  const getAccuracy = useCallback((): number => {
    // Review16 #24: denominator is the whole question deck.
    return attemptRecorderRef.current.accuracy(questions.length);
  }, [questions.length]);

  const reportCompletion = useCallback(
    (params: {
      score: number;
      maxScore: number;
      passed: boolean;
      teamScores?: Record<string, number>;
    }) => {
      if (completedRef.current) return;
      completedRef.current = true;
      if (!onGameComplete) return;
      const accuracy = getAccuracy();
      onGameComplete({
        setId: set.id,
        gameMode,
        score: params.score,
        maxScore: Math.max(1, params.maxScore),
        accuracy,
        passed: params.passed,
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        ...(params.teamScores ? { teamScores: params.teamScores } : {}),
        difficulty
      });
    },
    [onGameComplete, gameMode, difficulty, getAccuracy]
  );

  const resetSession = useCallback(() => {
    clearAllTimeouts();
    stopGermanSpeech();
    completedRef.current = false;
    startedAtRef.current = Date.now();
    attemptRecorderRef.current.reset();
    setSessionSeed((s) => s + 1);
  }, [clearAllTimeouts]);

  return {
    difficulty,
    enableAudio,
    enableSoundFx,
    effectiveTimerSeconds,
    maxLives,
    questions,
    scheduleTimeout,
    clearAllTimeouts,
    safePlaySound,
    safePlayVoiceFeedback,
    safeSpeak,
    recordAttempt,
    reportCompletion,
    resetSession,
    getAccuracy
  };
}
