import {
  HomeworkAppliedBonusCard,
  HomeworkBonusCardType,
  HomeworkGamificationSnapshot,
  HomeworkQuestionResponse
} from './homeworkTypes';
import { LernstudioSoundType } from './lernstudioAudioUtils';

// R23 R25: 'false'-string booleans scored as correct/answered and
// string snapshot numbers reset points/timer on restore.
const gamFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  (typeof v === 'string' &&
    ['true', 'yes', 'on', '1', 'نعم', 'أيوه', 'ايوه']
      .includes(v.normalize('NFKC').trim().toLowerCase()));
const gamNumber = (v: unknown): number =>
  typeof v === 'number' ? v
  // R23 R29: Arabic-Indic/Persian digit strings read as NaN, resetting
  // timers/decks/scores that arrived as '٩٠'.
  : typeof v === 'string' && v.trim()
    ? Number(v.normalize('NFKC').trim()
        .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
        .replace(',', '.'))
    : NaN;
// R23 R34: numeric ids dropped (question re-scored) and ZWSP twins
// counted as distinct processed ids.
const gamIdList = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v
        .filter((x) => typeof x === 'string' ||
          (typeof x === 'number' && Number.isFinite(x)))
        .map((x) => String(x).normalize('NFKC')
          .replace(/[\u200b-\u200f\ufeff]/g, '').trim())
        .filter(Boolean))]
    : [];
const gamHistory = (v: unknown): HomeworkAppliedBonusCard[] =>
  Array.isArray(v)
    ? v.filter((x): x is HomeworkAppliedBonusCard => Boolean(x) && typeof x === 'object')
    : [];

export const STREAK_TRIGGER_THRESHOLD = 10;
export const POINTS_CORRECT_ANSWER = 10;
export const POINTS_WRONG_ANSWER = 5;
export const DEFAULT_SECONDS_PER_QUESTION = 30;
export const MIN_QUIZ_TIMER_SECONDS = 120;
export const BONUS_CARD_COUNT_PER_ROUND = 6;

export type BonusCardTone = 'gold' | 'emerald' | 'violet' | 'sky' | 'cyan' | 'indigo' | 'rose' | 'amber';

export interface BonusCardDefinition {
  type: HomeworkBonusCardType;
  titleEn: string;
  titleAr: string;
  descriptionAr: string;
  effectBadgeAr: string;
  emoji: string;
  tone: BonusCardTone;
  weight: number;
  isPositive: boolean;
  pointsDelta: number;
  timeDeltaSeconds: number;
  doubleNextCorrect?: boolean;
  freezeSeconds?: number;
  slowMotionSeconds?: number;
  soundEffect: LernstudioSoundType;
}

/**
 * Centralized, configurable Bonus Card catalog.
 * Adjust weights, deltas, or labels here to rebalance rewards globally.
 * NOTE (UX batch, Q17): bonus-card rounds only ever give rewards — the old
 * penalty cards ('oops' −15 points, 'bad_luck' −10 points/−5s) were removed
 * from the deck. The 'oops' | 'bad_luck' members stay in the
 * HomeworkBonusCardType union only so previously-saved bonusHistory records
 * still type-check; they can never be drawn anymore.
 */
export const BONUS_CARD_DEFINITIONS: Record<
  Exclude<HomeworkBonusCardType, 'oops' | 'bad_luck'>,
  BonusCardDefinition
