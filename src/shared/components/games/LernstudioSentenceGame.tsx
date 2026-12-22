import React, { useState, useMemo, useRef, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, TeamScore, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import { buildSentenceGameQuestions, SentenceGameQuestion } from '../../../utils/lernstudioQuestionAdapter';
import { createSeededRandom } from '../../../utils/lernstudioVocabularyAdapter';
import { evaluateNormalizedGrammarAnswer } from '../../grammarEngine';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { speakGermanText } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedTeamName } from '../../../utils/lernstudioTranslations';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/GameEffectsOverlay';
import { buildTeamScoresMap, decideTemplateGameEnd } from './useTemplateGameQuestions';
import {
  ArrowLeft,
  Volume2,
  RotateCcw,
  Undo2,
  CheckCircle2,
  XCircle,
  Trophy,
  Sparkles,
  Lightbulb,
  Flame,
  Users,
  User,
  Snail
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  initialMode?: 'solo' | 'team';
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

const TEAM_STYLE_CLASSES = [
  'from-rose-500 to-red-600',
  'from-blue-500 to-cyan-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-yellow-600'
];

/**
 * P12 (fifth-pass): accuracy refs for a SentenceGame run. The solo↔team
 * mode switcher restarts the match, so these must restart with it —
 * otherwise the 60% gate is computed on answers from the abandoned mode's
 * run (same root cause as RaceGame's P2-1 reset, which resets refs,
 * question index, clock and seed on its toggle). Pure so the reset is
 * testable without a React/DOM harness; the switcher below calls it and
 * additionally resets the score/team/streak state.
 */
export function resetSentenceGameAccuracyRefs(refs: {
  correctRef: { current: number };
  totalRef: { current: number };
  startedAtRef: { current: number };
}): void {
  refs.correctRef.current = 0;
  refs.totalRef.current = 0;
  refs.startedAtRef.current = Date.now();
}

export const LernstudioSentenceGame: React.FC<Props> = ({
  set,
  activeTheme,
  language = 'ar',
  initialMode = 'solo',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const { triggerSparkles, triggerFloatingText, triggerConfetti } = useGameEffects();
  const enableAudio = isGameAudioEnabled(gameConfig?.enableAudio);
  const enableSoundFx = isGameAudioEnabled(gameConfig?.enableSoundFx);

  const defaultTeams: TeamScore[] = useMemo(() => {
    const fallbackNames = [
      getLocalizedTeamName('teamRed', language, 'الفريق الأحمر 🦁'),
      getLocalizedTeamName('teamBlue', language, 'الفريق الأزرق 🦅'),
      getLocalizedTeamName('teamGreen', language, 'الفريق الأخضر 🐉'),
      getLocalizedTeamName('teamYellow', language, 'الفريق الذهبي 👑')
    ];
    // Review16 #23: individual roster = one team per student, uncapped.
    const count =
      gameConfig?.rosterMode === 'individual' && (gameConfig.teamNames?.length || 0) > 0
        ? gameConfig.teamNames!.length
        : TEAM_STYLE_CLASSES.length;
    return Array.from({ length: count }, (_, idx) => ({
      id: `team_${idx + 1}`,
      name: gameConfig?.teamNames?.[idx] || fallbackNames[idx % fallbackNames.length],
      color: TEAM_STYLE_CLASSES[idx % TEAM_STYLE_CLASSES.length],
      score: 0
    }));
  }, [language, gameConfig?.teamNames, gameConfig?.rosterMode]);

  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());
  const questions = useMemo(() => {
    const all = buildSentenceGameQuestions(set, language, createSeededRandom(sessionSeed));
    if (gameConfig?.questionCount && gameConfig.questionCount > 0) {
      return all.slice(0, gameConfig.questionCount);
    }
    return all;
  }, [set, language, sessionSeed, gameConfig?.questionCount]);

  const resolvedInitialMode: 'solo' | 'team' =
    gameConfig?.gameMode === 'single'
      ? 'solo'
      : gameConfig?.gameMode
      ? 'team'
      : initialMode;

  const teamCountFromConfig =
    gameConfig?.rosterMode === 'individual' && (gameConfig.teamNames?.length || 0) > 0
      ? gameConfig.teamNames!.length
      : gameConfig?.gameMode === 'pvp_4teams'
      ? 4
      : gameConfig?.gameMode === 'pvp_3teams'
      ? 3
      : gameConfig?.teamNames?.length
      ? Math.min(4, Math.max(2, gameConfig.teamNames.length))
      : 2;

  const [gameMode, setGameMode] = useState<'solo' | 'team'>(resolvedInitialMode);
  const [teams, setTeams] = useState<TeamScore[]>(() => defaultTeams.slice(0, teamCountFromConfig));
  const [currentTeamIndex, setCurrentTeamIndex] = useState(0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedWordIndices, setSelectedWordIndices] = useState<number[]>([]);
  const [checkedState, setCheckedState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [streak, setStreak] = useState(0);
  const [soloScore, setSoloScore] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  // OLD-12 (2026-12-01): finishing all sentences is not a victory below
  // 60% first-attempt accuracy — the trophy and `passed` are gated.
  const [gamePassed, setGamePassed] = useState(false);

  const correctRef = useRef(0);
  const totalRef = useRef(0);
  // Team33 #5: synchronous locks — checkedState alone let a fast
  // double-tap double-count (+15 twice); reportedRef stops a double
  // Next at the end from storing two results.
  const checkLockRef = useRef(false);
  const reportedRef = useRef(false);
  const startedAtRef = useRef(Date.now());
  const currentQ: SentenceGameQuestion | undefined = questions[currentIndex];

  const handleSpeak = useCallback(
    (text: string) => {
      if (enableAudio) speakGermanText(text, 0.9);
    },
    [enableAudio]
  );

  const handleSelectWord = (bankIndex: number) => {
    if (checkedState !== 'idle') return;
    if (selectedWordIndices.includes(bankIndex)) return;
    setSelectedWordIndices((prev) => [...prev, bankIndex]);
    if (enableSoundFx) playLernstudioSound('card_flip');
  };

  const handleRemoveWord = (slotIndex: number) => {
    if (checkedState !== 'idle') return;
    setSelectedWordIndices((prev) => prev.filter((_, idx) => idx !== slotIndex));
    if (enableSoundFx) playLernstudioSound('card_flip');
  };

  const handleUndo = () => {
    if (checkedState !== 'idle') return;
    setSelectedWordIndices((prev) => prev.slice(0, -1));
    if (enableSoundFx) playLernstudioSound('card_flip');
  };

  const handleReset = () => {
    if (checkedState !== 'idle') return;
    setSelectedWordIndices([]);
    setShowHint(false);
  };

  const handleCheck = () => {
    if (!currentQ || checkedState !== 'idle' || checkLockRef.current) return;
    checkLockRef.current = true;
    totalRef.current += 1;

    const constructedSentence = selectedWordIndices
      .map((idx) => currentQ.scrambledWords[idx])
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const expectedSentence = currentQ.germanFull.replace(/\s+/g, ' ').trim();

    if (evaluateNormalizedGrammarAnswer(constructedSentence, { correctAnswer: expectedSentence })) {
      correctRef.current += 1;
      setCheckedState('correct');
      if (enableSoundFx) playLernstudioSound('correct');
      triggerSparkles(50, 45, '#10b981');
      triggerFloatingText('+15 ★ Fantastisch!', 50, 38, '#fbbf24');
      handleSpeak(currentQ.germanFull);

      if (gameMode === 'solo') {
        setSoloScore((s) => s + 15);
        setStreak((st) => st + 1);
      } else {
        setTeams((prev) =>
          prev.map((team, i) =>
            i === currentTeamIndex ? { ...team, score: team.score + 15 } : team
          )
        );
      }
    } else {
      setCheckedState('wrong');
      if (enableSoundFx) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('noch_einmal');
      }
      triggerFloatingText('Versuch es noch einmal!', 50, 42, '#f43f5e');
      if (gameMode === 'solo') {
        setStreak(0);
      }
    }
  };

  const handleNext = () => {
    if (isGameOver) return;
    if (currentIndex + 1 < questions.length) {
      checkLockRef.current = false;
      setCurrentIndex((prev) => prev + 1);
      setSelectedWordIndices([]);
      setCheckedState('idle');
      setShowHint(false);
      if (gameMode === 'team') {
        setCurrentTeamIndex((prev) => (prev + 1) % teams.length);
      }
    } else {
      setIsGameOver(true);
      // P1-1 (re-review 2026-12-01): 0 answered questions is 0%, never 100%.
      // Unreachable today (Next only renders after Check, which increments
      // totalRef) — but the default must never be a free pass if a future
      // path reaches the end with no answers. SortingGame already uses : 0.
      const accuracy = totalRef.current > 0 ? Math.min(100, Math.floor((correctRef.current / totalRef.current) * 100)) : 0; // F2: floor, no rounding into >=60%
      const end = decideTemplateGameEnd(accuracy);
      setGamePassed(end.passed);
      if (end.showVictory) {
        if (enableSoundFx) {
          playLernstudioSound('fanfare_victory');
          playGermanVoiceFeedback('gewonnen');
        }
        triggerConfetti();
      } else if (enableSoundFx) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('noch_einmal');
      }
      if (onGameComplete && !reportedRef.current) {
        reportedRef.current = true;
        const finalScore =
          gameMode === 'solo'
            ? soloScore
            : teams.reduce((max, tm) => Math.max(max, tm.score), 0);
        // Army24 #5: duplicate names must not overwrite each other.
        const teamScores = gameMode === 'team'
          ? buildTeamScoresMap(teams.map((tm) => tm.name), teams.map((tm) => tm.score))
          : {};
        onGameComplete({
          gameMode: gameMode === 'solo' ? 'solo_sentence' : 'sentence_builder',
          score: finalScore,
          maxScore: Math.max(1, questions.length) * 15,
          accuracy,
          passed: end.passed,
          durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
          teamScores: gameMode === 'team' ? teamScores : undefined,
          difficulty: gameConfig?.difficulty || set.difficulty
        });
      }
    }
  };

  const handleRestart = () => {
    correctRef.current = 0;
    totalRef.current = 0;
    checkLockRef.current = false;
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setCurrentIndex(0);
    setSelectedWordIndices([]);
    setCheckedState('idle');
    setStreak(0);
    setSoloScore(0);
    setShowHint(false);
    setIsGameOver(false);
    setGamePassed(false);
    setTeams(defaultTeams.slice(0, teamCountFromConfig));
    setCurrentTeamIndex(0);
  };

  // P12 (fifth-pass): switching solo↔team restarts the match — mirror the
  // RaceGame P2-1 / GameRunner A11 reset so accuracy refs, scores, teams,
  // streak and clock never carry over from the abandoned mode's run.
  // (No sessionSeed reset: unlike a full restart, the fresh match replays
  // the same question order — GameRunner's A11 switch does the same.)
  const handleModeSwitch = (mode: 'solo' | 'team') => {
    resetSentenceGameAccuracyRefs({ correctRef, totalRef, startedAtRef });
    checkLockRef.current = false;
    reportedRef.current = false;
    setGameMode(mode);
    setCurrentIndex(0);
    setSelectedWordIndices([]);
    setCheckedState('idle');
    setShowHint(false);
    setCurrentTeamIndex(0);
    setStreak(0);
    setSoloScore(0);
    setTeams(defaultTeams.slice(0, teamCountFromConfig));
    setIsGameOver(false);
    setGamePassed(false);
  };

  if (questions.length === 0) {
    return (
      <div className={`min-h-[85vh] p-6 text-center flex flex-col items-center justify-center space-y-4 rounded-3xl ${activeTheme.bgGradient}`} dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="text-4xl">✍️</div>
        <h2 className="text-lg font-black text-white">{t.sentenceGameHeader}</h2>
        <p className="text-sm text-slate-300 max-w-md">
          {language === 'ar' ? 'لا توجد أسئلة أو جمل كافية لإنشاء لعبة بناء الجمل في هذه المجموعة.' : language === 'de' ? 'Keine Satzbau-Übungen für dieses Set verfügbar.' : 'No sentence questions available for this set.'}
        </p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-slate-800 text-white font-bold text-xs cursor-pointer hover:bg-slate-700 border border-slate-700 inline-flex items-center gap-1.5 min-h-[44px]"
        >
          <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          <span>{t.gamesPortalBack}</span>
        </button>
      </div>
    );
  }

  if (isGameOver) {
    return (
      <div className={`p-6 rounded-3xl min-h-[85vh] flex flex-col items-center justify-center text-center space-y-6 ${activeTheme.bgGradient}`} dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="bg-slate-900/90 border border-slate-800 p-8 rounded-3xl max-w-lg w-full space-y-6 shadow-2xl animate-scale-up">
          {gamePassed && (
            <div className="w-24 h-24 rounded-2xl overflow-hidden border border-amber-500/40 mx-auto shadow-lg">
              <SharedVictoryTrophyArt className="w-full h-full object-cover" />
            </div>
          )}

          <div>
            <h2 className="text-xl font-black text-white mb-2">
              {gamePassed
                ? t.sentenceVictoryTitle
                : language === 'ar'
                  ? 'انتهت اللعبة — حاول مرة أخرى'
                  : language === 'de'
                    ? 'Spiel beendet – versuch es noch einmal'
                    : 'Game over – try again'}
            </h2>
          </div>

          {gameMode === 'solo' ? (
            <div className="bg-slate-800/80 p-5 rounded-2xl border border-slate-700/60 inline-flex items-center gap-6">
              <div>
                <span className="text-xs text-slate-400 block font-bold">{t.pointsLabel}</span>
                <span className="text-3xl font-black text-amber-400">{soloScore}</span>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div>
                <span className="text-xs text-slate-400 block font-bold">{t.questionProgress}</span>
                <span className="text-3xl font-black text-emerald-400">{questions.length}</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {teams.map((team) => (
                <div key={team.id} className="p-3.5 rounded-2xl bg-slate-800/80 border border-slate-700/80 text-center">
                  <span className="text-xs font-bold text-slate-300 block truncate">{team.name}</span>
                  <span className="text-2xl font-black text-amber-400 mt-1 block">{team.score}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-center gap-3 pt-4">
            <button
              onClick={handleRestart}
              className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm cursor-pointer shadow-lg inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.restartGameBtn}</span>
            </button>
            <button
              onClick={onBack}
              className="px-6 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm cursor-pointer border border-slate-700 inline-flex items-center gap-2 min-h-[44px]"
            >
              <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
              <span>{t.gamesPortalBack}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 rounded-3xl min-h-[85vh] flex flex-col justify-between bg-background text-text-main space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      <GameStageBanner
        gameId={gameMode === 'solo' ? 'solo_sentence' : 'sentence_builder'}
        title={gameMode === 'solo' ? t.soloSentenceTitle : t.teamSentenceTitle}
        subtitle={`${set.title} • ${t.questionProgress} ${currentIndex + 1} / ${questions.length}`}
        emoji="✍️"
      />

      {/* Top Header Bar */}
      <div className="bg-slate-900/90 backdrop-blur-md p-4 rounded-3xl border border-slate-800 shadow-md flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer border border-slate-700"
            title={t.gamesPortalBack}
            aria-label={t.gamesPortalBack}
          >
            <ArrowLeft className={`w-5 h-5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">✍️</span>
              <h1 className="text-base sm:text-lg font-black text-white">
                {t.sentenceGameHeader}
              </h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-bold">
                {t.questionProgress} {currentIndex + 1} / {questions.length}
              </span>
            </div>
          </div>
        </div>

        {/* Mode & Score controls */}
        <div className="flex items-center gap-2.5">
          {/* Mode Switcher */}
          <div className="bg-slate-800 p-1 rounded-2xl border border-slate-700 flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleModeSwitch('solo')}
              className={`min-h-[44px] px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 ${
                gameMode === 'solo' ? 'bg-primary text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{t.soloLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('team')}
              className={`min-h-[44px] px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 ${
                gameMode === 'team' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t.teamLabel}</span>
            </button>
          </div>

          {/* Score / Streak */}
          {gameMode === 'solo' ? (
            <div className="flex items-center gap-2">
              <div className="bg-slate-800/90 px-3.5 py-1.5 rounded-2xl border border-slate-700 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-black text-amber-400">{soloScore}</span>
              </div>
              {streak > 1 && (
                <div className="bg-rose-500/20 px-2.5 py-1.5 rounded-2xl border border-rose-500/40 flex items-center gap-1 text-rose-400 animate-pulse">
                  <Flame className="w-3.5 h-3.5" />
                  <span className="text-xs font-black">{streak}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {teams.map((team, idx) => (
                <div
                  key={team.id}
                  className={`px-3 py-1 rounded-2xl border text-xs font-bold transition-all ${
                    idx === currentTeamIndex
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300 ring-2 ring-amber-500/30'
                      : 'bg-slate-800/80 border-slate-700 text-slate-400'
                  }`}
                >
                  <span>{team.name.split(' ')[0]}: </span>
                  <span className="font-black text-white">{team.score}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Game Stage */}
      {currentQ && (
        <div className="max-w-3xl w-full mx-auto my-auto py-6 space-y-6">
          {/* Target Translation Box */}
          <div className="bg-slate-900/90 border border-slate-800 p-5 rounded-3xl text-center space-y-2 shadow-xl relative overflow-hidden">
            <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-400">
              <Sparkles className="w-4 h-4" />
              <span>{t.targetTranslationLabel}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white" dir={isRtl ? 'rtl' : 'ltr'}>
              {currentQ.arabicFull}
            </h2>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                onClick={() => speakGermanText(currentQ.germanFull, 0.85)}
                className="min-h-[44px] p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1.5 text-xs font-bold"
              >
                <Volume2 className="w-4 h-4 text-sky-400" />
                <span>{t.listenAudio} (1.0x)</span>
              </button>
              <button
                onClick={() => speakGermanText(currentQ.germanFull, 0.6)}
                className="min-h-[44px] p-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 transition-colors cursor-pointer inline-flex items-center gap-1.5 text-xs font-bold"
              >
                <Snail className="w-4 h-4 text-amber-400" />
                <span>بطيء (0.6x)</span>
              </button>
            </div>
          </div>

          {/* Construction Target Area */}
          <div className="bg-slate-950/80 border-2 border-dashed border-slate-800 p-4 sm:p-6 rounded-3xl min-h-[100px] flex flex-wrap items-center justify-center gap-2.5 transition-all">
            {selectedWordIndices.length === 0 ? (
              <span className="text-xs text-slate-500 font-bold">
                {t.dragOrTapWords}
              </span>
            ) : (
              selectedWordIndices.map((bankIdx, slotIdx) => (
                <button
                  key={`${bankIdx}_${slotIdx}`}
                  type="button"
                  disabled={checkedState !== 'idle'}
                  onClick={() => handleRemoveWord(slotIdx)}
                  className="px-4 py-2.5 rounded-2xl bg-primary text-white font-black text-sm sm:text-base shadow-lg hover:bg-rose-500 transition-all cursor-pointer transform hover:scale-105 active:scale-95 border border-primary/50"
                >
                  {currentQ.scrambledWords[bankIdx]}
                </button>
              ))
            )}
          </div>

          {/* Action Bar */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={checkedState !== 'idle' || selectedWordIndices.length === 0}
                onClick={handleUndo}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 font-bold text-xs cursor-pointer border border-slate-700 inline-flex items-center gap-1.5"
              >
                <Undo2 className="w-4 h-4" />
                <span className="hidden sm:inline">{t.undoBtnLabel}</span>
              </button>
              <button
                type="button"
                disabled={checkedState !== 'idle' || selectedWordIndices.length === 0}
                onClick={handleReset}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 font-bold text-xs cursor-pointer border border-slate-700 inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">{t.resetBtnLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowHint(!showHint)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-bold text-xs cursor-pointer border border-amber-500/30 inline-flex items-center gap-1.5"
              >
                <Lightbulb className="w-4 h-4" />
                <span>{t.hintBtnLabel}</span>
              </button>
            </div>

            {checkedState === 'idle' ? (
              <button
                type="button"
                disabled={selectedWordIndices.length === 0}
                onClick={handleCheck}
                className="py-3 px-6 rounded-2xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white font-black text-sm cursor-pointer shadow-lg inline-flex items-center gap-2"
              >
                <CheckCircle2 className="w-4.5 h-4.5" />
                <span>{t.checkAnswerBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="py-3 px-6 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm cursor-pointer shadow-lg inline-flex items-center gap-2"
              >
                <span>{t.nextQuestionBtn}</span>
              </button>
            )}
          </div>

          {/* Hint Overlay */}
          {showHint && (
            <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-2xl text-amber-700 dark:text-amber-300 text-xs font-bold text-center animate-fade-in">
              💡 {t.targetWordMsg} <span className="font-mono underline">{currentQ.germanFull.split(' ')[0]} ...</span>
            </div>
          )}

          {/* Feedback Banner */}
          {checkedState === 'correct' && (
            <div className="bg-emerald-500/20 border border-emerald-500/40 p-4 rounded-2xl flex items-center gap-3 text-emerald-700 dark:text-emerald-400 animate-fade-in">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-black text-sm">{t.perfectSentenceMsg}</p>
                <p className="text-xs text-emerald-700 dark:text-emerald-300/80 mt-0.5">{currentQ.germanFull}</p>
              </div>
            </div>
          )}

          {checkedState === 'wrong' && (
            <div className="bg-rose-500/20 border border-rose-500/40 p-4 rounded-2xl flex items-center gap-3 text-rose-700 dark:text-rose-400 animate-fade-in">
              <XCircle className="w-6 h-6 shrink-0" />
              <div>
                <p className="font-black text-sm">{t.wrongAnswerMsg}</p>
                <p className="text-xs font-bold text-rose-900 dark:text-white mt-0.5" dir="ltr">{currentQ.germanFull}</p>
              </div>
            </div>
          )}

          {/* Word Bank */}
          <div className="bg-slate-900/80 border border-slate-800 p-4 sm:p-5 rounded-3xl space-y-3">
            <div className="text-xs font-bold text-slate-400 text-center">
              {t.dragOrTapWords}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {currentQ.scrambledWords.map((word, bankIdx) => {
                const isUsed = selectedWordIndices.includes(bankIdx);
                return (
                  <button
                    key={bankIdx}
                    type="button"
                    disabled={isUsed || checkedState !== 'idle'}
                    onClick={() => handleSelectWord(bankIdx)}
                    className={`min-h-[44px] px-4 py-2.5 rounded-2xl font-bold text-sm transition-all cursor-pointer border ${
                      isUsed
                        ? 'bg-slate-800/40 text-slate-600 border-slate-800/40 opacity-40 cursor-not-allowed scale-95'
                        : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700 hover:border-primary shadow-sm hover:scale-105 active:scale-95'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
