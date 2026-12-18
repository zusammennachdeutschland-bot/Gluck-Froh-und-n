import React, { useState, useEffect } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/GameEffectsOverlay';
import { ArrowLeft, Volume2, RotateCcw, Anchor, Heart, Clock } from 'lucide-react';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { decideTemplateGameEnd, TemplateChoice, useTemplateGameSession, pickGameText, templateGameTimerCovered } from './useTemplateGameQuestions';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

export const LernstudioSubmarineGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const isRtl = language === 'ar';
  const tr = (ar: string, en: string, de: string) => pickGameText(language, ar, en, de);
  const displayTitle = getLocalizedSetTitle(set, language);
  const { triggerSparkles, triggerFloatingText, triggerConfetti } = useGameEffects();

  const {
    effectiveTimerSeconds,
    maxLives,
    questions,
    scheduleTimeout,
    safePlaySound,
    safePlayVoiceFeedback,
    safeSpeak,
    recordAttempt,
    reportCompletion,
    resetSession,
    getAccuracy
  } = useTemplateGameSession('submarine_explore', set, language, gameConfig, onGameComplete);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [depthMeter, setDepthMeter] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(maxLives);
  const [timeLeft, setTimeLeft] = useState<number>(effectiveTimerSeconds);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [isVictory, setIsVictory] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);

  const totalQuestions = questions.length;
  const targetDepth = totalQuestions * 100;
  const currentQuestion = questions[currentIndex];

  useEffect(() => {
    setLives(maxLives);
  }, [maxLives]);

  useEffect(() => {
    if (currentQuestion && !isVictory && !isGameOver) {
      const timer = scheduleTimeout(() => {
        safeSpeak(currentQuestion.speakText);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [currentIndex, isVictory, isGameOver, currentQuestion, scheduleTimeout, safeSpeak]);

  useEffect(() => {
    if (!effectiveTimerSeconds || isVictory || isGameOver || isAnswerSubmitted || !currentQuestion) return;
    setTimeLeft(effectiveTimerSeconds);
    const interval = setInterval(() => {
      // Pass12 P3-2: pause while covered (page/modal/hidden tab).
      if (templateGameTimerCovered()) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleTimeoutPenalty();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [currentIndex, effectiveTimerSeconds, isVictory, isGameOver, isAnswerSubmitted]);

  const handleTimeoutPenalty = () => {
    if (isAnswerSubmitted || isVictory || isGameOver) return;
    setIsAnswerSubmitted(true);
    setIsCorrect(false);
    recordAttempt(false, currentIndex);
    safePlaySound('wrong');
    safePlayVoiceFeedback('noch_einmal');

    const nextLives = lives - 1;
    setLives(nextLives);
    scheduleTimeout(() => {
      if (nextLives <= 0) {
        const endOutcome = decideTemplateGameEnd(getAccuracy()); // Review16 #24: screen follows passed
        if (endOutcome.showVictory) setIsVictory(true); else setIsGameOver(true);
        reportCompletion({ score, maxScore: totalQuestions * 100, passed: endOutcome.passed });
      } else if (currentIndex + 1 >= totalQuestions) {
        // Timeout on the last question ends the game (passed from
        // first-attempt accuracy), like a wrong last answer.
        const endOutcome = decideTemplateGameEnd(getAccuracy()); // Review16 #24: screen follows passed
        if (endOutcome.showVictory) setIsVictory(true); else setIsGameOver(true);
        reportCompletion({ score, maxScore: totalQuestions * 100, passed: endOutcome.passed });
      } else {
        // Timeout reveals the correct choice, so the question is spent:
        // advance instead of re-asking it for full points.
        setCurrentIndex((prev) => prev + 1);
        setIsAnswerSubmitted(false);
        setSelectedChoice(null);
        setIsCorrect(null);
        setTimeLeft(effectiveTimerSeconds);
      }
    }, 1200);
  };

  if (!currentQuestion || totalQuestions === 0) {
    return (
      <div className="p-6 text-center space-y-4">
        <p className="text-text-muted">{tr('هذه المجموعة تحتاج إلى كلمات إضافية للعب.', 'This set needs more words to play.', 'Dieses Set braucht mehr Wörter zum Spielen.')}</p>
        <button onClick={onBack} className="px-4 py-2 bg-primary text-white rounded-xl min-h-[44px]">{tr('عودة', 'Back', 'Zurück')}</button>
      </div>
    );
  }

  const handleSelectChoice = (choice: TemplateChoice) => {
    if (isAnswerSubmitted || isVictory || isGameOver) return;
    setSelectedChoice(choice.id);
    setIsAnswerSubmitted(true);
    recordAttempt(choice.isCorrect, currentIndex);

    if (choice.isCorrect) {
      const nextScore = score + 100;
      const nextDepth = depthMeter + 100;
      setIsCorrect(true);
      safePlaySound('sonar_ping');
      safePlaySound('correct');
      safePlayVoiceFeedback('richtig');
      triggerSparkles(50, 45, '#06b6d4');
      triggerFloatingText('+100m 🫧 Richtig!', 50, 38, '#22d3ee');
      setScore(nextScore);
      setDepthMeter(nextDepth);

      scheduleTimeout(() => {
        if (currentIndex + 1 >= totalQuestions) {
          // OLD-12: victory is gated on first-attempt accuracy >= 60% - a correct
          // last answer alone never shows victory below the threshold.
          const end = decideTemplateGameEnd(getAccuracy());
          if (end.showVictory) {
            setIsVictory(true);
            safePlaySound('fanfare_victory');
            safePlayVoiceFeedback('gewonnen');
            triggerConfetti();
          } else {
            setIsGameOver(true);
            safePlaySound('wrong');
          }
          reportCompletion({ score: nextScore, maxScore: totalQuestions * 100, passed: end.passed });
        } else {
          setCurrentIndex((prev) => prev + 1);
          setIsAnswerSubmitted(false);
          setSelectedChoice(null);
          setIsCorrect(null);
          setTimeLeft(effectiveTimerSeconds);
        }
      }, 1000);
    } else {
      setIsCorrect(false);
      safePlaySound('wrong');
      safePlayVoiceFeedback('noch_einmal');
      const nextLives = lives - 1;
      setLives(nextLives);

      scheduleTimeout(() => {
        if (nextLives <= 0) {
          const endOutcome = decideTemplateGameEnd(getAccuracy()); // Review16 #24: screen follows passed
          if (endOutcome.showVictory) setIsVictory(true); else setIsGameOver(true);
          reportCompletion({ score, maxScore: totalQuestions * 100, passed: endOutcome.passed });
        } else if (currentIndex + 1 >= totalQuestions) {
          // BUG-11: a wrong last answer ends the game — it is not a victory,
          // and `passed` comes from first-attempt accuracy, not from finishing.
          const endOutcome = decideTemplateGameEnd(getAccuracy()); // Review16 #24: screen follows passed
          if (endOutcome.showVictory) setIsVictory(true); else setIsGameOver(true);
          reportCompletion({ score, maxScore: totalQuestions * 100, passed: endOutcome.passed });
        } else {
          setCurrentIndex((prev) => prev + 1);
          setIsAnswerSubmitted(false);
          setSelectedChoice(null);
          setIsCorrect(null);
          setTimeLeft(effectiveTimerSeconds);
        }
      }, 1200);
    }
  };

  const handleRestart = () => {
    resetSession();
    setCurrentIndex(0);
    setDepthMeter(0);
    setScore(0);
    setLives(maxLives);
    setTimeLeft(effectiveTimerSeconds);
    setIsAnswerSubmitted(false);
    setSelectedChoice(null);
    setIsCorrect(null);
    setIsVictory(false);
    setIsGameOver(false);
  };

  return (
    <div className="p-4 sm:p-6 rounded-3xl min-h-[85vh] flex flex-col justify-between bg-background text-text-main space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      <GameStageBanner
        gameId="submarine_explore"
        title={tr('مهمة الغواصة', 'Submarine Mission', 'U-Boot-Expedition')}
        subtitle={`${displayTitle} • ${tr('العمق:', 'Depth:', 'Tiefe:')} ${depthMeter}${tr('م', 'm', 'm')} / ${targetDepth}${tr('م', 'm', 'm')}`}
        emoji="🌊"
      />

      {/* Top Header */}
      <div className="bg-surface border border-surface-border p-4 rounded-3xl shadow-sm flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label={isRtl ? 'العودة للألعاب' : language === 'de' ? 'Zurück zu den Spielen' : 'Back to games'} title={isRtl ? 'العودة للألعاب' : language === 'de' ? 'Zurück zu den Spielen' : 'Back to games'} className="p-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-2xl bg-surface-hover text-text-muted hover:text-text-main cursor-pointer">
            <ArrowLeft className={`w-5 h-5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🛥️</span>
            <h1 className="text-base sm:text-lg font-black text-text-main">{tr('مهمة الغواصة', 'Submarine Mission', 'U-Boot-Expedition')}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-black flex-wrap">
          {effectiveTimerSeconds > 0 && !isVictory && !isGameOver && (
            <span className={`px-3 py-1.5 rounded-xl flex items-center gap-1 ${timeLeft <= 4 ? 'bg-red-500/20 text-red-500 animate-pulse' : 'bg-surface-hover text-text-main'}`}>
              <Clock className="w-3.5 h-3.5" /> {timeLeft}s
            </span>
          )}
          <span className="px-3 py-1.5 rounded-xl bg-rose-500/10 text-rose-500 flex items-center gap-1">
            <Heart className="w-3.5 h-3.5 fill-current" /> {lives}/{maxLives}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-primary-soft text-primary">{tr('النقاط:', 'Score:', 'Punkte:')} {score}</span>
          <span className="px-3 py-1.5 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
            {tr('العمق:', 'Depth:', 'Tiefe:')} {depthMeter}{tr('م', 'm', 'm')} / {targetDepth}{tr('م', 'm', 'm')}
          </span>
        </div>
      </div>

      {/* Main Stage */}
      {!isVictory && !isGameOver ? (
        <div className="max-w-2xl w-full mx-auto my-auto space-y-6">
          <div className="bg-surface border border-surface-border p-6 rounded-3xl text-center space-y-4 shadow-sm relative overflow-hidden">
            <div className="flex justify-center items-center gap-2 text-cyan-500 font-bold text-xs">
              <Anchor className="w-5 h-5 animate-spin" />
              <span>{tr('قُد الغواصة إلى الكلمة المطلوبة في أعماق المحيط!', 'Steer the submarine to the target word in the deep ocean!', 'Steuere das U-Boot zum Zielwort in der Tiefe!')}</span>
            </div>

            {/* Ocean Depths Submarine Display */}
            <div className="bg-gradient-to-b from-blue-900 via-indigo-950 to-slate-950 p-6 rounded-2xl text-white relative overflow-hidden space-y-3 shadow-inner">
              <div className="flex justify-between items-center text-xs font-mono text-cyan-300">
                <span>🌊 {tr('مستوى البحر', 'Sea level', 'Meeresspiegel')}</span>
                <span>{tr('عمق الغواصة:', 'Submarine depth:', 'U-Boot-Tiefe:')} {depthMeter} {tr('متر', 'meters', 'Meter')}</span>
                <span>💎 {tr('كنز الأعماق', 'Deep-sea treasure', 'Tiefseeschatz')} ({targetDepth}{tr('م', 'm', 'm')})</span>
              </div>
              <div className="text-6xl text-center py-2 animate-pulse">
                🛥️🫧
              </div>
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
        /* Victory / Game Over Screen */
        <div className="max-w-md w-full mx-auto my-auto bg-surface border border-surface-border p-8 rounded-3xl text-center space-y-6 shadow-2xl animate-scale-up">
          <div className="w-24 h-24 rounded-2xl overflow-hidden border border-cyan-500/40 mx-auto shadow-lg flex items-center justify-center">
            {isVictory ? (
              <SharedVictoryTrophyArt className="w-full h-full object-cover" />
            ) : (
              <span className="text-5xl">🛥️💔</span>
            )}
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-text-main">
              {isVictory ? tr('وصلت الغواصة إلى كنز الأعماق! 🛥️💎', 'The submarine reached the deep-sea treasure! 🛥️💎', 'Das U-Boot hat den Tiefseeschatz erreicht! 🛥️💎') : tr('توقفت الغواصة! حاول مرة أخرى 💔', 'The submarine stopped! Try again 💔', 'Das U-Boot steht still! Versuch es noch einmal 💔')}
            </h2>
            <p className="text-xs text-text-muted font-bold">
              {isVictory
                ? tr(`جمعت ${score} نقطة ووصلت إلى عمق ${targetDepth} متر بنجاح كامل!`, `You scored ${score} points and reached ${targetDepth} meters deep!`, `Du hast ${score} Punkte gesammelt und ${targetDepth} Meter Tiefe erreicht!`)
                : tr(`جمعت ${score} نقطة ووصلت إلى عمق ${depthMeter} من ${targetDepth} متر.`, `You scored ${score} points and reached ${depthMeter} of ${targetDepth} meters.`, `Du hast ${score} Punkte gesammelt und ${depthMeter} von ${targetDepth} Metern erreicht.`)}
            </p>
          </div>
          <div className="flex gap-3 justify-center">
            <button onClick={handleRestart} className="px-6 py-3 bg-primary text-white rounded-2xl font-bold flex items-center gap-2 cursor-pointer">
              <RotateCcw className="w-4 h-4" /> {tr('إعادة اللعب', 'Play Again', 'Erneut spielen')}
            </button>
            <button onClick={onBack} className="px-6 py-3 bg-surface-hover text-text-muted rounded-2xl font-bold cursor-pointer min-h-[44px]">
              {tr('القائمة الرئيسية', 'Main Menu', 'Hauptmenü')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