> = {
  gold_bonus: {
    type: 'gold_bonus',
    titleEn: 'Gold Bonus',
    titleAr: 'مكافأة ذهبية',
    descriptionAr: 'تُضاف 30 نقطة فوراً إلى رصيدك!',
    effectBadgeAr: '+30 نقطة',
    emoji: '🪙',
    tone: 'gold',
    weight: 14,
    isPositive: true,
    pointsDelta: 30,
    timeDeltaSeconds: 0,
    soundEffect: 'coin_drop'
  },
  lucky_card: {
    type: 'lucky_card',
    titleEn: 'Lucky Card',
    titleAr: 'بطاقة الحظ',
    descriptionAr: 'حصلت على 15 نقطة إضافية!',
    effectBadgeAr: '+15 نقطة',
    emoji: '🍀',
    tone: 'emerald',
    weight: 20,
    isPositive: true,
    pointsDelta: 15,
    timeDeltaSeconds: 0,
    soundEffect: 'powerup_gift'
  },
  double_points: {
    type: 'double_points',
    titleEn: 'Double Points',
    titleAr: 'نقاط مضاعفة ×2',
    descriptionAr: 'مضاعفة نقاط الإجابة الصحيحة القادمة (×2)!',
    effectBadgeAr: '×2 للسؤال القادم',
    emoji: '⚡',
    tone: 'violet',
    weight: 16,
    isPositive: true,
    pointsDelta: 0,
    timeDeltaSeconds: 0,
    doubleNextCorrect: true,
    soundEffect: 'powerup_star'
  },
  time_bonus: {
    type: 'time_bonus',
    titleEn: 'Time Bonus',
    titleAr: 'وقت إضافي',
    descriptionAr: 'تمت إضافة 20 ثانية إلى مؤقت الواجب!',
    effectBadgeAr: '+20 ثانية',
    emoji: '⏱️',
    tone: 'sky',
    weight: 16,
    isPositive: true,
    pointsDelta: 0,
    timeDeltaSeconds: 20,
    soundEffect: 'powerup_rocket'
  },
  time_freeze: {
    type: 'time_freeze',
    titleEn: 'Time Freeze',
    titleAr: 'تجميد المؤقت',
    descriptionAr: 'يتوقف المؤقت عن العد لمدة 5 ثوانٍ!',
    effectBadgeAr: 'تجميد 5 ثوانٍ',
    emoji: '❄️',
    tone: 'cyan',
    weight: 12,
    isPositive: true,
    pointsDelta: 0,
    timeDeltaSeconds: 0,
    freezeSeconds: 5,
    soundEffect: 'sonar_ping'
  },
  slow_motion: {
    type: 'slow_motion',
    titleEn: 'Slow Motion',
    titleAr: 'حركة بطيئة',
    descriptionAr: 'يصبح المؤقت أبطأ بنصف السرعة لمدة 10 ثوانٍ!',
    effectBadgeAr: 'إبطاء 10 ثوانٍ',
    emoji: '🐢',
    tone: 'indigo',
    weight: 10,
    isPositive: true,
    pointsDelta: 0,
    timeDeltaSeconds: 0,
    slowMotionSeconds: 10,
    soundEffect: 'bubble_wash'
  }
};

export const BONUS_CARD_LIST: BonusCardDefinition[] = Object.values(BONUS_CARD_DEFINITIONS);

export interface BonusCardInstance extends BonusCardDefinition {
  instanceId: string;
  slotIndex: number;
}

export interface PendingBonusRound {
  roundId: string;
  triggerQuestionId: string;
  triggerQuestionIndex: number;
  cards: BonusCardInstance[];
}

export interface HomeworkGamificationState {
  points: number;
  streak: number;
  maxStreak: number;
  doublePointsActive: boolean;
  timeRemainingSeconds: number;
  initialTimerSeconds: number;
  freezeRemainingSeconds: number;
  slowMotionRemainingSeconds: number;
  slowMotionTickParity: number;
  pendingBonusRound: PendingBonusRound | null;
  processedQuestionIds: string[];
  appliedBonusRoundIds: string[];
  bonusHistory: HomeworkAppliedBonusCard[];
}

export function computeDefaultQuizDurationSeconds(
  questionCount: number,
  timeLimitMinutes?: number
): number {
  // Review23 R6: Infinity questionCount / a huge synced time limit
  // made an effectively never-ending quiz timer. Cap at 24h.
  const limit = gamNumber(timeLimitMinutes);
  if (Number.isFinite(limit) && limit > 0) {
    return Math.min(86400, Math.max(30, Math.round(limit * 60)));
  }
  const countNum = gamNumber(questionCount);
  const safeCount = Number.isFinite(countNum)
    ? Math.max(1, Math.round(countNum)) : 1;
  return Math.min(86400, Math.max(MIN_QUIZ_TIMER_SECONDS, safeCount * DEFAULT_SECONDS_PER_QUESTION));
}

export function createInitialGamificationState(
  questionCount: number,
  timeLimitMinutes?: number
): HomeworkGamificationState {
  const initialTimerSeconds = computeDefaultQuizDurationSeconds(questionCount, timeLimitMinutes);
  return {
    points: 0,
    streak: 0,
    maxStreak: 0,
    doublePointsActive: false,
    timeRemainingSeconds: initialTimerSeconds,
    initialTimerSeconds,
    freezeRemainingSeconds: 0,
    slowMotionRemainingSeconds: 0,
    slowMotionTickParity: 0,
    pendingBonusRound: null,
    processedQuestionIds: [],
    appliedBonusRoundIds: [],
    bonusHistory: []
  };
}

