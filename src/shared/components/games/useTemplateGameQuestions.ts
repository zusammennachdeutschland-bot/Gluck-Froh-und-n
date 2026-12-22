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
  playLernstudioSound, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { documentCoveredForGame, overlayInHiddenBranch } from '../../backNavigation';

/** Pass12 P3-2: timer tick pause check shared by the 17 template
 * games — covered (page/modal/hidden tab) ticks must not count
 * down, penalise, or complete invisibly (Basket twin, pass11). */
export function templateGameTimerCovered(): boolean {
  return documentCoveredForGame();
}

/** Mobile08: cached variant for 40ms arcade loops (Balloon/Ninja) —
 * the direct check is a full-DOM scan; 25x/sec was pass12 P3-8. */
export function createGameCoveredCache(
  ttlMs = 200,
  isCovered: () => boolean = () => documentCoveredForGame(),
): () => boolean {
  let lastAt = -Infinity;
  let lastValue = false;
  return () => {
    const t = Date.now();
    if (t - lastAt < ttlMs) return lastValue;
    lastAt = t;
    lastValue = isCovered();
    return lastValue;
  };
}

/** Fix2 (crossB P2-1): covered check for a game whose OWN question
 * modal is a `.fixed.inset-0` overlay (ClassroomBoard tile modal).
 * documentCoveredForGame counted that modal as a cover, so the turn
 * timer — which only runs while the tile is open — never ticked.
 * Overlays the game marks `data-game-own-overlay` are its own surface,
 * not a cover; any OTHER visible overlay (or a hidden tab) still
 * pauses. Loading screens, pointer-events-none effect layers and
 * hidden-branch overlays do not count (same rules as
 * documentCoveredForGame). */
export function gameCoveredIgnoringOwnOverlays(doc?: Document): boolean {
  try {
    const scope = doc ?? (typeof document !== 'undefined' ? document : null);
    if (!scope) return false;
    if ((scope as Document).hidden) return true;
    if (typeof scope.querySelectorAll !== 'function') return false;
    for (const overlay of Array.from(scope.querySelectorAll(
      '.fixed.inset-0:not([data-loading-screen])'))) {
      if (overlay.classList && overlay.classList.contains('pointer-events-none')) continue;
      if (typeof overlay.hasAttribute === 'function'
        && overlay.hasAttribute('data-game-own-overlay')) continue;
      if (overlayInHiddenBranch(overlay)) continue;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Fix2 (crossB P3-1/P3-2): setTimeout that only fires while the game
 * is uncovered. Bot/AI moves and Wheel turn advances scheduled with a
 * plain timeout executed (score/sound/completion) behind a modal or
 * drill-in page; deferring re-checks every retryMs until reveal, so
 * the move happens visibly instead of being dropped or hidden. The
 * returned cancel function clears the pending (re)try — callers store
 * it where they stored the timeout id. `isCovered` injectable for
 * tests. */
export function scheduleWhenGameUncovered(
  fn: () => void,
  ms: number,
  options?: { retryMs?: number; isCovered?: () => boolean },
): () => void {
  const retryMs = options?.retryMs ?? 250;
  const isCovered = options?.isCovered ?? (() => documentCoveredForGame());
  let cancelled = false;
  let id: ReturnType<typeof setTimeout> | null = null;
  const arm = (delay: number) => {
    id = setTimeout(() => {
      if (cancelled) return;
      if (isCovered()) { arm(retryMs); return; }
      fn();
    }, delay);
  };
  arm(ms);
  return () => {
    cancelled = true;
    if (id !== null) clearTimeout(id);
  };
}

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

// R23 R30: string/Arabic-digit numerics ('٦'/'١٠'/'1,000'/'60%') read
// as NaN/0 across every pure game helper — a genuinely passing game
// reported 0% — and 'false' flags read truthy (passed/isCorrect).
const tplNumber = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim()) {
    let t = v.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      .replace(/٪|%/g, '').trim();
    if (/^[+-]?\d{1,3}([,٬]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[,٬]/g, '');
    else t = t.replace('٫', '.').replace(',', '.');
    return Number(t);
  }
  return NaN;
};
const tplFlag = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', '1', '١', 'yes', 'on', 'نعم', 'أيوه', 'ايوه']
    .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));

