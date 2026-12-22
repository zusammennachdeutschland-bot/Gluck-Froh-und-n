import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  LernstudioSet,
  LernstudioItem,
  LernstudioExerciseType,
  LernstudioTheme,
  LernstudioGameCompletionPayload
} from '../../types/lernstudio';
import { CheckCircle2, XCircle, RotateCcw, ArrowRight, Award, Trophy, HelpCircle, ThumbsUp, Volume2 } from 'lucide-react';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../utils/lernstudioAudioUtils';
import { speakGermanText } from '../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../utils/lernstudioTranslations';
import { GameStageBanner, SharedVictoryTrophyArt } from './GameArtAssets';
import { useGameEffects } from './effects/GameEffectsOverlay';
import { GameSetupConfig } from './LernstudioGameSetupScreen';
import { hasGrammarContent, isGrammarSet } from '../grammarEngine';
import {
  buildDynamicQuestionPool,
  evaluateGameQuestionAnswer,
  extractMissingLetterChar,
  isValidMissingLetterMask,
  GameQuestion
} from '../lernstudioQuestionAdapter';
import {
  buildMissingLetterMask,
  buildSeededSessionDeck,
  getItemPromptText,
  isValidMeaningDistractor,
  createSeededRandom,
  seededShuffle
} from '../lernstudioVocabularyAdapter';
import {
  ALL_VERBS,
  SUBJECT_PROMPTS,
  buildVerbConjugationExercise,
  buildVerbSentenceGapExercise,
  isItemVerb,
  resolveVerbFromLernstudioItem
} from '../verbEngine';
import { FALLBACK_NOUN_DISTRACTORS, FALLBACK_VERB_DISTRACTORS } from '../lernstudioDistractors';
import { decideTemplateGameEnd } from './games/useTemplateGameQuestions';


/** Review20 #15: sentence-builder material must be real — a stored
 * 4-element sentence or an example sentence. Never invent one.
 * Army24 #7: the predicate must match the renderer, which only uses
 * sentence4Elements when length === 4 — a stored 3- or 5-element array
 * with no example rendered an unanswerable empty question. */