export function toGamificationSnapshot(
  state: HomeworkGamificationState
): HomeworkGamificationSnapshot {
  // R23 R29: a junk/restored state persisted verbatim — string points,
  // doublePointsActive:'false', NaN/Infinity timers, and a bare-string
  // id list spread into single characters.
  const src: any = state && typeof state === 'object' ? state : {};
  const num = (v: unknown, fallback = 0) => {
    const n = gamNumber(v);
    return Number.isFinite(n) ? Math.max(0, n) : fallback;
  };
  return {
    points: num(src.points),
    streak: Math.floor(num(src.streak)),
    maxStreak: Math.floor(num(src.maxStreak)),
    doublePointsActive: gamFlag(src.doublePointsActive),
    timeRemainingSeconds: Math.min(86400, num(src.timeRemainingSeconds)),
    initialTimerSeconds: Math.min(86400, num(src.initialTimerSeconds, MIN_QUIZ_TIMER_SECONDS)),
    freezeRemainingSeconds: Math.min(86400, num(src.freezeRemainingSeconds)),
    slowMotionRemainingSeconds: Math.min(86400, num(src.slowMotionRemainingSeconds)),
    slowMotionTickParity: Math.abs(Math.floor(num(src.slowMotionTickParity))) % 2,
    processedQuestionIds: gamIdList(src.processedQuestionIds),
    appliedBonusRoundIds: gamIdList(src.appliedBonusRoundIds),
    bonusHistory: gamHistory(src.bonusHistory)
  };
}

export function restoreGamificationStateFromSnapshot(
  snapshot: Partial<HomeworkGamificationSnapshot> | null | undefined,
  fallbackQuestionCount: number,
  fallbackTimeLimitMinutes?: number,
  savedAtMs?: number
): HomeworkGamificationState {
  const base = createInitialGamificationState(fallbackQuestionCount, fallbackTimeLimitMinutes);
  if (!snapshot) return base;
  // B7: the timer must not freeze while the app is closed — subtract the
  // real time elapsed since the session was saved (savedAtMs), so a child
  // who closes the app for hours does not resume with the same seconds left.
  const savedAtNum = gamNumber(savedAtMs);
  const elapsedSeconds =
    Number.isFinite(savedAtNum) && savedAtNum > 0
      ? Math.max(0, Math.floor((Date.now() - savedAtNum) / 1000))
      : 0;
  // F1: closed-app time consumes freeze first, then slow-motion at
  // half rate, then plain time (mirrors tickGamificationTimer) —
  // deducting it all from the clock punished a frozen timer.
  // R23 R7: finite-but-absurd snapshot values (1e12s timer/freeze,
  // 1e15 points) restored verbatim — a never-ending quiz, and
  // advanceGamificationTimerBySeconds looped ~forever on them.
  // Cap timers at the same 24h as computeDefaultQuizDurationSeconds.
  const capTimer = (v: unknown, fallback: number) => {
    const n = gamNumber(v);
    return Number.isFinite(n) ? Math.min(86400, Math.max(0, n)) : fallback;
  };
  const rawFreeze = capTimer(snapshot.freezeRemainingSeconds, 0);
  const rawSlow = capTimer(snapshot.slowMotionRemainingSeconds, 0);
  const rawTime = capTimer(snapshot.timeRemainingSeconds, base.timeRemainingSeconds);
  let remainingElapsed = elapsedSeconds;
  const freezeAfter = Math.max(0, rawFreeze - remainingElapsed);
  remainingElapsed = Math.max(0, remainingElapsed - rawFreeze);
  const slowConsumed = Math.min(rawSlow, remainingElapsed);
  const slowAfter = rawSlow - slowConsumed;
  remainingElapsed -= slowConsumed;
  const timeAfter = Math.max(
    0,
    rawTime - Math.floor(slowConsumed / 2) - remainingElapsed
  );
  const streakNum = gamNumber(snapshot.streak);
  const restoredStreak = Number.isFinite(streakNum)
    ? Math.min(10000, Math.max(0, Math.floor(streakNum)))
    : base.streak;
  const pointsNum = gamNumber(snapshot.points);
  const maxStreakNum = gamNumber(snapshot.maxStreak);
  const initialNum = gamNumber(snapshot.initialTimerSeconds);
  const parityNum = gamNumber(snapshot.slowMotionTickParity);
  return {
    points: Number.isFinite(pointsNum) ? Math.min(1000000, Math.max(0, pointsNum)) : base.points,
    streak: restoredStreak,
    maxStreak: Math.max(
      restoredStreak,
      Number.isFinite(maxStreakNum)
        ? Math.min(10000, Math.max(0, Math.floor(maxStreakNum)))
        : base.maxStreak
    ),
    // Review23 R22: Boolean('false') restored a spent x2 card.
    doublePointsActive: gamFlag(snapshot.doublePointsActive),
    timeRemainingSeconds: timeAfter,
    initialTimerSeconds:
      Number.isFinite(initialNum)
        ? Math.min(86400, Math.max(30, initialNum))
        : base.initialTimerSeconds,
    freezeRemainingSeconds: freezeAfter,
    slowMotionRemainingSeconds: slowAfter,
    slowMotionTickParity:
      Number.isFinite(parityNum)
        ? Math.abs(Math.floor(parityNum)) % 2
        : 0,
    pendingBonusRound: null,
    processedQuestionIds: gamIdList(snapshot.processedQuestionIds),
    appliedBonusRoundIds: gamIdList(snapshot.appliedBonusRoundIds),
    bonusHistory: gamHistory(snapshot.bonusHistory)
  };
}

