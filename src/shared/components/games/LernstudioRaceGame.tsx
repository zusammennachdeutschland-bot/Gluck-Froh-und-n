import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, TeamScore, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import {
  buildDynamicQuestionPool,
  evaluateGameQuestionAnswer,
  GameQuestion
} from '../../../utils/lernstudioQuestionAdapter';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { buildTeamScoresMap, decideTemplateGameEnd, resolveNonSpoilerSpeakText } from './useTemplateGameQuestions';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import {
  ArrowRight,
  Users,
  CheckCircle2,
  XCircle,
  Flame,
  Flag,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap
} from 'lucide-react';

import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import {
  getLernstudioTranslations,
  getLocalizedSetTitle,
  getLocalizedTeamName
} from '../../../utils/lernstudioTranslations';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

interface RaceTeam extends TeamScore {
  distance: number;
  streak: number;
}

const TEAM_COLORS = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B'];

export const LernstudioRaceGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displaySetTitle = getLocalizedSetTitle(set, language);
  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);
  const targetDistance = Math.max(5, Math.min(20, gameConfig?.questionCount || 10));

  const buildInitialTeams = useCallback(
    (countOverride?: number): RaceTeam[] => {
      const desiredCount =
        countOverride ||
        // Review16 #23: individual roster = one team per student, uncapped.
        (gameConfig?.rosterMode === 'individual' && gameConfig?.teamNames?.length
          ? gameConfig.teamNames.length
          : gameConfig?.gameMode === 'pvp_4teams'
          ? 4
          : gameConfig?.gameMode === 'pvp_3teams'
          ? 3
          : gameConfig?.teamNames?.length
          ? Math.min(4, Math.max(2, gameConfig.teamNames.length))
          : 2);
      return Array.from({ length: desiredCount }, (_, idx) => ({
        id: `team_${idx + 1}`,
        name: gameConfig?.teamNames?.[idx] || getLocalizedTeamName(`team_${idx + 1}`, language),
        color: TEAM_COLORS[idx % TEAM_COLORS.length],
        score: 0,
        distance: 0,
        streak: 0
      }));
    },
    [gameConfig?.gameMode, gameConfig?.teamNames, gameConfig?.rosterMode, language]
  );

  const [teams, setTeams] = useState<RaceTeam[]>(() => buildInitialTeams());
  const [activeTeamIndex, setActiveTeamIndex] = useState(0);
  const [winnerTeam, setWinnerTeam] = useState<RaceTeam | null>(null);
  // OLD-12 (2026-12-01): reaching the finish line is not a victory below
  // 60% quiz accuracy — the champion banner and `passed` are gated.
  const [racePassed, setRacePassed] = useState(false);
  const [finalAccuracy, setFinalAccuracy] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(isGameAudioEnabled(gameConfig?.enableSoundFx));
  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());

  // Questions
  const questionsPool = useMemo(
    () =>
      buildDynamicQuestionPool(set, language, {
        questionModeFilter: gameConfig?.questionType || 'mixed',
        seed: sessionSeed
      }),
    [set, language, gameConfig?.questionType, sessionSeed]
  );
  const [qIndex, setQIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<string | null>(null);
  const [answeredState, setAnsweredState] = useState<'correct' | 'wrong' | null>(null);
  const [boostApplied, setBoostApplied] = useState(false);
  const [sentenceArranged, setSentenceArranged] = useState<string[]>([]);
  // Synchronous mirror for tap handling: building the next arrangement
  // from the render closure meant rapid taps (incl. duplicate words)
  // overwrote each other and the completed sentence was judged short.
  const sentenceArrangedRef = useRef<string[]>([]);
  const [typedAnswer, setTypedAnswer] = useState('');

  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const correctRef = useRef(0);
  const totalRef = useRef(0);
  // Team33 #5: synchronous locks — answeredState/winnerTeam alone let a
  // fast double-tap double-count and double-report the finish.
  const answerLockRef = useRef(false);
  const reportedRef = useRef(false);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      void stopGermanSpeech();
    };
  }, []);

  const activeTeam = teams[activeTeamIndex] || teams[0];
  const currentQuestion: GameQuestion | undefined = questionsPool[qIndex % Math.max(1, questionsPool.length)] || questionsPool[0];
  const isSentenceOrdering = Boolean(
    currentQuestion &&
      (currentQuestion.type === 'sentence_builder' || currentQuestion.grammarType === 'sentence_ordering') &&
      currentQuestion.sentencePieces &&
      currentQuestion.sentencePieces.length > 0
  );

  useEffect(() => {
    sentenceArrangedRef.current = [];
    setSentenceArranged([]);
    setTypedAnswer('');
  }, [qIndex]);

  const handleToggleTeamCount = (count: number) => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    // P2-1 (re-review 2026-12-01): a team-count change restarts the match,
    // so the accuracy refs must restart too — otherwise the 60% gate is
    // computed on answers from the abandoned match.
    correctRef.current = 0;
    totalRef.current = 0;
    answerLockRef.current = false;
    reportedRef.current = false;
    // P2-17 (review 2026-12-02): the toggle must restart the match like
    // handleRestart does — question index, clock and pool seed too —
    // otherwise the "new" match starts mid-list (questions repeat via the
    // modulo) and durationSeconds is computed from the abandoned match.
    setQIndex(0);
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setTeams(buildInitialTeams(count));
    setActiveTeamIndex(0);
    setWinnerTeam(null);
    setRacePassed(false);
    setFinalAccuracy(0);
    setAnsweredState(null);
    setSelectedOpt(null);
  };

  const handleAnswer = (isCorrect: boolean) => {
    if (answeredState || winnerTeam || answerLockRef.current) return;
    answerLockRef.current = true;

    setAnsweredState(isCorrect ? 'correct' : 'wrong');
    totalRef.current += 1;

    if (isCorrect) {
      correctRef.current += 1;
      if (soundEnabled) {
        playLernstudioSound('engine_boost');
        playGermanVoiceFeedback('correct');
      }
      triggerSparkles(50, 40, activeTeam.color);
      triggerScorePopup('+100 🏎️', 50, 30, 'positive');

      const currentStreak = activeTeam.streak + 1;
      const isBoost = currentStreak >= 2;
      setBoostApplied(isBoost);

      const advanceSteps = isBoost ? 2 : 1;
      const newDistance = Math.min(targetDistance, activeTeam.distance + advanceSteps);
      const newScore = activeTeam.score + (isBoost ? 200 : 100);

      const updatedTeam = {
        ...activeTeam,
        distance: newDistance,
        score: newScore,
        streak: currentStreak
      };

      const nextTeams = teams.map((tItem, i) => (i === activeTeamIndex ? updatedTeam : tItem));
      setTeams(nextTeams);

      if (newDistance >= targetDistance) {
        const accuracy = Math.min(100, Math.floor((correctRef.current / Math.max(1, totalRef.current)) * 100)); // F2: floor, no rounding into >=60%
        const end = decideTemplateGameEnd(accuracy);
        setRacePassed(end.passed);
        setFinalAccuracy(accuracy);
        if (end.showVictory) {
          if (soundEnabled) {
            playLernstudioSound('victory');
            playGermanVoiceFeedback('victory');
          }
          const victoryMsg =
            language === 'ar'
              ? `بطل السباق الكبير: ${updatedTeam.name}! 🏎️🏁`
              : language === 'de'
              ? `Großer Rennsieger: ${updatedTeam.name}! 🏎️🏁`
              : `Grand Race Champion: ${updatedTeam.name}! 🏎️🏁`;
          triggerCelebration(victoryMsg, `${t.scoreLabel}: ${updatedTeam.score}`);
        } else if (soundEnabled) {
          playLernstudioSound('wrong');
          playGermanVoiceFeedback('wrong');
        }
        setWinnerTeam(updatedTeam);
        if (onGameComplete && !reportedRef.current) {
          reportedRef.current = true;
          // Army24 #5: duplicate names must not overwrite each other.
          const teamScores = buildTeamScoresMap(nextTeams.map((tm) => tm.name), nextTeams.map((tm) => tm.score));
          onGameComplete({
            gameMode: 'race',
            score: updatedTeam.score,
            maxScore: targetDistance * 200,
            accuracy,
            passed: end.passed,
            durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
            teamScores,
            difficulty: gameConfig?.difficulty || set.difficulty
          });
        }
        return;
      }
    } else {
      if (soundEnabled) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('wrong');
      }
      setBoostApplied(false);
      setTeams((prev) =>
        prev.map((tItem, i) => (i === activeTeamIndex ? { ...tItem, streak: 0 } : tItem))
      );
    }

    const tid = setTimeout(() => {
      answerLockRef.current = false;
      setAnsweredState(null);
      setSelectedOpt(null);
      setBoostApplied(false);
      setActiveTeamIndex((prev) => (prev + 1) % teams.length);
      setQIndex((prev) => prev + 1);
    }, isCorrect ? 1600 : 2200);
    timeoutsRef.current.push(tid);
  };

  const handleRestart = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    correctRef.current = 0;
    totalRef.current = 0;
    answerLockRef.current = false;
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setTeams((prev) =>
      prev.map((tItem) => ({ ...tItem, distance: 0, score: 0, streak: 0 }))
    );
    setActiveTeamIndex(0);
    setWinnerTeam(null);
    setRacePassed(false);
    setFinalAccuracy(0);
    setAnsweredState(null);
    setSelectedOpt(null);
    setQIndex(0);
  };

  // Review20 pass2 #1: an empty pool (e.g. vocab type on a pure-grammar
  // set) must render an honest empty state, never crash on
  // currentQuestion.emoji of undefined. Setup blocks this start; this
  // is the backstop for any other entry path.
  if (!currentQuestion) {
    return (
      <div className="p-6 rounded-2xl bg-background text-text-main flex flex-col items-center gap-4" dir={isRtl ? 'rtl' : 'ltr'}>
        <p className="text-sm font-bold text-center">
          {isRtl
            ? 'لا توجد أسئلة من هذا النوع في هذه المجموعة — اختر نوع أسئلة آخر.'
            : 'This set has no questions of the chosen type — pick another question type.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer min-h-[44px]"
        >
          {isRtl ? 'رجوع' : 'Back'}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans select-none relative overflow-hidden" dir={isRtl ? 'rtl' : 'ltr'}>
      <EffectsOverlay />
      {/* Top Bar */}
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
            <span>🏎️ {t.raceGameTitle}</span>
            <span className="hidden sm:inline text-xs font-normal text-slate-400">· {displaySetTitle}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <SettingsBar />
          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl text-xs font-bold">
            <span className="text-slate-400 px-2 flex items-center gap-1 text-[11px]">
              <Users className="w-3.5 h-3.5" /> {t.teamsLabel}:
            </span>
            {[2, 3, 4].map((cnt) => (
              <button
                key={cnt}
                onClick={() => handleToggleTeamCount(cnt)}
                className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  teams.length === cnt ? 'bg-primary text-white shadow-xs' : 'text-slate-400 hover:text-white'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>

          <button
            type="button" aria-label={isRtl ? 'تشغيل أو كتم الصوت' : language === 'de' ? 'Ton an oder aus' : 'Toggle sound'} aria-pressed={soundEnabled} onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-rose-400" />}
          </button>
        </div>
      </div>

      {/* Main Track & Question Arena */}
      <div className="flex-1 p-3 sm:p-6 pb-32 sm:pb-16 max-w-6xl mx-auto w-full flex flex-col gap-3 sm:gap-6 overflow-y-auto">
        <div className="hidden sm:block">
          <GameStageBanner
            mode="race"
            title={t.raceGameTitle}
            subtitle={
              language === 'ar'
                ? `${displaySetTitle} • تسابق نحو خط النهاية بالسرعة القصوى!`
                : language === 'de'
                ? `${displaySetTitle} • Rase mit Höchstgeschwindigkeit zur Ziellinie!`
                : `${displaySetTitle} • Race to the finish line at top speed!`
            }
            badgeText={`🏁 ${activeTeam.distance}/${targetDistance}`}
          />
        </div>

        {/* Race Track Canvas/Lanes */}
        <div className="bg-slate-900 border-2 border-slate-800 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-2xl relative overflow-hidden shrink-0">
          <div className="flex items-center justify-between mb-2 sm:mb-4 pb-2 border-b border-slate-800 text-[11px] sm:text-xs">
            <div className="flex items-center gap-1.5 sm:gap-2 font-black text-slate-400 uppercase tracking-wider">
              <Flag className="w-3.5 h-3.5 text-amber-400" /> {language === 'ar' ? 'مضمار السباق' : language === 'de' ? 'Rennstrecke' : 'Race Track'}
            </div>
            <div className="font-bold text-slate-400">
              {language === 'ar' ? `الهدف: الوصول لخط النهاية (${targetDistance} خطوات)` : language === 'de' ? `Ziel: Erreiche die Ziellinie (${targetDistance} Schritte)` : `Goal: Reach the finish line (${targetDistance} steps)`}
            </div>
          </div>

          {/* Lanes */}
          <div className="space-y-2 sm:space-y-4">
            {teams.map((tItem, idx) => {
              const isCurrent = idx === activeTeamIndex;
              const percent = (tItem.distance / targetDistance) * 100;
              return (
                <div key={tItem.id} className="relative">
                  {/* Lane header */}
                  <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold mb-1 px-1">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <span className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full" style={{ backgroundColor: tItem.color }} />
                      <span className={isCurrent ? 'text-white font-black' : 'text-slate-400'}>{tItem.name}</span>
                      {tItem.streak >= 2 && (
                        <span className="flex items-center gap-1 text-[10px] sm:text-[11px] text-amber-400 font-black animate-pulse">
                          <Flame className="w-3 h-3 fill-amber-400" /> x2
                        </span>
                      )}
                    </div>
                    <div className="text-slate-400 font-mono text-[10px] sm:text-xs">
                      {tItem.distance}/{targetDistance} · {tItem.score}{t.pointsUnit}
                    </div>
                  </div>

                  {/* Asphalt Track Lane */}
                  <div className="h-10 sm:h-14 bg-slate-950 rounded-xl sm:rounded-2xl border border-slate-800 relative overflow-hidden flex items-center px-2 sm:px-3 shadow-inner">
                    {/* Road markings */}
                    <div className="absolute inset-0 flex items-center justify-between px-4 sm:px-6 pointer-events-none opacity-20">
                      {[...Array(10)].map((_, i) => (
                        <div key={i} className="w-1 sm:w-1.5 h-4 sm:h-6 bg-white/60 rounded-full" />
                      ))}
                    </div>

                    {/* Finish Line Flag Pattern */}
                    <div className="absolute left-0 top-0 bottom-0 w-6 sm:w-8 bg-gradient-to-r from-transparent to-white/10 border-r-2 border-dashed border-amber-400/80 flex items-center justify-center">
                      <span className="text-[10px] sm:text-xs">🏁</span>
                    </div>

                    {/* Moving Racer Car/Icon */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 transition-all duration-700 ease-out flex items-center gap-1 sm:gap-1.5"
                      style={{ right: `calc(${100 - percent}% - 24px)` }}
                    >
                      <div
                        className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl flex items-center justify-center text-sm sm:text-lg shadow-lg border border-white/80 transition-transform"
                        style={{ backgroundColor: tItem.color }}
                      >
                        🏎️
                      </div>
                      {isCurrent && (
                        <span className="text-[9px] sm:text-[10px] font-black px-1 py-0.5 rounded bg-white text-slate-900 shadow-xs hidden sm:inline-block">
                          {t.activeTurnBadge}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Question Panel for Active Team */}
        {!winnerTeam && (
          <div className="bg-slate-900/90 border-2 border-slate-800 rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 shadow-2xl flex flex-col gap-3 sm:gap-5 shrink-0">
            {/* Active Team Banner */}
            <div className="flex items-center justify-between pb-2 sm:pb-4 border-b border-slate-800 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 sm:w-4 sm:h-4 rounded-full animate-ping" style={{ backgroundColor: activeTeam.color }} />
                <h3 className="text-xs sm:text-base font-black" style={{ color: activeTeam.color }}>
                  {t.teamQuestion}: {activeTeam.name}
                </h3>
              </div>
              {boostApplied && (
                <div className="flex items-center gap-1 px-2 py-0.5 sm:px-3 sm:py-1 rounded-xl bg-amber-500/20 text-amber-300 text-[10px] sm:text-xs font-black">
                  <Zap className="w-3.5 h-3.5 fill-amber-300" /> {language === 'ar' ? 'تقدم خطوتين!' : language === 'de' ? '2 Schritte vorwärts!' : 'Advance 2 steps!'}
                </div>
              )}
            </div>

            {/* Question Text */}
            <div className="text-center py-1 sm:py-2 space-y-1 sm:space-y-2">
              {currentQuestion.emoji && <div className="text-2xl sm:text-4xl">{currentQuestion.emoji}</div>}
              <h2 className="text-base sm:text-2xl font-black text-white" dir="auto">
                {currentQuestion.prompt}
              </h2>
              {currentQuestion.subPrompt && (
                <p className="text-xs sm:text-sm text-amber-300 font-bold" dir="auto">
                  {currentQuestion.subPrompt}
                </p>
              )}
              {/* Pronunciation (2026-12-21): non-spoiler text only —
                  never the article/answer being asked. */}
              {resolveNonSpoilerSpeakText(currentQuestion) && (
                <button
                  type="button"
                  aria-label={isRtl ? 'نطق الكلمة' : language === 'de' ? 'Wort aussprechen' : 'Pronounce the word'}
                  onClick={() => speakGermanText(resolveNonSpoilerSpeakText(currentQuestion))}
                  className="mx-auto p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Sentence Builder / Grammar Ordering Tiles ONLY (never dual-rendered with MCQ) */}
            {isSentenceOrdering && currentQuestion?.sentencePieces && (
              <div className="space-y-3 bg-slate-950/60 p-3 rounded-2xl border border-slate-800">
                <div className="min-h-12 p-2.5 bg-slate-900 rounded-xl border border-slate-700 flex flex-wrap gap-1.5 items-center justify-center" dir="ltr">
                  {sentenceArranged.length === 0 ? (
                    <span className="text-xs text-slate-500 font-medium">{t.arrangeWordsOrder}</span>
                  ) : (
                    sentenceArranged.map((chunk, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={!!answeredState}
                        onClick={() => {
                          const nextArranged = sentenceArrangedRef.current.filter((_, i) => i !== idx);
                          sentenceArrangedRef.current = nextArranged;
                          setSentenceArranged(nextArranged);
                        }}
                        className="min-h-[44px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold shadow-xs hover:bg-indigo-500 cursor-pointer"
                      >
                        {chunk}
                      </button>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 justify-center" dir="ltr">
                  {currentQuestion.sentencePieces.map((piece, idx) => {
                    const countInArranged = sentenceArranged.filter((p) => p === piece).length;
                    const countInPieces = currentQuestion.sentencePieces!.filter((p) => p === piece).length;
                    const isFullyUsed = countInArranged >= countInPieces;

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isFullyUsed || !!answeredState}
                        onClick={() => {
                          const pieces = currentQuestion.sentencePieces!;
                          const usedCount = sentenceArrangedRef.current.filter((p) => p === piece).length;
                          if (usedCount >= countInPieces || sentenceArrangedRef.current.length >= pieces.length) return;
                          const nextArranged = [...sentenceArrangedRef.current, piece];
                          sentenceArrangedRef.current = nextArranged;
                          setSentenceArranged(nextArranged);
                          if (nextArranged.length === currentQuestion.sentencePieces!.length) {
                            const built = nextArranged.join(' ').trim();
                            handleAnswer(evaluateGameQuestionAnswer(built, currentQuestion));
                          }
                        }}
                        className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                          isFullyUsed
                            ? 'bg-slate-800 text-slate-600 border-slate-800 cursor-not-allowed'
                            : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-600 cursor-pointer active:scale-95'
                        }`}
                      >
                        {piece}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Answer Options (MCQ) */}
            {!isSentenceOrdering && currentQuestion?.options && currentQuestion.options.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 pt-1 sm:pt-2">
                {currentQuestion.options.map((opt, i) => {
                  const isSelected = selectedOpt === opt;
                  const isCorrect = evaluateGameQuestionAnswer(opt, currentQuestion);

                  let btnColor = 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700';
                  if (answeredState === 'correct' && isCorrect) {
                    btnColor = 'bg-emerald-600 text-white border-emerald-400 shadow-lg';
                  } else if (answeredState === 'wrong' && isSelected) {
                    btnColor = 'bg-rose-600 text-white border-rose-400';
                  } else if (answeredState === 'wrong' && isCorrect) {
                    btnColor = 'bg-emerald-600/70 text-white border-emerald-500';
                  }

                  return (
                    <button
                      key={i}
                      disabled={!!answeredState}
                      onClick={() => {
                        setSelectedOpt(opt);
                        handleAnswer(isCorrect);
                      }}
                      className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border-2 text-xs sm:text-base font-black transition-all flex items-center justify-center cursor-pointer ${btnColor}`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Typed Answer Fallback for short_answer or optionless grammar exercises */}
            {!isSentenceOrdering &&
              currentQuestion &&
              (!currentQuestion.options || currentQuestion.options.length === 0) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!typedAnswer.trim() || answeredState) return;
                    handleAnswer(evaluateGameQuestionAnswer(typedAnswer, currentQuestion));
                  }}
                  className="space-y-2.5 pt-1 max-w-lg mx-auto w-full"
                >
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!!answeredState}
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder={language === 'ar' ? 'اكتب الإجابة بالألمانية...' : 'Type your German answer...'}
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border-2 border-slate-700 focus:border-primary text-white font-bold text-center outline-none"
                  />
                  {answeredState && (
                    <div className="text-xs font-bold text-center text-emerald-400" dir="ltr">
                      ✓ {currentQuestion.correctAnswer}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={!!answeredState || !typedAnswer.trim()}
                    className="w-full py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-40 text-white font-black text-xs sm:text-sm cursor-pointer"
                  >
                    {t.confirmSentenceAnswer || (language === 'ar' ? 'تحقق من الإجابة ✓' : 'Check Answer ✓')}
                  </button>
                </form>
              )}

            {/* Teacher Fast Override */}
            <div className="pt-2 sm:pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] sm:text-xs text-slate-400 flex-wrap gap-2">
              <span>{t.teacherVerdict}:</span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => handleAnswer(true)}
                  disabled={!!answeredState}
                  className="min-h-[44px] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-bold transition-colors cursor-pointer flex items-center gap-1 text-[11px] sm:text-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> {t.markCorrect}
                </button>
                <button
                  onClick={() => handleAnswer(false)}
                  disabled={!!answeredState}
                  className="min-h-[44px] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-bold transition-colors cursor-pointer flex items-center gap-1 text-[11px] sm:text-xs"
                >
                  <XCircle className="w-3.5 h-3.5" /> {t.markWrong}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Victory Celebration Modal */}
        {winnerTeam && (
          <div className="bg-slate-900 border-2 border-amber-500/60 rounded-3xl p-8 text-center shadow-2xl flex flex-col items-center gap-4 animate-scale-up">
            {racePassed && (
              <SharedVictoryTrophyArt className="w-28 h-28 rounded-3xl shadow-xl border-2 border-amber-400/50" />
            )}
            <div>
              <span className="text-xs font-black text-amber-400 uppercase tracking-widest block mb-1">
                {racePassed
                  ? language === 'ar' ? 'بطل السباق الكبير!' : language === 'de' ? 'Großer Rennsieger!' : 'Grand Race Champion!'
                  : language === 'ar' ? 'انتهى السباق!' : language === 'de' ? 'Rennen beendet!' : 'Race finished!'}
              </span>
              <h2 className="text-3xl font-black" style={{ color: winnerTeam.color }}>
                {racePassed
                  ? language === 'ar' ? `مبروك لـ ${winnerTeam.name}!` : language === 'de' ? `Glückwunsch an ${winnerTeam.name}!` : `Congratulations ${winnerTeam.name}!`
                  : language === 'ar' ? `${winnerTeam.name} وصل أولاً` : language === 'de' ? `${winnerTeam.name} erreichte zuerst die Ziellinie` : `${winnerTeam.name} reached the finish first`}
              </h2>
              <p className="text-slate-400 text-sm mt-2">
                {racePassed
                  ? language === 'ar'
                    ? `وصل أولاً إلى خط النهاية بنتيجة ${winnerTeam.score} نقطة!`
                    : language === 'de'
                    ? `Erreichte zuerst die Ziellinie mit ${winnerTeam.score} Punkten!`
                    : `Reached the finish line first with ${winnerTeam.score} points!`
                  : language === 'ar'
                    ? `الدقة ${finalAccuracy}٪ — أقل من ٦٠٪، حاول مرة أخرى!`
                    : language === 'de'
                    ? `Genauigkeit ${finalAccuracy} % – unter 60 %, versuch es noch einmal!`
                    : `Accuracy ${finalAccuracy}% – below 60%, try again!`}
              </p>
            </div>
            <div className="flex items-center gap-3 mt-4">
              <button
                onClick={handleRestart}
                className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm shadow-xl transition-colors cursor-pointer flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" /> {t.playAgain}
              </button>
              <button
                onClick={onBack}
                className="px-6 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                {t.backToGames}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
