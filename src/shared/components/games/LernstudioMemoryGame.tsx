import React, { useState, useEffect, useRef, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { generateMemoryCardsForSet, MemoryCard } from '../../../utils/lernstudioQuestionAdapter';
import { createSeededRandom } from '../../../utils/lernstudioVocabularyAdapter';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { GameEffectsOverlay, GameSettingsControls } from '../effects/GameEffectsOverlay';
import {
  ArrowRight,
  RotateCcw,
  Clock,
  Sparkles,
  Star,
  CheckCircle2
} from 'lucide-react';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import { decideTemplateGameEnd, handleGameKeyActivate, resolveMemoryPairCount, templateGameTimerCovered } from './useTemplateGameQuestions';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

export const LernstudioMemoryGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displaySetTitle = getLocalizedSetTitle(set, language);
  const difficulty = gameConfig?.difficulty || set.difficulty || 'medium';
  // Review 14 #57: pairs = the setup question count, not difficulty size.
  const initialPairs = resolveMemoryPairCount(gameConfig?.questionCount, difficulty);

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const [cards, setCards] = useState<MemoryCard[]>(() =>
    generateMemoryCardsForSet(set, initialPairs, language, createSeededRandom(sessionSeed))
  );
  // Actual pairs on the board (set may hold fewer playable words than asked).
  const [cardsCount, setCardsCount] = useState<number>(() =>
    Math.max(1, Math.floor(cards.length / 2))
  );
  const [flippedCards, setFlippedCards] = useState<MemoryCard[]>([]);
  const [movesCount, setMovesCount] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(true);
  const [isGameCompleted, setIsGameCompleted] = useState(false);
  // OLD-12 (2026-12-01): victory is gated on accuracy >= 60% — matching
  // all pairs with too many wrong flips finishes the game, not a victory.
  const [gamePassed, setGamePassed] = useState(false);
  const [soundEnabled] = useState(isGameAudioEnabled(gameConfig?.enableSoundFx));
  const { particles, popups, triggerCorrect, triggerWrong, triggerVictory } = useGameEffects();

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reportedRef = useRef(false);
  // S7-62: synchronous mirrors of cards/flippedCards. The render-closure
  // state lags a fast double-tap: tapping one card twice judged it as a
  // pair with itself, and a third tap could strand a flipped card.
  const cardsRef = useRef<MemoryCard[]>(cards);
  const flippedCardsRef = useRef<MemoryCard[]>([]);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      void stopGermanSpeech();
    };
  }, []);

  // Timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isTimerRunning && !isGameCompleted) {
      interval = setInterval(() => {
        // Mobile08: elapsed timer pauses while covered/hidden.
        if (templateGameTimerCovered()) return;
        setTimerSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, isGameCompleted]);

  // Check completion — OLD-12 (2026-12-01): the victory screen and the
  // `passed` payload are gated on accuracy >= 60%; matching all pairs
  // with too many wrong flips is a finished game, not a victory.
  useEffect(() => {
    if (cards.length > 0 && cards.every((c) => c.isMatched)) {
      setIsGameCompleted(true);
      setIsTimerRunning(false);
      const pairs = Math.max(1, cards.length / 2);
      const accuracy = Math.min(100, Math.floor((pairs / Math.max(pairs, movesCount)) * 100)); // F2: floor, 59.5% must not round into a >=60% pass
      const end = decideTemplateGameEnd(accuracy);
      setGamePassed(end.passed);
      if (end.showVictory) {
        triggerVictory();
        if (soundEnabled) {
          playLernstudioSound('powerup_star');
          playGermanVoiceFeedback('victory');
        }
      } else if (soundEnabled) {
        playLernstudioSound('wrong');
      }
      if (!reportedRef.current && onGameComplete) {
        reportedRef.current = true;
        onGameComplete({
          gameMode: 'memory',
          score: pairs * 100,
          maxScore: pairs * 100,
          accuracy,
          passed: end.passed,
          durationSeconds: Math.max(1, timerSeconds),
          difficulty
        });
      }
    }
  }, [cards, soundEnabled, triggerVictory, onGameComplete, movesCount, timerSeconds, difficulty]);

  const handleCardClick = (card: MemoryCard) => {
    const liveCard = cardsRef.current.find((c) => c.id === card.id) || card;
    if (
      liveCard.isFlipped ||
      liveCard.isMatched ||
      flippedCardsRef.current.length >= 2 ||
      flippedCardsRef.current.some((c) => c.id === card.id)
    ) {
      return;
    }

    if (soundEnabled) playLernstudioSound('card_flip');
    // Pronunciation (2026-12-21): flipping a German word card speaks
    // it; a meaning card is never read in the German voice.
    if ((isGameAudioEnabled(gameConfig?.enableAudio)) && liveCard.type === 'word' && liveCard.content) {
      speakGermanText(liveCard.content);
    }

    const updatedCards = cardsRef.current.map((c) =>
      c.id === card.id ? { ...c, isFlipped: true } : c
    );
    cardsRef.current = updatedCards;
    setCards(updatedCards);

    const newFlipped = [...flippedCardsRef.current, liveCard];
    flippedCardsRef.current = newFlipped;
    setFlippedCards(newFlipped);

    if (newFlipped.length === 2) {
      setMovesCount((m) => m + 1);
      const [first, second] = newFlipped;

      if (first.pairId === second.pairId) {
        if (soundEnabled) {
          playLernstudioSound('card_match');
          playGermanVoiceFeedback('correct');
        }
        triggerCorrect(100, 'Paar gefunden!');
        const tid = setTimeout(() => {
          cardsRef.current = cardsRef.current.map((c) =>
            c.pairId === first.pairId ? { ...c, isMatched: true, isFlipped: true } : c
          );
          setCards(cardsRef.current);
          flippedCardsRef.current = [];
          setFlippedCards([]);
        }, 450);
        timeoutsRef.current.push(tid);
      } else {
        const tid = setTimeout(() => {
          if (soundEnabled) playLernstudioSound('wrong');
          triggerWrong();
          cardsRef.current = cardsRef.current.map((c) =>
            c.id === first.id || c.id === second.id ? { ...c, isFlipped: false } : c
          );
          setCards(cardsRef.current);
          flippedCardsRef.current = [];
          setFlippedCards([]);
        }, 950);
        timeoutsRef.current.push(tid);
      }
    }
  };

  const handleRestart = useCallback(
    (newPairCount: number = cardsCount) => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      reportedRef.current = false;
      const nextSeed = Date.now();
      setSessionSeed(nextSeed);
      const freshCards = generateMemoryCardsForSet(
        set, newPairCount, language, createSeededRandom(nextSeed)
      );
      setCardsCount(Math.max(1, Math.floor(freshCards.length / 2)));
      cardsRef.current = freshCards;
      flippedCardsRef.current = [];
      setCards(freshCards);
      setFlippedCards([]);
      setMovesCount(0);
      setTimerSeconds(0);
      setIsTimerRunning(true);
      setIsGameCompleted(false);
      setGamePassed(false);
    },
    [cardsCount, set, language]
  );

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Meaningful star rating: 3 stars <= pairs*1.5, 2 stars <= pairs*2.5.
  // P2-2 (re-review 2026-12-01): a lost game earns 0 stars — the old
  // formula floored at 1, so the failure screen lit a star it didn't earn.
  const starsEarned = !gamePassed
    ? 0
    : movesCount <= Math.ceil(cardsCount * 1.5)
      ? 3
      : movesCount <= Math.ceil(cardsCount * 2.5)
        ? 2
        : 1;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans select-none" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Top Header */}
      <div className="min-h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer min-h-[44px]"
          >
            <ArrowRight className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
            <span>{t.gamesPortalBack}</span>
          </button>
          <div className="h-6 w-px bg-slate-700 hidden sm:block" />
          <h1 className="text-sm sm:text-base font-black flex items-center gap-2">
            <span>🃏 {t.memoryGameTitle}</span>
            <span className="hidden sm:inline text-xs font-normal text-slate-400">· {displaySetTitle}</span>
          </h1>
        </div>

        {/* Stats */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-bold bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700">
            <Clock className="w-4 h-4 text-primary" />
            <span className="font-mono">{formatTime(timerSeconds)}</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-bold bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>{movesCount} حركة</span>
          </div>
          <GameSettingsControls compact />
        </div>
      </div>

      <GameEffectsOverlay particles={particles} popups={popups} showConfetti={isGameCompleted && gamePassed} />

      {/* Main Board */}
      <div className="flex-1 p-4 sm:p-6 max-w-5xl mx-auto w-full flex flex-col items-center justify-center gap-4">
        <div className="w-full">
          <GameStageBanner
            mode="memory"
            title={t.memoryGameTitle}
            subtitle="اقلب البطاقات السحرية وطابق المفردات الألمانية مع ترجمتها!"
            badgeText={`${movesCount} حركة`}
          />
        </div>
        {/* Difficulty switcher */}
        <div className="flex items-center gap-2 mb-6 bg-slate-900 border border-slate-800 p-1 rounded-2xl text-xs font-bold">
          <span className="text-slate-400 px-3">عدد البطاقات:</span>
          {[
            { count: 4, label: 'سهل (8 كروت)' },
            { count: 6, label: 'متوسط (12 كرت)' },
            { count: 8, label: 'تحدي (16 كرت)' }
          ].map((lvl) => (
            <button
              key={lvl.count}
              onClick={() => handleRestart(lvl.count)}
              className={`min-h-[44px] px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                cardsCount === lvl.count ? 'bg-primary text-white shadow-xs font-black' : 'text-slate-400 hover:text-white'
              }`}
            >
              {lvl.label}
            </button>
          ))}
        </div>

        {/* Cards Grid */}
        <div
          className={`grid gap-3 sm:gap-4 w-full ${
            cardsCount <= 4
              ? 'grid-cols-2 sm:grid-cols-4 max-w-2xl'
              : cardsCount <= 6
              ? 'grid-cols-3 sm:grid-cols-4 max-w-3xl'
              : cardsCount <= 8
              ? 'grid-cols-4 sm:grid-cols-4 max-w-4xl'
              : 'grid-cols-4 sm:grid-cols-5 max-w-5xl'
          }`}
        >
          {cards.map((card) => {
            const isShown = card.isFlipped || card.isMatched;
            return (
              <div
                key={card.id}
                role="button"
                tabIndex={card.isMatched ? -1 : 0}
                aria-label={isShown ? card.content : (isRtl ? 'بطاقة مخفية' : language === 'de' ? 'Verdeckte Karte' : 'Hidden card')}
                aria-pressed={isShown}
                onClick={() => handleCardClick(card)}
                onKeyDown={(e) => handleGameKeyActivate(e, () => handleCardClick(card))}
                className={`h-28 sm:h-36 rounded-3xl cursor-pointer transition-all duration-300 relative select-none ${
                  card.isMatched
                    ? 'opacity-80 scale-95 pointer-events-none'
                    : 'hover:scale-105 active:scale-95'
                }`}
                style={{ perspective: '1000px' }}
              >
                <div
                  className={`w-full h-full rounded-3xl transition-transform duration-500 shadow-xl flex items-center justify-center text-center p-3 border-2 ${
                    isShown
                      ? card.isMatched
                        ? 'bg-emerald-950/80 border-emerald-500/80'
                        : 'bg-slate-800 border-primary'
                      : 'bg-gradient-to-br from-slate-800 to-slate-900 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {isShown ? (
                    <div className="flex flex-col items-center justify-center gap-1 animate-scale-up">
                      {card.emoji && <span className="text-2xl sm:text-3xl">{card.emoji}</span>}
                      <span className="font-black text-sm sm:text-base text-white break-words line-clamp-2">
                        {card.content}
                      </span>
                      {card.subContent && (
                        <span className="text-[10px] text-slate-400 font-bold">{card.subContent}</span>
                      )}
                      {card.isMatched && (
                        <span className="text-[10px] text-emerald-400 font-black mt-1 flex items-center gap-0.5">
                          <CheckCircle2 className="w-3 h-3" /> تم المطابقة
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1 text-slate-600">
                      <span className="text-2xl opacity-60">🇩🇪</span>
                      <span className="text-[11px] font-bold text-slate-500">اقلب الكرت</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Completion Overlay */}
      {isGameCompleted && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="my-auto bg-slate-900 border-2 border-primary/60 rounded-3xl max-w-md w-full p-8 text-center shadow-2xl flex flex-col items-center gap-5 animate-scale-up">
            {gamePassed && (
              <SharedVictoryTrophyArt className="w-24 h-24 rounded-3xl shadow-xl border border-amber-400/30" />
            )}

            <div>
              <h2 className="text-2xl font-black text-white">
                {gamePassed ? 'أحسنت! أتممت مطابقة البطاقات بنجاح' : 'انتهت اللعبة — حاول مرة أخرى'}
              </h2>
              <div className="flex items-center justify-center gap-1 mt-3">
                {[1, 2, 3].map((star) => (
                  <Star
                    key={star}
                    className={`w-7 h-7 ${
                      star <= starsEarned
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 w-full bg-slate-800/80 p-4 rounded-2xl border border-slate-700 text-center">
              <div>
                <span className="text-xs text-slate-400 block mb-0.5">الوقت المستغرق</span>
                <span className="text-base font-black text-white font-mono">{formatTime(timerSeconds)}</span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block mb-0.5">عدد الحركات</span>
                <span className="text-base font-black text-white font-mono">{movesCount}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full">
              <button
                onClick={() => handleRestart(cardsCount)}
                className="flex-1 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm shadow-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> العب مرة أخرى
              </button>
              <button
                onClick={onBack}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                خروج
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
