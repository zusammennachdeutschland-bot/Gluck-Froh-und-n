import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { computeTemplateGameAccuracy, decideTemplateGameEnd } from './useTemplateGameQuestions';
import { speakGermanText } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import { getSetVocabularyItems, AdaptedVocabItem, createSeededRandom, getVocabPromptText } from '../../../utils/lernstudioVocabularyAdapter';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { GameEffectsOverlay, GameSettingsControls } from '../effects/GameEffectsOverlay';
import {
  ArrowLeft,
  RotateCcw,
  Volume2,
  Search,
  Key,
  Lightbulb
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

const GERMAN_LETTERS_ROW1 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const GERMAN_LETTERS_ROW2 = ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];
const GERMAN_LETTERS_ROW3 = ['U', 'V', 'W', 'X', 'Y', 'Z', 'Ä', 'Ö', 'Ü', 'ß'];

/**
 * P11 (fifth-pass): letter-attempt tally for WordDetective accuracy.
 * Accuracy used to be words-solved / total-words, so a player could guess
 * any number of wrong letters on every word and still finish at 100% —
 * the 60% victory rule was bypassed in this one game. Accuracy is now
 * first-attempt letter accuracy: every player letter guess counts in the
 * denominator, only correct letters in the numerator. Pure so the gate is
 * testable without a React/DOM harness.
 */
export interface WordDetectiveLetterTally {
  correctGuesses: number;
  totalGuesses: number;
}

// R23 R17: a corrupt tally (null/negative/NaN from a restored
// session) crashed the guess handler or poisoned accuracy forever.
function cleanTally(tally: WordDetectiveLetterTally): WordDetectiveLetterTally {
  const clean = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  };
  const totalGuesses = clean(tally?.totalGuesses);
  return {
    correctGuesses: Math.min(totalGuesses, clean(tally?.correctGuesses)),
    totalGuesses
  };
}

export function recordWordDetectiveLetterGuess(
  tally: WordDetectiveLetterTally,
  isCorrectLetter: boolean
): WordDetectiveLetterTally {
  const clean = cleanTally(tally);
  return {
    correctGuesses: clean.correctGuesses + (isCorrectLetter ? 1 : 0),
    totalGuesses: clean.totalGuesses + 1
  };
}

/**
 * S7-61: a hint-revealed letter counts as a NON-correct attempt. Hints
 * were unlimited and uncounted, so guessing one letter and hinting the
 * rest of every word reported 100% accuracy and passed the 60% victory
 * gate. Counting (rather than capping) keeps hints available for stuck
 * kids while making the accuracy honest.
 */
export function recordWordDetectiveHint(
  tally: WordDetectiveLetterTally
): WordDetectiveLetterTally {
  const clean = cleanTally(tally);
  return {
    correctGuesses: clean.correctGuesses,
    totalGuesses: clean.totalGuesses + 1
  };
}

/**
 * Army24 #2: per-character uppercase that never changes length.
 * `'ß'.toUpperCase()` is `'SS'`, so building the required set from
 * `targetWord.toUpperCase()` put S,S in the set and never ß: the ß
 * keyboard key always counted as a wrong guess and the ß slot could
 * never reveal (`guessedLetters.has('SS')` is unreachable). ß stays ß
 * everywhere — required set, keyboard, hint, and slot reveal.
 */
export function normalizeWordDetectiveChar(char: string): string {
  // R23 R17: junk/multi-char input returned multi-char 'letters' that
  // could never match a keyboard key or a slot.
  const first = String(char || '').normalize('NFC').charAt(0);
  if (!first) return '';
  if (first === 'ß' || first === 'ẞ') return 'ß';
  return first.toUpperCase();
}

/** The guessable letters of a target word, ß preserved as one letter. */
export function wordDetectiveRequiredChars(targetWord: string): string[] {
  // R23 R13: NFC first — an imported NFD word (a + combining
  // diaeresis) required plain A, so the Ä key counted wrong and the
  // umlaut slot never revealed as Ä.
  return String(targetWord || '')
    .normalize('NFC')
    .split('')
    .map(normalizeWordDetectiveChar)
    .filter((char) => /[A-ZÄÖÜß]/.test(char));
}