export function hasSentenceBuilderMaterial(item: LernstudioItem): boolean {
  // R23 R15: distinct real words only — 'Ja ja ja.' / '... --- !!!' /
  // ['Ich','Ich','Ich',''] passed as material and rendered a builder
  // question with nothing to order.
  const distinctWords = (parts: unknown[]): number => new Set(
    parts
      .map((x) => String(x ?? '').normalize('NFC').trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
      .filter(Boolean)
  ).size;
  if (
    Array.isArray(item.sentence4Elements) &&
    item.sentence4Elements.length === 4 &&
    distinctWords(item.sentence4Elements) >= 3
  ) {
    return true;
  }
  const words = String(item.exampleSentenceGerman || '').trim().split(/\s+/).filter(Boolean);
  return distinctWords(words) >= 3;
}

/**
 * Review18 #42: a one-word set (or all synonyms) gave a multiple
 * choice with ONE option — the correct one — a free point and a
 * saved 100% pass with no real test. Top the distractors up from the
 * built-in A1/A2 fallback pool (excluding the target itself, with or
 * without article, and anything with the target's meaning) so every
 * MC question has real alternatives. Deterministic given the pool
 * order the caller shuffled.
 */
export function topUpMcDistractors(
  correct: string,
  existing: string[],
  targetArabic: string | undefined,
  fallbackPool: Array<{ german: string; arabic: string }>,
  wanted: number = 3
): string[] {
  const norm = (v: string) => String(v ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
  const stripArticle = (v: string) => norm(v).replace(/^(der|die|das)\s+/, '');
  const seen = new Set<string>([norm(correct), stripArticle(correct)]);
  // R23 R15: existing entries that ARE the correct answer, empty, or
  // duplicates of each other counted toward `wanted`, so the question
  // shipped with duplicate/blank options and no real top-up.
  const out: string[] = [];
  for (const d of existing || []) {
    const clean = String(d ?? '').trim();
    if (!clean || seen.has(norm(clean)) || seen.has(stripArticle(clean))) continue;
    seen.add(norm(clean));
    seen.add(stripArticle(clean));
    out.push(clean);
  }
  const targetMeaning = norm(targetArabic || '');
  const wantedCount = Number.isFinite(wanted) ? Math.max(0, Math.floor(wanted)) : 3;
  for (const cand of fallbackPool || []) {
    if (out.length >= wantedCount) break;
    const g = String(cand?.german ?? '').trim();
    if (!g || seen.has(norm(g)) || seen.has(stripArticle(g))) continue;
    if (targetMeaning && norm(cand?.arabic ?? '') === targetMeaning) continue;
    seen.add(norm(g));
    seen.add(stripArticle(g));
    out.push(g);
  }
  return out;
}

type GameRunnerMode = LernstudioExerciseType | 'verb_conjugation' | 'verb_sentence' | 'grammar';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

export const LernstudioGameRunner: React.FC<Props> = ({
  set,
  activeTheme,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const { triggerSparkles, triggerFloatingText, triggerConfetti } = useGameEffects();
  const [sessionNonce, setSessionNonce] = useState(0);
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedReportedRef = useRef(false);
  const correctCountRef = useRef(0);
  const attemptCountRef = useRef(0);
  // A10: the final score is reported from this ref, not from the stale
  // render closure captured by the auto-advance timeout.
  const scoreRef = useRef(0);

  useEffect(() => {
    return () => {
      if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
    };
  }, []);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    if (pendingTimeoutRef.current) clearTimeout(pendingTimeoutRef.current);
    pendingTimeoutRef.current = setTimeout(fn, ms);
  };

  const soundFxEnabled = isGameAudioEnabled(gameConfig?.enableSoundFx);
  const playSfx = (sound: Parameters<typeof playLernstudioSound>[0]) => {
    if (soundFxEnabled) playLernstudioSound(sound);
  };
  const playVoice = (feedbackKey: Parameters<typeof playGermanVoiceFeedback>[0]) => {
    if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback(feedbackKey);
  };

  // A5: a stable per-device id (created once in localStorage) so two
  // devices opening the same set get different decks/option orders.
  const [deviceSeedId] = useState(() => {
    try {
      const key = 'glueck_device_seed_id';
      let id = localStorage.getItem(key);
      if (!id) {
        id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(key, id);
      }
      return id;
    } catch {
      return `dev_fallback_${Math.random().toString(36).slice(2, 10)}`;
    }
  });
  const rawItems = useMemo(() => set.items || [], [set.items]);
  const sessionSeed = `${set.id}::${deviceSeedId}::runner::${sessionNonce}`;
  const items = useMemo(() => {
    const requested = gameConfig?.questionCount;
    if (rawItems.length === 0) return [];
    const targetCount = requested && requested > 0 ? requested : rawItems.length;
    return buildSeededSessionDeck(rawItems, targetCount, `${sessionSeed}::items`);
  }, [rawItems, gameConfig?.questionCount, sessionSeed]);

  const hasGrammar = useMemo(() => hasGrammarContent(set), [set]);
  const isPureGrammarSet = useMemo(() => isGrammarSet(set) && rawItems.length === 0, [set, rawItems.length]);

  const grammarQuestions: GameQuestion[] = useMemo(() => {
    if (!hasGrammar) return [];
    const pool = buildDynamicQuestionPool(set, language, {
      questionModeFilter: 'grammar',
      seed: `${sessionSeed}::grammar`
    }).filter((q) => q.type === 'grammar_exercise');
    const requested = gameConfig?.questionCount;
    if (requested && requested > 0 && pool.length > requested) {
      return pool.slice(0, requested);
    }
    return pool;
  }, [set, language, hasGrammar, gameConfig?.questionCount, sessionSeed]);

  const hasVerbsInSet = useMemo(
    () => set.setKind === 'verb_group' || rawItems.some((it) => isItemVerb(it)),
    [set.setKind, rawItems]
  );

  const [selectedGameType, setSelectedGameType] = useState<GameRunnerMode>(() => {
    if (gameConfig?.questionType === 'grammar') return 'grammar';
    if (gameConfig?.questionType === 'verb_conjugation') return 'verb_conjugation';
    if (gameConfig?.questionType === 'verb_sentence') return 'verb_sentence';
    if (hasGrammarContent(set) && (set.items?.length || 0) === 0) return 'grammar';
    return 'multiple_choice';
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);
  const [isCompleted, setIsCompleted] = useState(false);
  // Review19 #45: the completion screen's cup/praise follow the same
  // >=60% decision as `passed`/fanfare — a 0-59% run used to end with
  // the victory trophy and "ممتاز! أكملت التدريب بنجاح". Null until the
  // real (non-retry) run finishes; the practice retry round keeps the
  // original verdict on screen.
  const [finalResult, setFinalResult] = useState<{ accuracy: number; passed: boolean } | null>(null);

  // Game specific states
  const [userAnswerText, setUserAnswerText] = useState('');
  const [selectedOptionIndex, setSelectedOptionIndex] = useState<number | null>(null);
  const [sentenceBuiltIndices, setSentenceBuiltIndices] = useState<number[]>([]);
  const [scrambledSelected, setScrambledSelected] = useState<number[]>([]);
  const [grammarOrderedTokens, setGrammarOrderedTokens] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; message: string; showSolution?: boolean } | null>(null);
  const [teacherOverride, setTeacherOverride] = useState(false);

  // Q25: words/questions answered wrong, shown on the completion screen with a
  // practice-only retry round ("اتدرب على الكلمات دي"). Corrected answers in
  // the retry round do NOT count toward score/points (Q32).
  interface WrongWordEntry {
    id: string;
    german: string;
    arabic: string;
  }
  const [wrongItems, setWrongItems] = useState<WrongWordEntry[]>([]);
  const [retryDeck, setRetryDeck] = useState<LernstudioItem[] | null>(null);
  // Review20 #21: grammar wrongs retry as grammar questions.
  const [retryGrammarDeck, setRetryGrammarDeck] = useState<GameQuestion[] | null>(null);
  const [retryDone, setRetryDone] = useState(false);
  const retryCorrectIdsRef = useRef<Set<string>>(new Set());
  const isRetryRound = retryDeck !== null || retryGrammarDeck !== null;
  const recordWrongItem = (item: LernstudioItem) => {
    const arabic = item.arabic || '';
    setWrongItems((prev) =>
      prev.some((w) => w.id === item.id)
        ? prev
        : [...prev, { id: item.id, german: item.german, arabic }]
    );
  };
  const recordWrongGrammar = (q: GameQuestion) => {
    setWrongItems((prev) =>
      prev.some((w) => w.id === q.id)
        ? prev
        : [...prev, { id: q.id, german: q.correctAnswer, arabic: q.prompt }]
    );
  };
  const startRetryRound = () => {
    // Review20 #21: grammar entries retry in grammar mode first; vocab
    // entries remain in the review list for the next retry tap.
    const grammarDeck = wrongItems
      .map((w) => grammarQuestions.find((q) => q.id === w.id))
      .filter((q): q is GameQuestion => Boolean(q));
    const deck = wrongItems
      .map((w) => rawItems.find((it) => it.id === w.id))
      .filter((it): it is LernstudioItem => Boolean(it));
    if (grammarDeck.length === 0 && deck.length === 0) return;
    retryCorrectIdsRef.current = new Set();
    setRetryDone(false);
    setIsCompleted(false);
    setCurrentIndex(0);
    resetQuestionState();
    if (grammarDeck.length > 0) {
      setRetryGrammarDeck(grammarDeck);
      setRetryDeck(null);
      setSelectedGameType('grammar');
    } else {
      setRetryDeck(deck);
      setRetryGrammarDeck(null);
      setSelectedGameType('multiple_choice');
    }
  };

  // Review20 #15: sentence-builder only over items with real sentence
  // material; the tab hides when there are none.
  const sentenceDeck = useMemo(() => items.filter(hasSentenceBuilderMaterial), [items]);
  // Review20 pass2 #11: missing-letter only over items with a real
  // mask (stored valid mask or a buildable consonant mask). Ei/Au and
  // phrases used to render a blank title graded against an invented
  // letter; they are skipped from this deck entirely.
  const missingLetterDeck = useMemo(
    () =>
      items.filter(
        (it) =>
          (it.missingLetterWord && isValidMissingLetterMask(it.german, it.missingLetterWord)) ||
          buildMissingLetterMask(it.german) !== ''
      ),
    [items]
  );
  const currentItem: LernstudioItem | undefined =
    selectedGameType === 'sentence_builder' && !retryDeck
      ? sentenceDeck[currentIndex]
      : selectedGameType === 'missing_letter' && !retryDeck
        ? missingLetterDeck[currentIndex]
        : (retryDeck ?? items)[currentIndex];
  const currentGrammarQuestion: GameQuestion | undefined =
    (retryGrammarDeck ?? grammarQuestions)[currentIndex];
  const activeListLength =
    selectedGameType === 'grammar'
      ? (retryGrammarDeck ?? grammarQuestions).length
      : selectedGameType === 'sentence_builder' && !retryDeck
        ? sentenceDeck.length
        : selectedGameType === 'missing_letter' && !retryDeck
          ? missingLetterDeck.length
          : (retryDeck ?? items).length;

  // Prepare Multiple Choice Options (German Target Words, deduplicated & seeded)
  const mcOptions = useMemo(() => {
    const isMcLike =
      selectedGameType === 'multiple_choice' ||
      selectedGameType === 'verb_conjugation' ||
      selectedGameType === 'verb_sentence';
    if (!currentItem || !isMcLike) return [];
    const rng = createSeededRandom(`${sessionSeed}::mc::${currentIndex}::${currentItem.id}`);
    const correct = currentItem.german.trim();
    const seen = new Set<string>([correct.toLowerCase()]);
    const uniquePool: string[] = [];
    for (const candidate of seededShuffle(rawItems, rng)) {
      // S7-54: skip synonyms of the target (same meaning, different
      // German) — they are a second correct-looking option judged wrong.
      if (!candidate || !isValidMeaningDistractor(currentItem, candidate, language)) continue;
      const g = candidate.german.trim();
      if (!g || seen.has(g.toLowerCase())) continue;
      seen.add(g.toLowerCase());
      uniquePool.push(g);
      if (uniquePool.length >= 3) break;
    }
    const toppedUp = topUpMcDistractors(
      correct,
      uniquePool,
      currentItem.arabic,
      seededShuffle(
        [
          ...FALLBACK_NOUN_DISTRACTORS.map((d) => ({ german: d.german, arabic: d.arabic })),
          ...FALLBACK_VERB_DISTRACTORS.map((d) => ({ german: d.infinitive, arabic: d.arabic }))
        ],
        rng
      )
    );
    return seededShuffle([correct, ...toppedUp], rng);
  }, [currentItem, rawItems, selectedGameType, currentIndex, sessionSeed, language]);

  // Prepare Scrambled Letters
  const scrambledLetters = useMemo(() => {
    if (!currentItem || selectedGameType !== 'scrambled_letters') return [];
    const rng = createSeededRandom(`${sessionSeed}::scram::${currentIndex}::${currentItem.id}`);
    const cleanWord = currentItem.german.replace(/^(der|die|das)\s+/i, '').trim();
    const chars = cleanWord.split('').map((char, index) => ({ id: index, char }));
    const shuffled = seededShuffle(chars, rng);
    if (shuffled.map((c) => c.char).join('') === cleanWord && shuffled.length > 1) {
      return [...shuffled].reverse();
    }
    return shuffled;
  }, [currentItem, selectedGameType, currentIndex, sessionSeed]);

  // Prepare Sentence Elements and Target Sentence cleanly so check target ALWAYS matches display pieces
  const { sentenceElements, sentenceTarget } = useMemo(() => {
    if (!currentItem) return { sentenceElements: [] as string[], sentenceTarget: '' };
    const rng = createSeededRandom(`${sessionSeed}::sent::${currentIndex}::${currentItem.id}`);
    let orderedParts: string[];
    if (currentItem.sentence4Elements && currentItem.sentence4Elements.length === 4) {
      orderedParts = currentItem.sentence4Elements.map((s) => s.trim()).filter(Boolean);
    } else if (currentItem.exampleSentenceGerman && currentItem.exampleSentenceGerman.trim()) {
      const words = currentItem.exampleSentenceGerman.trim().split(/\s+/).filter(Boolean);
      if (words.length >= 4) {
        const chunk = Math.ceil(words.length / 4);
        orderedParts = [
          words.slice(0, chunk).join(' '),
          words.slice(chunk, chunk * 2).join(' '),
          words.slice(chunk * 2, chunk * 3).join(' '),
          words.slice(chunk * 3).join(' ')
        ].filter(Boolean);
      } else {
        orderedParts = words;
      }
    } else {
      // Review20 #15: no example = no sentence question (deck filtered).
      orderedParts = [];
    }
    const target = orderedParts.join(' ');
    let shuffled = seededShuffle(orderedParts, rng);
    if (shuffled.join(' ') === target && orderedParts.length > 1) {
      shuffled = [...orderedParts].reverse();
    }
    return { sentenceElements: shuffled, sentenceTarget: target };
  }, [currentItem, currentIndex, sessionSeed]);

  const currentVerbEntry = useMemo(() => {
    if (!currentItem) return null;
    if (!isItemVerb(currentItem) && set.setKind !== 'verb_group') return null;
    return resolveVerbFromLernstudioItem(currentItem);
  }, [currentItem, set.setKind]);

  const verbConjugationExercise = useMemo(() => {
    if (selectedGameType !== 'verb_conjugation' || !currentVerbEntry) return null;
    const promptObj = SUBJECT_PROMPTS[(currentIndex * 5) % SUBJECT_PROMPTS.length];
    return buildVerbConjugationExercise(currentVerbEntry, promptObj, 4);
  }, [selectedGameType, currentVerbEntry, currentIndex]);

  const verbSentenceExercise = useMemo(() => {
    if (selectedGameType !== 'verb_sentence' || !currentVerbEntry) return null;
    // R23 R20: kids cap A2 — distractor pool never B1.
    return buildVerbSentenceGapExercise(currentVerbEntry, ALL_VERBS.filter((v) => v.level !== 'B1'));
  }, [selectedGameType, currentVerbEntry]);

  const grammarScrambledTokens = useMemo(() => {
    if (!currentGrammarQuestion || currentGrammarQuestion.grammarType !== 'sentence_ordering') return [];
    const rng = createSeededRandom(`${sessionSeed}::gsent::${currentIndex}::${currentGrammarQuestion.id}`);
    const base =
      currentGrammarQuestion.sentencePieces && currentGrammarQuestion.sentencePieces.length >= 2
        ? currentGrammarQuestion.sentencePieces
        : currentGrammarQuestion.correctAnswer.split(/\s+/).filter(Boolean);
    return seededShuffle(base.map((word, idx) => ({ idx, word })), rng);
  }, [currentGrammarQuestion, currentIndex, sessionSeed]);

  const resetQuestionState = () => {
    if (pendingTimeoutRef.current) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
    setUserAnswerText('');
    setSelectedOptionIndex(null);
    setSentenceBuiltIndices([]);
    setScrambledSelected([]);
    setGrammarOrderedTokens([]);
    setFeedback(null);
    setTeacherOverride(false);
  };

  // A11: switching game-mode tabs starts a fresh run for the new mode —
  // score, streak and accuracy counters must not carry over.
  const switchGameMode = (mode: GameRunnerMode) => {
    setSelectedGameType(mode);
    setCurrentIndex(0);
    setScore(0);
    scoreRef.current = 0;
    setStreak(0);
    correctCountRef.current = 0;
    attemptCountRef.current = 0;
    completedReportedRef.current = false;
    setIsCompleted(false);
    setFinalResult(null);
    // Review 13 #34: wrong/retry state belongs to the old mode's run —
    // carrying it over showed old wrong words on the new mode's
    // completion screen, and switching mid-retry turned the new run
    // into no-points practice.
    setWrongItems([]);
    setRetryDeck(null);
    setRetryGrammarDeck(null);
    setRetryDone(false);
    retryCorrectIdsRef.current = new Set();
    resetQuestionState();
  };

  const handleNextQuestion = () => {
    resetQuestionState();
    if (currentIndex + 1 < activeListLength) {
      setCurrentIndex((prev) => prev + 1);
    } else if (isRetryRound) {
      // End of the practice-only retry round (Q25/Q32): drop the words the
      // child re-answered correctly from the review list and show the
      // completion screen again. No score/accuracy is reported for practice.
      const remaining = wrongItems.filter((w) => !retryCorrectIdsRef.current.has(w.id));
      retryCorrectIdsRef.current = new Set();
      setWrongItems(remaining);
      setRetryDeck(null);
      setRetryGrammarDeck(null);
      setRetryDone(true);
      setCurrentIndex(0);
      setIsCompleted(true);
    } else {
      setIsCompleted(true);
      // L17 (2026-12-06): the victory fanfare is for a real pass only —
      // a failed run (< 60% accuracy) shows the completion screen without
      // the fanfare, the "gewonnen" voice, or confetti.
      const attempts = Math.max(1, attemptCountRef.current);
      const accuracy = Math.min(100, Math.floor((correctCountRef.current / attempts) * 100)); // F2: floor, 59.5% must not round into a >=60% pass
      const end = decideTemplateGameEnd(accuracy);
      setFinalResult({ accuracy, passed: end.passed });
      if (end.showVictory) {
        playSfx('fanfare_victory');
        playVoice('gewonnen');
        triggerConfetti();
      }
      if (!completedReportedRef.current && onGameComplete) {
        completedReportedRef.current = true;
        // A10: sentence-builder questions are worth 15, the rest 10.
        const pointsPerQuestion = selectedGameType === 'sentence_builder' ? 15 : 10;
        onGameComplete({
          gameMode: 'game',
          score: scoreRef.current,
          maxScore: activeListLength * pointsPerQuestion,
          accuracy,
          passed: end.passed,
          difficulty: gameConfig?.difficulty
        });
      }
    }
  };

  const handleRestartGame = () => {
    completedReportedRef.current = false;
    correctCountRef.current = 0;
    attemptCountRef.current = 0;
    retryCorrectIdsRef.current = new Set();
    setWrongItems([]);
    setRetryDeck(null);
    setRetryGrammarDeck(null);
    setRetryDone(false);
    setSessionNonce((n) => n + 1);
    setCurrentIndex(0);
    setScore(0);
    setStreak(0);
    setIsCompleted(false);
    setFinalResult(null);
    resetQuestionState();
  };

  // 1. Multiple Choice Check
  const handleCheckMultipleChoice = (opt: string, idx: number) => {
    if (!currentItem || feedback) return;
    setSelectedOptionIndex(idx);
    if (!isRetryRound) attemptCountRef.current += 1;

    const isCorrect = opt.trim().toLowerCase() === currentItem.german.trim().toLowerCase();
    if (isCorrect) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.rightAnswerMsg });
      playSfx('correct');
      playVoice('richtig');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Richtig!', 50, 40, '#10b981');
      scheduleTimeout(() => {
        handleNextQuestion();
      }, 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${currentItem.german})`
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      // P2-N9: auto-advance after a wrong answer too (Q14), giving the
      // child ~2.5s to read the correct answer shown in the feedback.
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  // 2. Missing Letter Check (strictly exact missing char OR exact full word)
  // A20: mask the noun itself, not the article — 'die Katze' used to show
  // 'd_e Katze' and test the article's vowel instead of the noun.
  const activeMaskedWord = currentItem
    ? // Review 17 #48: a stored fake mask (Ei_) falls back to masking a
      // real letter instead of drilling a non-existent word.
      (currentItem.missingLetterWord &&
      isValidMissingLetterMask(currentItem.german, currentItem.missingLetterWord)
        ? currentItem.missingLetterWord
        : buildMissingLetterMask(currentItem.german))
    : '';

  const handleCheckMissingLetter = () => {
    if (!currentItem || feedback || !activeMaskedWord) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    const expectedFullClean = currentItem.german.replace(/^(der|die|das)\s+/i, '').trim().toLowerCase();
    const expectedFullWithArticle = currentItem.german.trim().toLowerCase();
    const expectedMissingChar = extractMissingLetterChar(currentItem.german, activeMaskedWord).trim().toLowerCase();
    const userClean = userAnswerText.trim().toLowerCase();

    const isCorrect =
      Boolean(userClean) &&
      (userClean === expectedMissingChar ||
        userClean === expectedFullClean ||
        userClean === expectedFullWithArticle);
    if (isCorrect) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.rightAnswerMsg });
      playSfx('correct');
      playVoice('super');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Super!', 50, 40, '#fbbf24');
      scheduleTimeout(() => {
        handleNextQuestion();
      }, 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${currentItem.german})`
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  // 3. Sentence Builder Check
  const handleCheckSentenceBuilder = () => {
    if (!currentItem || feedback) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    const constructedSentence = sentenceBuiltIndices
      .map((i) => sentenceElements[i] || '')
      .join(' ')
      .trim()
      .toLowerCase();
    const originalTarget = sentenceTarget.trim().toLowerCase();

    const isCorrect =
      constructedSentence.replace(/[.,!?]/g, '') === originalTarget.replace(/[.,!?]/g, '');

    if (isCorrect || teacherOverride) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 15);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.perfectSentenceMsg });
      playSfx('correct');
      playVoice('fantastisch');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+15 ★ Fantastisch!', 50, 40, '#fbbf24');
      scheduleTimeout(() => {
        handleNextQuestion();
      }, 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.reorderSolutionMsg} ${sentenceTarget}`,
        showSolution: true
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  // 4. Emoji Vocabulary Check
  const handleCheckEmojiVocab = () => {
    if (!currentItem || feedback) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    const userText = userAnswerText.trim().toLowerCase();
    const targetGerman = currentItem.german.trim().toLowerCase();
    const targetClean = targetGerman.replace(/^(der|die|das)\s+/i, '');

    const isCorrect = userText === targetGerman || userText === targetClean;
    if (isCorrect || teacherOverride) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.rightAnswerMsg });
      playSfx('correct');
      playVoice('richtig');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Richtig!', 50, 40, '#10b981');
      scheduleTimeout(() => {
        handleNextQuestion();
      }, 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${currentItem.german})`
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  // 5. Scrambled Letters Check
  const handleCheckScrambled = () => {
    if (!currentItem || feedback) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    const constructedWord = scrambledSelected.map((i) => scrambledLetters[i]?.char || '').join('').toLowerCase();
    const targetWord = currentItem.german.replace(/^(der|die|das)\s+/i, '').trim().toLowerCase();

    if (constructedWord === targetWord) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.rightAnswerMsg });
      playSfx('correct');
      playVoice('weiter_so');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Weiter so!', 50, 40, '#fbbf24');
      scheduleTimeout(() => {
        handleNextQuestion();
      }, 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${currentItem.german})`
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  // A9: named handler for the verb conjugation/sentence exercises (was an
  // inline onClick that never touched attemptCountRef/correctCountRef and
  // used a raw untracked setTimeout). Accuracy in verb modes now counts.
  const handleCheckVerbExercise = (isRight: boolean, correctAnswer: string) => {
    if (!currentItem || feedback) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    if (isRight) {
      if (isRetryRound) {
        retryCorrectIdsRef.current.add(currentItem.id);
      } else {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({ isCorrect: true, message: t.rightAnswerMsg });
      playLernstudioSound('correct');
      playGermanVoiceFeedback('richtig');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Richtig!', 50, 40, '#10b981');
      scheduleTimeout(() => handleNextQuestion(), 900);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongItem(currentItem);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${correctAnswer})`
      });
      playLernstudioSound('wrong');
      playGermanVoiceFeedback('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  const handleCheckGrammarAnswer = (answerStr: string, optIdx?: number) => {
    if (!currentGrammarQuestion || feedback) return;
    if (!isRetryRound) attemptCountRef.current += 1;
    if (optIdx !== undefined) setSelectedOptionIndex(optIdx);
    const isCorrect = evaluateGameQuestionAnswer(answerStr, currentGrammarQuestion) || teacherOverride;
    if (isCorrect) {
      if (isRetryRound) retryCorrectIdsRef.current.add(currentGrammarQuestion.id);
      if (!isRetryRound) {
        correctCountRef.current += 1;
        setScore((s) => s + 10);
        setStreak((st) => st + 1);
      }
      setFeedback({
        isCorrect: true,
        message: currentGrammarQuestion.explanation
          ? `${t.rightAnswerMsg} — ${currentGrammarQuestion.explanation}`
          : t.rightAnswerMsg
      });
      playSfx('correct');
      playVoice('richtig');
      triggerSparkles(50, 50, '#10b981');
      triggerFloatingText(isRetryRound ? 'صح! 👏' : '+10 ★ Richtig!', 50, 40, '#10b981');
      scheduleTimeout(() => handleNextQuestion(), 1100);
    } else {
      if (!isRetryRound) setStreak(0);
      recordWrongGrammar(currentGrammarQuestion);
      setFeedback({
        isCorrect: false,
        message: `${t.wrongAnswerMsg} (${currentGrammarQuestion.correctAnswer})${
          currentGrammarQuestion.explanation ? ` — ${currentGrammarQuestion.explanation}` : ''
        }`,
        showSolution: true
      });
      playSfx('wrong');
      playVoice('noch_einmal');
      scheduleTimeout(() => handleNextQuestion(), 2500);
    }
  };

  const hasCurrentQuestion =
    selectedGameType === 'grammar' ? Boolean(currentGrammarQuestion) : Boolean(currentItem);

  if (!hasCurrentQuestion && !isCompleted) {
    return (
      <div className="p-8 text-center bg-surface border border-surface-border rounded-2xl space-y-4" dir={language === 'ar' ? 'rtl' : 'ltr'}>
        <HelpCircle className="w-12 h-12 text-primary mx-auto opacity-60" />
        <h3 className="text-lg font-black text-text-main">{t.noSetsFound}</h3>
        <p className="text-xs text-text-muted">{t.noSetsDesc}</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-primary text-white text-xs font-bold rounded-xl shadow-xs min-h-[44px]"
        >
          {t.returnToSetsBtn}
        </button>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-5 rounded-2xl space-y-4 transition-all bg-background text-text-main" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <GameStageBanner
        gameId="game"
        title={t.comprehensivePracticeTitle}
        subtitle={`${getLocalizedSetTitle(set, language)} · ${selectedGameType === 'grammar' ? grammarQuestions.length : items.length} ${selectedGameType === 'grammar' ? (language === 'ar' ? 'تمرين قواعد' : language === 'de' ? 'Grammatikübungen' : 'exercises') : t.vocabularyCount}`}
        emoji={selectedGameType === 'grammar' ? '📘' : '🎯'}
      />

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap bg-surface p-3 sm:p-3.5 rounded-xl border border-surface-border shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-2 text-text-muted hover:text-text-main bg-surface-hover hover:bg-surface rounded-lg text-xs font-bold border border-surface-border transition-colors cursor-pointer inline-flex items-center gap-1 min-h-[44px] min-w-[44px]"
          >
            <ArrowRight className={`w-4 h-4 ${language !== 'ar' ? 'rotate-180' : ''}`} />
            <span>{t.returnToSetsBtn}</span>
          </button>

          <div>
            <h2 className="text-sm sm:text-base font-bold text-text-main flex items-center gap-1.5">
              <span>{getLocalizedSetTitle(set, language)}</span>
            </h2>
            <p className="text-xs text-text-muted">
              {t.levelLabel} {set.level} · {selectedGameType === 'grammar' ? grammarQuestions.length : items.length}{' '}
              {selectedGameType === 'grammar'
                ? language === 'ar'
                  ? 'تمرين قواعد'
                  : language === 'de'
                  ? 'Übungen'
                  : 'exercises'
                : t.vocabularyCount}
            </p>
          </div>
        </div>

        {/* Score & Progress */}
        <div className="flex items-center gap-2">
          <div className="px-2.5 py-1 rounded-lg bg-surface-hover border border-surface-border text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" />
            <span>{t.pointsLabel} {score}</span>
          </div>

          <div className="px-2.5 py-1 rounded-lg bg-surface-hover border border-surface-border text-primary font-bold text-xs flex items-center gap-1">
            <Award className="w-3.5 h-3.5" />
            <span>{t.streakLabel} {streak} 🔥</span>
          </div>

          {isRetryRound && (
            <div className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-600 dark:text-sky-300 font-bold text-xs flex items-center gap-1">
              <span>🔁 جولة تدريب — بدون نقاط</span>
            </div>
          )}
        </div>
      </div>

      {/* Game Type Switcher Tabs */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1 bg-surface-hover p-1 rounded-lg border border-surface-border text-xs font-bold">
        {grammarQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => switchGameMode('grammar')}
            className={`flex-1 min-w-0 sm:min-w-[130px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
              selectedGameType === 'grammar' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            📘 {language === 'ar' ? `تمارين القواعد (${grammarQuestions.length})` : language === 'de' ? `Grammatik (${grammarQuestions.length})` : `Grammar (${grammarQuestions.length})`}
          </button>
        )}

        {hasVerbsInSet && (
          <>
            <button
              type="button"
              onClick={() => switchGameMode('verb_conjugation')}
              className={`flex-1 min-w-0 sm:min-w-[120px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'verb_conjugation' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              🔤 {language === 'ar' ? 'تصريف الأفعال' : 'Conjugation'}
            </button>
            <button
              type="button"
              onClick={() => switchGameMode('verb_sentence')}
              className={`flex-1 min-w-0 sm:min-w-[120px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'verb_sentence' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              ✍️ {language === 'ar' ? 'الفعل في جملة' : 'Verb in Sentence'}
            </button>
          </>
        )}

        {!isPureGrammarSet && (
          <>
            <button
              type="button"
              onClick={() => switchGameMode('multiple_choice')}
              className={`flex-1 min-w-0 sm:min-w-[110px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'multiple_choice' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {t.tabMultipleChoice}
            </button>

            <button
              type="button"
              onClick={() => switchGameMode('missing_letter')}
              className={`flex-1 min-w-0 sm:min-w-[110px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'missing_letter' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {t.tabMissingLetter}
            </button>

            {sentenceDeck.length > 0 && (
            <button
              type="button"
              onClick={() => switchGameMode('sentence_builder')}
              className={`flex-1 min-w-0 sm:min-w-[110px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'sentence_builder' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {t.tabSentenceBuilder}
            </button>
            )}

            <button
              type="button"
              onClick={() => switchGameMode('emoji_vocab')}
              className={`flex-1 min-w-0 sm:min-w-[110px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'emoji_vocab' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {t.tabEmojiVocab}
            </button>

            <button
              type="button"
              onClick={() => switchGameMode('scrambled_letters')}
              className={`flex-1 min-w-0 sm:min-w-[110px] min-h-[44px] py-1.5 px-2.5 rounded-md transition-all cursor-pointer ${
                selectedGameType === 'scrambled_letters' ? 'bg-surface text-primary shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              {t.tabScrambledLetters}
            </button>
          </>
        )}
      </div>

      {/* Game Area */}
      {isCompleted ? (
        <div className={`p-8 rounded-3xl text-center space-y-5 ${activeTheme.cardBg}`}>
          {finalResult?.passed && (
            <div className="w-24 h-24 rounded-2xl overflow-hidden border border-amber-500/40 mx-auto shadow-lg">
              <SharedVictoryTrophyArt className="w-full h-full object-cover" />
            </div>
          )}
          <h2 className="text-2xl font-black text-text-main">
            {finalResult?.passed
              ? t.completedGameTitle
              : language === 'ar'
                ? 'انتهى التدريب — حاول مرة أخرى'
                : language === 'de'
                  ? 'Übung beendet – versuch es noch einmal'
                  : 'Practice finished – try again'}
          </h2>
          <p className="text-sm text-text-muted">
            {finalResult?.passed
              ? t.completedGameDesc
              : language === 'ar'
                ? `الدقة ${finalResult?.accuracy ?? 0}% — أقل من 60%. راجع الكلمات وحاول مرة أخرى.`
                : language === 'de'
                  ? `Genauigkeit ${finalResult?.accuracy ?? 0}% – unter 60%. Wiederhole die Wörter und versuch es noch einmal.`
                  : `Accuracy ${finalResult?.accuracy ?? 0}% – below 60%. Review the words and try again.`}{' '}
            (<strong className="text-primary font-black">{score} {t.pointsLabel}</strong>)
          </p>

          {/* Q25: real review of the words answered wrong + "practice these" */}
          {retryDone && wrongItems.length === 0 && (
            <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">
              🎉 راجعت كل الكلمات اللي غلطت فيها وجاوبتها صح!
            </p>
          )}
          {wrongItems.length > 0 && (
            <div className="text-start space-y-2 max-w-md mx-auto w-full">
              <h3 className="text-xs font-black text-text-main text-center">
                📝 كلمات تحتاج مراجعة ({wrongItems.length}):
              </h3>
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
                      <span className="text-text-main font-mono truncate min-w-0" dir="ltr">{w.german}</span>
                    </div>
                    <span className="text-text-muted truncate min-w-0">{w.arabic}</span>
                  </div>
                ))}
              </div>
              {wrongItems.some((w) => rawItems.some((it) => it.id === w.id) || grammarQuestions.some((q) => q.id === w.id)) && (
                <button
                  type="button"
                  onClick={startRetryRound}
                  className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs min-h-[44px]"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>🔁 اتدرب على الكلمات دي (تدريب بدون نقاط)</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleRestartGame}
              className="px-5 py-2.5 bg-primary text-white rounded-xl text-xs font-black shadow-md inline-flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.restartGameBtn}</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="px-5 py-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-black cursor-pointer min-h-[44px]"
            >
              {t.returnToSetsBtn}
            </button>
          </div>
        </div>
      ) : selectedGameType === 'grammar' && currentGrammarQuestion ? (
        <div className={`p-5 sm:p-7 rounded-3xl space-y-6 shadow-lg border ${activeTheme.cardBg}`}>
          {/* Question Progress bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-extrabold text-text-muted">
              <span>{t.questionProgress} {currentIndex + 1} / {(retryGrammarDeck ?? grammarQuestions).length}</span>
              {/* Army24 #8: %/bar use the same retry-aware denominator as the counter. */}
              <span>{Math.round(((currentIndex + 1) / Math.max(1, (retryGrammarDeck ?? grammarQuestions).length)) * 100)}%</span>
            </div>
            <div className="w-full h-2 bg-surface-hover rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300 rounded-full"
                style={{ width: `${((currentIndex + 1) / Math.max(1, (retryGrammarDeck ?? grammarQuestions).length)) * 100}%` }}
              />
            </div>
          </div>

          <div className="p-4 sm:p-5 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-2">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="text-xl">📘</span>
              <span className="px-2.5 py-0.5 rounded-lg bg-surface border border-surface-border text-[11px] font-black text-primary">
                {currentGrammarQuestion.grammarType || 'grammar'}
              </span>
              {currentGrammarQuestion.isUncertain && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[10px] font-black text-amber-600">
                  ⚠️ {language === 'ar' ? 'يُنصح بالمراجعة' : 'Review'}
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-2xl font-black text-text-main leading-relaxed" dir="auto">
              {currentGrammarQuestion.prompt}
            </h3>
            {currentGrammarQuestion.sentenceWithBlank &&
              currentGrammarQuestion.sentenceWithBlank !== currentGrammarQuestion.prompt && (
                <p className="text-base sm:text-lg font-mono font-bold text-primary" dir="ltr">
                  {currentGrammarQuestion.sentenceWithBlank}
                </p>
              )}
            {currentGrammarQuestion.subPrompt && (
              <p className="text-xs sm:text-sm font-bold text-rose-500 line-through/70" dir="auto">
                {currentGrammarQuestion.subPrompt}
              </p>
            )}
            {(() => {
              const nonSpoilerSpeech =
                currentGrammarQuestion.sentenceWithBlank && !currentGrammarQuestion.sentenceWithBlank.includes('___')
                  ? currentGrammarQuestion.sentenceWithBlank
                  : currentGrammarQuestion.faultySentence ||
                    currentGrammarQuestion.prompt.replace(/_{2,}|\.{3,}/g, ' ').trim();
              const speechToPlay = feedback !== null ? currentGrammarQuestion.correctAnswer : nonSpoilerSpeech;
              if (!speechToPlay) return null;
              return (
                <button
                  type="button"
                  onClick={() => speakGermanText(speechToPlay, 0.85)}
                  className="mt-1 px-3 py-1 rounded-xl bg-surface border border-surface-border text-[11px] font-bold text-primary hover:bg-surface-hover cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>
                    {feedback !== null
                      ? language === 'ar'
                        ? 'نطق الإجابة الصحيحة'
                        : 'Listen to Answer'
                      : language === 'ar'
                      ? 'استمع للسؤال'
                      : 'Listen'}
                  </span>
                </button>
              );
            })()}
          </div>

          {currentGrammarQuestion.grammarType === 'sentence_ordering' ? (
            <div className="space-y-4">
              <div
                className="p-4 bg-surface rounded-2xl border-2 border-dashed border-primary/40 min-h-[64px] flex items-center justify-center gap-2 flex-wrap"
                dir="ltr"
              >
                {grammarOrderedTokens.length === 0 ? (
                  <span className="text-xs text-text-muted font-bold">
                    {language === 'ar' ? 'اضغط على الكلمات بالترتيب الصحيح...' : 'Tap words in order...'}
                  </span>
                ) : (
                  grammarOrderedTokens.map((tokIdx, pos) => (
                    <button
                      key={`${tokIdx}_${pos}`}
                      type="button"
                      disabled={feedback !== null}
                      onClick={() => setGrammarOrderedTokens((prev) => prev.filter((_, p) => p !== pos))}
                      className="px-3 py-1.5 bg-primary text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer hover:bg-rose-500 transition-colors font-mono min-h-[44px]"
                    >
                      {grammarScrambledTokens[tokIdx]?.word} ×
                    </button>
                  ))
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2" dir="ltr">
                {grammarScrambledTokens.map((item, idx) => {
                  const used = grammarOrderedTokens.includes(idx);
                  return (
                    <button
                      key={`${item.word}_${idx}`}
                      type="button"
                      disabled={used || feedback !== null}
                      onClick={() => setGrammarOrderedTokens((prev) => [...prev, idx])}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer font-mono ${
                        used
                          ? 'opacity-30 bg-surface-hover border-surface-border'
                          : 'bg-surface hover:bg-primary-soft border-surface-border text-text-main shadow-xs'
                      } min-h-[44px]`}
                    >
                      {item.word}
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  disabled={feedback !== null || grammarOrderedTokens.length === 0}
                  onClick={() => {
                    const assembled = grammarOrderedTokens
                      .map((idx) => grammarScrambledTokens[idx]?.word || '')
                      .join(' ');
                    handleCheckGrammarAnswer(assembled);
                  }}
                  className={`px-8 py-3 rounded-2xl font-black text-xs shadow-md transition-all cursor-pointer disabled:opacity-50 ${activeTheme.primaryBg} min-h-[44px]`}
                >
                  {t.checkAnswerBtn}
                </button>
              </div>
            </div>
          ) : currentGrammarQuestion.grammarType === 'short_answer' ||
            !currentGrammarQuestion.options ||
            currentGrammarQuestion.options.length < 2 ? (
            <div className="space-y-3 max-w-md mx-auto">
              <input
                type="text"
                disabled={feedback !== null}
                value={userAnswerText}
                onChange={(e) => setUserAnswerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && userAnswerText.trim()) {
                    handleCheckGrammarAnswer(userAnswerText);
                  }
                }}
                placeholder={language === 'ar' ? 'اكتب الإجابة بالألمانية...' : 'Type your German answer...'}
                dir="ltr"
                className="w-full px-4 py-3 rounded-2xl border border-surface-border bg-surface text-text-main text-center font-bold text-base focus:outline-none focus:border-primary font-mono min-h-[44px]"
              />
              <button
                type="button"
                disabled={feedback !== null || !userAnswerText.trim()}
                onClick={() => handleCheckGrammarAnswer(userAnswerText)}
                className={`w-full py-3 rounded-2xl font-black text-xs transition-all shadow-md cursor-pointer disabled:opacity-50 ${activeTheme.primaryBg} min-h-[44px]`}
              >
                {t.checkAnswerBtn}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
              {currentGrammarQuestion.options.map((opt, idx) => (
                <button
                  key={`${opt}_${idx}`}
                  type="button"
                  disabled={feedback !== null}
                  onClick={() => handleCheckGrammarAnswer(opt, idx)}
                  className={`p-4 rounded-2xl font-black text-sm sm:text-base text-center transition-all border cursor-pointer font-mono ${
                    selectedOptionIndex === idx
                      ? feedback?.isCorrect
                        ? 'bg-emerald-500 text-white border-emerald-600'
                        : 'bg-rose-500 text-white border-rose-600'
                      : feedback !== null &&
                        !feedback.isCorrect &&
                        opt.trim().toLowerCase() === currentGrammarQuestion.correctAnswer.trim().toLowerCase()
                      ? 'bg-emerald-500 text-white border-emerald-600'
                      : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                  } min-h-[44px]`}
                >
                  {opt}
                  {feedback !== null &&
                  !feedback.isCorrect &&
                  opt.trim().toLowerCase() === currentGrammarQuestion.correctAnswer.trim().toLowerCase()
                    ? ' ✓'
                    : ''}
                </button>
              ))}
            </div>
          )}

          {feedback && (
            <div
              className={`p-4 sm:p-5 rounded-2xl border animate-scale-up space-y-3 ${
                feedback.isCorrect
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                  {feedback.isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                  )}
                  <span>{feedback.message}</span>
                </div>

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md cursor-pointer transition-all inline-flex items-center gap-1 min-h-[44px]"
                >
                  <span>
                    {currentIndex + 1 < grammarQuestions.length
                      ? language === 'ar'
                        ? 'السؤال التالي ➔'
                        : language === 'de'
                        ? 'Nächste Frage ➔'
                        : 'Next Question ➔'
                      : language === 'ar'
                      ? 'إنهاء التدريب 🎉'
                      : language === 'de'
                      ? 'Training beenden 🎉'
                      : 'Finish Practice 🎉'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        currentItem && (
          <div className={`p-5 sm:p-7 rounded-3xl space-y-6 shadow-lg border ${activeTheme.cardBg}`}>
            {/* Question Progress bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-extrabold text-text-muted">
                <span>{t.questionProgress} {activeListLength > 0 ? currentIndex + 1 : 0} / {activeListLength}</span>
                <span>{activeListLength > 0 ? Math.round(((currentIndex + 1) / activeListLength) * 100) : 0}%</span>
              </div>
              <div className="w-full h-2 bg-surface-hover rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 rounded-full"
                  style={{ width: `${activeListLength > 0 ? ((currentIndex + 1) / activeListLength) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* VERB CONJUGATION & VERB IN SENTENCE MODES */}
            {(selectedGameType === 'verb_conjugation' || selectedGameType === 'verb_sentence') &&
              (verbConjugationExercise || verbSentenceExercise) && (() => {
                const activeEx =
                  selectedGameType === 'verb_conjugation' ? verbConjugationExercise : verbSentenceExercise;
                if (!activeEx) return null;
                const promptTitle =
                  selectedGameType === 'verb_conjugation' && verbConjugationExercise
                    ? verbConjugationExercise.promptAr
                    : verbSentenceExercise!.sentenceWithBlank;
                const promptSub =
                  selectedGameType === 'verb_conjugation' && verbConjugationExercise
                    ? verbConjugationExercise.promptDe
                    : verbSentenceExercise!.sentenceArabic;

                return (
                  <div className="space-y-5">
                    <div className="p-4 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-1.5">
                      <span className="text-2xl block">{selectedGameType === 'verb_conjugation' ? '🔤' : '✍️'}</span>
                      <h3 className="text-lg sm:text-2xl font-black text-text-main" dir="auto">
                        {promptTitle}
                      </h3>
                      {promptSub && (
                        <p className="text-xs sm:text-sm font-bold text-primary" dir="auto">
                          {promptSub}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
                      {activeEx.options.map((opt, idx) => {
                        const isRight = opt.trim().toLowerCase() === activeEx.correctAnswer.trim().toLowerCase();
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={feedback !== null}
                            onClick={() => {
                              setSelectedOptionIndex(idx);
                              handleCheckVerbExercise(isRight, activeEx.correctAnswer);
                            }}
                            className={`p-4 rounded-2xl font-black text-base text-center transition-all border cursor-pointer font-mono ${
                              selectedOptionIndex === idx
                                ? feedback?.isCorrect
                                  ? 'bg-emerald-500 text-white border-emerald-600'
                                  : 'bg-rose-500 text-white border-rose-600'
                                : feedback !== null && !feedback.isCorrect && isRight
                                ? 'bg-emerald-500 text-white border-emerald-600'
                                : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                            } min-h-[44px]`}
                          >
                            {opt}
                            {feedback !== null && !feedback.isCorrect && isRight ? ' ✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            {/* GAME 1: MULTIPLE CHOICE (also serves as fallback on non-verb items in mixed sets) */}
            {(selectedGameType === 'multiple_choice' ||
              ((selectedGameType === 'verb_conjugation' || selectedGameType === 'verb_sentence') &&
                !currentVerbEntry)) && (
              <div className="space-y-5">
                <div className="p-4 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-1">
                  <span className="text-3xl block mb-1">{currentItem.emoji || '📚'}</span>
                  <h3 className="text-2xl sm:text-3xl font-black text-text-main">
                    {getItemPromptText(currentItem, language)}
                  </h3>
                  <p className="text-xs font-bold text-primary mt-2">{t.mcPrompt}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" dir="ltr">
                  {mcOptions.map((opt, idx) => {
                    const isCorrectOption =
                      opt.trim().toLowerCase() === currentItem.german.trim().toLowerCase();
                    const showCorrectOption =
                      feedback !== null && !feedback.isCorrect && isCorrectOption;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={feedback !== null}
                        onClick={() => handleCheckMultipleChoice(opt, idx)}
                        className={`p-4 rounded-2xl font-black text-base text-center transition-all border cursor-pointer font-mono ${
                          selectedOptionIndex === idx
                            ? feedback?.isCorrect
                              ? 'bg-emerald-500 text-white border-emerald-600'
                              : 'bg-red-500 text-white border-red-600'
                            : showCorrectOption
                            ? 'bg-emerald-500 text-white border-emerald-600'
                            : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                        } min-h-[44px]`}
                      >
                        {opt}
                        {showCorrectOption ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* GAME 2: MISSING LETTER */}
            {selectedGameType === 'missing_letter' && (
              <div className="space-y-5">
                <div className="p-4 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-2">
                  <span className="text-3xl block">{currentItem.emoji || '🔤'}</span>
                  <h3 className="text-2xl sm:text-3xl font-black text-primary tracking-widest font-mono" dir="ltr">
                    {activeMaskedWord}
                  </h3>
                  <p className="text-xs text-text-muted font-bold">{getItemPromptText(currentItem, language)}</p>
                </div>

                <div className="space-y-3 max-w-md mx-auto">
                  <label className="text-xs font-bold text-text-muted block text-center">{t.missingLetterPrompt}</label>
                  <input
                    type="text"
                    disabled={feedback !== null}
                    value={userAnswerText}
                    onChange={(e) => setUserAnswerText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && userAnswerText.trim()) handleCheckMissingLetter();
                    }}
                    placeholder="..."
                    dir="ltr"
                    className="w-full px-4 py-3 rounded-2xl border border-surface-border bg-surface text-text-main text-center font-bold text-lg focus:outline-none focus:border-primary font-mono min-h-[44px]"
                  />
                  <button
                    type="button"
                    disabled={feedback !== null || !userAnswerText.trim()}
                    onClick={handleCheckMissingLetter}
                    className={`w-full py-3 rounded-2xl font-black text-xs transition-all shadow-md cursor-pointer ${activeTheme.primaryBg} min-h-[44px]`}
                  >
                    {t.checkAnswerBtn}
                  </button>
                </div>
              </div>
            )}

            {/* GAME 3: SENTENCE BUILDER */}
            {selectedGameType === 'sentence_builder' && (
              <div className="space-y-5">
                <div className="p-4 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-1">
                  <span className="text-xs font-bold text-primary block">{t.sentenceBuilderPrompt}</span>
                  <p className="text-xs text-text-muted font-bold">{currentItem.exampleSentenceArabic || getItemPromptText(currentItem, language)}</p>
                </div>

                {/* Built sentence drop target */}
                <div className="p-4 bg-surface rounded-2xl border-2 border-dashed border-primary/40 min-h-[70px] flex items-center justify-center gap-2 flex-wrap" dir="ltr">
                  {sentenceBuiltIndices.length === 0 ? (
                    <span className="text-xs text-text-muted font-bold">...</span>
                  ) : (
                    sentenceBuiltIndices.map((elemIdx, pos) => (
                      <button
                        key={`${elemIdx}_${pos}`}
                        type="button"
                        onClick={() => setSentenceBuiltIndices((prev) => prev.filter((_, i) => i !== pos))}
                        className="px-3 py-1.5 bg-primary text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer hover:bg-red-500 transition-colors font-mono min-h-[44px]"
                      >
                        {sentenceElements[elemIdx]} ×
                      </button>
                    ))
                  )}
                </div>

                {/* Elements choices */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" dir="ltr">
                  {sentenceElements.map((elem, idx) => {
                    const isUsed = sentenceBuiltIndices.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isUsed || feedback !== null}
                        onClick={() => setSentenceBuiltIndices((prev) => [...prev, idx])}
                        className={`p-3 rounded-xl font-bold text-xs border transition-all cursor-pointer font-mono ${
                          isUsed
                            ? 'opacity-30 bg-surface-hover border-surface-border'
                            : 'bg-surface hover:bg-primary-soft border-surface-border text-text-main shadow-xs'
                        } min-h-[44px]`}
                      >
                        {elem}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTeacherOverride((prev) => !prev)}
                    className="text-[11px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>{t.teacherPassBtn}</span>
                  </button>

                  <button
                    type="button"
                    disabled={feedback !== null || sentenceBuiltIndices.length === 0}
                    onClick={handleCheckSentenceBuilder}
                    className={`px-6 py-2.5 rounded-xl font-black text-xs shadow-md transition-all cursor-pointer ${activeTheme.primaryBg} min-h-[44px]`}
                  >
                    {t.checkAnswerBtn}
                  </button>
                </div>
              </div>
            )}

            {/* GAME 4: EMOJI VOCABULARY */}
            {selectedGameType === 'emoji_vocab' && (
              <div className="space-y-5">
                <div className="p-6 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-2">
                  <span className="text-6xl sm:text-7xl block">{currentItem.emoji || '🐱'}</span>
                  <p className="text-xs font-bold text-primary">{t.emojiVocabPrompt}</p>
                </div>

                <div className="space-y-3 max-w-md mx-auto">
                  <input
                    type="text"
                    disabled={feedback !== null}
                    value={userAnswerText}
                    onChange={(e) => setUserAnswerText(e.target.value)}
                    placeholder="e.g. die Katze"
                    dir="ltr"
                    className="w-full px-4 py-3 rounded-2xl border border-surface-border bg-surface text-text-main text-center font-bold text-base focus:outline-none focus:border-primary font-mono min-h-[44px]"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setTeacherOverride((prev) => !prev)}
                      className="text-[11px] font-bold text-text-muted hover:text-primary cursor-pointer inline-flex items-center gap-1 min-h-[44px]"
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>{t.teacherPassBtn}</span>
                    </button>

                    <button
                      type="button"
                      disabled={feedback !== null || !userAnswerText.trim()}
                      onClick={handleCheckEmojiVocab}
                      className={`px-6 py-2.5 rounded-xl font-black text-xs shadow-md transition-all cursor-pointer ${activeTheme.primaryBg} min-h-[44px]`}
                    >
                      {t.checkAnswerBtn}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* GAME 5: SCRAMBLED LETTERS */}
            {selectedGameType === 'scrambled_letters' && (
              <div className="space-y-5">
                <div className="p-4 bg-primary-soft/50 border border-primary-border/40 rounded-2xl text-center space-y-1">
                  <span className="text-xs font-bold text-primary block">{t.scrambledPrompt}</span>
                  <p className="text-xs text-text-muted font-bold">{getItemPromptText(currentItem, language)}</p>
                </div>

                {/* Built word target */}
                <div className="p-4 bg-surface rounded-2xl border-2 border-dashed border-primary/40 min-h-[60px] flex items-center justify-center gap-1.5 flex-wrap" dir="ltr">
                  {scrambledSelected.length === 0 ? (
                    <span className="text-xs text-text-muted font-bold">...</span>
                  ) : (
                    scrambledSelected.map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setScrambledSelected((prev) => prev.filter((i) => i !== idx))}
                        className="w-11 h-11 bg-primary text-white rounded-xl text-base font-black shadow-xs cursor-pointer hover:bg-red-500 transition-colors font-mono min-h-[44px]"
                      >
                        {scrambledLetters[idx].char}
                      </button>
                    ))
                  )}
                </div>

                {/* Letters pool */}
                <div className="flex items-center justify-center gap-2 flex-wrap" dir="ltr">
                  {scrambledLetters.map((item, idx) => {
                    const isUsed = scrambledSelected.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isUsed || feedback !== null}
                        onClick={() => setScrambledSelected((prev) => [...prev, idx])}
                        className={`w-11 h-11 rounded-xl text-lg font-black border transition-all cursor-pointer font-mono ${
                          isUsed
                            ? 'opacity-20 bg-surface-hover border-surface-border'
                            : 'bg-surface hover:bg-primary-soft border-surface-border text-text-main shadow-xs'
                        }`}
                      >
                        {item.char}
                      </button>
                    );
                  })}
                </div>

                <div className="text-center pt-2">
                  <button
                    type="button"
                    disabled={feedback !== null || scrambledSelected.length === 0}
                    onClick={handleCheckScrambled}
                    className={`px-8 py-3 rounded-2xl font-black text-xs shadow-md transition-all cursor-pointer ${activeTheme.primaryBg} min-h-[44px]`}
                  >
                    {t.checkAnswerBtn}
                  </button>
                </div>
              </div>
            )}

            {/* Feedback & Next Banner */}
            {feedback && (
              <div
                className={`p-4 sm:p-5 rounded-2xl border animate-scale-up space-y-3 ${
                  feedback.isCorrect
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                    {feedback.isCorrect ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> : <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
                    <span>{feedback.message}</span>
                  </div>

                  <button
                    type="button"
                    onClick={handleNextQuestion}
                    className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md cursor-pointer transition-all inline-flex items-center gap-1 min-h-[44px]"
                  >
                    <span>{currentIndex + 1 < activeListLength ? (language === 'ar' ? 'السؤال التالي ➔' : language === 'de' ? 'Nächste Frage ➔' : 'Next Question ➔') : (language === 'ar' ? 'إنهاء التدريب 🎉' : language === 'de' ? 'Training beenden 🎉' : 'Finish Practice 🎉')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
};
