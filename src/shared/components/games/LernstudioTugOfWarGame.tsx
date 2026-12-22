import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, LernstudioItem, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { speakGermanText } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedSetTitle, getLocalizedTeamName } from '../../../utils/lernstudioTranslations';
import {
  getSetVocabularyItems,
  getDistractorChoices,
  getVocabPromptText,
  createSeededRandom,
  seededShuffle
} from '../../../utils/lernstudioVocabularyAdapter';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { buildTeamScoresMap, computeTemplateGameAccuracy, decideTemplateGameEnd, scheduleWhenGameUncovered, stripLeadingGermanArticle } from './useTemplateGameQuestions';
import {
  ArrowLeft,
  RotateCcw,
  Volume2,
  Users,
  Bot,
  Flame
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

interface QuestionData {
  item: LernstudioItem;
  prompt: string;
  options: string[];
  correctAnswer: string;
  type: 'meaning' | 'article' | 'reverse';
}

/**
 * Review18 #15: whose answers count toward the saved student
 * accuracy. In vs_bot mode team 2 is the bot — mixing its answers in
 * failed a 70% student against an easy (45%) bot (~57% combined) and
 * passed a 30% student against a hard bot. Only the student's own
 * (team 1) answers count there; in teams mode both sides are
 * students, so both count. Victory stays >= 60% of those answers.
 */
export function tugOfWarAnswerCountsTowardAccuracy(
  gameMode: 'teams' | 'vs_bot',
  answeringTeam: 1 | 2
): boolean {
  // R23 R16: a junk mode counted the bot's answers; only explicit
  // teams mode counts both sides, and only teams 1/2 exist.
  if (answeringTeam !== 1 && answeringTeam !== 2) return false;
  return gameMode === 'teams' || answeringTeam === 1;
}

export function computeTugOfWarAccuracy(correct: number, total: number): number {
  // R2-F: NaN correct stored NaN accuracy; delegate to the shared
  // fail-closed helper (floor, clamp, non-finite -> 0).
  return computeTemplateGameAccuracy(correct, total);
}

export const LernstudioTugOfWarGame: React.FC<Props> = ({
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
  const enableAudio = isGameAudioEnabled(gameConfig?.enableAudio);
  const enableSoundFx = isGameAudioEnabled(gameConfig?.enableSoundFx);
  const maxRounds = Math.max(6, gameConfig?.questionCount || 12);

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const items = useMemo(
    () => getSetVocabularyItems(set, language, maxRounds, sessionSeed),
    [set, language, maxRounds, sessionSeed]
  );
  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);

  // Game Settings
  const [gameMode, setGameMode] = useState<'teams' | 'vs_bot'>(
    gameConfig?.gameMode === 'single' ? 'vs_bot' : 'teams'
  );
  const [team1Name, setTeam1Name] = useState<string>(
    () => gameConfig?.teamNames?.[0] || getLocalizedTeamName('teamRed', language, 'الفريق الأحمر 🔴')
  );
  const [team2Name, setTeam2Name] = useState<string>(
    () => gameConfig?.teamNames?.[1] || getLocalizedTeamName('teamBlue', language, 'الفريق الأزرق 🔵')
  );

  useEffect(() => {
    setTeam1Name(gameConfig?.teamNames?.[0] || getLocalizedTeamName('teamRed', language, 'الفريق الأحمر 🔴'));
    setTeam2Name(gameConfig?.teamNames?.[1] || getLocalizedTeamName('teamBlue', language, 'الفريق الأزرق 🔵'));
  }, [language, gameConfig?.teamNames]);

  // Game State
  const [ropePosition, setRopePosition] = useState<number>(0);
  const [currentTurn, setCurrentTurn] = useState<1 | 2>(1);
  const [team1Score, setTeam1Score] = useState<number>(0);
  const [team2Score, setTeam2Score] = useState<number>(0);
  const [team1Streak, setTeam1Streak] = useState<number>(0);
  const [team2Streak, setTeam2Streak] = useState<number>(0);
  const [roundNumber, setRoundNumber] = useState<number>(1);

  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [winner, setWinner] = useState<1 | 2 | 'draw' | null>(null);
  // Review19 #45: cup/praise on the end screen only at >=60% accuracy,
  // same decision as the fanfare/`passed` (the winner name stays factual).
  const [gamePassed, setGamePassed] = useState(false);
  const [pullAnimation, setPullAnimation] = useState<'left' | 'right' | null>(null);

  // Question State
  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [isAnswered, setIsAnswered] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null);
  const [isBotThinking, setIsBotThinking] = useState<boolean>(false);

  const ropePosRef = useRef(0);
  const roundRef = useRef(1);
  const isGameOverRef = useRef(false);
  const team1ScoreRef = useRef(0);
  const team2ScoreRef = useRef(0);
  const correctRef = useRef(0);
  const totalRef = useRef(0);
  const reportedRef = useRef(false);
  const startedAtRef = useRef(Date.now());
  const timeoutsRef = useRef<Array<() => void>>([]);

  // Fix2 crossB P3-2: advance + bot-answer timeouts defer while
  // covered — a plain timeout let the bot answer/score (and possibly
  // end the match) invisibly behind a modal/page.
  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const cancel = scheduleWhenGameUncovered(fn, ms);
    timeoutsRef.current.push(cancel);
    return cancel;
  }, []);

  const clearAllTimeouts = useCallback(() => {
    timeoutsRef.current.forEach((cancel) => cancel());
    timeoutsRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearAllTimeouts();
  }, [clearAllTimeouts]);

  // N21 (third pass): the shared games rule — victory only at >= 60%
  // first-attempt accuracy, in both modes. The refs hold the final counts
  // by the time either game-over path runs (handleAnswer counts the answer
  // before calling them).
  const computeAccuracy = useCallback(
    () => computeTugOfWarAccuracy(correctRef.current, totalRef.current),
    []
  );

  const reportCompletion = useCallback(
    (victor: 1 | 2 | 'draw') => {
      if (reportedRef.current || !onGameComplete) return;
      reportedRef.current = true;
      const accuracy = computeAccuracy();
      onGameComplete({
        gameMode: 'tug_of_war',
        score: Math.max(team1ScoreRef.current, team2ScoreRef.current),
        maxScore: maxRounds * 25,
        accuracy,
        passed: decideTemplateGameEnd(accuracy).passed,
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        // Army24 #5: identical team names must not overwrite each other.
        teamScores: buildTeamScoresMap(
          [team1Name, gameMode === 'vs_bot' ? t.smartBot : team2Name],
          [team1ScoreRef.current, team2ScoreRef.current]
        ),
        difficulty
      });
    },
    [onGameComplete, maxRounds, gameMode, team1Name, team2Name, t.smartBot, difficulty, computeAccuracy]
  );

  // Generate Seeded Questions from items
  const questions: QuestionData[] = useMemo(() => {
    if (!items.length) return [];
    const safeLang = (language || 'ar').toLowerCase();
    const rng = createSeededRandom(sessionSeed);

    return items.flatMap<QuestionData>((item, idx) => {
      const canDoArticle =
        Boolean(item.article) &&
        gameConfig?.questionType !== 'de_to_ar' &&
        gameConfig?.questionType !== 'ar_to_de';
      const wantArticleOnly = gameConfig?.questionType === 'article';
      const isArticleQ = canDoArticle && (wantArticleOnly || rng() > 0.6);

      if (isArticleQ) {
        const cleanNoun = item.german.replace(/^(der|die|das)\s+/i, '');
        const articlePrompt =
          safeLang === 'en'
            ? `What is the correct definite article for "${cleanNoun}"?`
            : safeLang === 'de'
            ? `Welcher Artikel gehört zu "${cleanNoun}"?`
            : `ما هي أداة التعريف الصحيحة لـ "${cleanNoun}"؟`;

        return [{
          item: item.originalItem,
          prompt: articlePrompt,
          options: seededShuffle(['der', 'die', 'das'], createSeededRandom(sessionSeed + idx * 17)),
          correctAnswer: item.article || 'der',
          type: 'article'
        }];
      }

      const distItems = getDistractorChoices(item, items, 3, createSeededRandom(sessionSeed + idx * 31));
      // Meaning-only options: the German fallback would make the correct
      // option repeat the German prompt verbatim. No meaning -> no
      // meaning question for this item (article questions above still run).
      const targetTrans = getVocabPromptText(item, language);
      if (!targetTrans) return [];
      const wrongTrans = distItems
        .map((it) => getVocabPromptText(it, language))
        .filter((tr) => tr && tr.toLowerCase() !== targetTrans.toLowerCase());
      const options = seededShuffle(Array.from(new Set([targetTrans, ...wrongTrans])), rng);

      const qPrompt =
        safeLang === 'en'
          ? `What is the meaning of "${item.german}"?`
          : safeLang === 'de'
          ? `Was bedeutet das Wort "${item.german}"?`
          : `ما هو المعنى العربي لكلمة "${item.german}"؟`;

      return [{
        item: item.originalItem,
        prompt: qPrompt,
        options,
        correctAnswer: targetTrans,
        type: 'meaning'
      }];
    });
  }, [items, language, sessionSeed, gameConfig?.questionType]);

  const currentQ = questions[questionIndex % Math.max(1, questions.length)];

  // Trigger sound and speech when turn starts. Army24 #1: an article
  // question must not auto-speak "der Hund" (that is the answer) — speak
  // the bare noun, like the manual pronounce button below. Speak on both
  // human teams' turns, not only team 1 (the bot's turn stays silent).
  useEffect(() => {
    const isHumanTurn = currentTurn === 1 || gameMode !== 'vs_bot';
    if (enableAudio && currentQ?.item?.german && isHumanTurn && !isGameOver) {
      speakGermanText(
        currentQ.type === 'article'
          ? stripLeadingGermanArticle(currentQ.item.german)
          : currentQ.item.german
      );
    }
  }, [questionIndex, currentTurn, currentQ, enableAudio, isGameOver, gameMode]);

  const triggerGameOver = useCallback(
    (victor: 1 | 2) => {
      isGameOverRef.current = true;
      setIsGameOver(true);
      setWinner(victor);
      // N21: victory sound + celebration only on a real pass (>= 60%
      // accuracy) — a rope won with sloppy answers stays quiet.
      const passed = decideTemplateGameEnd(computeAccuracy()).passed;
      setGamePassed(passed);
      if (passed) {
        if (enableSoundFx) {
          playLernstudioSound('victory');
          playGermanVoiceFeedback('victory');
        }
        const victorName = victor === 1 ? team1Name : (gameMode === 'vs_bot' ? t.smartBot : team2Name);
        const winMsg = language === 'ar' ? `فاز ${victorName}! 🪢` : language === 'de' ? `${victorName} hat gewonnen! 🪢` : `${victorName} won! 🪢`;
        triggerCelebration(winMsg);
      }
      reportCompletion(victor);
    },
    [enableSoundFx, team1Name, team2Name, gameMode, t.smartBot, language, triggerCelebration, reportCompletion, computeAccuracy]
  );

  const finishGameByPosition = useCallback(() => {
    isGameOverRef.current = true;
    setIsGameOver(true);
    const pos = ropePosRef.current;
    const victor: 1 | 2 | 'draw' = pos < -5 ? 1 : pos > 5 ? 2 : 'draw';
    setWinner(victor);
    // N21: same gate as triggerGameOver — no victory fanfare/celebration
    // below 60% accuracy, even when a team leads on position.
    const passed = decideTemplateGameEnd(computeAccuracy()).passed;
    setGamePassed(passed);
    if (passed) {
      if (enableSoundFx) {
        playLernstudioSound('victory');
        playGermanVoiceFeedback('victory');
      }
      triggerCelebration(language === 'ar' ? 'نهاية شد الحبل! 🪢' : language === 'de' ? 'Ende des Tauziehens! 🪢' : 'Tug of war ended! 🪢');
    }
    reportCompletion(victor);
  }, [enableSoundFx, language, triggerCelebration, reportCompletion, computeAccuracy]);

  // Handle answering
  const handleAnswer = (answer: string, answeringTeam: 1 | 2) => {
    if (isAnswered || isGameOverRef.current || !currentQ) return;
    setIsAnswered(true);
    setSelectedOption(answer);
    // Review18 #15: bot answers move the rope, never the student's
    // accuracy counters.
    const countsTowardAccuracy = tugOfWarAnswerCountsTowardAccuracy(gameMode, answeringTeam);
    if (countsTowardAccuracy) totalRef.current += 1;

    const isCorrect = answer === currentQ.correctAnswer;
    const isTeam1 = answeringTeam === 1;

    if (isCorrect) {
      if (countsTowardAccuracy) correctRef.current += 1;
      if (enableSoundFx) {
        playLernstudioSound('correct');
        playGermanVoiceFeedback('correct');
      }
      triggerSparkles(isTeam1 ? 30 : 70, 45, isTeam1 ? '#f43f5e' : '#3b82f6');
      triggerScorePopup('+15 🪢', isTeam1 ? 30 : 70, 35, 'positive');

      const streak = isTeam1 ? team1Streak + 1 : team2Streak + 1;
      const pts = streak > 1 ? 25 : 15;
      if (isTeam1) {
        team1ScoreRef.current += pts;
        setTeam1Streak(streak);
        setTeam1Score(team1ScoreRef.current);
      } else {
        team2ScoreRef.current += pts;
        setTeam2Streak(streak);
        setTeam2Score(team2ScoreRef.current);
      }

      const pullAmount = streak > 1 ? 24 : 16;
      setPullAnimation(isTeam1 ? 'left' : 'right');

      const nextPos = isTeam1 ? ropePosRef.current - pullAmount : ropePosRef.current + pullAmount;
      if (nextPos <= -85) {
        ropePosRef.current = -100;
        setRopePosition(-100);
        triggerGameOver(1);
        return;
      } else if (nextPos >= 85) {
        ropePosRef.current = 100;
        setRopePosition(100);
        triggerGameOver(2);
        return;
      } else {
        ropePosRef.current = nextPos;
        setRopePosition(nextPos);
      }

      setFeedback({
        isCorrect: true,
        message: streak > 1
          ? (language === 'ar' ? 'سحبة نارية عملاقة! 🔥 +25 نقطة' : language === 'de' ? 'Riesiger Feuerzug! 🔥 +25 Punkte' : 'Giant fire pull! 🔥 +25 pts')
          : (language === 'ar' ? 'سحبة قوية وصحيحة! 💪 +15 نقطة' : language === 'de' ? 'Starker richtiger Zug! 💪 +15 Punkte' : 'Strong correct pull! 💪 +15 pts')
      });
    } else {
      if (enableSoundFx) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('wrong');
      }
      if (isTeam1) {
        setTeam1Streak(0);
      } else {
        setTeam2Streak(0);
      }

      const slipAmount = 6;
      const nextPos = isTeam1 ? Math.min(85, ropePosRef.current + slipAmount) : Math.max(-85, ropePosRef.current - slipAmount);
      ropePosRef.current = nextPos;
      setRopePosition(nextPos);

      setFeedback({
        isCorrect: false,
        message: language === 'ar'
          ? `إجابة غير صحيحة! الصحيح هو: "${currentQ.correctAnswer}"`
          : language === 'de'
          ? `Falsche Antwort! Richtig ist: "${currentQ.correctAnswer}"`
          : `Wrong answer! Correct is: "${currentQ.correctAnswer}"`
      });
    }

    scheduleTimeout(() => {
      if (isGameOverRef.current) return;
      setPullAnimation(null);
      setIsAnswered(false);
      setSelectedOption(null);
      setFeedback(null);

      if (roundRef.current >= maxRounds) {
        finishGameByPosition();
      } else {
        roundRef.current += 1;
        setRoundNumber(roundRef.current);
        setCurrentTurn((prevTurn) => (prevTurn === 1 ? 2 : 1));
        setQuestionIndex((q) => q + 1);
      }
    }, isCorrect ? 1600 : 2200);
  };

  // Bot Turn Logic (accuracy scaled by difficulty)
  const botAccuracy = difficulty === 'easy' ? 0.45 : difficulty === 'hard' ? 0.9 : 0.7;
  useEffect(() => {
    if (gameMode === 'vs_bot' && currentTurn === 2 && !isGameOver && !isAnswered && currentQ) {
      setIsBotThinking(true);
      const cancelBotDelay = scheduleWhenGameUncovered(() => {
        setIsBotThinking(false);
        const rng = createSeededRandom(sessionSeed + roundRef.current * 47);
        const willBeCorrect = rng() < botAccuracy;
        const botAnswer = willBeCorrect
          ? currentQ.correctAnswer
          : currentQ.options.find((opt) => opt !== currentQ.correctAnswer) || currentQ.correctAnswer;

        handleAnswer(botAnswer, 2);
      }, 1200);

      return () => cancelBotDelay();
    }
  }, [currentTurn, gameMode, isGameOver, isAnswered, currentQ, botAccuracy, sessionSeed]);

  const restartGame = () => {
    clearAllTimeouts();
    ropePosRef.current = 0;
    roundRef.current = 1;
    isGameOverRef.current = false;
    team1ScoreRef.current = 0;
    team2ScoreRef.current = 0;
    correctRef.current = 0;
    totalRef.current = 0;
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setRopePosition(0);
    setCurrentTurn(1);
    setTeam1Score(0);
    setTeam2Score(0);
    setTeam1Streak(0);
    setTeam2Streak(0);
    setRoundNumber(1);
    setIsGameOver(false);
    setWinner(null);
    setGamePassed(false);
    setQuestionIndex(0);
    setIsAnswered(false);
    setSelectedOption(null);
    setFeedback(null);
    setIsBotThinking(false);
  };

  if (!items.length) {
    return (
      <div className="p-6 bg-surface rounded-2xl border border-surface-border text-center space-y-4">
        <p className="text-text-muted">{t.notEnoughWords}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-primary text-white rounded-xl font-bold cursor-pointer min-h-[44px]"
        >
          {t.gamesPortalBack}
        </button>
      </div>
    );
  }

  return (
    <div
      className="min-h-[85vh] p-3 sm:p-5 rounded-3xl space-y-4 select-none transition-all bg-background text-text-main relative overflow-hidden"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <EffectsOverlay />
      {/* Top Header */}
      <div className="bg-surface p-3.5 sm:p-4 rounded-2xl border border-surface-border shadow-2xs flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl bg-surface-hover text-text-main hover:bg-primary hover:text-white transition-all cursor-pointer border border-surface-border inline-flex items-center gap-1.5 text-xs font-bold shrink-0 min-h-[44px]"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{t.gamesPortalBack}</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="text-2xl">🪢</span>
            <div>
              <h1 className="text-sm sm:text-base font-black text-text-main">
                {t.tugOfWarTitle}
              </h1>
              <p className="text-[11px] text-text-muted font-bold truncate">
                {displayTitle} • {language === 'ar' ? `الجولة ${roundNumber} من ${maxRounds}` : language === 'de' ? `Runde ${roundNumber} von ${maxRounds}` : `Round ${roundNumber} of ${maxRounds}`}
              </p>
            </div>
          </div>
        </div>

        {/* Mode Selector and Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <SettingsBar />
          <div className="flex items-center bg-surface-hover p-1 rounded-xl border border-surface-border text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setGameMode('teams');
                restartGame();
              }}
              className={`min-h-[44px] px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                gameMode === 'teams' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t.teamsLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setGameMode('vs_bot');
                restartGame();
              }}
              className={`min-h-[44px] px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                gameMode === 'vs_bot' ? 'bg-primary text-white shadow-xs' : 'text-text-muted hover:text-text-main'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>{t.vsBot}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={restartGame}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl border border-surface-border transition-all cursor-pointer"
            title={language === 'ar' ? 'إعادة اللعبة' : language === 'de' ? 'Spiel neu starten' : 'Restart game'}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <GameStageBanner
        mode="tug_of_war"
        title={t.tugOfWarTitle}
        subtitle={
          language === 'ar'
            ? `${displayTitle} • اسحب الحبل بقوة عبر الإجابات الصحيحة!`
            : language === 'de'
            ? `${displayTitle} • Ziehe das Seil mit richtigen Antworten!`
            : `${displayTitle} • Pull the rope strongly with correct answers!`
        }
        badgeText={language === 'ar' ? `الجولة ${roundNumber}/${maxRounds}` : language === 'de' ? `Runde ${roundNumber}/${maxRounds}` : `Round ${roundNumber}/${maxRounds}`}
      />

      {/* Scoreboard Bar */}
      <div className="grid grid-cols-2 gap-3">
        {/* Team 1 Card */}
        <div
          className={`p-3 rounded-2xl border transition-all flex items-center justify-between ${
            currentTurn === 1
              ? 'bg-rose-500/10 border-rose-500/50 shadow-md ring-2 ring-rose-500/30'
              : 'bg-surface border-surface-border/60 opacity-85'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500 text-white flex items-center justify-center font-black text-lg shadow-xs">
              🔴
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400">
                {team1Name}
              </div>
              <div className="text-[11px] font-bold text-text-muted flex items-center gap-1">
                <span>{team1Score} {t.pointsUnit}</span>
                {team1Streak > 1 && (
                  <span className="text-amber-500 flex items-center font-black">
                    <Flame className="w-3 h-3 fill-current" /> {team1Streak}x
                  </span>
                )}
              </div>
            </div>
          </div>
          {currentTurn === 1 && !isGameOver && (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-500 text-white animate-pulse">
              {t.activeTurnBadge}
            </span>
          )}
        </div>

        {/* Team 2 / Bot Card */}
        <div
          className={`p-3 rounded-2xl border transition-all flex items-center justify-between ${
            currentTurn === 2
              ? 'bg-blue-500/10 border-blue-500/50 shadow-md ring-2 ring-blue-500/30'
              : 'bg-surface border-surface-border/60 opacity-85'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500 text-white flex items-center justify-center font-black text-lg shadow-xs">
              {gameMode === 'vs_bot' ? '🤖' : '🔵'}
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black text-blue-600 dark:text-blue-400">
                {gameMode === 'vs_bot' ? t.smartBot : team2Name}
              </div>
              <div className="text-[11px] font-bold text-text-muted flex items-center gap-1">
                <span>{team2Score} {t.pointsUnit}</span>
                {team2Streak > 1 && (
                  <span className="text-amber-500 flex items-center font-black">
                    <Flame className="w-3 h-3 fill-current" /> {team2Streak}x
                  </span>
                )}
              </div>
            </div>
          </div>
          {currentTurn === 2 && !isGameOver && (
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-500 text-white animate-pulse">
              {gameMode === 'vs_bot' ? `${t.thinkingBot}...` : t.activeTurnBadge}
            </span>
          )}
        </div>
      </div>

      {/* Main Tug Arena */}
      <div className="bg-surface/90 backdrop-blur-sm p-4 sm:p-6 rounded-3xl border border-surface-border shadow-xs relative overflow-hidden space-y-6">
        {/* Tug of War Ground & Rope Area */}
        <div className="relative py-8 px-4 bg-gradient-to-b from-surface-hover/30 via-surface-hover/60 to-surface-hover/30 rounded-2xl border border-surface-border overflow-hidden">
          {/* Middle Goal Line */}
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 bg-dashed border-r-2 border-dashed border-amber-500/40 z-0 pointer-events-none" />

          {/* Winning Threshold Markers */}
          <div className="absolute top-2 left-6 text-[10px] font-black text-rose-500/60 uppercase">
            {language === 'ar' ? 'منطقة فوز الأحمر ◀' : language === 'de' ? '◀ Roter Sieg' : '◀ Red Victory Zone'}
          </div>
          <div className="absolute top-2 right-6 text-[10px] font-black text-blue-500/60 uppercase">
            {language === 'ar' ? '▶ منطقة فوز الأزرق' : language === 'de' ? 'Blauer Sieg ▶' : 'Blue Victory Zone ▶'}
          </div>

          {/* Interactive Rope with Mascots */}
          <div className="relative flex items-center justify-between z-10">
            {/* Team 1 Pulling Avatars */}
            <div
              className={`flex items-center gap-1 transition-transform duration-300 ${
                pullAnimation === 'left' ? 'scale-110 -translate-x-2' : ''
              }`}
            >
              <div className="text-3xl sm:text-4xl filter drop-shadow">
                🦁
              </div>
              <div className="text-2xl sm:text-3xl filter drop-shadow">
                🧑‍🎓
              </div>
              <div className="text-2xl sm:text-3xl filter drop-shadow">
                💪
              </div>
            </div>

            {/* Rope Track */}
            <div className="flex-1 mx-4 sm:mx-8 relative h-7 flex items-center">
              {/* Rope Base */}
              <div className="w-full h-3.5 bg-gradient-to-r from-amber-700 via-amber-600 to-amber-700 rounded-full border border-amber-800 shadow-inner relative overflow-hidden">
                {/* Rope Braided Texture Pattern */}
                <div className="w-full h-full opacity-40 bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:6px_6px]" />
              </div>

              {/* Central Red Ribbon / Flag attached to rope */}
              <div
                className="absolute top-1/2 -translate-y-1/2 transition-all duration-500 ease-out flex flex-col items-center pointer-events-none"
                style={{
                  left: `calc(50% + ${ropePosition * 0.42}%)`,
                  transform: 'translate(-50%, -50%)'
                }}
              >
                {/* Red Flag */}
                <div className="w-6 h-6 rounded-md bg-rose-600 border-2 border-white shadow-lg flex items-center justify-center text-white text-[11px] font-black">
                  🚩
                </div>
                {/* Ribbon Ribs */}
                <div className="w-1.5 h-7 bg-rose-600 shadow-xs rounded-full" />
              </div>
            </div>

            {/* Team 2 / Bot Pulling Avatars */}
            <div
              className={`flex items-center gap-1 transition-transform duration-300 ${
                pullAnimation === 'right' ? 'scale-110 translate-x-2' : ''
              }`}
            >
              <div className="text-2xl sm:text-3xl filter drop-shadow">
                💪
              </div>
              <div className="text-2xl sm:text-3xl filter drop-shadow">
                {gameMode === 'vs_bot' ? '⚡' : '🧑‍🎓'}
              </div>
              <div className="text-3xl sm:text-4xl filter drop-shadow">
                {gameMode === 'vs_bot' ? '🤖' : '🐯'}
              </div>
            </div>
          </div>

          {/* Rope Balance Indicator Bar */}
          <div className="mt-6 max-w-md mx-auto">
            <div className="flex items-center justify-between text-[11px] font-bold text-text-muted mb-1">
              <span className="text-rose-500 font-black">{language === 'ar' ? `الأحمر: ${Math.max(0, Math.round(-ropePosition))}%` : language === 'de' ? `Rot: ${Math.max(0, Math.round(-ropePosition))}%` : `Red: ${Math.max(0, Math.round(-ropePosition))}%`}</span>
              <span>{language === 'ar' ? 'توازن الحبل' : language === 'de' ? 'Seilbalance' : 'Rope Balance'}</span>
              <span className="text-blue-500 font-black">{language === 'ar' ? `الأزرق: ${Math.max(0, Math.round(ropePosition))}%` : language === 'de' ? `Blau: ${Math.max(0, Math.round(ropePosition))}%` : `Blue: ${Math.max(0, Math.round(ropePosition))}%`}</span>
            </div>
            <div className="h-2 w-full bg-surface-hover rounded-full overflow-hidden flex">
              <div
                className="bg-rose-500 transition-all duration-300"
                style={{ width: `${Math.max(5, 50 - ropePosition / 2)}%` }}
              />
              <div
                className="bg-blue-500 transition-all duration-300"
                style={{ width: `${Math.max(5, 50 + ropePosition / 2)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Question & Turn Interactive Panel */}
        {!isGameOver ? (
          <div className="space-y-4 max-w-2xl mx-auto">
            {/* Active Turn Banner */}
            <div className="flex items-center justify-between bg-surface-hover/80 px-4 py-2.5 rounded-2xl border border-surface-border">
              <div className="flex items-center gap-2">
                <span className="text-xl">
                  {currentTurn === 1 ? '🔴' : gameMode === 'vs_bot' ? '🤖' : '🔵'}
                </span>
                <span className="text-xs sm:text-sm font-black text-text-main">
                  {t.currentTurnLabel}:{' '}
                  <span className={currentTurn === 1 ? 'text-rose-500' : 'text-blue-500'}>
                    {currentTurn === 1 ? team1Name : gameMode === 'vs_bot' ? t.smartBot : team2Name}
                  </span>
                </span>
              </div>

              {/* Listen to word audio */}
              {currentQ?.item?.german && (
                <button
                  type="button"
                  onClick={() => {
                    const cleanNoun = currentQ.item.german.replace(/^(der|die|das)\s+/i, '').trim();
                    const textToSpeak = currentQ.type === 'article' && !isAnswered ? cleanNoun : currentQ.item.german;
                    speakGermanText(textToSpeak);
                  }}
                  className="px-3 py-1 bg-surface hover:bg-surface-border text-primary rounded-xl border border-surface-border text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{t.pronounceWord}</span>
                </button>
              )}
            </div>

            {/* Word Card / Prompt */}
            <div className="bg-surface p-4 sm:p-5 rounded-2xl border border-surface-border text-center space-y-2 shadow-2xs">
              <div className="text-5xl select-none pt-1">
                {currentQ?.item?.emoji || '🇩🇪'}
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-text-main font-mono" dir="ltr">
                {currentQ?.type === 'article' ? (
                  isAnswered ? (
                    <span>
                      <span className="text-primary font-bold underline decoration-2 underline-offset-4">{currentQ?.correctAnswer}</span>{' '}
                      {currentQ?.item?.german?.replace(/^(der|die|das)\s+/i, '').trim()}
                    </span>
                  ) : (
                    <span>
                      <span className="text-primary font-bold opacity-60 border-b-2 border-primary border-dashed px-1 inline-block min-w-[32px]">___</span>{' '}
                      {currentQ?.item?.german?.replace(/^(der|die|das)\s+/i, '').trim()}
                    </span>
                  )
                ) : (
                  currentQ?.item?.german
                )}
              </h2>
              <p className="text-xs sm:text-sm font-bold text-text-muted">
                {currentQ?.prompt}
              </p>
            </div>

            {/* Bot Thinking Animation if vs Bot */}
            {isBotThinking && (
              <div className="p-4 bg-blue-500/10 border border-blue-500/20 rounded-2xl text-center space-y-2 animate-pulse">
                <Bot className="w-6 h-6 text-blue-500 mx-auto animate-spin" />
                <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
                  {language === 'ar' ? 'الروبوت يقرأ الكلمة ويستعد للسحب...' : language === 'de' ? 'Der Bot liest das Wort und zieht...' : 'The bot is reading the word and pulling...'}
                </p>
              </div>
            )}

            {/* Options Grid */}
            {!isBotThinking && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentQ?.options.map((opt) => {
                  let btnStyle = 'bg-surface hover:bg-surface-hover border-surface-border/80 text-text-main';

                  if (isAnswered) {
                    if (opt === currentQ.correctAnswer) {
                      btnStyle = 'bg-emerald-500 text-white border-emerald-600 shadow-md scale-[1.01]';
                    } else if (opt === selectedOption) {
                      btnStyle = 'bg-rose-500 text-white border-rose-600';
                    } else {
                      btnStyle = 'bg-surface/40 border-surface-border/30 opacity-40';
                    }
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleAnswer(opt, currentTurn)}
                      className={`p-3.5 rounded-2xl border font-black text-xs sm:text-sm transition-all cursor-pointer text-center shadow-2xs hover:border-primary/50 disabled:cursor-default flex items-center justify-center gap-2 ${btnStyle}`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Answer Feedback Toast */}
            {feedback && (
              <div
                className={`p-3 rounded-2xl text-center text-xs font-black transition-all ${
                  feedback.isCorrect
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                }`}
              >
                {feedback.message}
              </div>
            )}
          </div>
        ) : (
          /* Game Over Victory Screen */
          <div className="max-w-md mx-auto text-center p-6 bg-surface rounded-3xl border border-surface-border space-y-5 shadow-lg">
            {gamePassed && (
              <div className="flex justify-center">
                <SharedVictoryTrophyArt className="w-28 h-28 rounded-3xl shadow-xl border-2 border-amber-400/50" />
              </div>
            )}

            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-black text-text-main">
                {winner === 1
                  ? (language === 'ar' ? `فاز ${team1Name}!${gamePassed ? ' 🎉' : ''}` : language === 'de' ? `${team1Name} hat gewonnen!${gamePassed ? ' 🎉' : ''}` : `${team1Name} won!${gamePassed ? ' 🎉' : ''}`)
                  : winner === 2
                  ? (language === 'ar' ? `فاز ${gameMode === 'vs_bot' ? t.smartBot : team2Name}!${gamePassed ? ' 🎉' : ''}` : language === 'de' ? `${gameMode === 'vs_bot' ? t.smartBot : team2Name} hat gewonnen!${gamePassed ? ' 🎉' : ''}` : `${gameMode === 'vs_bot' ? t.smartBot : team2Name} won!${gamePassed ? ' 🎉' : ''}`)
                  : t.tieGame}
              </h2>
              <p className="text-xs font-bold text-text-muted">
                {!gamePassed
                  ? (language === 'ar'
                    ? 'الدقة أقل من 60% — حاولوا مرة أخرى!'
                    : language === 'de'
                    ? 'Genauigkeit unter 60% – versucht es noch einmal!'
                    : 'Accuracy below 60% – try again!')
                  : language === 'ar'
                  ? `تم سحب الحبل بنجاح بعد ${roundNumber} جولة من التحديات والمفردات الألمانية!`
                  : language === 'de'
                  ? `Das Seil wurde nach ${roundNumber} Runden erfolgreich gezogen!`
                  : `Tug of war successfully concluded after ${roundNumber} rounds!`}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 bg-surface-hover rounded-2xl border border-surface-border text-center">
              <div>
                <div className="text-[11px] font-bold text-text-muted">{team1Name}</div>
                <div className="text-lg font-black text-rose-500">{team1Score} {t.pointsUnit}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold text-text-muted">
                  {gameMode === 'vs_bot' ? t.vsBot : team2Name}
                </div>
                <div className="text-lg font-black text-blue-500">{team2Score} {t.pointsUnit}</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={restartGame}
                className="flex-1 py-3 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.playAgain}</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="py-3 px-4 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer min-h-[44px]"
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