/**
 * Generates a balanced, shuffled deck of face-down cards using weighted sampling
 * without repeating card types inside a single round.
 */
export function generateBalancedBonusDeck(
  cardCount = BONUS_CARD_COUNT_PER_ROUND,
  rng: () => number = Math.random
): BonusCardInstance[] {
  const pool = [...BONUS_CARD_LIST];
  const chosen: BonusCardDefinition[] = [];
  // Review21: NaN cardCount made count NaN and returned an EMPTY deck
  // — a bonus round with no cards pauses the quiz timer forever.
  const countNum = gamNumber(cardCount);
  const safeCount = Number.isFinite(countNum) ? Math.floor(countNum) : BONUS_CARD_COUNT_PER_ROUND;
  const count = Math.max(3, Math.min(safeCount, pool.length));
  // Team7: a NaN/out-of-range rng corrupted the deck (shuffle index
  // NaN -> undefined card -> crash on card.type). Clamp every draw.
  const safeRng = () => {
    // R23 R29: a throwing rng crashed the bonus round outright.
    let v: unknown;
    try { v = typeof rng === 'function' ? rng() : NaN; } catch { v = NaN; }
    const n = gamNumber(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(0.999999, n)) : 0;
  };

  while (chosen.length < count && pool.length > 0) {
    const totalWeight = pool.reduce((sum, c) => sum + Math.max(1, c.weight), 0);
    let pick = safeRng() * totalWeight;
    let pickedIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      pick -= Math.max(1, pool[i].weight);
      if (pick <= 0) {
        pickedIdx = i;
        break;
      }
    }
    const [picked] = pool.splice(pickedIdx, 1);
    chosen.push(picked);
  }

  // Ensure at least 1 positive/reward card is always present
  if (!chosen.some((c) => c.isPositive) && chosen.length > 0) {
    chosen[0] = BONUS_CARD_DEFINITIONS.lucky_card;
  }

  // Fisher-Yates shuffle
  for (let i = chosen.length - 1; i > 0; i--) {
    const j = Math.floor(safeRng() * (i + 1));
    const tmp = chosen[i];
    chosen[i] = chosen[j];
    chosen[j] = tmp;
  }

  return chosen.map((def, idx) => ({
    ...def,
    instanceId: `card_${idx}_${def.type}`,
    slotIndex: idx
  }));
}

export interface AnswerGamificationTransition {
  nextState: HomeworkGamificationState;
  pointsDelta: number;
  doubledApplied: boolean;
  triggeredBonusRound: boolean;
  ignoredDuplicate: boolean;
}

/**
 * Processes an answered question idempotently:
 * - Ignores unanswered/skipped questions (no streak or score change).
 * - Ignores duplicate callbacks for an already-processed questionId.
 * - Awards +10 (or +20 if Double Points is active) on correct; -5 (clamped >= 0) on wrong.
 * - Triggers the Bonus Card Round when streak reaches 10 consecutive correct answers.
 */
