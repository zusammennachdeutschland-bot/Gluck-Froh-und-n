import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LernstudioSet,
  LernstudioTheme,
  LernstudioGameCompletionPayload
} from '../../../types/lernstudio';
import {
  getSetVocabularyItems,
  AdaptedVocabItem,
  getDistractorChoices,
  getVocabPromptText,
  createSeededRandom
} from '../../../utils/lernstudioVocabularyAdapter';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { buildTeamScoresMap, computeTemplateGameAccuracy, decideTemplateGameEnd, pickGameText, resolveTemplateTeamCount } from './useTemplateGameQuestions';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations } from '../../../utils/lernstudioTranslations';
import { ArrowLeft, Volume2, RotateCcw, Eye } from 'lucide-react';
import { GameStageBanner, SharedVictoryTrophyArt, SharedMysteryChestArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';

import { GameSetupConfig } from '../LernstudioGameSetupScreen';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

export const LernstudioWhatsInTheBoxGame: React.FC<Props> = ({
  set,
  activeTheme,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);
  const [sessionNonce, setSessionNonce] = useState(0);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const completedRef = useRef(false);
  const correctRef = useRef(0);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      stopGermanSpeech();
    };
  }, []);

  // Meaning-only pool: an item with no real meaning would show its
  // German word as the correct translation choice under the German prompt.
  const allVocabPool = useMemo(
    () => getSetVocabularyItems(set, language).filter((item) => getVocabPromptText(item, language)),
    [set, language]
  );
  const vocabItems = useMemo(() => {
    const requested = gameConfig?.questionCount && gameConfig.questionCount > 0 ? gameConfig.questionCount : allVocabPool.length;
    return getSetVocabularyItems(set, language, requested, `${set.id}::box::${sessionNonce}`).filter(
      (item) => getVocabPromptText(item, language)
    );
  }, [set, language, gameConfig?.questionCount, allVocabPool.length, sessionNonce]);

  // Army24 #3: Box is a team game — honour the setup team count /
  // individual roster (was hard-coded to exactly two teams, so 3/4-team
  // and roster choices were silently dropped).
  const teamNames = useMemo(() => {
    const count = resolveTemplateTeamCount(gameConfig);
    return Array.from({ length: count }, (_, idx) => {
      const provided = gameConfig?.teamNames?.[idx]?.trim();
      return provided || `${pickGameText(language, 'الفريق', 'Team', 'Team')} ${idx + 1}`;
    });
  }, [gameConfig, language]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeTeam, setActiveTeam] = useState(0);
  const [teamScores, setTeamScores] = useState<number[]>(() => teamNames.map(() => 0));
  const [clueStage, setClueStage] = useState<number>(1);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [isAnswerSubmitted, setIsAnswerSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [isVictory, setIsVictory] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);

  const currentItem = vocabItems[currentIndex];
  const choices = useMemo(() => {
    if (!currentItem) return [];
    const rng = createSeededRandom(`${set.id}::box_choices::${sessionNonce}::${currentIndex}::${currentItem.id}`);
    return getDistractorChoices(currentItem, allVocabPool, 3, rng);
  }, [currentItem, allVocabPool, set.id, sessionNonce, currentIndex]);

  useEffect(() => {
    if (isGameAudioEnabled(gameConfig?.enableAudio) && currentItem && !isVictory && !isGameOver) {
      const timer = setTimeout(() => {
        speakGermanText(currentItem.german);
      }, 300);
      return () => {
        clearTimeout(timer);
        stopGermanSpeech();
      };
    }
  }, [currentIndex, isVictory, isGameOver, currentItem, gameConfig?.enableAudio]);

  if (!currentItem || vocabItems.length === 0) {
    return (
      <div className="p-6 text-center space-y-4">
        <p className="text-text-muted">هذه المجموعة تحتاج إلى كلمات إضافية للعب.</p>
        <button onClick={onBack} className="px-4 py-2 bg-primary text-white rounded-xl min-h-[44px]">عودة</button>
      </div>
    );
  }

  const reportFinish = (finalTeamScores: number[]) => {
    if (completedRef.current || !onGameComplete) return;
    completedRef.current = true;
    const total = Math.max(1, vocabItems.length);
    const accuracy = computeTemplateGameAccuracy(correctRef.current, total);
    const end = decideTemplateGameEnd(accuracy);
    onGameComplete({
      gameMode: 'whats_in_box',
      score: Math.max(0, ...finalTeamScores),
      maxScore: total * 100,
      accuracy,
      passed: end.passed,
      difficulty: gameConfig?.difficulty,
      // Army24 #5: duplicate names must not overwrite each other.
      teamScores: buildTeamScoresMap(teamNames, finalTeamScores)
    });
  };

  const handleSelectChoice = (choice: AdaptedVocabItem) => {
    if (isAnswerSubmitted || isGameOver) return;
    setSelectedChoice(choice.id);
    setIsAnswerSubmitted(true);

    const awardPoints = clueStage === 1 ? 100 : clueStage === 2 ? 70 : 50;

    if (choice.id === currentItem.id) {
      correctRef.current += 1;
      setIsCorrect(true);
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('correct');
      if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('correct');
      triggerSparkles(50, 45, '#f59e0b');
      triggerScorePopup(`+${awardPoints} 📦`, 50, 35, 'positive');
      const nextScores: number[] = [...teamScores];
      nextScores[activeTeam] += awardPoints;
      setTeamScores(nextScores);

      const tid = setTimeout(() => {
        if (currentIndex + 1 >= vocabItems.length) {
          // OLD-12: victory gated on first-attempt accuracy >= 60%.
          const end = decideTemplateGameEnd(computeTemplateGameAccuracy(correctRef.current, vocabItems.length));
          if (end.showVictory) {
            setIsVictory(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('victory');
            if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('victory');
            triggerCelebration('انفتح الصندوق الذهبي! 📦', 'اكتملت المسابقة!');
          } else {
            setIsGameOver(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
          }
          reportFinish(nextScores);
        } else {
          setCurrentIndex((prev) => prev + 1);
          setActiveTeam((prev) => (prev + 1) % teamNames.length);
          setClueStage(1);
          setIsAnswerSubmitted(false);
          setSelectedChoice(null);
          setIsCorrect(null);
        }
      }, 2000);
      timeoutsRef.current.push(tid);
    } else {
      setIsCorrect(false);
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
      if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('wrong');

      const tid = setTimeout(() => {
        if (currentIndex + 1 >= vocabItems.length) {
          // OLD-12: victory gated on first-attempt accuracy >= 60% - a wrong
          // last answer never shows victory below the threshold.
          const end = decideTemplateGameEnd(computeTemplateGameAccuracy(correctRef.current, vocabItems.length));
          if (end.showVictory) {
            setIsVictory(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('victory');
            triggerCelebration('انتهت المسابقة! 📦');
          } else {
            setIsGameOver(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
          }
          reportFinish(teamScores);
        } else {
          setCurrentIndex((prev) => prev + 1);
          setActiveTeam((prev) => (prev + 1) % teamNames.length);
          setClueStage(1);
          setIsAnswerSubmitted(false);
          setSelectedChoice(null);
          setIsCorrect(null);
        }
      }, 2800);
      timeoutsRef.current.push(tid);
    }
  };

  const handleRestart = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    completedRef.current = false;
    correctRef.current = 0;
    setSessionNonce((n) => n + 1);
    setCurrentIndex(0);
    setActiveTeam(0);
    setClueStage(1);
    setTeamScores(teamNames.map(() => 0));
    setIsAnswerSubmitted(false);
    setSelectedChoice(null);
    setIsCorrect(null);
    setIsVictory(false);
    setIsGameOver(false);
  };

  const bestTeamScore = Math.max(0, ...teamScores);
  const leadingTeams = teamNames.filter((_, idx) => (teamScores[idx] || 0) === bestTeamScore);
  const winningTeamName =
    leadingTeams.length === 1
      ? leadingTeams[0]
      : isRtl
      ? 'تعادل! 🤝'
      : 'Draw! 🤝';
  const teamChipClasses = [
    'bg-red-500 border-red-500 ring-red-400',
    'bg-blue-500 border-blue-500 ring-blue-400',
    'bg-emerald-500 border-emerald-500 ring-emerald-400',
    'bg-amber-500 border-amber-500 ring-amber-400'
  ];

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
            <span className="text-2xl">📦</span>
            <h1 className="text-base sm:text-lg font-black text-text-main">ماذا في الصندوق؟ (What's in the Box?)</h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <SettingsBar />
          {teamNames.map((name, idx) => (
            <div key={idx} className={`px-3 py-1.5 rounded-xl border font-black text-xs ${activeTeam === idx ? `${teamChipClasses[idx % teamChipClasses.length]} text-white shadow-md ring-2` : 'bg-surface text-text-muted border-surface-border'}`}>
              {name}: {teamScores[idx] || 0} ن
            </div>
          ))}
        </div>
      </div>

      {/* Main Stage */}
      {!isVictory && !isGameOver ? (
        <div className="max-w-2xl w-full mx-auto my-auto space-y-5">
          <GameStageBanner
            mode="whats_in_box"
            title="ماذا في الصندوق؟ (What's in the Box?)"
            subtitle="اكتشف سر الصندوق الخشبي قبل طلب أدلة إضافية!"
            badgeText={`📦 ${teamScores.join(' : ')}`}
          />
          <div className="bg-surface border border-surface-border p-6 rounded-3xl text-center space-y-4 shadow-sm relative">
            <div className="flex items-center justify-between">
              <span className={`px-3 py-1 rounded-full text-xs font-black text-white ${teamChipClasses[activeTeam % teamChipClasses.length].split(' ')[0]}`}>
                دور {teamNames[activeTeam]}
              </span>
              <span className="text-xs font-bold text-text-muted">الكلمة {currentIndex + 1} / {vocabItems.length}</span>
            </div>

            {/* Mystery Box Display */}
            <div className="p-6 bg-slate-900 rounded-2xl border border-slate-800 text-white space-y-3">
              <div className="flex justify-center">
                {clueStage === 3 || isAnswerSubmitted ? (
                  <div className="text-6xl text-center animate-bounce">{currentItem.emoji}</div>
                ) : (
                  <SharedMysteryChestArt className="w-24 h-24 rounded-2xl shadow-lg border border-amber-500/40" />
                )}
              </div>
              <p className="text-xs font-bold text-amber-400">
                {clueStage === 1
                  ? 'دليل 1: استمع للنطق أو انقر لكشف تلميح ذكي'
                  : clueStage === 2
                  ? currentItem.exampleSentenceArabic
                    ? `دليل 2 (سياق الجملة): ${currentItem.exampleSentenceArabic}`
                    : currentItem.article
                    ? `دليل 2 (تلميح نحوي): الأداة "${currentItem.article}" — عدد حروف الكلمة ${currentItem.german.replace(/^(der|die|das)\s+/i, '').length}`
                    : `دليل 2 (تلميح): تبدأ بـ "${currentItem.german.trim().slice(0, 2)}..." (${currentItem.german.trim().length} أحرف)`
                  : `دليل 3: شاهد الرمز التوضيحي (${currentItem.emoji})`}
              </p>
              {clueStage < 3 && !isAnswerSubmitted && (
                <button
                  type="button"
                  onClick={() => setClueStage((s) => s + 1)}
                  className="min-h-[44px] px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" /> كشف دليل إضافي
                </button>
              )}
            </div>

            {/* Target German Word */}
            <div className="p-4 bg-primary-soft/40 border border-primary-border/30 rounded-2xl inline-flex items-center gap-3 justify-center w-full">
              <h2 className="text-2xl sm:text-3xl font-black text-text-main font-mono" dir="ltr">
                {currentItem.german}
              </h2>
              <button
                onClick={() => speakGermanText(currentItem.german)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl bg-primary text-white hover:bg-primary-hover transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Choices Grid */}
          <div className="grid grid-cols-2 gap-3">
            {choices.map((choice) => {
              const isSelected = selectedChoice === choice.id;
              let btnStyle = 'bg-surface hover:bg-surface-hover text-text-main border-surface-border';

              if (isAnswerSubmitted) {
                if (choice.id === currentItem.id) {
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
                  <span className="text-3xl">{choice.emoji}</span>
                  <span className="text-sm font-bold">{getVocabPromptText(choice, language)}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : isVictory ? (
        /* Victory Screen */
        <div className="max-w-md w-full mx-auto my-auto bg-surface border border-surface-border p-8 rounded-3xl text-center space-y-6 shadow-2xl animate-scale-up">
          <div className="flex justify-center">
            <SharedVictoryTrophyArt className="w-28 h-28 rounded-3xl shadow-xl border-2 border-amber-400/50" />
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-text-main">فوز {winningTeamName}! 📦🎉</h2>
            <div className="text-xs font-bold text-text-muted space-y-1">
              {teamNames.map((name, idx) => (
                <p key={idx}>نقاط {name}: {teamScores[idx] || 0}</p>
              ))}
            </div>
          </div>
          <div className="flex gap-3 justify-center">
            <button onClick={handleRestart} className="px-6 py-3 bg-primary text-white rounded-2xl font-bold flex items-center gap-2 cursor-pointer">
              <RotateCcw className="w-4 h-4" /> إعادة اللعب
            </button>
            <button onClick={onBack} className="px-6 py-3 bg-surface-hover text-text-muted rounded-2xl font-bold cursor-pointer min-h-[44px]">
              القائمة الرئيسية
            </button>
          </div>
        </div>
      ) : (
        /* Game Over Screen */
        <div className="max-w-md w-full mx-auto my-auto bg-surface border border-surface-border p-8 rounded-3xl text-center space-y-6 shadow-2xl animate-scale-up">
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-text-main">انتهت المسابقة — الدقة أقل من 60%، حاول مرة أخرى! 📦</h2>
            <div className="text-xs font-bold text-text-muted space-y-1">
              {teamNames.map((name, idx) => (
                <p key={idx}>نقاط {name}: {teamScores[idx] || 0}</p>
              ))}
              <p>الدقة: {computeTemplateGameAccuracy(correctRef.current, vocabItems.length)}%</p>
            </div>
          </div>
          <div className="flex gap-3 justify-center">
            <button onClick={handleRestart} className="px-6 py-3 bg-primary text-white rounded-2xl font-bold flex items-center gap-2 cursor-pointer">
              <RotateCcw className="w-4 h-4" /> إعادة اللعب
            </button>
            <button onClick={onBack} className="px-6 py-3 bg-surface-hover text-text-muted rounded-2xl font-bold cursor-pointer min-h-[44px]">
              القائمة الرئيسية
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