/**
 * Pure first-attempt accuracy (0–100) from attempt counts — the same
 * arithmetic the hook's getAccuracy() applies to its refs. Extracted so
 * the pass rule is testable without a React/DOM harness (2026-11-30 P1-14:
 * the win logic had only string pins guarding it).
 */
export function computeTemplateGameAccuracy(correctAttempts: number, totalAttempts: number): number {
  correctAttempts = tplNumber(correctAttempts);
  totalAttempts = tplNumber(totalAttempts);
  // Team33 #6: the >=60% gate fails closed — non-finite or impossible
  // counts (Infinity correct, NaN, no attempts) are 0%, never a pass.
  if (!Number.isFinite(correctAttempts) || !Number.isFinite(totalAttempts) || totalAttempts <= 0) {
    return 0;
  }
  const attempts = Math.max(1, totalAttempts);
  const correct = Math.min(attempts, Math.max(0, correctAttempts));
  // F2: floor, never round — 25/42 = 59.5% rounded to 60 and passed
  // the >=60% victory rule it had not reached. Floor keeps the
  // integer accuracy honest: >=60 here iff the exact ratio is >=60%.
  return Math.floor((correct / attempts) * 100);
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
  const seenKeys = new Set<string>();
  return {
    record(isCorrect: boolean, attemptKey?: string | number): boolean {
      if (attemptKey !== undefined && attemptKey !== null && String(attemptKey).trim()) {
        // R23 R17: index keys arrive as 1 from one caller and '1' from
        // another — same question counted twice. R30: ' 1 ' padded
        // split too, and a null key deduped EVERY question into one.
        const key = String(attemptKey).trim();
        if (seenKeys.has(key)) return false;
        seenKeys.add(key);
      }
      total += 1;
      if (tplFlag(isCorrect)) correct += 1;
      return true;
    },
    /**
     * Review16 #24: accuracy is correct / TOTAL questions in the session,
     * not correct / answered-so-far. Losing all lives halfway with 3/5
     * correct used to report 60% and passed:true under a lose screen;
     * unanswered questions count as not correct. Without a total (unit
     * tests, legacy callers) it falls back to answered.
     */
    // R23 R17: a NaN/Infinity deck size poisoned Math.max and zeroed
    // a genuinely passing accuracy.
    accuracy: (totalQuestions?: number) =>
      computeTemplateGameAccuracy(
        correct,
        Math.max(total, Number.isFinite(tplNumber(totalQuestions)) ? tplNumber(totalQuestions) : 0)
      ),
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
  // R23 R17: padded/cased mode strings and blank roster names (empty
  // slots from setup) truncated or inflated the team count.
  const rosterMode = String(gameConfig?.rosterMode || '').trim().toLowerCase()
    .replace(/[\s-]+/g, '_');
  const gameMode = String(gameConfig?.gameMode || '').trim().toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .replace(/[\s-]+/g, '_').replace(/_(\d)_teams$/, '_$1teams');
  const realNames = Array.isArray(gameConfig?.teamNames)
    ? gameConfig!.teamNames!.filter((n) => String(n || '').trim())
    : [];
  if ((rosterMode === 'individual' || rosterMode === 'individual_roster' || rosterMode === 'individuals') && realNames.length > 0) {
    return realNames.length;
  }
  return gameMode === 'pvp_4teams' ? 4 : gameMode === 'pvp_3teams' ? 3 : 2;
}

/**
 * Review20 army24 #1 (P2): pre-answer speech must never reveal the answer.
 * The template games auto-speak `speakText` on question show (and the
 * speaker button speaks the same text), but the dynamic pool built it from
 * `itemRef.german` unconditionally — for ar_to_de that IS the correct
 * answer, for article questions it is "der Hund" (the article being
 * asked), and for missing_letter it is the unmasked word. Mirror
 * GameRunner's nonSpoilerSpeech / Balloon's article strip: speak only
 * text the prompt already shows. Pure/testable.
 */
export function stripLeadingGermanArticle(text: string): string {
  // R23 R17: leading spaces/NBSP before the article kept it — and the
  // article is exactly what der_die_das asks for.
  return String(text || '').trim().replace(/^(der|die|das)\s+/i, '').trim();
}

export function resolveNonSpoilerSpeakText(q: {
  type: string;
  correctAnswer: string;
  acceptedAnswers?: string[];
  itemRef?: { german: string };
  verbRef?: { infinitive: string };
}): string {
  // R23 R17: padded/cased type strings (' Missing_Letter ') bypassed
  // both spoiler guards and spoke the answer.
  const type = String(q?.type || '').trim().toLowerCase()
    .replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[\s-]+/g, '_');
  // The unmasked word would give away the missing letter.
  if (type === 'missing_letter' || type === 'missing_two_letters'
    || type === 'missing_letters') return '';
  const candidate = (typeof q?.itemRef?.german === 'string' ? q.itemRef.german
    : typeof q?.verbRef?.infinitive === 'string' ? q.verbRef.infinitive : '').trim();
  // Grammar/custom questions carry no item/verb ref; their prompt can
  // contain the answer (or its word order), so speak nothing pre-answer.
  if (!candidate) return '';
  // Article question: pronounce the noun only, never its article.
  if (type === 'der_die_das' || type === 'article' || type === 'articles') {
    return stripLeadingGermanArticle(candidate);
  }
  // R23 R17: compare NFC-folded, and also article-stripped — an NFD
  // answer, or candidate 'der Hund' vs answer 'Hund', still speaks
  // the correct choice.
  const fold = (v: unknown) => String(v || '').trim().normalize('NFC').toLowerCase();
  const keys = new Set([fold(candidate), fold(stripLeadingGermanArticle(candidate))]);
  const accepted = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [];
  const answers = [q.correctAnswer, ...accepted];
  if (answers.some((a) => keys.has(fold(a)) || keys.has(fold(stripLeadingGermanArticle(String(a || '')))))) return '';
  return candidate;
}