export function applyAnswerGamification(
  state: HomeworkGamificationState,
  params: {
    questionId: string;
    questionIndex: number;
    isCorrect: boolean;
    isAnswered?: boolean;
    rng?: () => number;
  }
): AnswerGamificationTransition {
  const { questionIndex, rng = Math.random } = params;
  // R23 R25: 'false'-string flags; junk id lists spread into chars.
  const isCorrect = gamFlag(params.isCorrect);
  const isAnswered = params.isAnswered === undefined ? true : gamFlag(params.isAnswered);
  const processedIds = gamIdList(state.processedQuestionIds);
  const appliedIds = gamIdList(state.appliedBonusRoundIds);
  // R18: ' q1 ' then 'q1' scored twice — ids compare trimmed.
  const questionId = typeof params.questionId === 'string' ? params.questionId.trim() : '';

  if (!isAnswered || !questionId) {
    return {
      nextState: state,
      pointsDelta: 0,
      doubledApplied: false,
      triggeredBonusRound: false,
      ignoredDuplicate: false
    };
  }

  if (processedIds.includes(questionId)) {
    return {
      nextState: state,
      pointsDelta: 0,
      doubledApplied: false,
      triggeredBonusRound: false,
      ignoredDuplicate: true
    };
  }

  const nextProcessedIds = [...processedIds, questionId];

  if (!isCorrect) {
    const nextPoints = Math.max(0, state.points - POINTS_WRONG_ANSWER);
    const actualDelta = nextPoints - state.points;
    return {
      nextState: {
        ...state,
        points: nextPoints,
        streak: 0,
        // A17: a picked x2 card is consumed by the next answer, right or
        // wrong — it must not survive a wrong answer to double a later one.
        doublePointsActive: false,
        processedQuestionIds: nextProcessedIds
      },
      pointsDelta: actualDelta,
      doubledApplied: false,
      triggeredBonusRound: false,
      ignoredDuplicate: false
    };
  }

  const doubledApplied = gamFlag(state.doublePointsActive);
  const earned = doubledApplied ? POINTS_CORRECT_ANSWER * 2 : POINTS_CORRECT_ANSWER;
  const nextPoints = state.points + earned;
  const nextStreak = state.streak + 1;
  const nextMaxStreak = Math.max(state.maxStreak, nextStreak);

  const bonusRoundId = `bonus_${questionId}_${appliedIds.length + 1}`;
  const shouldTriggerBonus =
    nextStreak >= STREAK_TRIGGER_THRESHOLD &&
    !state.pendingBonusRound &&
    !appliedIds.includes(bonusRoundId);

  const nextPendingRound: PendingBonusRound | null = shouldTriggerBonus
    ? {
        roundId: bonusRoundId,
        triggerQuestionId: questionId,
        triggerQuestionIndex: questionIndex,
        cards: generateBalancedBonusDeck(BONUS_CARD_COUNT_PER_ROUND, rng)
      }
    : state.pendingBonusRound;

  return {
    nextState: {
      ...state,
      points: nextPoints,
      streak: nextStreak,
      maxStreak: nextMaxStreak,
      doublePointsActive: false,
      pendingBonusRound: nextPendingRound,
      processedQuestionIds: nextProcessedIds
    },
    pointsDelta: earned,
    doubledApplied,
    triggeredBonusRound: shouldTriggerBonus,
    ignoredDuplicate: false
  };
}

export interface BonusCardSelectionResult {
  nextState: HomeworkGamificationState;
  selectedCard: BonusCardInstance | null;
  alreadyApplied: boolean;
}

/**
 * Applies the selected Bonus Card effect immediately & exactly once,
 * records the applied roundId to block duplicate execution, clears pendingBonusRound,
 * and resets streak back to 0 so counting starts fresh.
 */
export function applyBonusCardSelection(
  state: HomeworkGamificationState,
  cardInstanceId: string,
  nowIso = new Date().toISOString()
): BonusCardSelectionResult {
  const round = state?.pendingBonusRound;
  const appliedIds = gamIdList(state?.appliedBonusRoundIds);
  // R23 R29: applied ids are trimmed by gamIdList but roundId was not —
  // a padded roundId re-applied its bonus (double points) every tap.
  const roundId = typeof round?.roundId === 'string' ? round.roundId.trim() : '';
  if (!round || !roundId || appliedIds.includes(roundId)) {
    return {
      nextState: state,
      selectedCard: null,
      alreadyApplied: true
    };
  }

  const wantedCard = typeof cardInstanceId === 'string' ? cardInstanceId.trim() : '';
  const card = (Array.isArray(round.cards) ? round.cards : [])
    .find((c) => c && typeof c.instanceId === 'string' && c.instanceId.trim() === wantedCard);
  if (!card) {
    return {
      nextState: state,
      selectedCard: null,
      alreadyApplied: false
    };
  }

  // R18: NaN card deltas poisoned points/timer to NaN forever.
  const finiteOr0 = (n: unknown) => {
    const v = gamNumber(n);
    return Number.isFinite(v) ? v : 0;
  };
  const nextPoints = Math.max(0, finiteOr0(state.points) + finiteOr0(card.pointsDelta));
  const nextTime = Math.max(0, finiteOr0(state.timeRemainingSeconds) + finiteOr0(card.timeDeltaSeconds));
  // R23 R29: doubleNextCorrect:'false' granted the x2 card.
  const nextDoublePoints = gamFlag(card.doubleNextCorrect) ? true : gamFlag(state.doublePointsActive);
  const freezeSecs = finiteOr0(card.freezeSeconds);
  const nextFreeze = freezeSecs > 0
    ? finiteOr0(state.freezeRemainingSeconds) + freezeSecs
    : state.freezeRemainingSeconds;
  const slowSecs = finiteOr0(card.slowMotionSeconds);
  const nextSlowMotion = slowSecs > 0
    ? finiteOr0(state.slowMotionRemainingSeconds) + slowSecs
    : state.slowMotionRemainingSeconds;

  const historyRecord: HomeworkAppliedBonusCard = {
    roundId,
    cardType: card.type,
    titleEn: card.titleEn,
    titleAr: card.titleAr,
    effectSummaryAr: card.effectBadgeAr,
    pointsDelta: nextPoints - finiteOr0(state.points),
    timeDeltaSeconds: nextTime - finiteOr0(state.timeRemainingSeconds),
    appliedAt: nowIso,
    triggerQuestionId: round.triggerQuestionId
  };

  return {
    nextState: {
      ...state,
      points: nextPoints,
      streak: 0,
      doublePointsActive: nextDoublePoints,
      timeRemainingSeconds: nextTime,
      freezeRemainingSeconds: nextFreeze,
      slowMotionRemainingSeconds: nextSlowMotion,
      pendingBonusRound: null,
      appliedBonusRoundIds: [...appliedIds, roundId],
      bonusHistory: [...gamHistory(state.bonusHistory), historyRecord]
    },
    selectedCard: card,
    alreadyApplied: false
  };
}

