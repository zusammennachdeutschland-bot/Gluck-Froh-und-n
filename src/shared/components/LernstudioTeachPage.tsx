import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LernstudioSet, LernstudioItem, LernstudioGameMode } from '../../types/lernstudio';
import { getLernstudioTranslations, getLocalizedSetTitle, getItemTranslation } from '../../utils/lernstudioTranslations';
import { speakGermanText, speakGermanTextAndWait, speakGermanTextSlow, stopGermanSpeech } from '../../utils/audioSpeechUtils';
import { playLernstudioSound } from '../../utils/lernstudioAudioUtils';
import { buildTeacherStudySpeechText, resolveVerbFromLernstudioItem } from '../verbEngine';
import {
  hasGrammarContent,
  getGrammarLessonExercises,
  evaluateNormalizedGrammarAnswer,
  getLocalizedGrammarField,
  shuffleGrammarExerciseForDisplay,
  isOrderingBankPieceUsed
} from '../grammarEngine';
import { getGameCompatibilityForSet } from '../lernstudioQuestionAdapter';
import { getItemPromptText } from '../lernstudioVocabularyAdapter';
import {
  Volume2,
  VolumeX,
  ChevronRight,
  ChevronLeft,
  BookOpen,
  CheckCircle2,
  XCircle,
  Trophy,
  Star,
  RotateCcw,
  Sparkles,
  Shuffle,
  GraduationCap,
  HelpCircle,
  Gamepad2,
  Lightbulb,
  Eye
} from 'lucide-react';
import { inAppConfirm } from '../inAppDialog';
import { overlayInHiddenBranch, visibleOverlayAbove } from '../backNavigation';

function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

interface Props {
  isOpen: boolean;
  set: LernstudioSet;
  language?: string;
  onClose: () => void;
  onLaunchGame?: (gameMode: LernstudioGameMode) => void;
  onOpenClassroomBoard?: () => void;
}

interface TrueFalseQuestion {
  targetItem: LernstudioItem;
  displayedItem: LernstudioItem;
  isMatch: boolean;
}

interface Choice2Question {
  targetItem: LernstudioItem;
  choices: LernstudioItem[];
}

interface ChoiceFullSetQuestion {
  targetItem: LernstudioItem;
  choices: LernstudioItem[];
}

/**
 * Review18 #40: multi-word phrases ("guten Morgen") produced an empty
 * space tile the student had to tap, and the missing-letter sequence
 * could include the space (an invisible slot). Spaces are never
 * tiles and never missing: letter stages work on letters only, the
 * missing sequence stays inside one word, and syllables are split
 * per word with blank entries dropped.
 */
export function teachLetterTiles(wordOnly: string): string[] {
  // R23 R13: NFC — NFD umlauts split into letter + combining-mark tiles.
  return (wordOnly || '').normalize('NFC').split('').filter((ch) => !/\s/.test(ch));
}

export function normalizeTeachSyllables(syllables: string[] | undefined | null): string[] {
  // R23 R16: NFD syllable tiles never matched the NFC word tiles.
  return (Array.isArray(syllables) ? syllables : [])
    .flatMap((syl) => String(syl || '').normalize('NFC').split(/\s+/))
    .map((syl) => syl.trim())
    .filter(Boolean);
}

export function pickTeachMissingSequenceIndices(
  wordOnly: string,
  seqLen: number,
  random: () => number = Math.random
): number[] {
  const chars = (wordOnly || '').normalize('NFC').split('');
  const isLetter = (ch: string) => /[a-zA-ZäöüÄÖÜß]/.test(ch);
  // R23 R16: Infinity seqLen looped forever (len-- stayed Infinity);
  // NaN length is no sequence; fractional lengths floor.
  if (Number.isNaN(seqLen)) return [];
  const maxLen = Number.isFinite(seqLen)
    ? Math.min(chars.length, Math.max(1, Math.floor(seqLen)))
    : chars.length;
  for (let len = maxLen; len >= 1; len--) {
    const starts: number[] = [];
    for (let i = 0; i + len <= chars.length; i++) {
      if (chars.slice(i, i + len).every(isLetter)) starts.push(i);
    }
    if (starts.length > 0) {
      // R23 R16: junk rng (negative/NaN/>1) indexed outside starts.
      const roll = random();
      const safeRoll = Number.isFinite(roll) ? Math.min(0.999999, Math.max(0, roll)) : 0;
      const start = starts[Math.min(starts.length - 1, Math.floor(safeRoll * starts.length))];
      return Array.from({ length: len }, (_, k) => start + k);
    }
  }
  return [];
}

export function splitGermanIntoSyllables(wordOnly: string): string[] {
  const phrase = (wordOnly || '').normalize('NFC').trim();
  if (/\s/.test(phrase)) {
    // Split each word separately — a chunk spanning the space carried
    // a leading/trailing blank into its tile.
    return phrase.split(/\s+/).flatMap((word) => splitGermanIntoSyllables(word));
  }
  const trimmed = phrase;
  if (trimmed.length <= 3) {
    if (trimmed.length <= 1) return [trimmed];
    return [trimmed.slice(0, 1), trimmed.slice(1)];
  }

  const vowelsRegex = /(ei|ai|au|äu|eu|ie|[aeiouäöüyAEIOUÄÖÜY])/gi;
  const vowelMatches: { index: number; text: string }[] = [];
  let match;
  while ((match = vowelsRegex.exec(trimmed)) !== null) {
    vowelMatches.push({ index: match.index, text: match[0] });
  }

  if (vowelMatches.length <= 1) {
    const mid = Math.max(2, Math.floor(trimmed.length / 2));
    return [trimmed.slice(0, mid), trimmed.slice(mid)];
  }

  const splitPoints: number[] = [0];
  for (let k = 0; k < vowelMatches.length - 1; k++) {
    const currVowelEnd = vowelMatches[k].index + vowelMatches[k].text.length;
    const nextVowelStart = vowelMatches[k + 1].index;
    const consLen = nextVowelStart - currVowelEnd;

    if (consLen <= 1) {
      splitPoints.push(currVowelEnd);
    } else {
      const splitPos = currVowelEnd + Math.floor(consLen / 2);
      splitPoints.push(splitPos);
    }
  }
  splitPoints.push(trimmed.length);

  const syllables: string[] = [];
  for (let i = 0; i < splitPoints.length - 1; i++) {
    const chunk = trimmed.slice(splitPoints[i], splitPoints[i + 1]);
    if (chunk) syllables.push(chunk);
  }
  return syllables.length > 0 ? syllables : [trimmed];
}

interface SyllableChoice {
  id: string;
  syllable: string;
}

interface SyllablePuzzleQuestion {
  targetItem: LernstudioItem;
  article: string;
  wordOnly: string;
  expectedSyllables: string[];
  choices: SyllableChoice[];
}

export function splitGermanArticleAndWord(german: string): { article: string; wordOnly: string } {
  const trimmed = (german || '').normalize('NFC').trim();
  const match = trimmed.match(/^(der|die|das)\s+(.+)$/i);
  if (match) {
    return { article: match[1], wordOnly: match[2] };
  }
  return { article: '', wordOnly: trimmed };
}

const GERMAN_DISTRACTOR_LETTERS = [
  'A', 'B', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'W', 'Z', 'Ä', 'Ö', 'Ü', 'ß'
];