/** First-attempt letter accuracy (0–100) — the 60% gate input. 0 guesses is 0%. */
export function computeWordDetectiveAccuracy(tally: WordDetectiveLetterTally): number {
  const clean = cleanTally(tally);
  return computeTemplateGameAccuracy(clean.correctGuesses, clean.totalGuesses);
}

export const LernstudioWordDetectiveGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displayTitle = getLocalizedSetTitle(set, language);
  const difficulty = gameConfig?.difficulty || set.difficulty || 'medium';
  const maxMistakes = difficulty === 'easy' ? 8 : difficulty === 'hard' ? 4 : 6;
  const enableAudio = isGameAudioEnabled(gameConfig?.enableAudio);
  const enableSoundFx = isGameAudioEnabled(gameConfig?.enableSoundFx);

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const items = useMemo(
    () => getSetVocabularyItems(set, language, gameConfig?.questionCount, sessionSeed),
    [set, language, gameConfig?.questionCount, sessionSeed]
  );

  const [currentIndex, setCurrentIndex] = useState(0);
  const [guessedLetters, setGuessedLetters] = useState<Set<string>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [score, setScore] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [isVictory, setIsVictory] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const { particles, popups, triggerCorrect, triggerWrong, triggerVictory } = useGameEffects();

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // P11: letter-attempt tally (see recordWordDetectiveLetterGuess) — the
  // accuracy denominator. Replaces the old solved-words count, which let
  // any number of wrong guesses still report 100%.
  const letterTallyRef = useRef<WordDetectiveLetterTally>({ correctGuesses: 0, totalGuesses: 0 });
  const reportedRef = useRef(false);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
    };
  }, []);

  const reportCompletion = useCallback(
    (passed: boolean, finalScore: number) => {
      if (reportedRef.current || !onGameComplete) return;
      reportedRef.current = true;
      const total = Math.max(1, items.length);
      onGameComplete({
        gameMode: 'word_detective',
        score: finalScore,
        maxScore: total * 100,
        // P11: the recorded accuracy is the letter-attempt accuracy, not
        // words solved — otherwise the per-set game stats still showed 100%.
        accuracy: computeWordDetectiveAccuracy(letterTallyRef.current),
        passed,
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        difficulty
      });
    },
    [onGameComplete, items.length, difficulty]
  );

  const currentItem: AdaptedVocabItem | undefined = items[currentIndex % Math.max(1, items.length)];
  const targetWord = (currentItem?.german || '').trim().normalize('NFC');

  // Normalize target characters (ignoring spaces and punctuation in guess requirements)
  const requiredChars = useMemo(() => wordDetectiveRequiredChars(targetWord), [targetWord]);

  // Check if fully solved
  const isWordSolved = useMemo(() => {
    if (requiredChars.length === 0) return false;
    return requiredChars.every((char) => guessedLetters.has(char));
  }, [requiredChars, guessedLetters]);

  const handleNextWord = () => {
    setCurrentIndex((prev) => prev + 1);
    setGuessedLetters(new Set());
    setMistakes(0);
  };

  // Handle letter guess
  const handleGuessLetter = (letter: string, fromHint = false) => {
    if (guessedLetters.has(letter) || isGameOver || isWordSolved) return;

    const nextGuessed = new Set(guessedLetters);
    nextGuessed.add(letter);
    setGuessedLetters(nextGuessed);

    const isInWord = requiredChars.includes(letter);

    // P11/S7-61: every player guess counts toward accuracy, and a
    // hint-revealed letter counts as a non-correct attempt — otherwise
    // hinting every remaining letter still reported 100%.
    letterTallyRef.current = fromHint
      ? recordWordDetectiveHint(letterTallyRef.current)
      : recordWordDetectiveLetterGuess(letterTallyRef.current, isInWord);

    if (isInWord) {
      if (enableSoundFx) playLernstudioSound('correct');

      const allDone = requiredChars.every((ch) => nextGuessed.has(ch));
      if (allDone) {
        if (enableAudio) speakGermanText(targetWord);
        const nextScore = score + 100;
        setScore(nextScore);
        triggerCorrect(100, 'Gelöst!');
        if (enableSoundFx) playGermanVoiceFeedback('correct');

        if (currentIndex + 1 >= items.length) {
          // OLD-12: victory gated on first-attempt accuracy >= 60%.
          // P11: the accuracy is letter-attempt accuracy, not words
          // solved — wrong guesses now lower it below the gate.
          const end = decideTemplateGameEnd(computeWordDetectiveAccuracy(letterTallyRef.current));
          if (end.showVictory) {
            setIsVictory(true);
            triggerVictory();
            if (enableSoundFx) playGermanVoiceFeedback('victory');
          } else {
            setIsGameOver(true);
            if (enableSoundFx) playLernstudioSound('wrong');
          }
          reportCompletion(end.passed, nextScore);
        } else {
          const tid = setTimeout(() => {
            handleNextWord();
          }, 1800);
          timeoutsRef.current.push(tid);
        }
      }
    } else {
      if (enableSoundFx) playLernstudioSound('wrong');
      triggerWrong();
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);

      if (nextMistakes >= maxMistakes) {
        // R15-17: mistakes-out still wins at >=60% letter accuracy.
        const end = decideTemplateGameEnd(computeWordDetectiveAccuracy(letterTallyRef.current));
        if (end.showVictory) {
          setIsVictory(true);
          triggerVictory();
          if (enableSoundFx) playGermanVoiceFeedback('victory');
        } else {
          setIsGameOver(true);
          if (enableSoundFx) playGermanVoiceFeedback('try_again');
        }
        reportCompletion(end.passed, score);
      }
    }
  };

  // Provide a hint: reveals an unguessed letter deterministically via seed
  const handleUseHint = () => {
    if (isWordSolved || isGameOver) return;
    const remaining = requiredChars.filter((c) => !guessedLetters.has(c));
    if (remaining.length === 0) return;

    const rng = createSeededRandom(sessionSeed + currentIndex * 29 + hintsUsed * 13);
    const randomLetter = remaining[Math.floor(rng() * remaining.length)];
    handleGuessLetter(randomLetter, true);
    setHintsUsed((h) => h + 1);
  };

  const handleRestart = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    letterTallyRef.current = { correctGuesses: 0, totalGuesses: 0 };
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setCurrentIndex(0);
    setGuessedLetters(new Set());
    setMistakes(0);
    setScore(0);
    setHintsUsed(0);
    setIsGameOver(false);
    setIsVictory(false);
  };

  if (!items || items.length === 0) {
    return (
      <div className="p-8 text-center bg-surface rounded-3xl border border-surface-border">
        <p className="text-text-muted font-bold">لا توجد كلمات كافية في هذه المجموعة.</p>
        <button onClick={onBack} className="mt-4 px-4 py-2 bg-primary text-white rounded-xl min-h-[44px]">
          العودة
        </button>
      </div>
    );
  }

  return (
    <div
      className="min-h-[85vh] p-3 sm:p-5 rounded-3xl space-y-4 select-none transition-all bg-background text-text-main flex flex-col justify-between"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Top Header Bar */}
      <div className="bg-surface p-3 sm:p-4 rounded-2xl border border-surface-border shadow-2xs flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl bg-surface-hover text-text-main hover:bg-primary hover:text-white transition-all cursor-pointer border border-surface-border inline-flex items-center gap-1.5 text-xs font-bold shrink-0 min-h-[44px]"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{t.gamesPortalBack}</span>
          </button>

          <div>
            <h1 className="text-sm sm:text-base font-black text-text-main flex items-center gap-2">
              <span>🕵️‍♂️ المحقق وكلمة السر (Word Detective)</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                {displayTitle}
              </span>
            </h1>
            <p className="text-[11px] text-text-muted font-bold">
              خمن حروف الكلمة الألمانية المخفية قبل استنفاذ محاولات التحقيق!
            </p>
          </div>
        </div>

        {/* Clues & Score */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Clues Magnifiers remaining */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-black">
            <Search className="w-4 h-4" />
            <span>المحاولات: {maxMistakes - mistakes} / {maxMistakes}</span>
          </div>

          <div className="px-3.5 py-1.5 rounded-xl bg-primary text-white font-black text-xs shadow-xs">
            {score} نقطة
          </div>

          <button
            type="button"
            onClick={handleUseHint}
            disabled={isWordSolved || isGameOver}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-surface-hover hover:bg-primary-soft text-amber-500 hover:text-amber-600 border border-surface-border transition-colors cursor-pointer disabled:opacity-40"
            title="تلميح بحرف"
          >
            <Lightbulb className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleRestart}
            className="p-2 rounded-xl bg-surface-hover hover:bg-surface-border text-text-muted hover:text-text-main transition-colors cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
            title="إعادة اللعبة" aria-label={isRtl ? 'إعادة اللعبة' : language === 'de' ? 'Spiel neu starten' : 'Restart game'}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <GameSettingsControls compact />
        </div>
      </div>

      <GameEffectsOverlay particles={particles} popups={popups} showConfetti={isVictory} />
      <GameStageBanner
        mode="word_detective"
        title="المحقق وكلمة السر (Word Detective)"
        subtitle="فك شفرة الحروف الألمانية المخفية واكتشف الكلمة السرية!"
        badgeText={`${currentIndex + 1} / ${items.length}`}
      />

      {/* Target Clue Card */}
      {currentItem && (
        <div className="bg-surface border-2 border-primary/40 rounded-3xl p-5 text-center space-y-3 shadow-md max-w-xl mx-auto w-full">
          <div className="flex items-center justify-between text-xs font-bold text-text-muted">
            <span className="flex items-center gap-1">
              <Key className="w-3.5 h-3.5 text-primary" />
              <span>لغز المفردة ({currentIndex + 1} من {items.length})</span>
            </span>
            <span>{currentItem.article ? (isWordSolved || isGameOver ? `أداة: ${currentItem.article}` : 'أداة التعريف: [ ؟ ]') : 'مفردات ألمانية'}</span>
          </div>

          {/* Target translation and Emoji */}
          <div className="flex items-center justify-center gap-3 py-1">
            {currentItem.emoji && <span className="text-4xl select-none">{currentItem.emoji}</span>}
            <h2 className="text-2xl sm:text-3xl font-black text-text-main">
              {/* Meaning-only clue: the adapted item has no arabic/english fields,
                  so getItemTranslation(currentItem) always fell back to the
                  German target word itself above its hidden letter slots. */}
              {getVocabPromptText(currentItem, language)}
            </h2>
          </div>

          {/* Hidden Word Letter Slots */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 flex-wrap pt-3 font-mono" dir="ltr">
            {targetWord.split('').map((char, idx) => {
              const upper = normalizeWordDetectiveChar(char);
              const isLetter = /[A-ZÄÖÜß]/.test(upper);
              const isRevealed = !isLetter || guessedLetters.has(upper) || isGameOver;

              if (char === ' ') {
                return <span key={idx} className="w-4 sm:w-6 inline-block" />;
              }

              return (
                <div
                  key={idx}
                  className={`w-9 h-12 sm:w-11 sm:h-14 rounded-2xl border-2 flex items-center justify-center text-xl sm:text-2xl font-black transition-all shadow-2xs ${
                    isRevealed
                      ? guessedLetters.has(upper)
                        ? 'bg-emerald-500/10 border-emerald-500 text-emerald-600 dark:text-emerald-400 scale-105'
                        : 'bg-red-500/10 border-red-500 text-red-500'
                      : 'bg-surface-hover/80 border-surface-border text-transparent'
                  }`}
                >
                  {isRevealed ? char : '_'}
                </div>
              );
            })}
          </div>

          {/* Audio helper button */}
          {isWordSolved && (
            <div className="pt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => speakGermanText(targetWord)}
                className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm animate-pulse"
              >
                <Volume2 className="w-4 h-4" />
                <span>استمع للنطق الصحيح</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* On-Screen German Alphabet Keyboard */}
      {!isGameOver && !isVictory && (
        <div className="space-y-2 max-w-2xl mx-auto w-full pt-2">
          {[GERMAN_LETTERS_ROW1, GERMAN_LETTERS_ROW2, GERMAN_LETTERS_ROW3].map((row, rIdx) => (
            <div key={rIdx} className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
              {row.map((letter) => {
                const isGuessed = guessedLetters.has(letter);
                const isHit = isGuessed && requiredChars.includes(letter);
                const isMiss = isGuessed && !requiredChars.includes(letter);

                let keyClass =
                  'bg-surface hover:bg-surface-hover text-text-main border-surface-border hover:border-primary/50';

                if (isHit) {
                  keyClass = 'bg-emerald-500 text-white border-emerald-600 opacity-60 cursor-not-allowed';
                } else if (isMiss) {
                  keyClass = 'bg-slate-300 dark:bg-slate-800 text-text-muted/40 border-transparent opacity-40 cursor-not-allowed';
                }

                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={isGuessed}
                    onClick={() => handleGuessLetter(letter)}
                    className={`h-11 sm:h-12 flex-1 basis-[44px] min-w-[44px] max-w-[52px] rounded-xl font-black font-mono text-sm sm:text-base border shadow-2xs transition-all cursor-pointer flex items-center justify-center ${keyClass}`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Victory Screen */}
      {isVictory && (
        <div className="p-8 bg-surface border border-surface-border rounded-3xl text-center space-y-4 animate-scale-up max-w-lg mx-auto w-full shadow-xl">
          <SharedVictoryTrophyArt className="w-24 h-24 mx-auto rounded-3xl shadow-xl border border-amber-400/30" />
          <h2 className="text-2xl sm:text-3xl font-black text-text-main">
            أنت المحقق الأذكى! فككت كل شفرات الكلمات 🕵️‍♂️🎉
          </h2>
          <p className="text-sm font-bold text-text-muted">
            مجموع النقاط: <span className="text-primary font-black text-lg">{score}</span> نقطة!
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleRestart}
              className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-sm shadow-md hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>قضية جديدة</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-6 py-3 bg-surface-hover text-text-main border border-surface-border rounded-2xl font-bold text-sm hover:bg-surface transition-all cursor-pointer min-h-[44px]"
            >
              العودة للألعاب
            </button>
          </div>
        </div>
      )}

      {/* Game Over Screen */}
      {isGameOver && (
        <div className="p-8 bg-surface border border-surface-border rounded-3xl text-center space-y-4 animate-scale-up max-w-lg mx-auto w-full shadow-xl">
          <div className="text-5xl">🔒</div>
          <h2 className="text-xl sm:text-2xl font-black text-text-main">
            أغلقت الخزينة! الكلمة كانت:
          </h2>
          <div className="text-2xl font-black text-primary font-mono py-1">
            {targetWord}{getVocabPromptText(currentItem, language) ? ` (${getVocabPromptText(currentItem, language)})` : ''}
          </div>
          <p className="text-xs sm:text-sm font-bold text-text-muted">
            لا تيأس يا بطل، تدرب على تهجئة الحروف الألمانية وجرب مرة ثانية.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleRestart}
              className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-sm shadow-md hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة التحقيق</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="px-6 py-3 bg-surface-hover text-text-main border border-surface-border rounded-2xl font-bold text-sm hover:bg-surface transition-all cursor-pointer min-h-[44px]"
            >
              العودة للألعاب
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