/**
 * S8-47: ends a pending bonus round without a card (skip button or the 30s
 * choosing timeout). The round is recorded as applied so it cannot retrigger
 * on the next answer, the streak resets like after a pick, and — critically —
 * pendingBonusRound clears so the quiz timer resumes.
 */
export function dismissPendingBonusRound(
  state: HomeworkGamificationState
): HomeworkGamificationState {
  const round = state?.pendingBonusRound;
  if (!round) return state;
  const appliedIds = gamIdList(state.appliedBonusRoundIds);
  const roundId = typeof round.roundId === 'string' ? round.roundId.trim() : '';
  return {
    ...state,
    streak: 0,
    pendingBonusRound: null,
    appliedBonusRoundIds: !roundId || appliedIds.includes(roundId)
      ? appliedIds
      : [...appliedIds, roundId]
  };
}

/**
 * S8-51: fingerprint of the generated question list (ordered ids + answers),
 * stored in the active session so a session saved against an older version
 * of the assignment is detected instead of merged into edited questions.
 */
export function computeHomeworkContentFingerprint(
  questions: Array<Record<string, any> & { id: string; correctAnswer?: string; options?: string[] }>
): string {
  // Review20 army19: id+answer+options missed prompt/type/tile/accepted
  // -answer edits — a session resumed against edited questions with
  // answers graded on the old content. Fingerprint every content field
  // that changes what the student sees or how it is graded (stable key
  // order, presentation-only fields excluded).
  const FIELDS = [
    'type', 'itemId', 'germanWord', 'arabicMeaning', 'promptMainText',
    'promptSubText', 'article', 'wordOnly', 'chars', 'missingIndex',
    'missingChar', 'missingIndices', 'expectedChars', 'expectedSyllables',
    'tileChoices', 'audioPromptText', 'verbId', 'infinitive', 'subject',
    'sentence', 'exerciseId', 'grammarType', 'acceptedAnswers',
    // F1: visibility/spacing/verb-ness change what is seen/graded.
    'hideGermanText', 'spaceBeforeIndices', 'isVerbQuestion'
  ];
  // Review23 R5: raw id/answer/options joined with |/;/= delimiters
  // collided — options ['a|b','c'] and ['a','b|c'] fingerprinted
  // identically, so a session resumed against edited options; a
  // null question entry also threw on q.id. JSON-encode every piece
  // (unambiguous) and tolerate junk entries.
  const material = JSON.stringify(
    (Array.isArray(questions) ? questions : []).map((q) => [
      q?.id ?? null,
      q?.correctAnswer ?? null,
      Array.isArray(q?.options) ? q.options : null,
      FIELDS.map((f) => (q?.[f] === undefined ? null : q[f]))
    ])
  );
  let hash = 5381;
  for (let i = 0; i < material.length; i++) {
    hash = ((hash << 5) + hash + material.charCodeAt(i)) >>> 0;
  }
  return `fp_${material.length}_${hash.toString(36)}`;
}

const FINGERPRINT_FIELDS = [
  'type', 'itemId', 'germanWord', 'arabicMeaning', 'promptMainText',
  'promptSubText', 'article', 'wordOnly', 'chars', 'missingIndex',
  'missingChar', 'missingIndices', 'expectedChars', 'expectedSyllables',
  'tileChoices', 'audioPromptText', 'verbId', 'infinitive', 'subject',
  'sentence', 'exerciseId', 'grammarType', 'acceptedAnswers',
  'hideGermanText', 'spaceBeforeIndices', 'isVerbQuestion'
];

function legacyFingerprint(
  questions: Array<Record<string, any> & { id: string; correctAnswer?: string; options?: string[] }>,
  full: boolean
): string {
  const material = (Array.isArray(questions) ? questions : [])
    .map((q) => {
      const base = `${q?.id}=${q?.correctAnswer || ''}[${(q?.options || []).join('|')}]`;
      if (!full) return base;
      const parts = FINGERPRINT_FIELDS.map((f) => {
        const v = q?.[f];
        return v === undefined ? '' : JSON.stringify(v);
      });
      return `${base}(${parts.join(',')})`;
    })
    .join(';');
  let hash = 5381;
  for (let i = 0; i < material.length; i++) {
    hash = ((hash << 5) + hash + material.charCodeAt(i)) >>> 0;
  }
  return `fp_${material.length}_${hash.toString(36)}`;
}