/**
 * Review20 army24 #5: duplicate team/student display names (two Ahmeds in
 * individual-roster mode, or two identically named teams) used to overwrite
 * each other in the `teamScores` payload map, silently losing a score.
 * Keys stay the display name for the first team and gain a " (2)", " (3)"…
 * suffix for repeats — in-game display names are unchanged, every score
 * survives in the stored payload. Pure/testable.
 */
export function buildTeamScoresMap(names: string[], scores: number[]): Record<string, number> {
  const map: Record<string, number> = {};
  const safeNames = Array.isArray(names) ? names : [];
  const safeScores = Array.isArray(scores) ? scores : [];
  safeNames.forEach((rawName, idx) => {
    // R23 R17: NFC-fold so NFD/NFC twins of one name dedupe like the
    // exact duplicates above instead of two identical-looking keys.
    const name = String(rawName || '').trim().normalize('NFC') || `Team ${idx + 1}`;
    let key = name;
    let suffix = 2;
    while (Object.prototype.hasOwnProperty.call(map, key)) {
      key = `${name} (${suffix})`;
      suffix += 1;
    }
    // Team33 #3: defineProperty, not assignment — a team literally named
    // '__proto__' must become an own key (assignment would set the
    // prototype and the score would vanish from the payload/JSON).
    // Non-finite/negative scores are stored as 0, never NaN.
    const rawScore = tplNumber(safeScores[idx]);
    Object.defineProperty(map, key, {
      value: Number.isFinite(rawScore) ? Math.max(0, rawScore) : 0,
      enumerable: true,
      writable: true,
      configurable: true
    });
  });
  return map;
}

/**
 * Team33 #4: pure completion-payload builder for reportCompletion — the
 * one choke point every template game reports through. The caller's
 * `passed` is never trusted against the recomputed accuracy, and
 * score/maxScore are sanitised finite with score capped at maxScore, so
 * the payload can never contradict its own accuracy (passed:true at
 * 40%, NaN score, score above the declared max).
 */
