import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { extractSortingItems, SortingItem } from '../../../utils/lernstudioQuestionAdapter';
import { createSeededRandom, getItemPromptText } from '../../../utils/lernstudioVocabularyAdapter';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { computeWholeDeckAccuracy, decideHeartsOutGameEnd, decideTemplateGameEnd } from './useTemplateGameQuestions';
import { GameEffectsOverlay, GameSettingsControls } from '../effects/GameEffectsOverlay';
import {
  ArrowLeft,
  RotateCcw,
  Flame,
  Heart,
  CheckCircle2,
  XCircle,
  Volume2
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

/**
 * Review18 #43: points per correct answer ramp with the streak
 * (50, 50, 100, 100, then 150), so a perfect 10-word run scores
 * 1200 — but maxScore was declared 150/item = 1500 and perfection
 * showed 80%. The declared max is the perfect-run total.
 */
export function sortingPointsForStreak(streak: number): number {
  // R23 R19: a junk-typed streak ('5') earned the top ramp.
  const clean = typeof streak === 'number' && Number.isFinite(streak) ? streak : 0;
  return 50 * (clean >= 5 ? 3 : clean >= 3 ? 2 : 1);
}

export function sortingPerfectScore(itemCount: number): number {
  // R23 R12: closed form — the loop hung forever on Infinity and
  // spun on absurd counts. Streaks 1-2 score 50, 3-4 score 100,
  // 5+ score 150.
  const n = Number.isFinite(itemCount)
    ? Math.min(1_000_000, Math.max(0, Math.floor(itemCount)))
    : itemCount > 0
      ? 1_000_000
      : 0;
  const total =
    Math.min(n, 2) * 50 +
    Math.min(Math.max(n - 2, 0), 2) * 100 +
    Math.max(n - 4, 0) * 150;
  return Math.max(1, total);
}

export const LernstudioSortingGame: React.FC<Props> = ({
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
  const maxLives = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 2 : 3;

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const itemsPool = useMemo(() => {
    const all = extractSortingItems(set.items || [], createSeededRandom(sessionSeed));
    if (gameConfig?.questionCount && gameConfig.questionCount > 0) {
      return all.slice(0, gameConfig.questionCount);
    }
    return all;
  }, [set, sessionSeed, gameConfig?.questionCount]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(maxLives);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; selectedArticle: string } | null>(null);
  const [soundEnabled] = useState(isGameAudioEnabled(gameConfig?.enableSoundFx));
  const [isGameOver, setIsGameOver] = useState(false);
  // OLD-12 (2026-12-01): finishing all items is not a victory below 60%
  // first-attempt accuracy — the trophy and `passed` are gated.
  const [gamePassed, setGamePassed] = useState(false);
  const { particles, popups, triggerCorrect, triggerWrong, triggerVictory } = useGameEffects();

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const correctRef = useRef(0);
  const totalRef = useRef(0);
  const reportedRef = useRef(false);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      void stopGermanSpeech();
    };
  }, []);

  const reportCompletion = useCallback(
    (passed: boolean, finalScore: number) => {
      if (reportedRef.current || !onGameComplete) return;
      reportedRef.current = true;
      onGameComplete({
        gameMode: 'sorting',
        score: finalScore,
        maxScore: sortingPerfectScore(itemsPool.length),
        // Army24 #9: stored accuracy is whole-deck, not answered-only.
        accuracy: computeWholeDeckAccuracy(correctRef.current, totalRef.current, itemsPool.length),
        passed,
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        difficulty
      });
    },
    [onGameComplete, itemsPool.length, difficulty]
  );

  const currentItem: SortingItem | undefined = itemsPool[currentIndex];

  const handleSelectBin = (article: 'der' | 'die' | 'das') => {
    if (!currentItem || feedback || isGameOver) return;

    const isCorrect = currentItem.article.toLowerCase() === article.toLowerCase();
    totalRef.current += 1;
    setFeedback({ isCorrect, selectedArticle: article });
    // Pronunciation (2026-12-21): only AFTER answering, speak the
    // full article + noun — before that it would give the bin away.
    if (isGameAudioEnabled(gameConfig?.enableAudio)) {
      const fullForm = `${currentItem.article} ${currentItem.nounOnly}`;
      const speakTid = setTimeout(() => speakGermanText(fullForm), 550);
      timeoutsRef.current.push(speakTid);
    }

    let nextScore = score;
    if (isCorrect) {
      correctRef.current += 1;
      if (soundEnabled) {
        playLernstudioSound('combo_ding');
        playLernstudioSound('correct');
        playGermanVoiceFeedback(streak + 1 >= 3 ? 'combo' : 'correct');
      }
      const newStreak = streak + 1;
      const pts = sortingPointsForStreak(newStreak);
      nextScore = score + pts;
      setScore(nextScore);
      setStreak(newStreak);
      triggerCorrect(pts, `${article} ${currentItem.nounOnly}!`);
    } else {
      if (soundEnabled) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('try_again');
      }
      triggerWrong();
      setStreak(0);
      const newLives = lives - 1;
      setLives(newLives);
      if (newLives <= 0) {
        // R15-17: hearts-out still wins at >=60% accuracy.
        const end = decideHeartsOutGameEnd(correctRef.current, totalRef.current, itemsPool.length);
        setIsGameOver(true);
        setGamePassed(end.passed);
        if (end.showVictory) {
          triggerVictory();
          if (soundEnabled) playGermanVoiceFeedback('victory');
        }
        reportCompletion(end.passed, nextScore);
        return;
      }
    }

    const tid = setTimeout(() => {
      setFeedback(null);
      if (currentIndex + 1 < itemsPool.length) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        // OLD-12 (2026-12-01): finishing all items is not a victory below
        // 60% first-attempt accuracy — the trophy and `passed` are gated.
        setIsGameOver(true);
        const accuracy = computeWholeDeckAccuracy(correctRef.current, totalRef.current, itemsPool.length);
        const end = decideTemplateGameEnd(accuracy);
        setGamePassed(end.passed);
        if (end.showVictory) {
          triggerVictory();
          if (soundEnabled) playGermanVoiceFeedback('victory');
        } else if (soundEnabled) {
          playLernstudioSound('wrong');
        }
        reportCompletion(end.passed, nextScore);
      }
    }, isCorrect ? 1400 : 2000);
    timeoutsRef.current.push(tid);
  };

  const handleRestart = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    correctRef.current = 0;
    totalRef.current = 0;
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setCurrentIndex(0);
    setScore(0);
    setStreak(0);
    setLives(maxLives);
    setFeedback(null);
    setIsGameOver(false);
    setGamePassed(false);
  };

  if (itemsPool.length === 0) {
    return (
      <div className="min-h-screen bg-background text-text-main flex flex-col items-center justify-center p-6 text-center" dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="bg-surface border border-surface-border p-8 rounded-3xl max-w-md space-y-4 shadow-xl">
          <span className="text-4xl">⚠️</span>
          <h2 className="text-lg font-black text-text-main">{t.sortingGameTitle}</h2>
          <p className="text-xs text-text-muted leading-relaxed">
            {t.sortingEmptyWarning}
          </p>
          <button
            onClick={onBack}
            className="px-6 py-2.5 bg-primary text-white font-bold rounded-2xl cursor-pointer hover:bg-primary-hover transition-colors inline-flex items-center gap-2 shadow-xs min-h-[44px]"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{t.gamesPortalBack}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-text-main flex flex-col font-sans select-none" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Top Header */}
      <div className="min-h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors cursor-pointer min-h-[44px]"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{t.gamesPortalBack}</span>
          </button>
          <div className="h-6 w-px bg-slate-700 hidden sm:block" />
          <h1 className="text-sm sm:text-base font-black flex items-center gap-2">
            <span>📦 {t.sortingGameHeader}</span>
            <span className="hidden sm:inline text-xs font-normal text-slate-400">· {displaySetTitle}</span>
          </h1>
        </div>

        {/* Lives, Streak & Score */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-w-0">
          {/* Lives */}
          <div className="flex items-center gap-1 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-800">
            {Array.from({ length: maxLives }, (_, i) => i + 1).map((heart) => (
              <Heart
                key={heart}
                className={`w-4 h-4 transition-colors ${
                  heart <= lives ? 'fill-rose-500 text-rose-500' : 'text-slate-700'
                }`}
              />
            ))}
          </div>

          {/* Streak Flame */}
          {streak >= 2 && (
            <div className="flex items-center gap-1 text-xs font-black text-amber-400 bg-amber-500/20 px-2.5 py-1.5 rounded-xl border border-amber-500/30 animate-pulse">
              <Flame className="w-4 h-4 fill-amber-400" />
              <span>x{streak >= 5 ? '3' : '2'} Combo!</span>
            </div>
          )}

          {/* Score */}
          <div className="bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-700 flex items-center gap-1 text-xs font-bold text-amber-300 font-mono">
            <span>{score}</span>
            <span className="text-slate-400 font-normal">{t.scorePts}</span>
          </div>
          <GameSettingsControls compact />
        </div>
      </div>

      <GameEffectsOverlay particles={particles} popups={popups} showConfetti={isGameOver && gamePassed} />

      {/* Main Sorting Game Area */}
      <div className="flex-1 p-4 sm:p-6 max-w-4xl mx-auto w-full flex flex-col justify-between items-center py-6 gap-4">
        <div className="w-full">
          <GameStageBanner
            mode="sorting"
            title={t.sortingGameHeader}
            subtitle="صنّف كل اسم ألماني في صندوق الأداة الصحيح (der / die / das)!"
            badgeText={`${currentIndex + 1} / ${itemsPool.length}`}
          />
        </div>
        {/* Current Word Target Card */}
        {currentItem && !isGameOver ? (
          <div className="w-full max-w-md flex flex-col items-center gap-4 animate-scale-up">
            <span className="text-xs font-black text-slate-400 tracking-wider">
              {t.questionProgress} {currentIndex + 1} / {itemsPool.length}
            </span>

            <div
              className={`w-full p-8 rounded-3xl border-2 transition-all shadow-2xl flex flex-col items-center justify-center text-center gap-3 relative overflow-hidden ${
                feedback
                  ? feedback.isCorrect
                    ? 'bg-emerald-950/80 border-emerald-500 shadow-emerald-900/40'
                    : 'bg-rose-950/80 border-rose-500 shadow-rose-900/40'
                  : 'bg-slate-900 border-slate-700'
              }`}
            >
              {currentItem.emoji && <span className="text-5xl">{currentItem.emoji}</span>}
              <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                {currentItem.nounOnly}
              </h2>
              <p className="text-base text-slate-400 font-bold">{getItemPromptText(currentItem, language)}</p>
              <button
                type="button"
                aria-label={isRtl ? 'نطق الكلمة' : language === 'de' ? 'Wort aussprechen' : 'Pronounce the word'}
                onClick={() => speakGermanText(currentItem.nounOnly)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
              >
                <Volume2 className="w-5 h-5" />
              </button>

              {/* Instant feedback icon */}
              {feedback && (
                <div className="absolute top-4 right-4 animate-scale-up">
                  {feedback.isCorrect ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  ) : (
                    <XCircle className="w-6 h-6 text-rose-400" />
                  )}
                </div>
              )}
            </div>

            <p className="text-xs text-slate-400 font-bold">
              {t.sortingSubTitle}
            </p>
          </div>
        ) : null}

        {/* 3 Colored Bins: der, die, das */}
        {!isGameOver && (
          <div className="grid grid-cols-3 gap-3 sm:gap-6 w-full max-w-2xl mt-8">
            {/* DER BIN */}
            <button
              onClick={() => handleSelectBin('der')}
              disabled={!!feedback}
              className={`p-5 sm:p-7 rounded-3xl border-2 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer shadow-xl active:scale-95 hover:scale-105 ${
                feedback?.selectedArticle === 'der'
                  ? feedback.isCorrect
                    ? 'bg-blue-600 border-white text-white'
                    : 'bg-rose-600 border-rose-400 text-white'
                  : 'bg-blue-100 dark:bg-blue-900/40 border-blue-500/60 hover:bg-blue-200 dark:hover:bg-blue-900/60 hover:border-blue-400 text-blue-800 dark:text-blue-200'
              }`}
            >
              <span className="text-3xl sm:text-4xl font-black tracking-wider">der</span>
              <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">Maskulin</span>
            </button>

            {/* DIE BIN */}
            <button
              onClick={() => handleSelectBin('die')}
              disabled={!!feedback}
              className={`p-5 sm:p-7 rounded-3xl border-2 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer shadow-xl active:scale-95 hover:scale-105 ${
                feedback?.selectedArticle === 'die'
                  ? feedback.isCorrect
                    ? 'bg-rose-600 border-white text-white'
                    : 'bg-rose-600 border-rose-400 text-white'
                  : 'bg-rose-100 dark:bg-rose-900/40 border-rose-500/60 hover:bg-rose-200 dark:hover:bg-rose-900/60 hover:border-rose-400 text-rose-800 dark:text-rose-200'
              }`}
            >
              <span className="text-3xl sm:text-4xl font-black tracking-wider">die</span>
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Feminin</span>
            </button>

            {/* DAS BIN */}
            <button
              onClick={() => handleSelectBin('das')}
              disabled={!!feedback}
              className={`p-5 sm:p-7 rounded-3xl border-2 transition-all flex flex-col items-center justify-center gap-2 cursor-pointer shadow-xl active:scale-95 hover:scale-105 ${
                feedback?.selectedArticle === 'das'
                  ? feedback.isCorrect
                    ? 'bg-emerald-600 border-white text-white'
                    : 'bg-rose-600 border-rose-400 text-white'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 border-emerald-500/60 hover:bg-emerald-200 dark:hover:bg-emerald-900/60 hover:border-emerald-400 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <span className="text-3xl sm:text-4xl font-black tracking-wider">das</span>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">Neutral</span>
            </button>
          </div>
        )}

        {/* Game Over / Summary */}
        {isGameOver && (
          <div className="bg-slate-900 border-2 border-slate-800 rounded-3xl p-8 max-w-md w-full text-center shadow-2xl flex flex-col items-center gap-4 animate-scale-up">
            {gamePassed && (
              <SharedVictoryTrophyArt className="w-24 h-24 rounded-3xl shadow-xl border border-amber-400/30" />
            )}
            <div>
              <h2 className="text-2xl font-black text-white">
                {gamePassed
                  ? t.completedGameTitle
                  : language === 'ar'
                    ? 'انتهت اللعبة — حاول مرة أخرى'
                    : language === 'de'
                      ? 'Spiel beendet – versuch es noch einmal'
                      : 'Game over – try again'}
              </h2>
              <p className="text-slate-400 text-sm mt-1">
                {t.pointsLabel} <strong className="text-amber-300 font-mono text-lg">{score}</strong>
              </p>
            </div>

            <div className="flex items-center gap-3 w-full mt-4">
              <button
                onClick={handleRestart}
                className="flex-1 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm shadow-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> {t.restartGameBtn}
              </button>
              <button
                onClick={onBack}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                {t.gamesPortalBack}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