// Digit keycap emoji (e.g. '2️⃣0️⃣' for "zwanzig") renders as broken "2≡0≡"
// glyphs in the Android WebView font: U+20E3 (combining enclosing keycap)
// has no colour-emoji glyph there and shows as horizontal bars. Render the
// plain digits in bold text instead — same meaning, readable everywhere.
const KEYCAP_SEQUENCE_RE = /([0-9#*])\uFE0F?\u20E3/g;
export function renderTeachEmoji(emoji: string | undefined): React.ReactNode {
  const value = emoji || '🇩🇪';
  if (!/[0-9#*]\uFE0F?\u20E3/.test(value)) return value;
  const digits = value.replace(KEYCAP_SEQUENCE_RE, '$1');
  return <span className="font-black tracking-wide">{digits}</span>;
}

// X-P2-12: per-question answer tracking for the teach page. A question is
// keyed per stage (`s2:0`, `s3:5`, …) or per grammar exercise (`gram:1`).
// "Previous" resets the visible answer state but must NOT reset the fact
// that the question was already answered: re-answering grants no stars a
// second time, and a correct answer after a wrong one is the moment the
// word leaves the review list. The map lives in a ref inside the component
// (synchronous reads — state would be stale inside the answer handlers);
// this pure decision is exported so tests can pin it without a DOM.
export type TeachAnswerOutcome = 'correct' | 'wrong';

export interface TeachReanswerDecision {
  /** True only for the very first answer to this question — only then do stars change. */
  firstAnswer: boolean;
  /** True when a question first answered wrong is now answered correctly. */
  wasWrongBefore: boolean;
}

export function resolveTeachReanswer(
  answered: Map<string, TeachAnswerOutcome>,
  questionKey: string,
  correct: boolean
): TeachReanswerDecision {
  const prev = answered.get(questionKey);
  if (!prev) {
    answered.set(questionKey, correct ? 'correct' : 'wrong');
    return { firstAnswer: true, wasWrongBefore: false };
  }
  if (prev === 'wrong' && correct) {
    answered.set(questionKey, 'correct');
    return { firstAnswer: false, wasWrongBefore: true };
  }
  return { firstAnswer: false, wasWrongBefore: false };
}

/** Pure removal of one word from the stage-9 review list (X-P2-12). */
export function removeTeachWrongItem(
  wrongItems: LernstudioItem[],
  itemId: string
): LernstudioItem[] {
  return wrongItems.filter((w) => w.id !== itemId);
}

/**
 * S7-51: answered-map key for a vocab stage question. Keyed by stage +
 * ITEM id, never by question index: stage changes and the shuffle button
 * reshuffle question order, so an index key let a different word inherit
 * another word's outcome (no stars for a first answer, wrong words never
 * returning to the review list).
 */
export function teachQuestionKey(stage: number, itemId: string): string {
  return `s${stage}:${itemId}`;
}

/**
 * S7-55: stage-3 fallback distractor for a one-item set. It must carry
 * its OWN id — spreading the target kept the target id, so tapping the
 * fake "other" option was judged correct (+100, auto-advance) and React
 * saw duplicate keys.
 */
export function makeTeachPlaceholderDistractor(
  target: LernstudioItem
): LernstudioItem {
  return {
    ...target,
    id: `${target.id}__placeholder_other`,
    german: target.german + ' (آخرى)',
    arabic: 'اختيار آخر'
  };
}

/**
 * S7-56: retry-round distractors with the same dedupe the stages got on
 * 2026-12-08 — no synonyms of the target (isValidTeachDistractor) and no
 * repeated German text among the options. Caller shuffles `items` first
 * for randomness; this picker is deterministic.
 */
export function pickTeachRetryDistractors(
  target: LernstudioItem,
  items: LernstudioItem[],
  language: string = 'ar',
  limit: number = 3
): LernstudioItem[] {
  // R23 R16: limit 0 still picked one; NaN limit picked the pool.
  const safeLimit = Number.isNaN(limit) ? 3 : Math.floor(limit);
  if (safeLimit <= 0) return [];
  const seenGerman = new Set<string>([normalizeTeachChoiceText(target.german)]);
  const picked: LernstudioItem[] = [];
  for (const candidate of items) {
    if (!isValidTeachDistractor(target, candidate, language)) continue;
    const germanKey = normalizeTeachChoiceText(candidate.german);
    if (!germanKey || seenGerman.has(germanKey)) continue;
    seenGerman.add(germanKey);
    picked.push(candidate);
    if (picked.length >= safeLimit) break;
  }
  return picked;
}

interface MissingLetterQuestion {
  targetItem: LernstudioItem;
  article: string;
  wordOnly: string;
  chars: string[];
  missingIndex: number;
  missingChar: string;
  choices: string[];
}

interface MissingSeqChoice {
  id: string;
  char: string;
}

interface MissingSeqQuestion {
  targetItem: LernstudioItem;
  article: string;
  wordOnly: string;
  chars: string[];
  missingIndices: number[];
  expectedChars: string[];
  choices: MissingSeqChoice[];
}

interface WordCompleteChoice {
  id: string;
  char: string;
}

interface WordCompleteQuestion {
  targetItem: LernstudioItem;
  article: string;
  wordOnly: string;
  targetChars: string[];
  choices: WordCompleteChoice[];
}

// Stage 8 (complete-the-word) progress, kept in a ref inside the component
// and mirrored into state only for rendering. The handler must read/write
// this synchronously: reading the slot index / used-tile ids from the
// render closure meant a second tap that arrived before React committed
// the first tap's state (fast tapping, or a double-fired tap on the same
// tile in the Android WebView) was judged against the PREVIOUS slot.
// E.g. "das Mittagessen" with "Mittag" filled: tapping G and then E in
// quick succession judged E against slot 5 ('g') and locked the question
// as wrong (-25) even though the entered prefix and the next letter were
// both correct. Duplicate letters suffer the same way: the two S tiles
// are separate occurrences, but with stale slot/used state the second S
// tap overwrote the first S tap's progress (its tile id was lost from the
// used list and the slot fell one behind), so the following correct
// letter was judged against an 's' slot and locked as wrong — the second
// S effectively counted wrong although both S letters are valid. A
// double-fired tap on an already-used tile likewise re-judged that tile
// against the next slot instead of being ignored.
// This pure transition is exported so tests can pin it without a DOM:
// duplicate letters are distinct tiles (matched by id, compared by letter,
// case-insensitively), a genuinely wrong letter still locks the question,
// and completing the word locks it too (no extra taps before advancing).
export interface WordCompleteProgress {
  slotIndex: number;
  filledChars: string[];
  usedChoiceIds: string[];
  locked: boolean;
}

export const emptyWordCompleteProgress = (): WordCompleteProgress => ({
  slotIndex: 0,
  filledChars: [],
  usedChoiceIds: [],
  locked: false
});

export type WordCompleteChoiceOutcome = 'ignored' | 'correct' | 'complete' | 'wrong';

export function applyWordCompleteChoice(
  progress: WordCompleteProgress,
  targetChars: string[],
  choice: WordCompleteChoice
): { outcome: WordCompleteChoiceOutcome; progress: WordCompleteProgress } {
  if (progress.locked || progress.usedChoiceIds.includes(choice.id)) {
    return { outcome: 'ignored', progress };
  }
  const expectedChar = targetChars[progress.slotIndex];
  if (!expectedChar) {
    return { outcome: 'ignored', progress };
  }
  // R23 R16: NFD tile (o + combining diaeresis) judged wrong vs NFC ö.
  if (choice.char.normalize('NFC').toUpperCase() !== expectedChar.normalize('NFC').toUpperCase()) {
    return { outcome: 'wrong', progress: { ...progress, locked: true } };
  }
  const nextSlotIndex = progress.slotIndex + 1;
  const complete = nextSlotIndex >= targetChars.length;
  return {
    outcome: complete ? 'complete' : 'correct',
    progress: {
      slotIndex: nextSlotIndex,
      filledChars: [...progress.filledChars, expectedChar],
      usedChoiceIds: [...progress.usedChoiceIds, choice.id],
      locked: complete
    }
  };
}

// Stage 5 (syllable puzzle) and stage 7 (consecutive missing letters) had
// the identical stale-closure tap judging as stage 8: the handlers read
// the step index / used-tile ids from the render closure, so a tap that
// arrived before the previous tap's state committed was judged against
// the PREVIOUS slot — with duplicate syllables ("Ba-na-na") or duplicate
// missing letters ("Mittag-ess-en" -> S,S) the second identical tile
// overwrote the first tap's progress and the next correct tile locked
// the question as wrong. Same fix as stage 8: progress lives in a ref
// updated synchronously through this pure transition; state mirrors it
// for rendering. Duplicate tiles are distinct occurrences (matched by
// id, compared by value); a genuinely wrong tile still locks.
export interface SequenceChoiceProgress {
  stepIndex: number;
  filled: string[];
  usedChoiceIds: string[];
  locked: boolean;
}

export const emptySequenceChoiceProgress = (): SequenceChoiceProgress => ({
  stepIndex: 0,
  filled: [],
  usedChoiceIds: [],
  locked: false
});

export function applySequenceChoice(
  progress: SequenceChoiceProgress,
  expected: string[],
  choice: { id: string; value: string },
  caseInsensitive: boolean = false
): { outcome: WordCompleteChoiceOutcome; progress: SequenceChoiceProgress } {
  if (progress.locked || progress.usedChoiceIds.includes(choice.id)) {
    return { outcome: 'ignored', progress };
  }
  const expectedValue = expected[progress.stepIndex];
  if (!expectedValue) {
    return { outcome: 'ignored', progress };
  }
  const isMatch = caseInsensitive
    ? choice.value.normalize('NFC').toUpperCase() === expectedValue.normalize('NFC').toUpperCase()
    : choice.value.normalize('NFC') === expectedValue.normalize('NFC');
  if (!isMatch) {
    return { outcome: 'wrong', progress: { ...progress, locked: true } };
  }
  const nextStepIndex = progress.stepIndex + 1;
  const complete = nextStepIndex >= expected.length;
  return {
    outcome: complete ? 'complete' : 'correct',
    progress: {
      stepIndex: nextStepIndex,
      filled: [...progress.filled, expectedValue],
      usedChoiceIds: [...progress.usedChoiceIds, choice.id],
      locked: complete
    }
  };
}

function normalizeTeachChoiceText(text: string | undefined | null): string {
  // R23 R16: NFC — an NFD twin of the target passed as a distractor.
  return String(text || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * A stage 2/3 distractor must differ from the target in German text AND
 * in meaning: filtering by id alone let a duplicated set entry (same
 * German word, or a synonym with the same meaning) appear as a second
 * identical/correct-looking option that was judged wrong — or, in the
 * true/false stage, made a "false" pairing actually true.
 */
export function isValidTeachDistractor(
  target: LernstudioItem,
  candidate: LernstudioItem,
  language: string = 'ar'
): boolean {
  if (!target || !candidate || candidate.id === target.id) return false;
  if (
    normalizeTeachChoiceText(candidate.german) ===
    normalizeTeachChoiceText(target.german)
  ) {
    return false;
  }
  const targetMeaning = normalizeTeachChoiceText(getItemPromptText(target, language));
  if (
    targetMeaning &&
    normalizeTeachChoiceText(getItemPromptText(candidate, language)) === targetMeaning
  ) {
    return false;
  }
  return true;
}

/**
 * Stage 4 choices: the whole set, minus entries that duplicate the
 * target's German text or meaning (identical/synonym options judged
 * wrong) and minus repeated German texts among the distractors.
 */
export function dedupeTeachChoices(
  target: LernstudioItem,
  items: LernstudioItem[],
  language: string = 'ar'
): LernstudioItem[] {
  const seenGerman = new Set<string>();
  const seenIds = new Set<string>();
  const result: LernstudioItem[] = [];
  for (const item of items || []) {
    // R23 R16: null rows crashed; a second row reusing the target id
    // (different word) stayed as a second correct-id option.
    if (!item || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (item.id !== target.id && !isValidTeachDistractor(target, item, language)) {
      continue;
    }
    const germanKey = normalizeTeachChoiceText(item.german);
    if (germanKey && seenGerman.has(germanKey)) continue;
    if (germanKey) seenGerman.add(germanKey);
    result.push(item);
  }
  return result;
}

export const LernstudioTeachPage: React.FC<Props> = ({
  isOpen,
  set,
  language = 'ar',
  onClose,
  onLaunchGame,
  onOpenClassroomBoard
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displaySetTitle = getLocalizedSetTitle(set, language);

  const STORAGE_KEY = `lernstudio_teach_progress_${set?.id || 'default'}`;
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const vocabAvailable = Boolean(set?.items && set.items.length > 0);
  const grammarAvailable = Boolean(set && hasGrammarContent(set));

  // State
  const [teachViewMode, setTeachViewMode] = useState<'vocab' | 'grammar'>(
    !vocabAvailable && grammarAvailable ? 'grammar' : 'vocab'
  );
  const [grammarTab, setGrammarTab] = useState<'rules' | 'examples' | 'practice' | 'games'>('rules');
  const [grammarExIndex, setGrammarExIndex] = useState<number>(0);
  const [grammarUserAnswer, setGrammarUserAnswer] = useState<string>('');
  const [grammarOrderTokens, setGrammarOrderTokens] = useState<string[]>([]);
  const [grammarHintVisible, setGrammarHintVisible] = useState<boolean>(false);
  const [grammarAnswerRevealed, setGrammarAnswerRevealed] = useState<boolean>(false);
  const [grammarFeedback, setGrammarFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null);
  const [grammarSubmitted, setGrammarSubmitted] = useState<boolean>(false);
  const [grammarScore, setGrammarScore] = useState<{ correct: number; totalAttempted: number }>({ correct: 0, totalAttempted: 0 });
  const [expandedRuleIds, setExpandedRuleIds] = useState<Record<string, boolean>>({});

  const [currentStage, setCurrentStage] = useState<number>(1);
  const [stageQuestionIndex, setStageQuestionIndex] = useState<number>(0);
  const [completedStages, setCompletedStages] = useState<number[]>([]);
  const [stars, setStars] = useState<number>(0);
  const [shuffleKey, setShuffleKey] = useState<number>(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [hideTranslation, setHideTranslation] = useState<boolean>(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const ttsErrorTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Exercise interaction state
  const [selectedAnswer, setSelectedAnswer] = useState<string | boolean | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState<boolean>(false);
  const [isCorrectAnswer, setIsCorrectAnswer] = useState<boolean | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');
  const [isSpeakingFeedback, setIsSpeakingFeedback] = useState<boolean>(false);

  // Q25: words answered wrong across stages 2–8. Reviewed on stage 9 with a
  // practice-only retry round ("اتدرب على الكلمات دي") — corrected answers
  // in the retry round do NOT change stars (Q32).
  const [wrongItems, setWrongItems] = useState<LernstudioItem[]>([]);
  const [retryItems, setRetryItems] = useState<LernstudioItem[] | null>(null);
  const [retryIndex, setRetryIndex] = useState(0);
  const [retrySelectedId, setRetrySelectedId] = useState<string | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null);
  const [retryFinishedClean, setRetryFinishedClean] = useState(false);
  const retryRemainingIdsRef = useRef<Set<string>>(new Set());
  const recordWrongItem = (item: LernstudioItem) => {
    setWrongItems((prev) => (prev.some((w) => w.id === item.id) ? prev : [...prev, item]));
  };

  const removeWrongItem = (itemId: string) => {
    setWrongItems((prev) => removeTeachWrongItem(prev, itemId));
  };

  // X-P2-12/S7-51: answered questions per stage, keyed `s<stage>:<itemId>`
  // (vocab stages 2–8) or `gram:<exerciseId>` (grammar practice) — by item,
  // not by shuffled question index. "Previous"
  // resets the visible answer state but never clears this map, so a
  // re-answer after Previous grants no stars a second time. A correct
  // answer after a wrong one also removes the word from the review list.
  const answeredQuestionsRef = useRef<Map<string, TeachAnswerOutcome>>(new Map());
  const applyTeachAnswer = (
    questionKey: string,
    correct: boolean,
    item: LernstudioItem
  ): TeachReanswerDecision => {
    const decision = resolveTeachReanswer(answeredQuestionsRef.current, questionKey, correct);
    if (decision.wasWrongBefore) removeWrongItem(item.id);
    return decision;
  };

  const clearAutoAdvanceTimer = () => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  };

  // Always reset to Stage 1 / default view mode and start fresh when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const hasVocab = Boolean(set?.items && set.items.length > 0);
    const hasGrammar = Boolean(set && hasGrammarContent(set));
    setTeachViewMode(!hasVocab && hasGrammar ? 'grammar' : 'vocab');
    setGrammarTab('rules');
    setGrammarExIndex(0);
    setGrammarUserAnswer('');
    setGrammarOrderTokens([]);
    setGrammarHintVisible(false);
    setGrammarAnswerRevealed(false);
    setGrammarFeedback(null);
    setGrammarSubmitted(false);
    setGrammarScore({ correct: 0, totalAttempted: 0 });
    setExpandedRuleIds({});

    setCurrentStage(1);
    setStageQuestionIndex(0);
    setCompletedStages([]);
    setStars(0);
    setHideTranslation(false);
    setTtsError(null);
    setSelectedAnswer(null);
    setIsAnswerSubmitted(false);
    setIsCorrectAnswer(null);
    setFeedbackMessage('');
    setWrongItems([]);
    setRetryItems(null);
    setRetryIndex(0);
    setRetrySelectedId(null);
    setRetryFeedback(null);
    setRetryFinishedClean(false);
    retryRemainingIdsRef.current = new Set();
    answeredQuestionsRef.current = new Map();
    clearAutoAdvanceTimer();
    try {
      if (set?.id) {
        localStorage.removeItem(`lernstudio_teach_progress_${set.id}`);
      }
    } catch {
      // storage cleanup
    }
  }, [isOpen, set?.id]);

  // Clean timer on unmount or modal close
  useEffect(() => {
    return () => {
      clearAutoAdvanceTimer();
      stopGermanSpeech();
    };
  }, []);

  // Army-learning #6: teach progress was write-only (saved every step,
  // deleted on open, read nowhere) — orphan keys pressured the already
  // full localStorage. Writes removed; open/reset still clear old keys.

  const handleResetProgress = async () => {
    // Q23: one tap used to wipe all teach progress — confirm first.
    if (
      !(await inAppConfirm('هتمسح كل تقدم الدرس ده وتبدأ من الأول؟ مش هتقدر ترجع التقدم بعد المسح.'))
    ) {
      return;
    }
    clearAutoAdvanceTimer();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      // ignore
    }
    setCurrentStage(1);
    setStageQuestionIndex(0);
    setCompletedStages([]);
    setStars(0);
    setSelectedAnswer(null);
    setIsAnswerSubmitted(false);
    setIsCorrectAnswer(null);
    setFeedbackMessage('');
    setWrongItems([]);
    setRetryItems(null);
    setRetryIndex(0);
    setRetrySelectedId(null);
    setRetryFeedback(null);
    setRetryFinishedClean(false);
    retryRemainingIdsRef.current = new Set();
    // S7-51: a full reset starts the lesson over — without clearing the
    // answered map, re-answering granted no stars and wrong words never
    // returned to the review list.
    answeredQuestionsRef.current = new Map();
    setGrammarExIndex(0);
    setGrammarUserAnswer('');
    setGrammarOrderTokens([]);
    setGrammarHintVisible(false);
    setGrammarAnswerRevealed(false);
    setGrammarFeedback(null);
    setGrammarSubmitted(false);
    setGrammarScore({ correct: 0, totalAttempted: 0 });
    setShuffleKey((k) => k + 1);
  };

  const items = useMemo(() => (Array.isArray(set?.items) ? set.items : []), [set?.items]);
  // R15-14: stored grammar options put the correct answer first — shuffle
  // per exercise + Teach session (shuffleKey) so position varies.
  const grammarExercises = useMemo(
    () =>
      set
        ? getGrammarLessonExercises(set).map((ex) =>
            shuffleGrammarExerciseForDisplay(ex, `${set.id}_teach_${shuffleKey}`)
          )
        : [],
    [set, shuffleKey]
  );

  // Q25 retry round: multiple-choice over the wrong words only (practice —
  // no stars change, Q32). Distractors come from the rest of the set.
  const retryOptions = useMemo(() => {
    if (!retryItems || retryItems.length === 0) return [] as LernstudioItem[];
    const target = retryItems[retryIndex % retryItems.length];
    if (!target) return [] as LernstudioItem[];
    const distractors = pickTeachRetryDistractors(target, shuffleArray(items), language, 3);
    return shuffleArray([target, ...distractors]);
  }, [retryItems, retryIndex, items, language]);

  const startRetryRound = () => {
    if (wrongItems.length === 0) return;
    retryRemainingIdsRef.current = new Set(wrongItems.map((w) => w.id));
    setRetryItems([...wrongItems]);
    setRetryIndex(0);
    setRetrySelectedId(null);
    setRetryFeedback(null);
    setRetryFinishedClean(false);
  };

  const advanceRetry = () => {
    if (!retryItems) return;
    clearAutoAdvanceTimer();
    if (retryIndex + 1 < retryItems.length) {
      setRetryIndex((i) => i + 1);
      setRetrySelectedId(null);
      setRetryFeedback(null);
    } else {
      const remaining = retryItems.filter((it) => retryRemainingIdsRef.current.has(it.id));
      setWrongItems(remaining);
      setRetryItems(null);
      setRetrySelectedId(null);
      setRetryFeedback(null);
      setRetryFinishedClean(remaining.length === 0);
    }
  };

  const handleRetryAnswer = (chosen: LernstudioItem) => {
    if (!retryItems || retrySelectedId) return;
    const target = retryItems[retryIndex % retryItems.length];
    if (!target) return;
    const correct = chosen.id === target.id;
    setRetrySelectedId(chosen.id);
    if (correct) {
      retryRemainingIdsRef.current.delete(target.id);
      if (soundEnabled) playLernstudioSound('correct');
      setRetryFeedback({ isCorrect: true, message: `صح! ${target.german} = ${target.arabic} 👏` });
      clearAutoAdvanceTimer();
      autoAdvanceTimerRef.current = setTimeout(() => advanceRetry(), 1100);
    } else {
      if (soundEnabled) playLernstudioSound('wrong');
      setRetryFeedback({
        isCorrect: false,
        message: `الإجابة الصحيحة هي: ${target.german} (${target.arabic})`
      });
    }
  };

  // TTS has no success signal (speakGermanText resolves void even when the
  // engine is missing), so surface a visible warning instead of failing silently.
  const showTtsError = (message: string) => {
    setTtsError(message);
    if (ttsErrorTimerRef.current) clearTimeout(ttsErrorTimerRef.current);
    ttsErrorTimerRef.current = setTimeout(() => setTtsError(null), 5000);
  };

  // German Speech Synthesis (Android & Mobile Cross-Platform)
  const handleSpeakGerman = async (text: string, slow = false) => {
    if (!soundEnabled) return;
    const isNative =
      typeof window !== 'undefined' &&
      (((window as any).Capacitor?.isNativePlatform?.() as boolean | undefined) ||
        window.location.protocol === 'capacitor:' ||
        window.location.protocol === 'file:');
    if (!isNative && typeof window !== 'undefined' && !('speechSynthesis' in window)) {
      showTtsError('تعذّر النطق: لا يوجد محرك نطق ألماني على هذا الجهاز — فعّل حزمة الصوت الألماني (Text-to-Speech) من إعدادات الجهاز.');
    }
    try {
      if (slow) {
        speakGermanTextSlow(text);
      } else {
        await speakGermanText(text);
      }
    } catch {
      showTtsError('تعذّر النطق الألماني — تحقق من إعدادات الصوت (Text-to-Speech) على جهازك.');
    }
  };

  // Coloured article badge (der/die/das + Arabic gender), copied from the
  // HomeworkPlayer study card so the article is taught explicitly, not
  // buried inside the word text.
  const articleBadgeClass = (article?: 'der' | 'die' | 'das') =>
    article === 'der'
      ? 'bg-sky-500/10 border-sky-500/30 text-sky-600 dark:text-sky-400'
      : article === 'die'
      ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
      : article === 'das'
      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
      : 'bg-surface-hover border-surface-border text-text-muted';
  const articleBadgeLabel = (article?: 'der' | 'die' | 'das') =>
    article === 'der' ? 'der (مذكر)' : article === 'die' ? 'die (مؤنث)' : article === 'das' ? 'das (محايد)' : '';

  // Generate Questions for Stage 2 (True / False) - Randomized questions and non-predictable True/False answers
  const stage2Questions = useMemo<TrueFalseQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    // Create a balanced pool of true/false (approximately 50% each) and shuffle thoroughly
    const matchPool: boolean[] = [];
    const half = Math.ceil(shuffledTargets.length / 2);
    for (let i = 0; i < shuffledTargets.length; i++) {
      matchPool.push(i < half);
    }
    const shuffledMatches = shuffleArray<boolean>(matchPool);

    return shuffledTargets.map((target: LernstudioItem, idx: number) => {
      let isMatch = items.length === 1 ? true : shuffledMatches[idx];
      let displayed: LernstudioItem = target;
      if (!isMatch) {
        const distractors = items.filter((it) => isValidTeachDistractor(target, it, language));
        if (distractors.length > 0) {
          displayed = distractors[Math.floor(Math.random() * distractors.length)];
        } else {
          // No genuinely different item to show: the pairing is true.
          isMatch = true;
        }
      }
      return { targetItem: target, displayedItem: displayed, isMatch };
    });
  }, [items, shuffleKey, language]);

  // Generate Questions for Stage 3 (2 Options Choice) - Randomized question order and choices
  const stage3Questions = useMemo<Choice2Question[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const distractors = items.filter((it) => isValidTeachDistractor(target, it, language));
      const distractor: LernstudioItem =
        distractors.length > 0
          ? distractors[Math.floor(Math.random() * distractors.length)]
          : makeTeachPlaceholderDistractor(target);

      const choices = shuffleArray<LernstudioItem>([target, distractor]);
      return { targetItem: target, choices };
    });
  }, [items, shuffleKey, language]);

  // Generate Questions for Stage 4 (Full Set Choice)
  const stage4Questions = useMemo<ChoiceFullSetQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const choices = shuffleArray<LernstudioItem>(dedupeTeachChoices(target, items, language));
      return { targetItem: target, choices };
    });
  }, [items, shuffleKey, language]);

  // Generate Questions for Stage 5 (Silben zusammensetzen - Syllable Puzzle)
  const syllableQuestions = useMemo<SyllablePuzzleQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const { article, wordOnly } = splitGermanArticleAndWord(target.german);
      const storedSyllables = normalizeTeachSyllables(
        Array.isArray(target.syllables) ? target.syllables : []
      );
      const expectedSyllables = storedSyllables.length >= 2
        ? storedSyllables
        : splitGermanIntoSyllables(wordOnly);

      const choices: SyllableChoice[] = shuffleArray(
        expectedSyllables.map((syl, idx) => ({
          id: `syl_${idx}_${syl}_${Math.random().toString(36).substring(2, 6)}`,
          syllable: syl
        }))
      );

      return {
        targetItem: target,
        article,
        wordOnly,
        expectedSyllables,
        choices
      };
    });
  }, [items, shuffleKey]);

  // Generate Questions for Stage 6 (Fehlender Buchstabe - One Missing Letter)
  const stage5Questions = useMemo<MissingLetterQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const { article, wordOnly } = splitGermanArticleAndWord(target.german);
      const letters = wordOnly.split('');
      const validIndices: number[] = [];
      for (let i = 0; i < letters.length; i++) {
        if (/[a-zA-ZäöüÄÖÜß]/.test(letters[i])) {
          validIndices.push(i);
        }
      }
      const missingIndex = validIndices.length > 0
        ? validIndices[Math.floor(Math.random() * validIndices.length)]
        : 0;
      const missingChar = wordOnly[missingIndex] || 'A';

      const correctUpper = missingChar.toUpperCase();
      const distractorPool = GERMAN_DISTRACTOR_LETTERS.filter((c) => c !== correctUpper);
      const distractors = shuffleArray(distractorPool).slice(0, 4);
      const choices = shuffleArray([correctUpper, ...distractors]);

      return {
        targetItem: target,
        article,
        wordOnly,
        chars: letters,
        missingIndex,
        missingChar,
        choices
      };
    });
  }, [items, shuffleKey]);

  // Generate Questions for Stage 7 (Buchstabenfolge - Consecutive Missing Letters)
  const stage6Questions = useMemo<MissingSeqQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const { article, wordOnly } = splitGermanArticleAndWord(target.german);
      const len = teachLetterTiles(wordOnly).length;
      let seqLen = 2;
      if (len >= 6) {
        seqLen = 3;
      } else if (len <= 2) {
        seqLen = Math.max(1, len);
      }

      // Review18 #40: consecutive LETTERS inside one word — never the
      // space between phrase words.
      const missingIndices = pickTeachMissingSequenceIndices(wordOnly, seqLen);

      const expectedChars = missingIndices.map((idx) => wordOnly[idx]);

      const expectedChoices: MissingSeqChoice[] = expectedChars.map((ch, idx) => ({
        id: `exp_${idx}_${ch.toUpperCase()}_${Math.random().toString(36).substr(2, 4)}`,
        char: ch.toUpperCase()
      }));

      const expCharSet = new Set(expectedChars.map((c) => c.toUpperCase()));
      const distractorPool = GERMAN_DISTRACTOR_LETTERS.filter((c) => !expCharSet.has(c));
      const distractorChars = shuffleArray(distractorPool).slice(0, 3);
      const distractorChoices: MissingSeqChoice[] = distractorChars.map((ch, idx) => ({
        id: `dist_${idx}_${ch}_${Math.random().toString(36).substr(2, 4)}`,
        char: ch
      }));

      const choices = shuffleArray([...expectedChoices, ...distractorChoices]);

      return {
        targetItem: target,
        article,
        wordOnly,
        chars: wordOnly.split(''),
        missingIndices,
        expectedChars,
        choices
      };
    });
  }, [items, shuffleKey]);

  // Generate Questions for Stage 8 (Wort vervollständigen - Complete the Word)
  const stage7Questions = useMemo<WordCompleteQuestion[]>(() => {
    const shuffledTargets = shuffleArray<LernstudioItem>(items);
    return shuffledTargets.map((target: LernstudioItem) => {
      const { article, wordOnly } = splitGermanArticleAndWord(target.german);
      const targetChars = teachLetterTiles(wordOnly);
      const choices: WordCompleteChoice[] = shuffleArray(
        targetChars.map((ch, idx) => ({
          id: `w7_${idx}_${ch.toUpperCase()}_${Math.random().toString(36).substr(2, 4)}`,
          char: ch.toUpperCase()
        }))
      );

      return {
        targetItem: target,
        article,
        wordOnly,
        targetChars,
        choices
      };
    });
  }, [items, shuffleKey]);

  // Stage 5 (Silben zusammensetzen) interactive state. Progress ref is
  // the synchronous tap-judging source of truth (applySequenceChoice);
  // state mirrors it for rendering.
  const syllableProgressRef = useRef<SequenceChoiceProgress>(emptySequenceChoiceProgress());
  const [syllableStepIndex, setSyllableStepIndex] = useState<number>(0);
  const [filledSyllables, setFilledSyllables] = useState<string[]>([]);
  const [usedSyllableChoiceIds, setUsedSyllableChoiceIds] = useState<string[]>([]);
  const [errorSyllableChoiceId, setErrorSyllableChoiceId] = useState<string | null>(null);

  // Stage 7 interactive state (same progress-ref pattern as stage 5/8)
  const stage6ProgressRef = useRef<SequenceChoiceProgress>(emptySequenceChoiceProgress());
  const [stage6StepIndex, setStage6StepIndex] = useState<number>(0);
  const [stage6FilledChars, setStage6FilledChars] = useState<Record<number, string>>({});
  const [stage6UsedChoiceIds, setStage6UsedChoiceIds] = useState<string[]>([]);
  const [stage6ErrorChoiceId, setStage6ErrorChoiceId] = useState<string | null>(null);

  // Stage 8 interactive state. The ref is the synchronous source of truth
  // for tap handling (see applyWordCompleteChoice); the state values only
  // mirror it for rendering, so a tap arriving before the previous tap's
  // render commits is still judged against the up-to-date slot.
  const stage7ProgressRef = useRef<WordCompleteProgress>(emptyWordCompleteProgress());
  const [stage7CurrentSlotIndex, setStage7CurrentSlotIndex] = useState<number>(0);
  const [stage7FilledChars, setStage7FilledChars] = useState<string[]>([]);
  const [stage7UsedChoiceIds, setStage7UsedChoiceIds] = useState<string[]>([]);
  const [stage7ErrorChoiceId, setStage7ErrorChoiceId] = useState<string | null>(null);

  // Auto-speak word whenever item or question changes across vocab teach stages
  useEffect(() => {
    if (!isOpen || teachViewMode !== 'vocab' || !items || items.length === 0) return;

    if (currentStage === 2) {
      stopGermanSpeech();
      return;
    }

    if (!soundEnabled) return;

    let textToSpeak = '';
    if (currentStage === 1 && items[stageQuestionIndex]) {
      textToSpeak = buildTeacherStudySpeechText(items[stageQuestionIndex]);
    } else if (currentStage === 3 && stage3Questions[stageQuestionIndex]) {
      textToSpeak = stage3Questions[stageQuestionIndex].targetItem.german;
    } else if (currentStage === 4 && stage4Questions[stageQuestionIndex]) {
      textToSpeak = stage4Questions[stageQuestionIndex].targetItem.german;
    } else if (currentStage === 5 && syllableQuestions[stageQuestionIndex]) {
      textToSpeak = syllableQuestions[stageQuestionIndex].targetItem.german;
    } else if (currentStage === 6 && stage5Questions[stageQuestionIndex]) {
      textToSpeak = stage5Questions[stageQuestionIndex].targetItem.german;
    } else if (currentStage === 7 && stage6Questions[stageQuestionIndex]) {
      textToSpeak = stage6Questions[stageQuestionIndex].targetItem.german;
    } else if (currentStage === 8 && stage7Questions[stageQuestionIndex]) {
      textToSpeak = stage7Questions[stageQuestionIndex].targetItem.german;
    }

    if (textToSpeak) {
      const timer = setTimeout(() => {
        handleSpeakGerman(textToSpeak);
      }, 300);
      return () => {
        clearTimeout(timer);
        stopGermanSpeech();
      };
    }
  }, [
    currentStage,
    stageQuestionIndex,
    items,
    isOpen,
    soundEnabled,
    stage2Questions,
    stage3Questions,
    stage4Questions,
    syllableQuestions,
    stage5Questions,
    stage6Questions,
    stage7Questions
  ]);

  // Reset answer state when question index or stage changes
  const resetAnswerState = () => {
    clearAutoAdvanceTimer();
    setSelectedAnswer(null);
    setIsAnswerSubmitted(false);
    setIsCorrectAnswer(null);
    setFeedbackMessage('');
    setIsSpeakingFeedback(false);
    syllableProgressRef.current = emptySequenceChoiceProgress();
    setSyllableStepIndex(0);
    setFilledSyllables([]);
    setUsedSyllableChoiceIds([]);
    setErrorSyllableChoiceId(null);
    stage6ProgressRef.current = emptySequenceChoiceProgress();
    setStage6StepIndex(0);
    setStage6FilledChars({});
    setStage6UsedChoiceIds([]);
    setStage6ErrorChoiceId(null);
    stage7ProgressRef.current = emptyWordCompleteProgress();
    setStage7CurrentSlotIndex(0);
    setStage7FilledChars([]);
    setStage7UsedChoiceIds([]);
    setStage7ErrorChoiceId(null);
  };

  // Plays success chime, shows progress, and advances to the next question without repeating pronunciation
  const handleCorrectAnswerAdvance = (advanceCallback: () => void) => {
    setIsSpeakingFeedback(false);
    clearAutoAdvanceTimer();

    if (soundEnabled) {
      playLernstudioSound('correct');
    }

    // Wait a brief pleasant moment ("يستنى شوية") then advance
    autoAdvanceTimerRef.current = setTimeout(() => {
      advanceCallback();
      // Next question's useEffect will automatically trigger and pronounce the next word if sound is enabled
    }, 1100);
  };

  // Stage Transitions
  const handleNextStage = (nextStageNum: number) => {
    clearAutoAdvanceTimer();
    const updatedCompleted = Array.from(new Set([...completedStages, currentStage]));
    setCompletedStages(updatedCompleted);
    setCurrentStage(nextStageNum);
    setStageQuestionIndex(0);
    resetAnswerState();
    setShuffleKey((k) => k + 1);
  };

  // --- Handlers for Stage 1 (Showcase) ---
  const handleStage1Next = () => {
    if (stageQuestionIndex + 1 < items.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
    } else {
      // Finished Stage 1 -> move to Stage 2 automatically
      handleNextStage(2);
    }
  };

  const handleStage1Prev = () => {
    if (stageQuestionIndex > 0) {
      const prevIdx = stageQuestionIndex - 1;
      setStageQuestionIndex(prevIdx);
    }
  };

  // Go back one question inside the current stage, or to the last question
  // of the previous stage when already at the first question. Going back
  // never requires an answer (unlike "Next", which stays locked until the
  // current question is answered).
  const stageQuestionCounts: Record<number, number> = {
    1: items.length,
    2: stage2Questions.length,
    3: stage3Questions.length,
    4: stage4Questions.length,
    5: syllableQuestions.length,
    6: stage5Questions.length,
    7: stage6Questions.length,
    8: stage7Questions.length
  };
  const handlePrevQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex > 0) {
      const prevIdx = stageQuestionIndex - 1;
      setStageQuestionIndex(prevIdx);
      resetAnswerState();
      return;
    }
    if (currentStage > 1) {
      const prevStage = currentStage - 1;
      const prevCount = stageQuestionCounts[prevStage] || 1;
      const prevIdx = Math.max(0, prevCount - 1);
      setCurrentStage(prevStage);
      setStageQuestionIndex(prevIdx);
      resetAnswerState();
    }
  };

  // --- Handlers for Stage 2 (True / False) ---
  const handleStage2NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage2Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 2 -> move to Stage 3
      handleNextStage(3);
    }
  };

  const handleStage2Answer = (userChoice: boolean) => {
    if (isAnswerSubmitted) return;
    const currentQ = stage2Questions[stageQuestionIndex];
    const correct = userChoice === currentQ.isMatch;

    setSelectedAnswer(userChoice);
    setIsAnswerSubmitted(true);
    setIsCorrectAnswer(correct);

    // X-P2-12: re-answering after "Previous" grants no stars a second time;
    // a correct answer after a wrong one removes the word from the review list.
    const decision = applyTeachAnswer(teachQuestionKey(2, currentQ.targetItem.id), correct, currentQ.targetItem);

    if (correct) {
      if (decision.firstAnswer) setStars((prev) => prev + 100);
      setFeedbackMessage(
        decision.firstAnswer
          ? 'ممتاز! إجابة صحيحة +100 💰 🌟'
          : 'ممتاز! إجابة صحيحة 🌟 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
      );
      // Advance to next question without repeating pronunciation
      handleCorrectAnswerAdvance(handleStage2NextQuestion);
    } else {
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 50));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
      }
      setFeedbackMessage(
        decision.firstAnswer
          ? `إجابة خاطئة (-50 💰)! الإجابة الصحيحة هي: الكلمة ${
              currentQ.isMatch ? 'مطابقة بالفعل' : 'غير مطابقة'
            } (${currentQ.targetItem.german} = ${currentQ.targetItem.arabic})`
          : `إجابة خاطئة! الإجابة الصحيحة هي: الكلمة ${
              currentQ.isMatch ? 'مطابقة بالفعل' : 'غير مطابقة'
            } (${currentQ.targetItem.german} = ${currentQ.targetItem.arabic})`
      );
    }
  };

  // --- Handlers for Stage 3 (2 Choices) ---
  const handleStage3NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage3Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 3 -> move to Stage 4
      handleNextStage(4);
    }
  };

  const handleStage3Answer = (chosenItem: LernstudioItem) => {
    if (isAnswerSubmitted) return;
    const currentQ = stage3Questions[stageQuestionIndex];
    const correct = chosenItem.id === currentQ.targetItem.id;

    setSelectedAnswer(chosenItem.id);
    setIsAnswerSubmitted(true);
    setIsCorrectAnswer(correct);

    // X-P2-12: re-answering after "Previous" grants no stars a second time.
    const decision = applyTeachAnswer(teachQuestionKey(3, currentQ.targetItem.id), correct, currentQ.targetItem);

    if (correct) {
      if (decision.firstAnswer) setStars((prev) => prev + 100);
      setFeedbackMessage(
        decision.firstAnswer
          ? 'رائع جداً! إجابة صحيحة +100 💰 👏'
          : 'رائع جداً! إجابة صحيحة 👏 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
      );
      // Advance to next question without repeating pronunciation
      handleCorrectAnswerAdvance(handleStage3NextQuestion);
    } else {
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 50));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
        handleSpeakGerman(currentQ.targetItem.german);
      }
      setFeedbackMessage(
        decision.firstAnswer
          ? `اختيار خاطئ (-50 💰)! الاختيار الصحيح هو: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
          : `اختيار خاطئ! الاختيار الصحيح هو: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
      );
    }
  };

  // --- Handlers for Stage 4 (Full Set Choices) ---
  const handleStage4NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage4Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 4 -> move to Stage 5 (Silben zusammensetzen)
      handleNextStage(5);
    }
  };

  const handleStage4Answer = (chosenItem: LernstudioItem) => {
    if (isAnswerSubmitted) return;
    const currentQ = stage4Questions[stageQuestionIndex];
    const correct = chosenItem.id === currentQ.targetItem.id;

    setSelectedAnswer(chosenItem.id);
    setIsAnswerSubmitted(true);
    setIsCorrectAnswer(correct);

    // X-P2-12: re-answering after "Previous" grants no stars a second time.
    const decision = applyTeachAnswer(teachQuestionKey(4, currentQ.targetItem.id), correct, currentQ.targetItem);

    if (correct) {
      if (decision.firstAnswer) setStars((prev) => prev + 100);
      setFeedbackMessage(
        decision.firstAnswer
          ? 'بطل! إجابة صحيحة +100 💰 🌟'
          : 'بطل! إجابة صحيحة 🌟 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
      );
      // Advance to next question without repeating pronunciation
      handleCorrectAnswerAdvance(handleStage4NextQuestion);
    } else {
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 50));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
        handleSpeakGerman(currentQ.targetItem.german);
      }
      setFeedbackMessage(
        decision.firstAnswer
          ? `إجابة خاطئة (-50 💰)! الإجابة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
          : `إجابة خاطئة! الإجابة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
      );
    }
  };

  // --- Handlers for Stage 5 (Silben zusammensetzen - Syllable Puzzle) ---
  const handleSyllableNextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < syllableQuestions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 5 -> move to Stage 6 (Fehlender Buchstabe)
      handleNextStage(6);
    }
  };

  const handleSyllableChoiceClick = (choice: SyllableChoice) => {
    const currentQ = syllableQuestions[stageQuestionIndex];
    if (!currentQ) return;

    // Judge through the ref, not the render closure (see
    // applySequenceChoice): duplicate syllables tapped in quick
    // succession must each consume their own tile occurrence.
    const { outcome, progress } = applySequenceChoice(
      syllableProgressRef.current,
      currentQ.expectedSyllables,
      { id: choice.id, value: choice.syllable }
    );
    if (outcome === 'ignored') return;
    syllableProgressRef.current = progress;

    if (outcome === 'correct' || outcome === 'complete') {
      setUsedSyllableChoiceIds(progress.usedChoiceIds);
      setFilledSyllables(progress.filled);
      setSyllableStepIndex(progress.stepIndex);
      setErrorSyllableChoiceId(null);

      if (outcome === 'complete') {
        // Completed all syllables!
        // X-P2-12: re-answering after "Previous" grants no stars a second time;
        // a correct answer after a wrong one removes the word from the review list.
        const decision = applyTeachAnswer(teachQuestionKey(5, currentQ.targetItem.id), true, currentQ.targetItem);
        setIsAnswerSubmitted(true);
        setIsCorrectAnswer(true);
        if (decision.firstAnswer) setStars((prev) => prev + 100);
        setFeedbackMessage(
          decision.firstAnswer
            ? 'ممتاز! تم تركيب المقاطع الصوتية بنجاح +100 💰 🧩🌟'
            : 'ممتاز! تم تركيب المقاطع الصوتية بنجاح 🧩🌟 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
        );
        handleCorrectAnswerAdvance(handleSyllableNextQuestion);
      } else {
        if (soundEnabled) {
          playLernstudioSound('correct');
        }
      }
    } else {
      // Incorrect choice — first wrong pick locks the question (no full-credit retry)
      // X-P2-12: a re-answer after "Previous" applies no second penalty.
      const decision = applyTeachAnswer(teachQuestionKey(5, currentQ.targetItem.id), false, currentQ.targetItem);
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 25));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
      }
      setErrorSyllableChoiceId(choice.id);
      setTimeout(() => setErrorSyllableChoiceId(null), 600);
      setIsAnswerSubmitted(true);
      setIsCorrectAnswer(false);
      setFeedbackMessage(
        decision.firstAnswer
          ? `مقطع غير مطابق (-25 💰)! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
          : `مقطع غير مطابق! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
      );
    }
  };

  // --- Handlers for Stage 6 (One Missing Letter) ---
  const handleStage5NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage5Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 6 -> move to Stage 7 (Buchstabenfolge)
      handleNextStage(7);
    }
  };

  const handleStage5Answer = (selectedChar: string) => {
    if (isAnswerSubmitted) return;
    const currentQ = stage5Questions[stageQuestionIndex];
    const isCorrect = selectedChar.toUpperCase() === currentQ.missingChar.toUpperCase();

    setSelectedAnswer(selectedChar);
    setIsAnswerSubmitted(true);
    setIsCorrectAnswer(isCorrect);

    // X-P2-12: re-answering after "Previous" grants no stars a second time.
    const decision = applyTeachAnswer(teachQuestionKey(6, currentQ.targetItem.id), isCorrect, currentQ.targetItem);

    if (isCorrect) {
      if (decision.firstAnswer) setStars((prev) => prev + 100);
      setFeedbackMessage(
        decision.firstAnswer
          ? 'ممتاز! تم إكمال الحرف الناقص بنجاح +100 💰 🌟'
          : 'ممتاز! تم إكمال الحرف الناقص بنجاح 🌟 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
      );
      handleCorrectAnswerAdvance(handleStage5NextQuestion);
    } else {
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 50));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
        handleSpeakGerman(currentQ.targetItem.german);
      }
      setFeedbackMessage(
        decision.firstAnswer
          ? `إجابة خاطئة (-50 💰)! الحرف الصحيح هو: "${currentQ.missingChar.toUpperCase()}"`
          : `إجابة خاطئة! الحرف الصحيح هو: "${currentQ.missingChar.toUpperCase()}"`
      );
    }
  };

  // --- Handlers for Stage 7 (Consecutive Missing Letters) ---
  const handleStage6NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage6Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 7 -> move to Stage 8 (Wort vervollständigen)
      handleNextStage(8);
    }
  };

  const handleStage6ChoiceClick = (choice: MissingSeqChoice) => {
    const currentQ = stage6Questions[stageQuestionIndex];
    if (!currentQ) return;

    // Judge through the ref, not the render closure (see
    // applySequenceChoice): duplicate missing letters tapped in quick
    // succession must each consume their own tile occurrence.
    const { outcome, progress } = applySequenceChoice(
      stage6ProgressRef.current,
      currentQ.expectedChars,
      { id: choice.id, value: choice.char },
      true
    );
    if (outcome === 'ignored') return;
    stage6ProgressRef.current = progress;

    if (outcome === 'correct' || outcome === 'complete') {
      const nextFilled: Record<number, string> = {};
      progress.filled.forEach((ch, i) => {
        nextFilled[currentQ.missingIndices[i]] = ch;
      });
      setStage6UsedChoiceIds(progress.usedChoiceIds);
      setStage6FilledChars(nextFilled);
      setStage6StepIndex(progress.stepIndex);
      setStage6ErrorChoiceId(null);

      if (outcome === 'complete') {
        // Completed sequence!
        // X-P2-12: re-answering after "Previous" grants no stars a second time.
        const decision = applyTeachAnswer(teachQuestionKey(7, currentQ.targetItem.id), true, currentQ.targetItem);
        setIsAnswerSubmitted(true);
        setIsCorrectAnswer(true);
        if (decision.firstAnswer) setStars((prev) => prev + 100);
        setFeedbackMessage(
          decision.firstAnswer
            ? 'رائع جدًا! اكتملت الحروف المتتالية بنجاح +100 💰 🧩'
            : 'رائع جدًا! اكتملت الحروف المتتالية بنجاح 🧩 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
        );
        handleCorrectAnswerAdvance(handleStage6NextQuestion);
      } else {
        if (soundEnabled) {
          playLernstudioSound('correct');
        }
      }
    } else {
      // Incorrect choice — first wrong pick locks the question (no full-credit retry)
      // X-P2-12: a re-answer after "Previous" applies no second penalty.
      const decision = applyTeachAnswer(teachQuestionKey(7, currentQ.targetItem.id), false, currentQ.targetItem);
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 25));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
      }
      setStage6ErrorChoiceId(choice.id);
      setTimeout(() => setStage6ErrorChoiceId(null), 600);
      setIsAnswerSubmitted(true);
      setIsCorrectAnswer(false);
      setFeedbackMessage(
        decision.firstAnswer
          ? `حرف غير مطابق (-25 💰)! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
          : `حرف غير مطابق! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
      );
    }
  };

  // --- Handlers for Stage 8 (Complete the Word) ---
  const handleStage7NextQuestion = () => {
    clearAutoAdvanceTimer();
    if (stageQuestionIndex + 1 < stage7Questions.length) {
      const nextIdx = stageQuestionIndex + 1;
      setStageQuestionIndex(nextIdx);
      resetAnswerState();
    } else {
      // Finished Stage 8 -> move to Stage 9 (Spiele)
      handleNextStage(9);
    }
  };

  const handleStage7ChoiceClick = (choice: WordCompleteChoice) => {
    const currentQ = stage7Questions[stageQuestionIndex];
    if (!currentQ) return;

    // Judge the tap against the ref, not the render closure: a tap that
    // arrives before the previous tap's state commits (fast tapping /
    // double-fired tap) must see the already-advanced slot and used-tile
    // ids, or a correct next letter is falsely locked as wrong.
    const { outcome, progress } = applyWordCompleteChoice(
      stage7ProgressRef.current,
      currentQ.targetChars,
      choice
    );
    if (outcome === 'ignored') return;
    stage7ProgressRef.current = progress;

    if (outcome === 'correct' || outcome === 'complete') {
      setStage7UsedChoiceIds(progress.usedChoiceIds);
      setStage7FilledChars(progress.filledChars);
      setStage7CurrentSlotIndex(progress.slotIndex);
      setStage7ErrorChoiceId(null);

      if (outcome === 'complete') {
        // Completed full word!
        // X-P2-12: re-answering after "Previous" grants no stars a second time.
        const decision = applyTeachAnswer(teachQuestionKey(8, currentQ.targetItem.id), true, currentQ.targetItem);
        setIsAnswerSubmitted(true);
        setIsCorrectAnswer(true);
        if (decision.firstAnswer) setStars((prev) => prev + 200);
        setFeedbackMessage(
          decision.firstAnswer
            ? 'عبقري! تم كِتابة الكلمة كاملة بالترتيب الصحيح +200 💰 ✍️🌟'
            : 'عبقري! تم كِتابة الكلمة كاملة بالترتيب الصحيح ✍️🌟 (سبق الإجابة على هذا السؤال — بدون نجوم إضافية)'
        );
        handleCorrectAnswerAdvance(handleStage7NextQuestion);
      } else {
        if (soundEnabled) {
          playLernstudioSound('correct');
        }
      }
    } else {
      // Incorrect choice — first wrong pick locks the question (no full-credit retry)
      // X-P2-12: a re-answer after "Previous" applies no second penalty.
      const decision = applyTeachAnswer(teachQuestionKey(8, currentQ.targetItem.id), false, currentQ.targetItem);
      if (decision.firstAnswer) {
        recordWrongItem(currentQ.targetItem);
        setStars((prev) => Math.max(0, prev - 25));
      }
      if (soundEnabled) {
        playLernstudioSound('wrong');
      }
      setStage7ErrorChoiceId(choice.id);
      setTimeout(() => setStage7ErrorChoiceId(null), 600);
      setIsAnswerSubmitted(true);
      setIsCorrectAnswer(false);
      setFeedbackMessage(
        decision.firstAnswer
          ? `حرف غير مطابق (-25 💰)! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
          : `حرف غير مطابق! الكلمة الصحيحة هي: ${currentQ.targetItem.german} (${currentQ.targetItem.arabic})`
      );
    }
  };

  // Stage Stepper Configuration
  const stagesList = useMemo(() => {
    if (language === 'de') {
      return [
        { num: 1, title: '1. Lernen', icon: '📖', desc: 'Vokabeln & Wiederholung' },
        { num: 2, title: '2. Richtig / Falsch', icon: '✔️', desc: 'Einfaches Zuordnen' },
        { num: 3, title: '3. Zwei Optionen', icon: '✌️', desc: 'Auswahl aus zwei Optionen' },
        { num: 4, title: '4. Alle Wörter', icon: '🎯', desc: 'Gesamten Wortschatz üben' },
        { num: 5, title: '5. Silben zusammensetzen', icon: '🧩', desc: 'Silben in richtiger Reihenfolge' },
        { num: 6, title: '6. Fehlender Buchstabe', icon: '🔤', desc: 'Ein fehlender Buchstabe' },
        { num: 7, title: '7. Buchstabenfolge', icon: '🔡', desc: 'Aufeinanderfolgende Buchstaben' },
        { num: 8, title: '8. Wort vervollständigen', icon: '✍️', desc: 'Ganzes Wort vervollständigen' },
        { num: 9, title: '9. Spiele', icon: '🏆', desc: 'Glückwunsch & Spiele' }
      ];
    } else if (language === 'en') {
      return [
        { num: 1, title: '1. Learning', icon: '📖', desc: 'Vocabulary & repetition' },
        { num: 2, title: '2. True / False', icon: '✔️', desc: 'Simple matching practice' },
        { num: 3, title: '3. Two Options', icon: '✌️', desc: 'Choose from two choices' },
        { num: 4, title: '4. All Words', icon: '🎯', desc: 'Practice all vocabulary' },
        { num: 5, title: '5. Syllable Puzzle', icon: '🧩', desc: 'Assemble syllables in order' },
        { num: 6, title: '6. One Missing Letter', icon: '🔤', desc: 'Find 1 missing letter' },
        { num: 7, title: '7. Missing Sequence', icon: '🔡', desc: 'Find consecutive letters' },
        { num: 8, title: '8. Complete Word', icon: '✍️', desc: 'Spell full word' },
        { num: 9, title: '9. Games', icon: '🏆', desc: 'Congratulations & games' }
      ];
    }
    return [
      { num: 1, title: '١. التعلم', icon: '📖', desc: 'عرض الكلمات والتكرار' },
      { num: 2, title: '٢. صح أم غلط', icon: '✔️', desc: 'تمرين المطابقة البسيط' },
      { num: 3, title: '٣. إجابتين', icon: '✌️', desc: 'الاختيار من إجابتين' },
      { num: 4, title: '٤. كل الكلمات', icon: '🎯', desc: 'الاختيار من كل المجموعة' },
      { num: 5, title: '٥. تركيب المقاطع', icon: '🧩', desc: 'تركيب المقاطع الصوتية بالترتيب' },
      { num: 6, title: '٦. حرف ناقص', icon: '🔤', desc: 'تحديد الحرف الناقص الواحد' },
      { num: 7, title: '٧. حروف متتالية', icon: '🔡', desc: 'تحديد الحروف المتتالية الناقصة' },
      { num: 8, title: '٨. إكمال الكلمة', icon: '✍️', desc: 'تركيب الكلمة كاملة بالترتيب' },
      { num: 9, title: '٩. الألعاب', icon: '🏆', desc: 'تهانينا واختيار اللعبة' }
    ];
  }, [language]);

  const resetGrammarExerciseState = () => {
    setGrammarUserAnswer('');
    setGrammarOrderTokens([]);
    setGrammarHintVisible(false);
    setGrammarAnswerRevealed(false);
    setGrammarFeedback(null);
    setGrammarSubmitted(false);
  };

  const handleCheckGrammarPractice = () => {
    const currentEx = grammarExercises[grammarExIndex];
    if (!currentEx) return;
    // First Check locks the exercise: no re-check farming, no retry after wrong.
    if (grammarSubmitted || grammarFeedback?.isCorrect) return;
    const candidate =
      currentEx.type === 'sentence_ordering' && grammarOrderTokens.length > 0
        ? grammarOrderTokens.join(' ')
        : grammarUserAnswer;
    if (!candidate.trim()) return;
    setGrammarSubmitted(true);

    const ok = evaluateNormalizedGrammarAnswer(candidate, {
      correctAnswer: currentEx.correctAnswer,
      acceptedAnswers: currentEx.acceptedAnswers
    });

    if (soundEnabled) {
      playLernstudioSound(ok ? 'correct' : 'wrong');
    }

    // X-P2-12: grammar prev/next resets the exercise state, so the same
    // "Previous" bypass applies here — re-checking after navigation grants
    // no stars a second time, and a correct re-check removes the item from
    // the review list.
    const gramItem: LernstudioItem = {
      id: `teach_gram_${currentEx.id || grammarExIndex}`,
      german: currentEx.question,
      arabic: currentEx.correctAnswer,
      emoji: '📝'
    };
    const decision = applyTeachAnswer(`gram:${currentEx.id || grammarExIndex}`, ok, gramItem);

    // S8-136: score counts the FIRST answer only — navigating away and
    // back resets grammarSubmitted, so re-checking used to recount.
    if (decision.firstAnswer) {
      setGrammarScore((prev) => ({
        correct: prev.correct + (ok ? 1 : 0),
        totalAttempted: prev.totalAttempted + 1
      }));
    }

    if (ok) {
      if (decision.firstAnswer) setStars((s) => s + 100);
      setGrammarFeedback({
        isCorrect: true,
        message: isRtl
          ? decision.firstAnswer
            ? `أحسنت! إجابة صحيحة (+100 💰): ${currentEx.correctAnswer}`
            : `أحسنت! إجابة صحيحة: ${currentEx.correctAnswer} (سبق الإجابة على هذا التمرين — بدون نجوم إضافية)`
          : decision.firstAnswer
            ? `Richtig! (+100 💰): ${currentEx.correctAnswer}`
            : `Richtig!: ${currentEx.correctAnswer}`
      });
    } else {
      setGrammarFeedback({
        isCorrect: false,
        message: isRtl
          ? 'إجابة خاطئة. يمكنك عرض التلميح أو الانتقال للتمرين التالي.'
          : 'Falsche Antwort. Du kannst den Hinweis anzeigen oder zur nächsten Übung gehen.'
      });
      // P2: a wrong grammar exercise joins the stage-9 review list and the
      // final retry round as a text item (question -> correct answer), just
      // like a wrong vocab word. Without this it silently never came back.
      // X-P2-12: only the first wrong check records it — a re-check after
      // navigation must not re-add (or re-penalise) it.
      if (decision.firstAnswer) recordWrongItem(gramItem);
    }
  };

  const compatibleGrammarGames = useMemo(() => {
    if (!set) return [];
    const modes: { mode: LernstudioGameMode; icon: string; title: string }[] = [
      { mode: 'wheel', icon: '🎡', title: t.wheelGameTitle },
      { mode: 'race', icon: '🏎️', title: t.raceGameTitle },
      { mode: 'sentence_builder', icon: '📝', title: t.teamSentenceTitle },
      { mode: 'solo_sentence', icon: '🧩', title: t.soloSentenceTitle },
      { mode: 'memory', icon: '🧠', title: t.memoryGameTitle },
      { mode: 'tictactoe', icon: '❌⭕', title: t.tictactoeTitle },
      { mode: 'tug_of_war', icon: '🪢', title: t.tugOfWarTitle },
      { mode: 'balloon_pop', icon: '🎈', title: t.balloonPopTitle },
      { mode: 'sorting', icon: '📦', title: t.sortingGameTitle }
    ];
    return modes.map((m) => ({
      ...m,
      compat: getGameCompatibilityForSet(m.mode, set, language)
    }));
  }, [set, language, t]);

  // Pass10 P3-2: root ref so window keys can tell whether this page
  // is the visible layer or hidden behind a drill-in page.
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Keyboard navigation (vocab stages only): arrows move, Escape closes.
  // Direction-aware — in RTL (Arabic) forward is ArrowLeft, matching the
  // on-screen "next" chevron. Typing in an input/textarea never triggers
  // navigation; "Next" via keyboard respects the same answer requirement
  // as the footer button, while "Previous" is always allowed.
  useEffect(() => {
    if (!isOpen || teachViewMode !== 'vocab' || retryItems) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // Pass10 P3-2: hidden behind a drill-in page (lesson tap over
      // the Lernstudio tab) — Escape/arrows belong to the visible
      // page; acting here closed/advanced Teach invisibly.
      if (rootRef.current && overlayInHiddenBranch(rootRef.current)) return;
      // Pass11 P3-2: a modal/search opened OVER Teach (branch not
      // hidden) owns Escape/arrows — acting here too closed Teach
      // AND the modal on one press.
      if (rootRef.current && visibleOverlayAbove(rootRef.current)) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (typing) return;
      const nextKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
      const prevKey = isRtl ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === nextKey) {
        e.preventDefault();
        if (currentStage === 1) handleStage1Next();
        else if (currentStage === 2 && isAnswerSubmitted) handleStage2NextQuestion();
        else if (currentStage === 3 && isAnswerSubmitted) handleStage3NextQuestion();
        else if (currentStage === 4 && isAnswerSubmitted) handleStage4NextQuestion();
        else if (currentStage === 5 && isAnswerSubmitted) handleSyllableNextQuestion();
        else if (currentStage === 6 && isAnswerSubmitted) handleStage5NextQuestion();
        else if (currentStage === 7 && isAnswerSubmitted) handleStage6NextQuestion();
        else if (currentStage === 8 && isAnswerSubmitted) handleStage7NextQuestion();
      } else if (e.key === prevKey) {
        e.preventDefault();
        if (currentStage >= 1 && currentStage <= 8) handlePrevQuestion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, teachViewMode, retryItems, isRtl, currentStage, isAnswerSubmitted, onClose, handleStage1Next, handleStage2NextQuestion, handleStage3NextQuestion, handleStage4NextQuestion, handleSyllableNextQuestion, handleStage5NextQuestion, handleStage6NextQuestion, handleStage7NextQuestion, handlePrevQuestion]);

  if (!isOpen || !set || (!vocabAvailable && !grammarAvailable)) return null;

  const gc = set.grammarContent;
  const grammarRules = gc?.rules || [];
  const grammarExamples = gc?.examples || [];
  const currentGrammarEx = grammarExercises[grammarExIndex];

  return (
    <div
      ref={rootRef}
      // No min-h-[100dvh]: this page renders INSIDE App's mobile shell
      // (Header + scroll area + floating BottomNav) and inside the desktop
      // scroll canvas, both of which already size the viewport. Forcing a
      // full viewport height here made the page taller than the screen, so
      // the question card was centred in an oversized box (huge empty gap
      // above it) and the footer/feedback banner fell below the fold behind
      // the BottomNav + FAB. Height = content; the outer shell scrolls.
      className="w-full max-w-4xl mx-auto flex flex-col bg-surface min-h-0 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
        {/* Header */}
        <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between bg-surface shrink-0 gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-[160px] flex-1">
            <div className="p-2 bg-primary/10 text-primary rounded-lg shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-text-main truncate">
                  {t.teachModeTitle} - {displaySetTitle}
                </h2>
              </div>
              <p className="text-xs text-text-muted truncate">
                {set.topic}
                {vocabAvailable ? ` · ${items.length} ${t.vocabularyCount}` : ''}
                {grammarAvailable ? ` · ${grammarRules.length} ${t.grammarRulesCount} · ${grammarExercises.length} ${t.grammarExercisesCount}` : ''}
                <span className="font-bold text-amber-500 inline-flex items-center gap-1 shrink-0"> · 💰 {stars}<Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" /></span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end ms-auto">
            <button
              type="button"
              onClick={() => {
                setSoundEnabled((prev) => {
                  const next = !prev;
                  if (!next) {
                    stopGermanSpeech();
                  }
                  return next;
                });
              }}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center ${
                soundEnabled
                  ? 'text-primary bg-primary/10 hover:bg-primary/20'
                  : 'text-red-500 bg-red-500/10 hover:bg-red-500/20'
              } min-h-[44px] min-w-[44px]`}
              title={soundEnabled ? 'كتم الصوت' : 'تفعيل النطق'} aria-label={soundEnabled ? 'كتم الصوت' : 'تفعيل النطق'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setHideTranslation((v) => !v)}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center ${
                hideTranslation
                  ? 'text-amber-500 bg-amber-500/10 hover:bg-amber-500/20'
                  : 'text-primary bg-primary/10 hover:bg-primary/20'
              } min-h-[44px] min-w-[44px]`}
              title={hideTranslation ? 'إظهار الترجمة' : 'إخفاء الترجمة'} aria-label={hideTranslation ? 'إظهار الترجمة' : 'إخفاء الترجمة'}
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={async () => {
                const lessonStarted =
                  currentStage > 1 || stageQuestionIndex > 0 || completedStages.length > 0 || stars > 0;
                if (
                  lessonStarted &&
                  !(await inAppConfirm('خلط الأسئلة هيعيد ترتيب الأسئلة من الأول. متأكد إنك عايز تخلط؟'))
                ) {
                  return;
                }
                setStageQuestionIndex(0);
                resetAnswerState();
                setShuffleKey((k) => k + 1);
              }}
              className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              title="خلط الأسئلة" aria-label="خلط الأسئلة"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleResetProgress}
              className="p-1.5 text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              title="إعادة التقدّم من البداية" aria-label="إعادة التقدّم من البداية"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 text-text-main hover:bg-surface-hover rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 text-xs font-bold min-h-[44px]"
              title={isRtl ? 'العودة للمجموعات' : 'Back to sets'} aria-label={isRtl ? 'العودة للمجموعات' : 'Back to sets'}
            >
              <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              <span>{isRtl ? 'المجموعات' : 'Sets'}</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar (for Mixed Sets with both Vocabulary & Grammar) */}
        {ttsError && (
          <div className="mx-3 mt-2 px-3 py-2 bg-red-500/10 border border-red-500/30 rounded-xl text-xs font-bold text-red-600 dark:text-red-400 shrink-0" role="alert">
            ⚠️ {ttsError}
          </div>
        )}
        {vocabAvailable && grammarAvailable && (
          <div className="px-3 py-2 bg-surface border-b border-surface-border grid grid-cols-2 gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTeachViewMode('vocab')}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                teachViewMode === 'vocab'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'bg-surface-hover text-text-muted hover:text-text-main'
              } min-h-[44px]`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t.vocabTeachingTab} ({items.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTeachViewMode('grammar')}
              className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                teachViewMode === 'grammar'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'bg-surface-hover text-text-muted hover:text-text-main'
              } min-h-[44px]`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{t.grammarLessonTab} ({grammarRules.length})</span>
            </button>
          </div>
        )}

        {/* GRAMMAR LESSON MODE SUB-NAVIGATION */}
        {teachViewMode === 'grammar' && grammarAvailable ? (
          <>
            <div className="bg-surface-hover border-b border-surface-border px-2.5 py-2 shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {[
                { id: 'rules' as const, label: t.grammarRulesOverviewTab, icon: <GraduationCap className="w-3.5 h-3.5" /> },
                { id: 'examples' as const, label: `${t.grammarExamplesTab} (${grammarExamples.length})`, icon: <BookOpen className="w-3.5 h-3.5" /> },
                { id: 'practice' as const, label: `${t.grammarPracticeTab} (${grammarExercises.length})`, icon: <HelpCircle className="w-3.5 h-3.5" /> },
                { id: 'games' as const, label: t.grammarGamesTab, icon: <Gamepad2 className="w-3.5 h-3.5" /> }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGrammarTab(tab.id)}
                  className={`py-2 px-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 border ${
                    grammarTab === tab.id
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                  } min-h-[44px]`}
                >
                  {tab.icon}
                  <span className="leading-tight text-center break-words min-w-0">{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
              {/* GRAMMAR TAB 1: RULES & EXPLANATION */}
              {grammarTab === 'rules' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-black text-primary">
                        {getLocalizedGrammarField(gc, 'lessonTitle', language) || displaySetTitle}
                      </h3>
                      {gc?.sourceBookInfo && (
                        <span className="text-[11px] font-bold text-text-muted">📚 {gc.sourceBookInfo}</span>
                      )}
                    </div>
                    {(gc?.explanationAr || gc?.explanationDe || gc?.explanationEn) && (
                      <p className="text-xs sm:text-sm text-text-main leading-relaxed whitespace-pre-line">
                        {getLocalizedGrammarField(gc, 'explanation', language)}
                      </p>
                    )}
                    {gc?.explanationDe && gc?.explanationAr && language !== 'de' && (
                      <p className="text-xs text-text-muted font-medium pt-1 border-t border-primary/10" dir="ltr">
                        🇩🇪 {gc.explanationDe}
                      </p>
                    )}
                  </div>

                  {grammarRules.map((rule, rIdx) => {
                    const ruleKey = rule.id || `rule_${rIdx}`;
                    const isCollapsed = Boolean(expandedRuleIds[ruleKey]);
                    return (
                      <div key={ruleKey} className="p-4 rounded-xl bg-surface border border-surface-border shadow-2xs space-y-2.5">
                        <button
                          type="button"
                          onClick={() => setExpandedRuleIds((prev) => ({ ...prev, [ruleKey]: !prev[ruleKey] }))}
                          className="w-full flex items-center justify-between gap-2 text-start cursor-pointer min-h-[44px]"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-black flex items-center justify-center shrink-0">
                              {rIdx + 1}
                            </span>
                            <span className="text-sm font-black text-text-main">
                              {getLocalizedGrammarField(rule, 'title', language)}
                            </span>
                          </div>
                          {rule.pattern && (
                            <code dir="ltr" className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-mono font-bold min-w-0 break-words">
                              {rule.pattern}
                            </code>
                          )}
                        </button>

                        {!isCollapsed && (
                          <div className="space-y-2.5 pt-1">
                            <p className="text-xs sm:text-sm text-text-muted leading-relaxed whitespace-pre-line">
                              {getLocalizedGrammarField(rule, 'summary', language)}
                            </p>
                            {rule.table && rule.table.headers.length > 0 && (
                              <div className="overflow-x-auto rounded-lg border border-surface-border" dir="ltr">
                                <table className="w-full min-w-[480px] text-xs border-collapse">
                                  <thead>
                                    <tr className="bg-surface-hover">
                                      {rule.table.headers.map((h, hIdx) => (
                                        <th scope="col" key={hIdx} className="p-2 text-left font-black text-text-main border-b border-surface-border">
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {rule.table.rows.map((row, rowIdx) => (
                                      <tr key={rowIdx} className="border-b border-surface-border/60 last:border-b-0">
                                        {row.map((cell, cIdx) => (
                                          <td key={cIdx} className="p-2 text-text-main font-semibold">
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            {(rule.tipAr || rule.tipDe) && (
                              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                                <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{getLocalizedGrammarField(rule, 'tip', language)}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* GRAMMAR TAB 2: BILINGUAL EXAMPLES */}
              {grammarTab === 'examples' && (
                <div className="space-y-2.5">
                  {grammarExamples.length === 0 ? (
                    <div className="py-12 text-center text-xs text-text-muted">{t.noSetsFound}</div>
                  ) : (
                    grammarExamples.map((ex, eIdx) => (
                      <div key={ex.id || eIdx} className="p-3.5 rounded-xl bg-surface-hover/60 border border-surface-border flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-primary">#{eIdx + 1}</span>
                            <span className="text-sm sm:text-base font-bold text-text-main" dir="ltr">
                              {ex.german}
                            </span>
                            {ex.highlight && (
                              <span dir="ltr" className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                {ex.highlight}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-muted font-semibold">
                            {language === 'en' && ex.english ? ex.english : ex.arabic}
                          </p>
                          {(ex.noteAr || ex.noteDe) && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300">
                              💡 {language === 'de' ? ex.noteDe || ex.noteAr : ex.noteAr || ex.noteDe}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSpeakGerman(ex.german)}
                          className="p-2 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white transition-all cursor-pointer shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                          title={t.listenAudio} aria-label={t.listenAudio}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* GRAMMAR TAB 3: INTERACTIVE PRACTICE */}
              {grammarTab === 'practice' && (
                <div className="space-y-4">
                  {!currentGrammarEx ? (
                    <div className="py-12 text-center text-xs text-text-muted">{t.noSetsFound}</div>
                  ) : (
                    <div className="p-4 sm:p-5 rounded-2xl bg-surface border border-surface-border space-y-4 shadow-xs">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-text-muted">
                        <span>{t.questionProgress} {grammarExIndex + 1} / {grammarExercises.length}</span>
                        <span>✅ {grammarScore.correct} / {grammarScore.totalAttempted}</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-base sm:text-lg font-black text-text-main" dir="ltr">
                            {currentGrammarEx.question}
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleSpeakGerman(currentGrammarEx.question)}
                            className="p-2 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 cursor-pointer shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                            title={t.listenAudio} aria-label={t.listenAudio}
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                        {currentGrammarEx.prompt && (
                          <p className="text-xs sm:text-sm font-semibold text-text-muted">
                            {currentGrammarEx.prompt}
                          </p>
                        )}
                      </div>

                      {/* Options-based exercises (multiple_choice / choose_correct_sentence) */}
                      {(currentGrammarEx.type === 'multiple_choice' || currentGrammarEx.type === 'choose_correct_sentence') &&
                        Array.isArray(currentGrammarEx.options) &&
                        currentGrammarEx.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" dir="ltr">
                          {currentGrammarEx.options.map((opt, oIdx) => {
                            const selected = grammarUserAnswer === opt;
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                disabled={grammarSubmitted}
                                onClick={() => {
                                  setGrammarUserAnswer(opt);
                                  setGrammarFeedback(null);
                                }}
                                className={`p-3 rounded-xl border text-left text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                                  selected
                                    ? 'bg-primary/15 border-primary text-primary'
                                    : 'bg-surface-hover/70 border-surface-border text-text-main hover:border-primary/40'
                                } min-h-[44px]`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Sentence ordering chips */}
                      {currentGrammarEx.type === 'sentence_ordering' && Array.isArray(currentGrammarEx.tokens) && currentGrammarEx.tokens.length > 0 && (
                        <div className="space-y-3" dir="ltr">
                          <div className="min-h-[48px] p-3 rounded-xl bg-surface-hover border border-dashed border-surface-border flex flex-wrap gap-2 items-center">
                            {grammarOrderTokens.length === 0 ? (
                              <span className="text-xs text-text-muted">{t.arrangeWordsOrder}</span>
                            ) : (
                              grammarOrderTokens.map((tok, idx) => (
                                <button
                                  key={`${tok}_${idx}`}
                                  type="button"
                                  disabled={grammarSubmitted}
                                  onClick={() => {
                                    setGrammarOrderTokens((prev) => prev.filter((_, i) => i !== idx));
                                    setGrammarFeedback(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer min-h-[44px]"
                                >
                                  {tok}
                                </button>
                              ))
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {currentGrammarEx.tokens.map((tok, idx) => {
                              // R15-39: a picked bank piece is used up (count-aware
                              // for tokens that legitimately appear twice).
                              const pieceUsed = isOrderingBankPieceUsed(
                                currentGrammarEx.tokens!,
                                idx,
                                grammarOrderTokens
                              );
                              return (
                              <button
                                key={`${tok}_bank_${idx}`}
                                type="button"
                                disabled={grammarSubmitted || pieceUsed}
                                onClick={() => {
                                  if (pieceUsed) return;
                                  setGrammarOrderTokens((prev) => [...prev, tok]);
                                  setGrammarFeedback(null);
                                }}
                                className={`px-3 py-1.5 rounded-lg bg-surface-hover border border-surface-border text-xs font-bold text-text-main hover:border-primary cursor-pointer ${pieceUsed ? 'opacity-35 line-through cursor-not-allowed' : ''} min-h-[44px]`}
                              >
                                {tok}
                              </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Text input for fill_blank, correct_mistake, short_answer, or fallback */}
                      {!(
                        (currentGrammarEx.type === 'multiple_choice' || currentGrammarEx.type === 'choose_correct_sentence') &&
                        Array.isArray(currentGrammarEx.options) &&
                        currentGrammarEx.options.length > 0
                      ) &&
                        !(
                          currentGrammarEx.type === 'sentence_ordering' &&
                          Array.isArray(currentGrammarEx.tokens) &&
                          currentGrammarEx.tokens.length > 0
                        ) && (
                        <input
                          type="text"
                          dir="ltr"
                          disabled={grammarSubmitted}
                          value={grammarUserAnswer}
                          onChange={(e) => {
                            setGrammarUserAnswer(e.target.value);
                            setGrammarFeedback(null);
                          }}
                          placeholder="Deutsch Antwort eingeben..."
                          className="w-full p-3 rounded-xl bg-background border border-surface-border text-sm font-bold text-text-main focus:outline-none focus:border-primary min-h-[44px]"
                        />
                      )}

                      {/* Hint & Reveal Controls */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          disabled={grammarSubmitted}
                          onClick={handleCheckGrammarPractice}
                          className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-black cursor-pointer min-h-[44px]"
                        >
                          {t.checkExerciseAnswer}
                        </button>
                        {(currentGrammarEx.explanationAr || currentGrammarEx.explanationDe) && (
                          <button
                            type="button"
                            onClick={() => setGrammarHintVisible((v) => !v)}
                            className="px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                          >
                            <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                            <span>{grammarHintVisible ? t.hideHint : t.showHint}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setGrammarAnswerRevealed((v) => !v)}
                          className="px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                        >
                          <Eye className="w-3.5 h-3.5 text-primary" />
                          <span>{t.revealAnswer}</span>
                        </button>
                      </div>

                      {grammarHintVisible && (currentGrammarEx.explanationAr || currentGrammarEx.explanationDe) && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
                          💡 {language === 'de' ? currentGrammarEx.explanationDe || currentGrammarEx.explanationAr : currentGrammarEx.explanationAr || currentGrammarEx.explanationDe}
                        </div>
                      )}

                      {grammarAnswerRevealed && (
                        <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-xs font-bold text-primary" dir="ltr">
                          ✓ {currentGrammarEx.correctAnswer}
                        </div>
                      )}

                      {grammarFeedback && (
                        <div
                          className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                            grammarFeedback.isCorrect
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20'
                          }`}
                        >
                          {grammarFeedback.isCorrect ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                          <span>{grammarFeedback.message}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* GRAMMAR TAB 4: COMPATIBLE GAMES */}
              {grammarTab === 'games' && (
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-text-muted uppercase tracking-wider">
                    {t.recommendedGames}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {compatibleGrammarGames.map((g) => (
                      <button
                        key={g.mode}
                        type="button"
                        disabled={!g.compat.isPlayable || !onLaunchGame}
                        onClick={() => onLaunchGame && g.compat.isPlayable && onLaunchGame(g.mode)}
                        className={`p-3 rounded-xl border text-start transition-all flex items-center justify-between gap-2 ${
                          g.compat.isPlayable
                            ? 'bg-surface hover:bg-surface-hover border-surface-border hover:border-primary/40 cursor-pointer'
                            : 'bg-surface/40 border-surface-border/50 opacity-50 cursor-not-allowed'
                        } min-h-[44px]`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-xl shrink-0">{g.icon}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-text-main truncate">{g.title}</div>
                            <div className="text-[10px] text-text-muted truncate">{g.compat.localizedReason}</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                          {g.compat.status === 'supported' ? t.startBtn : g.compat.status === 'adapted' ? t.adaptedForGrammar : t.unavailableBtn}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Grammar Footer */}
            <div className="px-5 py-3.5 border-t border-surface-border bg-surface flex items-center justify-between shrink-0 gap-2">
              {grammarTab === 'practice' && grammarExercises.length > 0 ? (
                <>
                  <button
                    type="button"
                    disabled={grammarExIndex === 0}
                    onClick={() => {
                      setGrammarExIndex((i) => Math.max(0, i - 1));
                      resetGrammarExerciseState();
                    }}
                    className="px-4 py-2 bg-surface-hover hover:bg-surface-border disabled:opacity-40 text-text-main rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                  >
                    <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                    <span>{t.prevSlide}</span>
                  </button>
                  <button
                    type="button"
                    disabled={grammarExIndex + 1 >= grammarExercises.length}
                    onClick={() => {
                      setGrammarExIndex((i) => Math.min(grammarExercises.length - 1, i + 1));
                      resetGrammarExerciseState();
                    }}
                    className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                  >
                    <span>{t.nextQuestionBtn}</span>
                    <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                  </button>
                </>
              ) : (
                <div className="w-full flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      if (grammarTab === 'rules') setGrammarTab('examples');
                      else if (grammarTab === 'examples') setGrammarTab('practice');
                      else if (grammarTab === 'practice') setGrammarTab('games');
                      else onClose();
                    }}
                    className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer min-h-[44px]"
                  >
                    {grammarTab === 'games' ? (isRtl ? 'العودة للمجموعات' : 'Back to sets') : t.nextSlide}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 bg-surface-hover hover:bg-surface border border-surface-border text-text-muted rounded-xl text-xs font-bold cursor-pointer min-h-[44px]"
                  >
                    {isRtl ? 'العودة للمجموعات' : 'Back to sets'}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
        {/* Stages Stepper Nav - Wraps to a second row on narrow phones so every tab stays tappable */}
        <div className="bg-surface-hover border-b border-surface-border px-2.5 py-2 shrink-0">
          <div className="flex flex-wrap gap-1 w-full">
            {stagesList.map((stg) => {
              const isActive = currentStage === stg.num;
              const isDone = completedStages.includes(stg.num);

              return (
                <button
                  key={stg.num}
                  type="button"
                  onClick={() => {
                    setCurrentStage(stg.num);
                    setStageQuestionIndex(0);
                    resetAnswerState();
                    setShuffleKey((k) => k + 1);
                  }}
                  className={`flex items-center justify-center h-11 w-11 sm:h-11 sm:w-auto sm:flex-1 rounded-xl text-sm font-bold transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-primary text-white border-primary shadow-xs scale-[1.03]'
                      : isDone
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                  } min-h-[44px]`}
                  title={`${stg.title} — ${stg.desc}`}
                  aria-label={stg.title}
                >
                  <span className="text-sm leading-none select-none">{isDone ? '✓' : stg.icon}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Body — no nested scroll and no justify-between: the outer
            shell (PullToRefresh on mobile / main canvas on desktop) is the
            only scroller, and extra height here used to push the card down
            and the feedback banner below the fold. Content flows top to
            bottom with compact spacing on phones. */}
        <div className="p-4 sm:p-6 flex flex-col items-center justify-start text-center space-y-4 w-full">
          {/* ================= STAGE 1: Word Showcase & Auto Speech ================= */}
          {currentStage === 1 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-xl p-5 sm:p-8 space-y-4 shadow-xs relative">
                <span className="absolute top-4 end-4 text-xs font-bold text-text-muted">
                  كلمة {stageQuestionIndex + 1} من {items.length}
                </span>

                {/* Emoji Display */}
                <div className="text-5xl sm:text-6xl pt-2 select-none">
                  {renderTeachEmoji(items[stageQuestionIndex].emoji)}
                </div>

                {/* German Word */}
                <div className="space-y-2">
                  <div className="flex items-center justify-center gap-3 flex-wrap">
                    {items[stageQuestionIndex].article && (
                      <span className={`inline-block px-2.5 py-0.5 rounded-md border text-xs font-bold uppercase ${articleBadgeClass(items[stageQuestionIndex].article)}`}>
                        {articleBadgeLabel(items[stageQuestionIndex].article)}
                      </span>
                    )}
                    <h3 className="text-3xl sm:text-7xl font-black text-text-main tracking-tight font-mono break-words max-w-full min-w-0" dir="ltr" lang="de">
                      {items[stageQuestionIndex].german}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleSpeakGerman(buildTeacherStudySpeechText(items[stageQuestionIndex]))}
                      className="p-2.5 bg-primary hover:bg-primary-hover text-white rounded-2xl shadow-md transition-all cursor-pointer inline-flex items-center justify-center active:scale-95 min-h-[44px]"
                      title={t.listenAudio} aria-label={t.listenAudio}
                    >
                      <Volume2 className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpeakGerman(items[stageQuestionIndex].german, true)}
                      className="px-2.5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-2xl shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-1 active:scale-95 min-h-[44px]"
                      title="نطق بطيء" aria-label="نطق بطيء"
                    >
                      <span className="text-base leading-none">🐢</span>
                      <span className="text-xs font-black">بطيء</span>
                    </button>
                  </div>

                  {items[stageQuestionIndex].plural && (
                    <p className="text-xs font-bold text-text-muted font-mono" dir="ltr" lang="de">
                      Plural: <span className="text-text-main">{items[stageQuestionIndex].plural}</span>
                    </p>
                  )}
                </div>

                {/* Translation */}
                {!hideTranslation && (
                  <div className="py-2 px-5 bg-surface rounded-2xl border border-surface-border inline-block shadow-2xs">
                    <span className="text-lg sm:text-xl font-black text-primary" lang="ar" dir="rtl">
                      {getItemTranslation(items[stageQuestionIndex], language)}
                    </span>
                  </div>
                )}

                {/* Verb Präsens Conjugation Grid (when item is a verb) */}
                {(() => {
                  const stageVerb = resolveVerbFromLernstudioItem(items[stageQuestionIndex]);
                  const conj = stageVerb?.praesens || items[stageQuestionIndex].conjugation;
                  if (!conj) return null;
                  return (
                    <div className="max-w-2xl mx-auto space-y-2 text-start">
                      {stageVerb && (
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-primary/10 border border-primary/20 text-primary text-[11px] font-bold">
                            {stageVerb.level}
                          </span>
                          {stageVerb.classifications.map((cls) => (
                            <span
                              key={cls}
                              className="px-2 py-0.5 rounded-md bg-surface-hover border border-surface-border text-text-main text-[11px] font-semibold"
                            >
                              {cls}
                            </span>
                          ))}
                          {stageVerb.preposition && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-bold" dir="ltr">
                              +{stageVerb.preposition} ({stageVerb.prepositionCase || 'Akk/Dat'})
                            </span>
                          )}
                        </div>
                      )}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs" dir="ltr">
                        {[
                          ['ich (أنا)', conj.ich],
                          ['du (أنت)', conj.du],
                          ['er/sie/es', conj.er_sie_es],
                          ['wir (نحن)', conj.wir],
                          ['ihr (أنتم)', conj.ihr],
                          ['sie/Sie', conj.sie_Sie]
                        ].map(([pron, form]) => (
                          <div
                            key={pron}
                            className="px-2.5 py-1.5 rounded-lg bg-surface-hover border border-surface-border flex items-center justify-between gap-2"
                          >
                            <span className="text-[11px] text-text-muted font-semibold">{pron}</span>
                            <span className="font-bold text-text-main">{form}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Example Sentence */}
                {(items[stageQuestionIndex].exampleSentenceGerman || items[stageQuestionIndex].exampleSentenceArabic) && (
                  <div className="p-3.5 bg-surface/90 border border-surface-border rounded-2xl space-y-1 text-start max-w-2xl mx-auto">
                    <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider block">
                      جملة توضيحية:
                    </span>
                    {items[stageQuestionIndex].exampleSentenceGerman && (
                      <div className="text-xs font-bold text-text-main font-mono flex items-center justify-between gap-2" dir="ltr" lang="de">
                        <span>{items[stageQuestionIndex].exampleSentenceGerman}</span>
                        <button
                          type="button"
                          onClick={() => handleSpeakGerman(items[stageQuestionIndex].exampleSentenceGerman!)}
                          aria-label={t.listenAudio}
                          className="p-1 bg-surface-hover hover:bg-primary-soft text-primary rounded-lg transition-colors cursor-pointer shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {items[stageQuestionIndex].exampleSentenceArabic && (
                      <div className="text-xs font-bold text-text-muted" lang="ar" dir="rtl">
                        {items[stageQuestionIndex].exampleSentenceArabic}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 2: True / False ================= */}
          {currentStage === 2 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة الثانية: اختبار صح أم غلط</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage2Questions.length}
                  </span>
                </div>

                {/* Question Prompt */}
                <div className="space-y-3 py-2">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(stage2Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>

                  <p className="text-xs sm:text-sm font-bold text-text-muted">
                    {language === 'de'
                      ? 'Passt die deutsche Übersetzung? Richtig oder Falsch?'
                      : language === 'en'
                      ? 'Does this German word match the meaning?'
                      : 'هل الترجمة الألمانية صحيحة أم خطأ؟'}
                  </p>

                  <div className="space-y-2 py-1">
                    <div
                      className="text-2xl sm:text-3xl font-black text-text-main leading-snug"
                      dir={language === 'ar' ? 'rtl' : 'ltr'}
                    >
                      {getItemPromptText(stage2Questions[stageQuestionIndex].targetItem, language)}
                    </div>
                    <div
                      className="text-2xl sm:text-3xl font-black text-primary leading-snug"
                      dir="ltr"
                    >
                      {stage2Questions[stageQuestionIndex].displayedItem.german}
                    </div>
                  </div>
                </div>

                {/* True / False Choice Buttons */}
                <div className="grid grid-cols-2 gap-3 max-w-md mx-auto pt-2">
                  <button
                    type="button"
                    disabled={isAnswerSubmitted}
                    onClick={() => handleStage2Answer(true)}
                    className={`py-3.5 px-4 rounded-2xl text-base sm:text-lg font-black transition-all cursor-pointer flex items-center justify-center gap-2 border shadow-sm ${
                      isAnswerSubmitted && selectedAnswer === true
                        ? isCorrectAnswer
                          ? 'bg-emerald-500 text-white border-emerald-500 scale-105'
                          : 'bg-red-500 text-white border-red-500'
                        : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    } min-h-[44px]`}
                  >
                    <CheckCircle2 className="w-6 h-6" />
                    <span>صح (Richtig)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isAnswerSubmitted}
                    onClick={() => handleStage2Answer(false)}
                    className={`py-3.5 px-4 rounded-2xl text-base sm:text-lg font-black transition-all cursor-pointer flex items-center justify-center gap-2 border shadow-sm ${
                      isAnswerSubmitted && selectedAnswer === false
                        ? isCorrectAnswer
                          ? 'bg-emerald-500 text-white border-emerald-500 scale-105'
                          : 'bg-red-500 text-white border-red-500'
                        : 'bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/30'
                    } min-h-[44px]`}
                  >
                    <XCircle className="w-6 h-6" />
                    <span>غلط (Falsch)</span>
                  </button>
                </div>

                {/* Feedback Message with Waiting Effect */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer && (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      )}
                    </div>
                    {isCorrectAnswer && (
                      <div className="w-full bg-emerald-500/20 rounded-full h-1 mt-2.5 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full w-full animate-pulse" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 3: 2 Choices Multiple Choice ================= */}
          {currentStage === 3 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة الثالثة: الاختيار من إجابتين</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage3Questions.length}
                  </span>
                </div>

                {/* Target Item Display */}
                <div className="space-y-2 py-2">
                  <div className="text-6xl sm:text-7xl select-none">
                    {renderTeachEmoji(stage3Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-text-main">
                    {getItemPromptText(stage3Questions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">اختر الكلمة الألمانية المناسبة:</p>
                </div>

                {/* 2 Choice Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
                  {stage3Questions[stageQuestionIndex].choices.map((choice) => {
                    const isSelected = selectedAnswer === choice.id;
                    const isTarget = choice.id === stage3Questions[stageQuestionIndex].targetItem.id;

                    let btnClass =
                      'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40';

                    if (isAnswerSubmitted) {
                      if (isTarget) {
                        btnClass = 'bg-emerald-500 text-white border-emerald-500 scale-[1.02] shadow-md';
                      } else if (isSelected && !isCorrectAnswer) {
                        btnClass = 'bg-red-500 text-white border-red-500';
                      } else {
                        btnClass = 'bg-surface/50 text-text-muted border-surface-border opacity-50';
                      }
                    }

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isAnswerSubmitted}
                        onClick={() => handleStage3Answer(choice)}
                        className={`py-4 px-5 rounded-2xl text-lg font-black font-mono border transition-all cursor-pointer flex items-center justify-between gap-3 shadow-xs ${btnClass} min-h-[44px]`}
                        dir="ltr"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {choice.article && (
                            <span className={`shrink-0 inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${articleBadgeClass(choice.article)}`}>
                              {choice.article}
                            </span>
                          )}
                          <span className="truncate">{choice.german}</span>
                        </span>
                        <Volume2
                          className="w-4 h-4 shrink-0 opacity-60 hover:opacity-100"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSpeakGerman(choice.german);
                          }}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message with Waiting Effect */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer ? (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSpeakGerman(stage3Questions[stageQuestionIndex].targetItem.german)}
                          className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300 font-bold bg-red-500/20 hover:bg-red-500/30 px-3 py-1 rounded-full border border-red-500/30 cursor-pointer transition-colors shadow-2xs min-h-[44px]"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-red-500" />
                          <span>{language === 'ar' ? 'استمع لنطق الكلمة' : language === 'de' ? 'Aussprache anhören' : 'Listen to word'}</span>
                        </button>
                      )}
                    </div>
                    {isCorrectAnswer && (
                      <div className="w-full bg-emerald-500/20 rounded-full h-1 mt-2.5 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full w-full animate-pulse" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 4: Full Set Choice ================= */}
          {currentStage === 4 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة الرابعة: الاختيار من جميع كلمات الـ Set</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage4Questions.length}
                  </span>
                </div>

                {/* Target Item Display */}
                <div className="space-y-1 py-1">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(stage4Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    {getItemPromptText(stage4Questions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">ابحث عن الكلمة الصحيحة بين جميع الخيارات:</p>
                </div>

                {/* All Options Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-w-xl mx-auto max-h-[300px] sm:max-h-[360px] overflow-y-auto p-2 border border-surface-border/40 rounded-2xl bg-surface-hover/20 scrollbar-thin">
                  {stage4Questions[stageQuestionIndex].choices.map((choice) => {
                    const isSelected = selectedAnswer === choice.id;
                    const isTarget = choice.id === stage4Questions[stageQuestionIndex].targetItem.id;

                    let btnClass =
                      'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40';

                    if (isAnswerSubmitted) {
                      if (isTarget) {
                        btnClass = 'bg-emerald-500 text-white border-emerald-500 scale-[1.02] shadow-md';
                      } else if (isSelected && !isCorrectAnswer) {
                        btnClass = 'bg-red-500 text-white border-red-500';
                      }
                    }

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isAnswerSubmitted}
                        onClick={() => handleStage4Answer(choice)}
                        className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black font-mono border transition-all cursor-pointer flex items-center justify-center text-center gap-1.5 shadow-2xs ${btnClass} min-h-[44px]`}
                        dir="ltr"
                      >
                        {choice.article && (
                          <span className={`shrink-0 inline-block px-1 py-0.5 rounded border text-[10px] font-bold uppercase ${articleBadgeClass(choice.article)}`}>
                            {choice.article}
                          </span>
                        )}
                        <span className="truncate">{choice.german}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message with Waiting Effect */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer ? (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSpeakGerman(stage4Questions[stageQuestionIndex].targetItem.german)}
                          className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300 font-bold bg-red-500/20 hover:bg-red-500/30 px-3 py-1 rounded-full border border-red-500/30 cursor-pointer transition-colors shadow-2xs min-h-[44px]"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-red-500" />
                          <span>{language === 'ar' ? 'استمع لنطق الكلمة' : language === 'de' ? 'Aussprache anhören' : 'Listen to word'}</span>
                        </button>
                      )}
                    </div>
                    {isCorrectAnswer && (
                      <div className="w-full bg-emerald-500/20 rounded-full h-1 mt-2.5 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full w-full animate-pulse" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 5: Silben zusammensetzen (Syllable Puzzle) ================= */}
          {currentStage === 5 && syllableQuestions.length > 0 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة الخامسة: 🧩 Silben zusammensetzen (تركيب المقاطع)</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {syllableQuestions.length}
                  </span>
                </div>

                {/* Question Info */}
                <div className="space-y-2 py-1 text-center">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(syllableQuestions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    {getItemPromptText(syllableQuestions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">
                    اختر المقاطع الصوتية بالترتيب الصحيح لتكوين الكلمة ({syllableStepIndex + 1} من {syllableQuestions[stageQuestionIndex].expectedSyllables.length}):
                  </p>

                  {/* Syllables Slot Display */}
                  <div className="pt-3 pb-1 flex items-center justify-center gap-2 font-mono text-xl sm:text-2xl font-black tracking-wider flex-wrap" dir="ltr">
                    {syllableQuestions[stageQuestionIndex].article && (
                      <span className="text-primary font-serif font-semibold text-xl sm:text-2xl mr-2">
                        {syllableQuestions[stageQuestionIndex].article}
                      </span>
                    )}
                    {syllableQuestions[stageQuestionIndex].expectedSyllables.map((syl, i) => {
                      const filledSyl = filledSyllables[i];
                      const isCurrentStepTarget = i === syllableStepIndex;

                      return (
                        <span
                          key={i}
                          className={`inline-flex items-center justify-center px-3.5 h-11 sm:h-13 min-w-[3.5rem] rounded-xl border-2 font-black transition-all ${
                            filledSyl
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs scale-105'
                              : isCurrentStepTarget
                              ? 'bg-amber-500/10 border-amber-500 border-dashed text-amber-500 animate-pulse scale-105'
                              : 'bg-surface-hover/50 border-dashed border-surface-border text-text-muted'
                          }`}
                        >
                          {filledSyl || '...'}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Syllable Choice Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-2.5 max-w-md mx-auto pt-2">
                  {syllableQuestions[stageQuestionIndex].choices.map((choice) => {
                    const isUsed = usedSyllableChoiceIds.includes(choice.id);
                    const isError = errorSyllableChoiceId === choice.id;

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isUsed || isAnswerSubmitted}
                        onClick={() => handleSyllableChoiceClick(choice)}
                        className={`px-4 h-12 sm:h-14 rounded-2xl text-lg sm:text-xl font-black font-mono border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
                          isUsed
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 opacity-40 cursor-not-allowed'
                            : isError
                            ? 'bg-red-500 text-white border-red-500 animate-bounce'
                            : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40 active:scale-95'
                        }`}
                      >
                        {choice.syllable}
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer && (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 6: Fehlender Buchstabe (One Missing Letter) ================= */}
          {currentStage === 6 && stage5Questions.length > 0 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة السادسة: 🔤 Fehlender Buchstabe (حرف ناقص واحد)</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage5Questions.length}
                  </span>
                </div>

                {/* Question Info */}
                <div className="space-y-2 py-1 text-center">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(stage5Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    {getItemPromptText(stage5Questions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">
                    اختر الحرف المناسب لإكمال الكلمة بشكل صحيح:
                  </p>

                  {/* Word Slot Display */}
                  <div className="pt-3 pb-1 flex items-center justify-center gap-1.5 font-mono text-2xl sm:text-3xl font-black tracking-wider flex-wrap" dir="ltr">
                    {stage5Questions[stageQuestionIndex].article && (
                      <span className="text-primary font-serif font-semibold text-xl sm:text-2xl mr-2">
                        {stage5Questions[stageQuestionIndex].article}
                      </span>
                    )}
                    {stage5Questions[stageQuestionIndex].chars.map((char, i) => {
                      // Review18 #40: phrase space is a plain gap, not an empty box.
                      if (/\s/.test(char)) return <span key={i} className="w-4" aria-hidden="true" />;
                      const isMissingSlot = i === stage5Questions[stageQuestionIndex].missingIndex;
                      if (isMissingSlot) {
                        return (
                          <span
                            key={i}
                            className={`inline-flex items-center justify-center w-9 h-11 sm:w-11 sm:h-13 rounded-xl border-2 border-dashed font-black transition-all ${
                              isAnswerSubmitted
                                ? isCorrectAnswer
                                  ? 'bg-emerald-500 text-white border-emerald-500 scale-105 shadow-md'
                                  : 'bg-red-500 text-white border-red-500'
                                : 'bg-primary/10 border-primary text-primary animate-pulse'
                            }`}
                          >
                            {isAnswerSubmitted ? (selectedAnswer || '?') : '_'}
                          </span>
                        );
                      }
                      return (
                        <span
                          key={i}
                          className="inline-flex items-center justify-center w-8 h-10 sm:w-10 sm:h-12 bg-surface-hover/80 text-text-main rounded-xl border border-surface-border"
                        >
                          {char}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Letter Choice Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto pt-2">
                  {stage5Questions[stageQuestionIndex].choices.map((choiceChar, idx) => {
                    const isSelected = selectedAnswer === choiceChar;
                    const isTargetChar = choiceChar.toUpperCase() === stage5Questions[stageQuestionIndex].missingChar.toUpperCase();

                    let btnClass = 'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40';

                    if (isAnswerSubmitted) {
                      if (isTargetChar) {
                        btnClass = 'bg-emerald-500 text-white border-emerald-500 scale-105 shadow-md';
                      } else if (isSelected && !isCorrectAnswer) {
                        btnClass = 'bg-red-500 text-white border-red-500';
                      } else {
                        btnClass = 'bg-surface/40 text-text-muted border-surface-border opacity-40';
                      }
                    }

                    return (
                      <button
                        key={`${choiceChar}-${idx}`}
                        type="button"
                        disabled={isAnswerSubmitted}
                        onClick={() => handleStage5Answer(choiceChar)}
                        className={`w-11 h-12 sm:w-13 sm:h-14 rounded-2xl text-xl sm:text-2xl font-black font-mono border transition-all cursor-pointer flex items-center justify-center shadow-xs active:scale-95 ${btnClass}`}
                      >
                        {choiceChar}
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer ? (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSpeakGerman(stage5Questions[stageQuestionIndex].targetItem.german)}
                          className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-300 font-bold bg-red-500/20 hover:bg-red-500/30 px-3 py-1 rounded-full border border-red-500/30 cursor-pointer transition-colors shadow-2xs min-h-[44px]"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-red-500" />
                          <span>{language === 'ar' ? 'استمع لنطق الكلمة' : language === 'de' ? 'Aussprache anhören' : 'Listen to word'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 7: Buchstabenfolge (Consecutive Missing Letters) ================= */}
          {currentStage === 7 && stage6Questions.length > 0 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة السابعة: 🧩 Buchstabenfolge (حروف متتالية)</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage6Questions.length}
                  </span>
                </div>

                {/* Question Info */}
                <div className="space-y-2 py-1 text-center">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(stage6Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    {getItemPromptText(stage6Questions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">
                    اختر الحروف المتتالية الناقصة بالتسلسل الصحيح ({stage6StepIndex + 1} من {stage6Questions[stageQuestionIndex].expectedChars.length}):
                  </p>

                  {/* Word Slot Display */}
                  <div className="pt-3 pb-1 flex items-center justify-center gap-1.5 font-mono text-2xl sm:text-3xl font-black tracking-wider flex-wrap" dir="ltr">
                    {stage6Questions[stageQuestionIndex].article && (
                      <span className="text-primary font-serif font-semibold text-xl sm:text-2xl mr-2">
                        {stage6Questions[stageQuestionIndex].article}
                      </span>
                    )}
                    {stage6Questions[stageQuestionIndex].chars.map((char, i) => {
                      if (/\s/.test(char)) return <span key={i} className="w-4" aria-hidden="true" />;
                      const isMissingSlot = stage6Questions[stageQuestionIndex].missingIndices.includes(i);
                      const filledChar = stage6FilledChars[i];
                      const isCurrentStepTarget = stage6Questions[stageQuestionIndex].missingIndices[stage6StepIndex] === i;

                      if (isMissingSlot) {
                        return (
                          <span
                            key={i}
                            className={`inline-flex items-center justify-center w-9 h-11 sm:w-11 sm:h-13 rounded-xl border-2 font-black transition-all ${
                              filledChar
                                ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                                : isCurrentStepTarget
                                ? 'bg-amber-500/10 border-amber-500 border-dashed text-amber-500 animate-pulse scale-105'
                                : 'bg-surface-hover/50 border-dashed border-surface-border text-text-muted'
                            }`}
                          >
                            {filledChar || '_'}
                          </span>
                        );
                      }
                      return (
                        <span
                          key={i}
                          className="inline-flex items-center justify-center w-8 h-10 sm:w-10 sm:h-12 bg-surface-hover/80 text-text-main rounded-xl border border-surface-border"
                        >
                          {char}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Letter Choice Buttons */}
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto pt-2">
                  {stage6Questions[stageQuestionIndex].choices.map((choice) => {
                    const isUsed = stage6UsedChoiceIds.includes(choice.id);
                    const isError = stage6ErrorChoiceId === choice.id;

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isUsed || isAnswerSubmitted}
                        onClick={() => handleStage6ChoiceClick(choice)}
                        className={`w-11 h-12 sm:w-13 sm:h-14 rounded-2xl text-xl sm:text-2xl font-black font-mono border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
                          isUsed
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 opacity-40 cursor-not-allowed'
                            : isError
                            ? 'bg-red-500 text-white border-red-500 animate-bounce'
                            : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40 active:scale-95'
                        }`}
                      >
                        {choice.char}
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer && (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال للسؤال التالي...' : language === 'de' ? 'Nächste Frage...' : 'Next question...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= STAGE 8: Wort vervollständigen (Complete the Word) ================= */}
          {currentStage === 8 && stage7Questions.length > 0 && (
            <div className="w-full space-y-4 flex-1 flex flex-col items-center justify-center">
              <div className="w-full bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm relative">
                <div className="flex items-center justify-between text-xs font-bold text-text-muted">
                  <span>المرحلة الثامنة: ✍️ Wort vervollständigen (تركيب الكلمة كاملة)</span>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-mono font-black">
                    {stageQuestionIndex + 1} / {stage7Questions.length}
                  </span>
                </div>

                {/* Question Info */}
                <div className="space-y-2 py-1 text-center">
                  <div className="text-5xl sm:text-6xl select-none">
                    {renderTeachEmoji(stage7Questions[stageQuestionIndex].targetItem.emoji)}
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    {getItemPromptText(stage7Questions[stageQuestionIndex].targetItem, language)}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">
                    اختر حروف الكلمة بالترتيب من البداية وحتى النهاية:
                  </p>

                  {/* Word Slots for entire word */}
                  <div className="pt-3 pb-1 flex items-center justify-center gap-1.5 font-mono text-2xl sm:text-3xl font-black tracking-wider flex-wrap" dir="ltr">
                    {stage7Questions[stageQuestionIndex].article && (
                      <span className="text-primary font-serif font-semibold text-xl sm:text-2xl mr-2">
                        {stage7Questions[stageQuestionIndex].article}
                      </span>
                    )}
                    {stage7Questions[stageQuestionIndex].targetChars.map((_, slotIdx) => {
                      const filledChar = stage7FilledChars[slotIdx];
                      const isCurrentActive = stage7CurrentSlotIndex === slotIdx;

                      return (
                        <span
                          key={slotIdx}
                          className={`inline-flex items-center justify-center w-9 h-11 sm:w-11 sm:h-13 rounded-xl border-2 font-black transition-all ${
                            filledChar
                              ? 'bg-emerald-500 text-white border-emerald-500 shadow-xs'
                              : isCurrentActive
                              ? 'bg-primary/10 border-primary border-dashed text-primary animate-pulse scale-105'
                              : 'bg-surface-hover/40 border-dashed border-surface-border text-text-muted'
                          }`}
                        >
                          {filledChar || '_'}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Letter Choice Buttons (No Distractors, exact set of letters) */}
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto pt-2">
                  {stage7Questions[stageQuestionIndex].choices.map((choice) => {
                    const isUsed = stage7UsedChoiceIds.includes(choice.id);
                    const isError = stage7ErrorChoiceId === choice.id;

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isUsed || isAnswerSubmitted}
                        onClick={() => handleStage7ChoiceClick(choice)}
                        className={`w-11 h-12 sm:w-13 sm:h-14 rounded-2xl text-xl sm:text-2xl font-black font-mono border transition-all cursor-pointer flex items-center justify-center shadow-xs ${
                          isUsed
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 opacity-40 cursor-not-allowed'
                            : isError
                            ? 'bg-red-500 text-white border-red-500 animate-bounce'
                            : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/40 active:scale-95'
                        }`}
                      >
                        {choice.char}
                      </button>
                    );
                  })}
                </div>

                {/* Feedback Message */}
                {isAnswerSubmitted && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold animate-fade-in ${
                      isCorrectAnswer
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                        : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>{feedbackMessage}</span>
                      {isCorrectAnswer && (
                        <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/20 px-3 py-1 rounded-full border border-emerald-500/30 shadow-2xs">
                          <span>{language === 'ar' ? 'الانتقال لتهانينا والألعاب...' : language === 'de' ? 'Weiter zu Spielen...' : 'Proceed to Games...'}</span>
                          <span className="inline-flex items-center gap-0.5 mr-1">
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse" />
                            <span className="w-1 h-3.5 bg-emerald-500 rounded-full animate-pulse [animation-delay:150ms]" />
                            <span className="w-1 h-2 bg-emerald-500 rounded-full animate-pulse [animation-delay:300ms]" />
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= Q25 RETRY ROUND: practice the wrong words only ================= */}
          {retryItems !== null && retryItems.length > 0 && (() => {
            const target = retryItems[retryIndex % retryItems.length];
            if (!target) return null;
            return (
              <div className="w-full space-y-5 flex-1 flex flex-col items-center justify-center py-2 animate-scale-up">
                <div className="p-4 bg-sky-500/10 border border-sky-500/30 rounded-3xl text-center space-y-2 max-w-2xl w-full">
                  <p className="text-xs font-black text-sky-600 dark:text-sky-300">
                    🔁 جولة تدريب — الكلمات اللي غلطت فيها (تدريب بدون نقاط)
                  </p>
                  <p className="text-[11px] font-bold text-text-muted">
                    السؤال {retryIndex + 1} من {retryItems.length} · إجابتك هنا مش بتغيّر النجوم
                  </p>
                  <div className="w-full h-2 bg-surface-hover rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-500 transition-all duration-300 rounded-full"
                      style={{ width: `${((retryIndex + 1) / Math.max(1, retryItems.length)) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="p-5 sm:p-6 bg-surface border border-surface-border rounded-3xl text-center space-y-3 max-w-2xl w-full shadow-xs">
                  <span className="text-3xl block">{target.emoji || '📚'}</span>
                  <h3 className="text-xl sm:text-2xl font-black text-text-main">{target.arabic}</h3>
                  <p className="text-xs font-bold text-primary">اختر الكلمة الألمانية الصحيحة:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1" dir="ltr">
                    {retryOptions.map((opt) => {
                      const isCorrectOpt = opt.id === target.id;
                      const isPicked = retrySelectedId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={retrySelectedId !== null}
                          onClick={() => handleRetryAnswer(opt)}
                          className={`p-4 rounded-2xl font-black text-base text-center transition-all border cursor-pointer font-mono ${
                            isPicked
                              ? retryFeedback?.isCorrect
                                ? 'bg-emerald-500 text-white border-emerald-600'
                                : 'bg-rose-500 text-white border-rose-600'
                              : retryFeedback !== null && !retryFeedback.isCorrect && isCorrectOpt
                              ? 'bg-emerald-500 text-white border-emerald-600'
                              : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                          } min-h-[44px]`}
                        >
                          {opt.german}
                          {retryFeedback !== null && !retryFeedback.isCorrect && isCorrectOpt ? ' ✓' : ''}
                        </button>
                      );
                    })}
                  </div>

                  {retryFeedback && (
                    <div
                      className={`p-3 rounded-xl text-xs font-black ${
                        retryFeedback.isCorrect
                          ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {retryFeedback.message}
                    </div>
                  )}

                  {retryFeedback && !retryFeedback.isCorrect && (
                    <button
                      type="button"
                      onClick={advanceRetry}
                      className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs shadow-md cursor-pointer min-h-[44px]"
                    >
                      التالي ➔
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ================= STAGE 9: Game Suggestions & Victory ================= */}
          {currentStage === 9 && !retryItems && (
            <div className="w-full space-y-5 flex-1 flex flex-col items-center justify-center py-2 animate-scale-up">
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-3xl text-center space-y-3 max-w-2xl w-full">
                <div className="inline-flex p-3 bg-amber-500 text-white rounded-2xl shadow-lg">
                  <Trophy className="w-10 h-10" />
                </div>
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-text-main">
                    تهانينا يا بطل! 🏆🎉
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-text-muted mt-1">
                    أكملت جميع مراحل التعلّم والتمارين لـ ({displaySetTitle}) بنجاح! جمعت {stars} نجمة 🌟
                  </p>
                </div>
              </div>

              {/* Q25: review of the words answered wrong + "practice these" */}
              {retryFinishedClean && wrongItems.length === 0 && (
                <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 text-center">
                  🎉 راجعت كل الكلمات اللي غلطت فيها وجاوبتها صح!
                </p>
              )}
              {wrongItems.length > 0 && (
                <div className="w-full max-w-2xl space-y-2">
                  <h4 className="text-xs font-black text-text-main text-start">
                    📝 كلمات تحتاج مراجعة ({wrongItems.length}):
                  </h4>
                  <div className="max-h-44 overflow-y-auto overscroll-contain space-y-1.5 pe-0.5 overscroll-contain">
                    {wrongItems.map((w) => (
                      <div
                        key={w.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl border bg-rose-500/5 border-rose-500/20 text-xs font-bold"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => speakGermanText(w.german, 0.9)}
                            className="p-1 rounded-md bg-surface border border-surface-border text-text-main cursor-pointer shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                            aria-label="استمع للنطق"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-text-main font-mono" dir="ltr">{w.german}</span>
                        </div>
                        <span className="text-text-muted truncate">{w.arabic}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={startRetryRound}
                    className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs min-h-[44px]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>🔁 اتدرب على الكلمات دي (تدريب بدون نقاط)</span>
                  </button>
                </div>
              )}

              {/* Game Mode Recommendations Grid */}
              <div className="w-full space-y-2">
                <h4 className="text-xs font-black text-text-muted uppercase tracking-wider text-start">
                  اختر لعبة لمراجعة الكلمات:
                </h4>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('wheel')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🎡</div>
                    <div className="text-xs font-black text-text-main">عجلة الحظ</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تدوير العجلة والأسئلة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('race')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🏎️</div>
                    <div className="text-xs font-black text-text-main">سباق السيارات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">التنافس بالإجابة السريعة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('memory')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🧠</div>
                    <div className="text-xs font-black text-text-main">لعبة الذاكرة</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">مطابقة البطاقات المفردة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('sorting')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🧩</div>
                    <div className="text-xs font-black text-text-main">ترتيب الكلمات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">سحب وإفلات العناصر</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('sentence_builder')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">📝</div>
                    <div className="text-xs font-black text-text-main">تكوين الجمل</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تركيب العناصر ٤ جمل</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('balloon_pop')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🎈</div>
                    <div className="text-xs font-black text-text-main">فرقعة البالونات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تحدي السرعة الفردي</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('tictactoe')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">❌⭕</div>
                    <div className="text-xs font-black text-text-main">لعبة X-O الكلمات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">مواجهة فرق أو ضد الحاسوب</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('ultimate_tictactoe')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-amber-500/40 rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">👑</div>
                    <div className="text-xs font-black text-text-main">Ultimate XO (9×9)</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">٩ لوحات استراتيجية متداخلة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('basket_catch')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🧺</div>
                    <div className="text-xs font-black text-text-main">سلة التقاط الكلمات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">التقاط المطر الصوتي</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('tug_of_war')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🪢</div>
                    <div className="text-xs font-black text-text-main">تحدي شد الحبل</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تنافس فرق حماسي أو آلي</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('word_ninja')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🥷</div>
                    <div className="text-xs font-black text-text-main">نينجا الكلمات</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تقطيع الكلمات بالسيف</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('space_defense')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🚀</div>
                    <div className="text-xs font-black text-text-main">الدفاع الفضائي</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">معركة السفن والتصويب</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('whack_a_mole')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🔨</div>
                    <div className="text-xs font-black text-text-main">اضرب الخلد</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تحدي المطرقة السريعة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('word_detective')}
                    className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🕵️‍♂️</div>
                    <div className="text-xs font-black text-text-main">المحقق وكلمة السر</div>
                    <div className="text-[10px] text-text-muted font-bold truncate">تخمين حروف الكلمة</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onLaunchGame && onLaunchGame('games_portal')}
                    className="p-3 bg-primary text-white border border-primary/20 rounded-2xl text-start transition-all hover:scale-[1.02] shadow-sm group cursor-pointer min-h-[44px]"
                  >
                    <div className="text-2xl mb-1">🎮</div>
                    <div className="text-xs font-black">بوابة الألعاب</div>
                    <div className="text-[10px] opacity-80 font-bold truncate">جميع وضعيات التحدي</div>
                  </button>

                  {onOpenClassroomBoard && (
                    <button
                      type="button"
                      onClick={onOpenClassroomBoard}
                      className="p-3 bg-surface hover:bg-surface-hover border border-surface-border rounded-2xl text-start transition-all hover:scale-[1.02] shadow-2xs group cursor-pointer min-h-[44px]"
                    >
                      <div className="text-2xl mb-1">🏫</div>
                      <div className="text-xs font-black text-text-main">لوحة الفصل</div>
                      <div className="text-[10px] text-text-muted font-bold truncate">عرض الكلمات على لوحة الفصل</div>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation Controls — bottom padding includes the Android
            safe-area inset so the buttons never sit under the floating
            BottomNav / system gesture bar. */}
        <div className="px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] border-t border-surface-border bg-surface flex items-center justify-between shrink-0">
          {currentStage === 1 && (
            <>
              <button
                type="button"
                onClick={handleStage1Prev}
                disabled={stageQuestionIndex === 0}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border disabled:opacity-40 text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>الكلمة السابقة</span>
              </button>

              <span className="text-xs font-black text-text-muted font-mono">
                {stageQuestionIndex + 1} / {items.length}
              </span>

              <button
                type="button"
                onClick={handleStage1Next}
                className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>{stageQuestionIndex + 1 < items.length ? 'الكلمة التالية' : 'الانتقال لـ صح أم غلط 🚀'}</span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 2 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'تحديد الإجابة الصحيحة') : 'اختر صح أو غلط'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage2NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage2Questions.length ? 'السؤال التالي' : 'الانتقال للمرحلة الثالثة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 3 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'تحديد الاختيار الصحيح') : 'اختر الإجابة المناسبة'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage3NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage3Questions.length ? 'السؤال التالي' : 'الانتقال للمرحلة الرابعة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 4 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'التعلم والاستمرار') : 'اختر من كل المجموعات'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage4NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage4Questions.length ? 'السؤال التالي' : 'الانتقال للمرحلة الخامسة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 5 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'إجابة خاطئة — انتقل للسؤال التالي') : 'تركيب المقاطع الصوتية'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleSyllableNextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < syllableQuestions.length ? 'السؤال التالي' : 'الانتقال للمرحلة السادسة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 6 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'اختر الحرف الناقص الصحيح') : 'حدد الحرف الناقص'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage5NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage5Questions.length ? 'السؤال التالي' : 'الانتقال للمرحلة السابعة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 7 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'إجابة خاطئة — انتقل للسؤال التالي') : 'حدد الحروف المتتالية بالترتيب'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage6NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage6Questions.length ? 'السؤال التالي' : 'الانتقال للمرحلة الثامنة 🚀'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 8 && (
            <>
              <button
                type="button"
                onClick={handlePrevQuestion}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <ChevronRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
                <span>السابق</span>
              </button>

              <div className="text-xs font-bold text-text-muted">
                {isAnswerSubmitted ? (isCorrectAnswer ? 'إجابة صحيحة ✔️ (جاري الانتقال...)' : 'إجابة خاطئة — انتقل للسؤال التالي') : 'ركّب الكلمة كاملاً بالترتيب'}
              </div>

              <button
                type="button"
                disabled={!isAnswerSubmitted}
                onClick={handleStage7NextQuestion}
                className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <span>
                  {stageQuestionIndex + 1 < stage7Questions.length ? 'السؤال التالي' : 'الانتقال لتهانينا والألعاب 🏆'}
                </span>
                <ChevronLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </>
          )}

          {currentStage === 9 && (
            <div className="w-full flex items-center justify-between">
              <button
                type="button"
                onClick={handleResetProgress}
                className="px-4 py-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 min-h-[44px]"
              >
                <RotateCcw className="w-4 h-4 text-primary" />
                <span>إعادة الدراسة من البداية</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer min-h-[44px]"
              >
                العودة للمجموعات
              </button>
            </div>
          )}
        </div>
          </>
        )}
    </div>
  );
};