export function buildTemplateCompletionPayload(
  params: {
    score: number;
    maxScore: number;
    passed: boolean;
    teamScores?: Record<string, number>;
  },
  rawAccuracy: number
): {
  score: number;
  maxScore: number;
  accuracy: number;
  passed: boolean;
  teamScores?: Record<string, number>;
} {
  const accuracyNum = tplNumber(rawAccuracy);
  const accuracy = Number.isFinite(accuracyNum)
    ? Math.min(100, Math.max(0, Math.floor(accuracyNum)))
    : 0;
  const maxScoreNum = tplNumber(params?.maxScore);
  const maxScore = Number.isFinite(maxScoreNum) && maxScoreNum > 0 ? maxScoreNum : 1;
  const scoreNum = tplNumber(params?.score);
  const rawScore = Number.isFinite(scoreNum) ? Math.max(0, scoreNum) : 0;
  let teamScores: Record<string, number> | undefined;
  if (params.teamScores && typeof params.teamScores === 'object') {
    teamScores = {};
    for (const [name, value] of Object.entries(params.teamScores)) {
      const n = tplNumber(value);
      Object.defineProperty(teamScores, name, {
        value: Number.isFinite(n) ? Math.max(0, n) : 0,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  }
  return {
    score: Math.min(rawScore, maxScore),
    maxScore,
    accuracy,
    passed: tplFlag(params?.passed) && accuracy >= TEMPLATE_GAME_PASS_THRESHOLD,
    ...(teamScores ? { teamScores } : {})
  };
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
  // Team33 #6: Infinity/NaN accuracy never shows victory.
  const acc = tplNumber(accuracy);
  const passed = Number.isFinite(acc) && acc >= TEMPLATE_GAME_PASS_THRESHOLD;
  return { passed, showVictory: passed };
}

/**
 * Army24 #9 (army-learning #2): whole-deck accuracy. The >=60% victory
 * rule's denominator is ALL questions in the deck, not only the ones
 * answered before hearts ran out — 3 correct + 2 wrong on a 10-question
 * deck is 30%, not 60%. Unanswered questions count as not correct,
 * exactly like the template recorder (Review16 #24). Attempts beyond the
 * deck (repeat wrong taps) still count, hence max(attempts, deck).
 */
export function computeWholeDeckAccuracy(
  correctAttempts: number,
  totalAttempts: number,
  totalQuestions?: number
): number {
  return computeTemplateGameAccuracy(
    correctAttempts,
    // R23 R17: NaN/Infinity deck size zeroed a passing accuracy.
    Math.max(tplNumber(totalAttempts) || 0,
      Number.isFinite(tplNumber(totalQuestions)) ? tplNumber(totalQuestions) : 0)
  );
}

/**
 * R15-17: running out of hearts/shields/mistakes ends the game, but it is
 * NOT an automatic failure — the >=60% victory rule applies to every
 * ending. Seven non-template games hardcoded passed:false on hearts-out,
 * so 7 correct + 3 wrong (70%) still failed. Army24 #9: the decision
 * uses whole-deck accuracy (pass the deck size as totalQuestions), the
 * same denominator the stored payload accuracy must use.
 */
export function decideHeartsOutGameEnd(
  correctAttempts: number,
  totalAttempts: number,
  totalQuestions?: number
): TemplateGameEndOutcome {
  return decideTemplateGameEnd(
    computeWholeDeckAccuracy(correctAttempts, totalAttempts, totalQuestions)
  );
}

/**
 * S7-60: true maximum score for the streak arcade games (BalloonPop,
 * WhackAMole), where the k-th consecutive correct answer earns
 * 100 + 25k points. The old fixed cap (items * 150) was exceeded by any
 * streak above 2, so best-score stats could pass 100%.
 */
export function computeStreakArcadeMaxScore(questionCount: number): number {
  // Review23 R5: Infinity count declared an Infinity max score.
  const qc = tplNumber(questionCount);
  const n = Number.isFinite(qc) ? Math.max(0, Math.floor(qc)) : 0;
  return n * 100 + 25 * ((n * (n + 1)) / 2);
}

/**
 * S7-60: true maximum score for WordNinja, where the k-th consecutive
 * correct slice earns 20 * min(4, k) points (old cap items * 40 was
 * exceeded from the third combo slice on).
 */
export function computeWordNinjaMaxScore(questionCount: number): number {
  // Review23 R5: Infinity count looped forever. Closed form:
  // 20+40+60+80 for the first four slices, then 80 each.
  const qc = tplNumber(questionCount);
  const n = Number.isFinite(qc) ? Math.max(0, Math.floor(qc)) : 0;
  if (n <= 4) return 20 * ((n * (n + 1)) / 2);
  return 200 + 80 * (n - 4);
}

/**
 * Review 14 #56: Space Defense pays 100 + 30k for the k-th consecutive
 * correct shot, so the old declared max (items * 150) was exceeded from
 * the second streak shot on. True attainable maximum for n targets.
 */
export function computeSpaceDefenseMaxScore(questionCount: number): number {
  const qc = tplNumber(questionCount);
  const n = Number.isFinite(qc) ? Math.max(0, Math.floor(qc)) : 0;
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
  return Math.min(ULTIMATE_TICTACTOE_MAX_SCORE, Math.max(0, Math.floor(tplNumber(rawScore)) || 0));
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
  const q = Math.floor(tplNumber(questionCount) || 0);
  if (q > 0) return Math.min(20, Math.max(2, q));
  const clean = String(difficulty || '').trim().toLowerCase();
  return ['easy', 'leicht', 'سهل'].includes(clean) ? 4
    : ['hard', 'schwer', 'صعب'].includes(clean) ? 8 : 6;
}

/** Review 14 #67: pick UI text by app language (ar / de / en fallback). */
export function pickGameText(language: string | undefined, ar: string, en: string, de: string): string {
  // R23 R17: locale variants ('ar-EG', 'de_DE', ' DE ') fell to English.
  const lang = String(language || '').trim().toLowerCase().split(/[-_]/)[0];
  return ['ar', 'arabic', 'العربية', 'عربي'].includes(lang) ? ar
    : ['de', 'deutsch', 'german', 'الألمانية'].includes(lang) ? de : en;
}

/**
 * Review 14 #66: Enter/Space activation for clickable game elements that
 * are not native buttons (balloons, cards, ships, moles, fruit).
 */
export function handleGameKeyActivate(
  event: { key: string; preventDefault: () => void },
  activate: () => void
): void {
  const key = String(event?.key || '');
  if (key === 'Enter' || key.toLowerCase() === 'enter' || key === ' '
    || key === 'Spacebar' || key.toLowerCase() === 'space') {
    event.preventDefault();
    activate();
  }
}

/** A question is playable only with >=2 choices and a correct one. */
export function isPlayableTemplateQuestion(q: {
  choices: Array<{ isCorrect: boolean }>;
}): boolean {
  // R23 R17: a null question/choices/choice row crashed the deck build.
  const choices = Array.isArray(q?.choices) ? q.choices.filter((c) => c && typeof c === 'object') : [];
  return choices.length >= 2 && choices.some((c) => tplFlag(c.isCorrect));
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
  const enableAudio = isGameAudioEnabled(gameConfig?.enableAudio);
  const enableSoundFx = isGameAudioEnabled(gameConfig?.enableSoundFx);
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
            // Army24 #1: never auto-speak/speaker-button the answer
            // (ar_to_de word, article, unmasked missing-letter word).
            speakText: resolveNonSpoilerSpeakText(q),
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
      // Team33 #4: sanitise at the shared choke point — passed must
      // agree with the recomputed accuracy, score capped at maxScore.
      onGameComplete({
        setId: set.id,
        gameMode,
        ...buildTemplateCompletionPayload(params, accuracy),
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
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