/**
 * True when a saved session fingerprint matches the current questions.
 * Also accepts the pre-army19 legacy material (id+answer+options) so
 * sessions saved before this build resume once instead of all
 * restarting on update; every new save writes the full fingerprint.
 */
export function matchesHomeworkContentFingerprint(
  savedFingerprint: string | undefined | null,
  questions: Array<Record<string, any> & { id: string; correctAnswer?: string; options?: string[] }>
): boolean {
  if (!savedFingerprint) return false;
  if (savedFingerprint === computeHomeworkContentFingerprint(questions)) return true;
  // Accept both pre-R5 materials (full-field and pre-army19) once.
  return (
    savedFingerprint === legacyFingerprint(questions, true) ||
    savedFingerprint === legacyFingerprint(questions, false)
  );
}

/**
 * Advances the homework countdown timer by 1 real second, respecting:
 * - Overlay pause (Bonus Card Round open) -> paused completely
 * - Time Freeze -> decrements freeze counter without deducting quiz time
 * - Slow Motion -> half speed (deducts 1 timer second every 2 real seconds)
 */
export function tickGamificationTimer(
  state: HomeworkGamificationState,
  isPausedForOverlay = false
): HomeworkGamificationState {
  // R18: direct tick on a NaN timer/parity kept NaN forever (only the
  // advance-by-seconds path sanitized). Finite-or-0, parity 0/1.
  const finiteOr0 = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
  if (![state.timeRemainingSeconds, state.freezeRemainingSeconds,
        state.slowMotionRemainingSeconds, state.slowMotionTickParity].every(Number.isFinite)) {
    state = {
      ...state,
      timeRemainingSeconds: finiteOr0(state.timeRemainingSeconds),
      freezeRemainingSeconds: finiteOr0(state.freezeRemainingSeconds),
      slowMotionRemainingSeconds: finiteOr0(state.slowMotionRemainingSeconds),
      slowMotionTickParity: Number.isFinite(state.slowMotionTickParity)
        ? Math.abs(Math.floor(state.slowMotionTickParity)) % 2 : 0
    };
  }
  // R23 R29: isPausedForOverlay:'false' (truthy string) froze the timer.
  if (gamFlag(isPausedForOverlay) || state.pendingBonusRound || state.timeRemainingSeconds <= 0) {
    return state;
  }

  if (state.freezeRemainingSeconds > 0) {
    return {
      ...state,
      freezeRemainingSeconds: Math.max(0, state.freezeRemainingSeconds - 1)
    };
  }

  if (state.slowMotionRemainingSeconds > 0) {
    const nextParity = (state.slowMotionTickParity + 1) % 2;
    const shouldDecrementTimer = nextParity === 0;
    return {
      ...state,
      slowMotionRemainingSeconds: Math.max(0, state.slowMotionRemainingSeconds - 1),
      slowMotionTickParity: nextParity,
      timeRemainingSeconds: shouldDecrementTimer
        ? Math.max(0, state.timeRemainingSeconds - 1)
        : state.timeRemainingSeconds
    };
  }

  return {
    ...state,
    timeRemainingSeconds: Math.max(0, state.timeRemainingSeconds - 1)
  };
}

/**
 * Review20 army19 (quiz timer throttling): background tabs throttle
 * setInterval to ~1/min (or suspend it), so ticking once per callback
 * froze the countdown while hidden. Advance by WALL-CLOCK elapsed
 * seconds instead, preserving freeze/slow-motion per-second semantics.
 */
