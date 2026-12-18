import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import { ArrowLeft, Volume2, RotateCcw, Building2, Clock } from 'lucide-react';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { TEMPLATE_GAME_PASS_THRESHOLD, TemplateChoice, useTemplateGameSession, pickGameText, templateGameTimerCovered, resolveTemplateTeamCount, buildTeamScoresMap } from './useTemplateGameQuestions';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

const TOWER_COLORS = [
  { badge: 'bg-red-500 text-white border-red-500 ring-red-400', text: 'text-red-400', bar: 'bg-red-500/30 border-red-500/60', pill: 'bg-red-500', icon: '🔴' },
  { badge: 'bg-blue-500 text-white border-blue-500 ring-blue-400', text: 'text-blue-400', bar: 'bg-blue-500/30 border-blue-500/60', pill: 'bg-blue-500', icon: '🔵' },
  { badge: 'bg-emerald-500 text-white border-emerald-500 ring-emerald-400', text: 'text-emerald-400', bar: 'bg-emerald-500/30 border-emerald-500/60', pill: 'bg-emerald-500', icon: '🟢' },
  { badge: 'bg-amber-500 text-white border-amber-500 ring-amber-400', text: 'text-amber-400', bar: 'bg-amber-500/30 border-amber-500/60', pill: 'bg-amber-500', icon: '🟡' }
];

export const LernstudioTowerArchitectsGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const tr = (ar: string, en: string, de: string) => pickGameText(language, ar, en, de);
  const displayTitle = getLocalizedSetTitle(set, language);
  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);

  const teamNames = useMemo(() => {
    // Review16 #23: individual roster = one team per student.
    const count = resolveTemplateTeamCount(gameConfig);
    return Array.from({ length: count }, (_, idx) => {
      const provided = gameConfig?.teamNames?.[idx]?.trim();
      return provided || `${pickGameText(language, 'برج', 'Tower', 'Turm')} ${idx + 1}`;
    });
  }, [gameConfig?.gameMode, gameConfig?.teamNames, gameConfig?.rosterMode, language]);

  const {
    effectiveTimerSeconds,
    questions,
    scheduleTimeout,
    safePlaySound,
    safePlayVoiceFeedback,
    safeSpeak,
    recordAttempt,
    reportCompletion,
    resetSession,
    getAccuracy
  } = useTemplateGameSession('tower_architects', set, language, gameConfig, onGameComplete);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeTeam, setActiveTeam] = useState(0);
  const [towerFloors, setTowerFloors] = useState<number[]>(() => teamNames.map(() => 0));
  const [timeLeft, setTimeLeft] = useState<number>(effectiveTimerSeconds);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [isVictory, setIsVictory] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  // BUG-12 retry round: indices of questions missed on the first pass, asked
  // once more after the main deck runs out (practice only — see advanceAfterAnswer).
  const wrongIndicesRef = useRef<number[]>([]);
  const retryQueueRef = useRef<number[]>([]);
  const retryPosRef = useRef(0);
  const isRetryRoundRef = useRef(false);

  const totalQuestions = questions.length;
  const currentQuestion = questions[currentIndex];

  useEffect(() => {
    setTowerFloors(teamNames.map(() => 0));
    setActiveTeam(0);
  }, [teamNames.length]);

  useEffect(() => {
    if (currentQuestion && !isVictory && !isGameOver && !isAnswerSubmitted) {
      const timer = scheduleTimeout(() => {
        safeSpeak(currentQuestion.speakText);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [currentIndex, isVictory, isGameOver, currentQuestion, scheduleTimeout, safeSpeak, isAnswerSubmitted]); // FIX165: isAnswerSubmitted true->false re-speaks a same-index retry question

  useEffect(() => {
    if (!effectiveTimerSeconds || isVictory || isGameOver || isAnswerSubmitted || !currentQuestion) return;
    setTimeLeft(effectiveTimerSeconds);
    const interval = setInterval(() => {
      // Pass12 P3-2: pause while covered (page/modal/hidden tab).
      if (templateGameTimerCovered()) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleAdvanceWrong(towerFloors);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [currentIndex, effectiveTimerSeconds, isVictory, isGameOver, isAnswerSubmitted]);

  const finishMatch = (finalFloors: number[]) => {
    // BUG-12: `passed` comes from first-attempt accuracy (>= 60%, like
    // GameRunner) — not from "some team scored". Below the threshold the
    // match is genuinely lost instead of always showing a victory.
    const passed = getAccuracy() >= TEMPLATE_GAME_PASS_THRESHOLD;
    if (passed) {
      setIsVictory(true);
      safePlaySound('victory');
      safePlayVoiceFeedback('victory');
      triggerCelebration(tr('اكتمل بناء الأبراج الشاهقة! 🏙️', 'The skyscrapers are complete! 🏙️', 'Die Wolkenkratzer sind fertig! 🏙️'), tr('هندسة معمارية مبدعة!', 'Creative architecture!', 'Kreative Architektur!'));
    } else {
      setIsGameOver(true);
      safePlaySound('wrong');
    }
    // Army24 #5: duplicate names must not overwrite each other.
    const teamScoresMap = buildTeamScoresMap(teamNames, teamNames.map((_, idx) => (finalFloors[idx] || 0) * 100));
    const best = Math.max(0, ...finalFloors) * 100;
    reportCompletion({
      score: best,
      maxScore: Math.max(100, Math.ceil(totalQuestions / teamNames.length) * 100),
      passed,
      teamScores: teamScoresMap
    });
  };

  // BUG-12: advances after an answer. A wrong first-pass answer is queued
  // for one practice retry round after the main deck runs out (GameRunner
  // style): retry answers earn no points and do not count toward accuracy.
  const advanceAfterAnswer = (currentFloors: number[]) => {
    if (isRetryRoundRef.current) {
      const nextPos = retryPosRef.current + 1;
      if (nextPos < retryQueueRef.current.length) {
        retryPosRef.current = nextPos;
        setCurrentIndex(retryQueueRef.current[nextPos]);
        // Review16 #43: retry questions rotate the turn like main ones.
        setActiveTeam((prev) => (prev + 1) % teamNames.length);
        setIsAnswerSubmitted(false);
        setSelectedChoice(null);
        setIsCorrect(null);
        setTimeLeft(effectiveTimerSeconds);
      } else {
        finishMatch(currentFloors);
      }
      return;
    }
    if (currentIndex + 1 >= totalQuestions) {
      if (wrongIndicesRef.current.length > 0) {
        retryQueueRef.current = [...wrongIndicesRef.current];
        retryPosRef.current = 0;
        isRetryRoundRef.current = true;
        setCurrentIndex(retryQueueRef.current[0]);
        // Review16 #43: first retry question goes to the next team too.
        setActiveTeam((prev) => (prev + 1) % teamNames.length);
        setIsAnswerSubmitted(false);
        setSelectedChoice(null);
        setIsCorrect(null);
        setTimeLeft(effectiveTimerSeconds);
      } else {
        finishMatch(currentFloors);
      }
      return;
    }
    setCurrentIndex((prev) => prev + 1);
    setActiveTeam((prev) => (prev + 1) % teamNames.length);
    setIsAnswerSubmitted(false);
    setSelectedChoice(null);
    setIsCorrect(null);
    setTimeLeft(effectiveTimerSeconds);
  };

  const handleAdvanceWrong = (currentFloors: number[]) => {
    if (isAnswerSubmitted || isVictory || isGameOver) return;
    setIsAnswerSubmitted(true);
    setIsCorrect(false);
    if (!isRetryRoundRef.current) {
      recordAttempt(false, currentIndex);
      if (!wrongIndicesRef.current.includes(currentIndex)) {
        wrongIndicesRef.current.push(currentIndex);
      }
    }
    safePlaySound('wrong');
    safePlayVoiceFeedback('wrong');

    scheduleTimeout(() => {
      advanceAfterAnswer(currentFloors);
    }, 1400);
  };

  if (!currentQuestion || totalQuestions === 0) {
    return (
      <div className="p-6 text-center space-y-4">
        <p className="text-text-muted">{t.notEnoughWords}</p>
        <button onClick={onBack} className="px-4 py-2 bg-primary text-white rounded-xl cursor-pointer min-h-[44px]">{t.backToGames}</button>
      </div>
    );
  }

  const handleSelectChoice = (choice: TemplateChoice) => {
    if (isAnswerSubmitted || isVictory || isGameOver) return;
    setSelectedChoice(choice.id);
    setIsAnswerSubmitted(true);
    if (!isRetryRoundRef.current) recordAttempt(choice.isCorrect, currentIndex);

    if (choice.isCorrect) {
      setIsCorrect(true);
      safePlaySound('correct');
      safePlayVoiceFeedback('correct');
      triggerSparkles(50, 45, '#f59e0b');
      if (!isRetryRoundRef.current) triggerScorePopup('+1 🏙️', 50, 35, 'positive');
      const nextFloors = [...towerFloors];
      nextFloors[activeTeam] = (nextFloors[activeTeam] || 0) + 1;
      // Retry round is practice only: no floor is earned for a re-answered question.
      if (!isRetryRoundRef.current) setTowerFloors(nextFloors);

      scheduleTimeout(() => {
        advanceAfterAnswer(isRetryRoundRef.current ? towerFloors : nextFloors);
      }, 1200);
    } else {
      handleAdvanceWrong(towerFloors);
    }
  };

  const handleRestart = () => {
    resetSession();
    wrongIndicesRef.current = [];
    retryQueueRef.current = [];
    retryPosRef.current = 0;
    isRetryRoundRef.current = false;
    setCurrentIndex(0);
    setActiveTeam(0);
    setTowerFloors(teamNames.map(() => 0));
    setTimeLeft(effectiveTimerSeconds);
    setIsAnswerSubmitted(false);
    setSelectedChoice(null);
    setIsCorrect(null);
    setIsVictory(false);
    setIsGameOver(false);
  };

  const bestFloors = Math.max(0, ...towerFloors);
  const leaders = teamNames.filter((_, idx) => towerFloors[idx] === bestFloors);
  const winningTeamName = leaders.length > 1 ? t.tieGame : `${leaders[0]}`;
  const floorLabel = language === 'ar' ? 'طوابق' : language === 'de' ? 'Stockwerke' : 'floors';

  return (
    <div className="p-4 sm:p-6 rounded-3xl min-h-[85vh] flex flex-col justify-between bg-background text-text-main relative overflow-hidden" dir={isRtl ? 'rtl' : 'ltr'}>
      <EffectsOverlay />
      {/* Top Header */}
      <div className="bg-surface border border-surface-border p-4 rounded-3xl shadow-sm flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label={isRtl ? 'العودة للألعاب' : language === 'de' ? 'Zurück zu den Spielen' : 'Back to games'} title={isRtl ? 'العودة للألعاب' : language === 'de' ? 'Zurück zu den Spielen' : 'Back to games'} className="p-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-2xl bg-surface-hover text-text-muted hover:text-text-main cursor-pointer">
            <ArrowLeft className={`w-5 h-5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🏙️</span>
            <h1 className="text-base sm:text-lg font-black text-text-main">{tr('مهندسو الأبراج', 'Tower Architects', 'Turm-Architekten')}</h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SettingsBar />
          {effectiveTimerSeconds > 0 && !isVictory && !isGameOver && (
            <span className={`px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 ${timeLeft <= 4 ? 'bg-red-500/20 text-red-500 animate-pulse' : 'bg-surface-hover text-text-main'}`}>
              <Clock className="w-3.5 h-3.5" /> {timeLeft}s
            </span>
          )}
          {teamNames.map((name, idx) => {
            const theme = TOWER_COLORS[idx % TOWER_COLORS.length];
            const isActive = activeTeam === idx;
            return (
              <div
                key={idx}
                className={`px-3 py-1.5 rounded-xl border font-black text-xs ${isActive ? `${theme.badge} shadow-md ring-2` : 'bg-surface text-text-muted border-surface-border'}`}
              >
                {theme.icon} {name}: {towerFloors[idx] || 0} {floorLabel}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Stage */}
      {!isVictory && !isGameOver ? (
        <div className="max-w-2xl w-full mx-auto my-auto space-y-5">
          <GameStageBanner
            mode="tower_architects"
            title={tr('مهندسو الأبراج', 'Tower Architects', 'Turm-Architekten')}
            subtitle={`${displayTitle} • ${language === 'ar' ? 'ارفع طوابق ناطحة السحاب عالياً عبر الإجابات الصحيحة!' : language === 'de' ? 'Baue deinen Wolkenkratzer mit richtigen Antworten!' : 'Build the skyscraper higher with correct answers!'}`}
            badgeText={`🏙️ ${towerFloors.join(' : ')}`}
          />
          <div className="bg-surface border border-surface-border p-6 rounded-3xl text-center space-y-4 shadow-sm relative">
            <div className="flex items-center justify-between">
              <span className={`px-3 py-1 rounded-full text-xs font-black text-white ${TOWER_COLORS[activeTeam % TOWER_COLORS.length].pill}`}>
                {t.currentTurnLabel}: {teamNames[activeTeam]} ({TOWER_COLORS[activeTeam % TOWER_COLORS.length].icon})
              </span>
              <span className="text-xs font-bold text-text-muted">{language === 'ar' ? 'الكلمة' : language === 'de' ? 'Wort' : 'Word'} {currentIndex + 1} / {totalQuestions}</span>
            </div>

            {/* Towers Side-by-Side Graphic */}
            <div className={`grid ${teamNames.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'} gap-4 p-4 bg-slate-900 rounded-2xl border border-slate-800 text-white`}>
              {teamNames.map((name, idx) => {
                const theme = TOWER_COLORS[idx % TOWER_COLORS.length];
                const floors = towerFloors[idx] || 0;
                return (
                  <div key={idx} className="flex flex-col items-center justify-end h-32 space-y-1">
                    <span className={`text-xs ${theme.text} font-bold truncate max-w-full`}>
                      {theme.icon} {name} ({floors})
                    </span>
                    <div
                      className={`w-16 ${theme.bar} border rounded-t-lg transition-all duration-500 flex flex-col justify-end`}
                      style={{ height: `${Math.min(96, Math.max(18, floors * 18))}px` }}
                    >
                      <Building2 className={`w-6 h-6 mx-auto ${theme.text}`} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Target Prompt */}
            <div className="p-4 bg-primary-soft/40 border border-primary-border/30 rounded-2xl inline-flex items-center gap-3 justify-center w-full">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-black text-text-main font-mono" dir="auto">
                  {currentQuestion.prompt}
                </h2>
                {currentQuestion.subPrompt && (
                  <p className="text-xs text-text-muted font-bold">{currentQuestion.subPrompt}</p>
                )}
              </div>
              <button
                type="button" aria-label={isRtl ? 'نطق الكلمة' : language === 'de' ? 'Wort aussprechen' : 'Pronounce the word'} onClick={() => safeSpeak(currentQuestion.speakText)}
                className="p-2 rounded-xl bg-primary text-white hover:bg-primary-hover transition-colors cursor-pointer shrink-0 min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Choices Grid */}
          <div className="grid grid-cols-2 gap-3">
            {currentQuestion.choices.map((choice) => {
              const isSelected = selectedChoice === choice.id;
              let btnStyle = 'bg-surface hover:bg-surface-hover text-text-main border-surface-border';

              if (isAnswerSubmitted) {
                if (choice.isCorrect) {
                  btnStyle = 'bg-emerald-500 text-white border-emerald-500 scale-105 shadow-md';
                } else if (isSelected && !isCorrect) {
                  btnStyle = 'bg-red-500 text-white border-red-500';
                }
              }

              return (
                <button
                  key={choice.id}
                  disabled={isAnswerSubmitted}
                  onClick={() => handleSelectChoice(choice)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col items-center justify-center gap-2 text-center shadow-xs ${btnStyle}`}
                >
                  {choice.emoji && <span className="text-3xl">{choice.emoji}</span>}
                  <span className="text-sm font-bold">{choice.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Victory Screen */
        <div className="max-w-md w-full mx-auto my-auto bg-surface border border-surface-border p-8 rounded-3xl text-center space-y-6 shadow-2xl animate-scale-up">
          <div className="flex justify-center">
            {isVictory ? (
              <SharedVictoryTrophyArt className="w-28 h-28 rounded-3xl shadow-xl border-2 border-amber-400/50" />
            ) : (
              <div className="w-28 h-28 rounded-3xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-5xl">💔</div>
            )}
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-text-main">{isVictory ? (language === 'ar' ? `فوز ${winningTeamName}! 🏙️🎉` : `${winningTeamName} Victory! 🏙️🎉`) : (language === 'ar' ? 'انتهت المباراة — الدقة أقل من 60%، حاولوا مرة أخرى! 💔' : 'Match over — accuracy below 60%, try again! 💔')}</h2>
            <div className="text-xs font-bold text-text-muted space-y-1">
              {teamNames.map((name, idx) => (
                <p key={idx}>{name}: {towerFloors[idx] || 0} {floorLabel}</p>
              ))}
            </div>
          </div>
          <div className="flex gap-3 justify-center">
            <button onClick={handleRestart} className="px-6 py-3 bg-primary text-white rounded-2xl font-bold flex items-center gap-2 cursor-pointer">
              <RotateCcw className="w-4 h-4" /> {t.playAgain}
            </button>
            <button onClick={onBack} className="px-6 py-3 bg-surface-hover text-text-muted rounded-2xl font-bold cursor-pointer min-h-[44px]">
              {t.mainMenu}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