export function advanceGamificationTimerBySeconds(
  state: HomeworkGamificationState,
  elapsedSeconds: number,
  isPausedForOverlay = false
): HomeworkGamificationState {
  // CrossC: sanitize non-finite timer fields up front — ticking a
  // NaN remaining time keeps it NaN forever (timer never ends).
  let next: HomeworkGamificationState =
    Number.isFinite(state.timeRemainingSeconds) &&
    Number.isFinite(state.freezeRemainingSeconds) &&
    Number.isFinite(state.slowMotionRemainingSeconds)
      ? state
      : {
          ...state,
          timeRemainingSeconds: Number.isFinite(state.timeRemainingSeconds)
            ? state.timeRemainingSeconds
            : 0,
          freezeRemainingSeconds: Number.isFinite(state.freezeRemainingSeconds)
            ? state.freezeRemainingSeconds
            : 0,
          slowMotionRemainingSeconds: Number.isFinite(state.slowMotionRemainingSeconds)
            ? state.slowMotionRemainingSeconds
            : 0
        };
  // Review21: the old 3600-step cap under-deducted any background
  // absence over an hour (a 2h time limit kept an hour it should
  // have lost). Bound the loop by what can still change instead:
  // freeze + slow-motion + at most 2 ticks per remaining second.
  // CrossC: a NaN/Infinity field (corrupt snapshot) made the bound
  // NaN/Infinity — steps NaN froze the timer, Infinity looped on
  // elapsed. Non-finite components count as 0.
  const finiteOr0 = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
  const maxUsefulSteps =
    finiteOr0(state.freezeRemainingSeconds) +
    finiteOr0(state.slowMotionRemainingSeconds) +
    2 * finiteOr0(state.timeRemainingSeconds) +
    1;
  const steps = Math.max(
    0,
    Math.min(
      maxUsefulSteps,
      Number.isFinite(gamNumber(elapsedSeconds)) ? Math.floor(gamNumber(elapsedSeconds)) : 0
    )
  );
  for (let i = 0; i < steps; i += 1) {
    const ticked = tickGamificationTimer(next, isPausedForOverlay);
    if (ticked === next) break;
    next = ticked;
    if (next.timeRemainingSeconds <= 0 && next.freezeRemainingSeconds <= 0) break;
  }
  return next;
}

export function formatHudTimer(totalSeconds: number): string {
  // R23 R7: Infinity rendered 'Infinity:NaN' on the quiz HUD.
  const totalNum = gamNumber(totalSeconds);
  const safe = Number.isFinite(totalNum)
    ? Math.min(86400, Math.max(0, Math.floor(totalNum))) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ============================================================================
// ACTIVE SESSION PERSISTENCE (Safe Refresh & Reconnection Restore)
// ============================================================================

export interface ActiveHomeworkSessionState {
  version: 1;
  assignmentId: string;
  submissionId: string;
  attemptNumber: number;
  studentName: string;
  selectedStudentId: string;
  openParticipantId: string;
  phase: 'teacher_study' | 'quiz';
  studyIndex: number;
  currentIdx: number;
  completedStudyPhase: boolean;
  startTime: string;
  responses: HomeworkQuestionResponse[];
  gamification: HomeworkGamificationState;
  updatedAtMs: number;
  // S8-49: timer state at save time — closed-app time is only deducted when
  // the countdown was actually running.
  untimedMode?: boolean;
  timerRunning?: boolean;
  // S8-51: fingerprint of the question list this session was saved against.
  contentFingerprint?: string;
}

const ACTIVE_HW_SESSION_PREFIX = 'gluck_hw_active_session_v1_';

function getActiveSessionStorageKey(assignmentId: string): string {
  return `${ACTIVE_HW_SESSION_PREFIX}${assignmentId.trim()}`;
}

export function saveActiveHomeworkSession(session: ActiveHomeworkSessionState): void {
  if (typeof window === 'undefined' || typeof session?.assignmentId !== 'string'
    || !session.assignmentId.trim()) return;
  try {
    // R23 R27: the key was trimmed but the stored assignmentId was
    // not — load's exact compare then rejected the session it had
    // just saved under a padded id, losing the resume.
    const clean = { ...session, assignmentId: session.assignmentId.trim() };
    localStorage.setItem(getActiveSessionStorageKey(clean.assignmentId), JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveHomeworkSession(assignmentId: string): ActiveHomeworkSessionState | null {
  if (typeof window === 'undefined' || !assignmentId) return null;
  try {
    const raw = localStorage.getItem(getActiveSessionStorageKey(assignmentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveHomeworkSessionState;
    if (!parsed || parsed.version !== 1
      || typeof parsed.assignmentId !== 'string'
      || parsed.assignmentId.trim() !== assignmentId.trim()) {
      return null;
    }
    parsed.assignmentId = parsed.assignmentId.trim();
    // Expire stale active sessions older than 24 hours. Review23 R5:
    // a future/junk updatedAtMs (clock skew, hand-edited storage)
    // made the age negative/NaN, so the session NEVER expired and a
    // days-old attempt kept resuming. Small clock skew is tolerated.
    const ageMs = Date.now() - parsed.updatedAtMs;
    if (
      typeof parsed.updatedAtMs !== 'number' ||
      !Number.isFinite(parsed.updatedAtMs) ||
      ageMs > 24 * 60 * 60 * 1000 ||
      ageMs < -5 * 60 * 1000
    ) {
      localStorage.removeItem(getActiveSessionStorageKey(assignmentId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearActiveHomeworkSession(assignmentId: string): void {
  if (typeof window === 'undefined' || !assignmentId) return;
  try {
    localStorage.removeItem(getActiveSessionStorageKey(assignmentId));
  } catch {
    // Ignore storage errors
  }
}
