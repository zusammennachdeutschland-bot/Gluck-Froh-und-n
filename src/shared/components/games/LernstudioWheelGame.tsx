import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { LernstudioSet, LernstudioTheme, TeamScore, LernstudioGameCompletionPayload } from '../../../types/lernstudio';
import {
  buildDynamicQuestionPool,
  evaluateGameQuestionAnswer,
  GameQuestion
} from '../../../utils/lernstudioQuestionAdapter';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import {
  RotateCcw,
  ArrowRight,
  Trophy,
  Users,
  CheckCircle2,
  XCircle,
  Sparkles,
  Volume2,
  VolumeX,
  Play,
  Crown
} from 'lucide-react';

import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import {
  getLernstudioTranslations,
  getLocalizedSetTitle,
  getWheelSegments,
  getWheelMaxPointsPerTurn,
  getLocalizedTeamName,
  WheelSegment
} from '../../../utils/lernstudioTranslations';
import { buildTeamScoresMap, computeWholeDeckAccuracy, createGameCoveredCache, decideTemplateGameEnd, gameCoveredIgnoringOwnOverlays, handleGameKeyActivate, resolveNonSpoilerSpeakText, scheduleWhenGameUncovered } from './useTemplateGameQuestions';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

const TEAM_COLORS = ['#3B82F6', '#EF4444', '#10B981', '#F59E0B'];

export const LernstudioWheelGame: React.FC<Props> = ({
  set,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displaySetTitle = getLocalizedSetTitle(set, language);
  const segments = useMemo(() => getWheelSegments(language), [language]);
  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);
  const maxTurns = Math.max(6, gameConfig?.questionCount || 12);

  const buildInitialTeams = useCallback(
    (countOverride?: number): TeamScore[] => {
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
        score: 0
      }));
    },
    [gameConfig?.gameMode, gameConfig?.teamNames, gameConfig?.rosterMode, language]
  );

  // Teams setup
  const [teams, setTeams] = useState<TeamScore[]>(() => buildInitialTeams());
  const [activeTeamIndex, setActiveTeamIndex] = useState(0);
  const [turnsCompleted, setTurnsCompleted] = useState(0);
  const [isGameFinished, setIsGameFinished] = useState(false);
  // OLD-12 (2026-12-01): finishing the turns is not a victory below 60%
  // first-attempt accuracy — the trophy and `passed` are gated.
  const [wheelPassed, setWheelPassed] = useState(false);
  // P2-1 (review 2026-12-02): how many questions were actually answered
  // (mirrors totalRef as state) — the Finish button stays disabled until
  // the first answer, so an accidental tap can never report a result.
  const [answeredCount, setAnsweredCount] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(isGameAudioEnabled(gameConfig?.enableSoundFx));
  const [sessionSeed, setSessionSeed] = useState<number>(() => Date.now());

  // Wheel state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  // Cross-fix P3-3: turn advance pending (bonus/steal/answer landed,
  // nextTeamTurn deferred). Spin must stay locked through the whole
  // window — it used to re-enable immediately, so a second spin
  // awarded again and scheduled a second advance (two turns).
  const [advancePending, setAdvancePending] = useState(false);
  const advancePendingRef = useRef(false);
  const setAdvancePendingBoth = (v: boolean) => { advancePendingRef.current = v; setAdvancePending(v); };
  const [currentRotation, setCurrentRotation] = useState(0);
  const [selectedSegment, setSelectedSegment] = useState<WheelSegment | null>(null);

  // Question state
  const questionsPool = useMemo(
    () =>
      buildDynamicQuestionPool(set, language, {
        questionModeFilter: gameConfig?.questionType || 'mixed',
        seed: sessionSeed
      }),
    [set, language, gameConfig?.questionType, sessionSeed]
  );
  const [questionIndex, setQuestionIndex] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<GameQuestion | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [answeredState, setAnsweredState] = useState<'pending' | 'correct' | 'wrong' | null>(null);
  const [sentenceArranged, setSentenceArranged] = useState<string[]>([]);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [eventAlert, setEventAlert] = useState<string | null>(null);

  const rafRef = useRef<number | null>(null);
  const timeoutsRef = useRef<Array<() => void>>([]);
  const teamsRef = useRef(teams);
  const turnsRef = useRef(0);
  const correctRef = useRef(0);
  const totalRef = useRef(0);
  const reportedRef = useRef(false);
  // Team33 #5: synchronous answer lock — answeredState alone let a fast
  // double-tap count twice (refs/functional points) before React commits.
  const answerLockRef = useRef(false);
  // Team33 #1: bonus/steal turns are not questions; they shrink the
  // whole-deck denominator so a full match is not over-penalised.
  const nonQuestionTurnsRef = useRef(0);
  const startedAtRef = useRef(Date.now());

  useEffect(() => {
    teamsRef.current = teams;
  }, [teams]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      timeoutsRef.current.forEach((cancel) => cancel());
      timeoutsRef.current = [];
      void stopGermanSpeech();
    };
  }, []);

  const activeTeam = teams[activeTeamIndex] || teams[0];
  const isWheelSentenceOrdering = Boolean(
    activeQuestion &&
      (activeQuestion.type === 'sentence_builder' || activeQuestion.grammarType === 'sentence_ordering') &&
      activeQuestion.sentencePieces &&
      activeQuestion.sentencePieces.length > 0
  );

  // Draw wheel on canvas
  const drawWheel = (rotationAngle: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(centerX, centerY) - 15;
    const numSegments = segments.length;
    const arc = (2 * Math.PI) / numSegments;

    ctx.clearRect(0, 0, width, height);

    // Save and rotate
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotationAngle);

    // Outer wheel ring
    ctx.beginPath();
    ctx.arc(0, 0, radius + 8, 0, 2 * Math.PI);
    ctx.fillStyle = '#1E293B';
    ctx.fill();

    // Slices
    segments.forEach((seg, i) => {
      const angle = i * arc;
      ctx.beginPath();
      ctx.fillStyle = seg.color;
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, angle, angle + arc);
      ctx.lineTo(0, 0);
      ctx.fill();

      // Divider stroke
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Text
      ctx.save();
      ctx.fillStyle = seg.textColor;
      ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.rotate(angle + arc / 2);
      ctx.translate(radius - 20, 0);
      ctx.fillText(seg.label, 0, 0);
      ctx.restore();
    });

    // Center hub
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, 2 * Math.PI);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore();

    // Fixed Top Pointer
    ctx.save();
    ctx.beginPath();
    ctx.fillStyle = '#EF4444';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.moveTo(centerX - 14, 18);
    ctx.lineTo(centerX + 14, 18);
    ctx.lineTo(centerX, 48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    drawWheel(currentRotation);
  }, [currentRotation]);

  // Spin wheel action
  const handleSpin = () => {
    if (isSpinning || activeQuestion || advancePendingRef.current) return;

    setIsSpinning(true);
    setSelectedSegment(null);
    setEventAlert(null);

    const spinRotations = 4 + Math.random() * 4; // 4 to 8 full turns
    const randomStopOffset = Math.random() * (2 * Math.PI);
    const totalRotationTarget = currentRotation + spinRotations * 2 * Math.PI + randomStopOffset;

    const duration = 4000;
    const initialRot = currentRotation;

    let lastTickAngle = initialRot;
    // Fix2 crossB P3-1: accumulate only uncovered frame time. The old
    // elapsed-from-start progress landed (bonus/steal/question +
    // sounds) invisibly behind a modal/page, and a hidden tab jumped
    // straight to progress=1 on return. Covered frames freeze the
    // wheel; the per-frame cap also absorbs the rAF gap after a
    // hidden tab (first frame back is uncovered again). Cached check:
    // no full-DOM scan per frame.
    const covered = createGameCoveredCache(200, gameCoveredIgnoringOwnOverlays);
    let activeMs = 0;
    let lastFrameAt: number | null = null;

    const animate = (time: number) => {
      if (lastFrameAt !== null && !covered()) {
        activeMs += Math.min(time - lastFrameAt, 64);
      }
      lastFrameAt = time;
      const progress = Math.min(activeMs / duration, 1);
      // Ease out cubic
      const ease = 1 - Math.pow(1 - progress, 3);
      const newRot = initialRot + (totalRotationTarget - initialRot) * ease;

      setCurrentRotation(newRot);

      // Play tick sound on passing slices
      if (soundEnabled && Math.abs(newRot - lastTickAngle) > 0.4) {
        playLernstudioSound('wheel_spin');
        lastTickAngle = newRot;
      }

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        rafRef.current = null;
        setIsSpinning(false);
        const numSegments = segments.length;
        const arc = (2 * Math.PI) / numSegments;
        const normalized = ((3 * Math.PI) / 2 - (newRot % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const landedIndex = Math.floor(normalized / arc) % numSegments;
        const landed = segments[landedIndex] || segments[0];
        setSelectedSegment(landed);
        handleLandedSegment(landed);
      }
    };

    rafRef.current = requestAnimationFrame(animate);
  };

  const finishWheelMatch = useCallback(() => {
    advancePendingRef.current = false;
    setAdvancePending(false);
    timeoutsRef.current.forEach((cancel) => cancel());
    timeoutsRef.current = [];
    setActiveQuestion(null);
    setEventAlert(null);
    setIsGameFinished(true);
    // P2-1 (review 2026-12-02): no answered question → no learning signal
    // to report. A tap before the first question (or a bonus/steal-only
    // run) must not record a phantom loss in the record/homework — the
    // game still ends visually, but onGameComplete is never called.
    if (totalRef.current === 0) return;
    // OLD-12 (2026-12-01): finishing the turns is not a victory below 60%
    // first-attempt accuracy — the trophy, fanfare and `passed` are gated.
    // P1-1 (re-review 2026-12-01): 0 answered questions is 0%, never 100% —
    // the old `: 100` default let the always-enabled Finish button (and a
    // bonus/steal-only run) report a trophy + passed:true with no answers.
    // Team33 #1: whole-deck denominator — a manual Finish after 1
    // correct answer is 1/maxTurns, not 100%. Unplayed turns count as
    // not correct (Review16 #24); bonus/steal turns already landed are
    // not questions, so they leave the deck.
    const accuracy = computeWholeDeckAccuracy(
      correctRef.current,
      totalRef.current,
      Math.max(0, maxTurns - nonQuestionTurnsRef.current)
    );
    const end = decideTemplateGameEnd(accuracy);
    setWheelPassed(end.passed);
    if (end.showVictory) {
      if (soundEnabled) {
        playLernstudioSound('victory');
        playGermanVoiceFeedback('victory');
      }
      triggerCelebration(language === 'ar' ? 'انتهت جولات عجلة الحظ! 🎡🏆' : 'Wheel challenge complete! 🎡🏆');
    } else if (soundEnabled) {
      playLernstudioSound('wrong');
      playGermanVoiceFeedback('try_again');
    }
    if (!reportedRef.current && onGameComplete) {
      reportedRef.current = true;
      const latestTeams = teamsRef.current;
      const bestScore = latestTeams.reduce((max, tm) => Math.max(max, tm.score), 0);
      // Army24 #5: duplicate names must not overwrite each other.
      const teamScores = buildTeamScoresMap(latestTeams.map((tm) => tm.name), latestTeams.map((tm) => tm.score));
      onGameComplete({
        gameMode: 'wheel',
        score: bestScore,
        maxScore: maxTurns * getWheelMaxPointsPerTurn(language),
        accuracy,
        passed: end.passed,
        durationSeconds: Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000)),
        teamScores,
        difficulty: gameConfig?.difficulty || set.difficulty
      });
    }
  }, [soundEnabled, triggerCelebration, language, onGameComplete, maxTurns, gameConfig?.difficulty, set.difficulty]);

  const handleLandedSegment = (seg: WheelSegment) => {
    if (seg.type === 'bonus') {
      nonQuestionTurnsRef.current += 1;
      if (soundEnabled) playLernstudioSound('powerup_star');
      const bonusText = language === 'ar'
        ? `🎉 مكافأة حظ سعيدة! حصل ${activeTeam.name} على ${seg.value} نقطة مباشرة دون سؤال!`
        : language === 'de'
        ? `🎉 ${t.luckyBonusAlert} ${activeTeam.name} erhält ${seg.value} ${t.pointsUnit} ohne Frage!`
        : `🎉 ${t.luckyBonusAlert} ${activeTeam.name} gets ${seg.value} ${t.pointsUnit} without a question!`;
      setEventAlert(bonusText);
      awardActiveTeamPoints(seg.value);
      setAdvancePendingBoth(true);
      const tid = scheduleWhenGameUncovered(nextTeamTurn, 2200, { isCovered: gameCoveredIgnoringOwnOverlays });
      timeoutsRef.current.push(tid);
    } else if (seg.type === 'steal') {
      nonQuestionTurnsRef.current += 1;
      if (soundEnabled) playLernstudioSound('powerup_steal');
      const otherTeam = teams.find((_, idx) => idx !== activeTeamIndex);
      if (otherTeam && otherTeam.score > 0) {
        const stolen = Math.min(otherTeam.score, seg.value);
        setTeams((prev) =>
          prev.map((tItem, idx) => {
            if (idx === activeTeamIndex) return { ...tItem, score: tItem.score + stolen };
            if (tItem.id === otherTeam.id) return { ...tItem, score: Math.max(0, tItem.score - stolen) };
            return tItem;
          })
        );
        const stealMsg = language === 'ar'
          ? `🥷 سرقة نقاط! تم تحويل ${stolen} نقطة من ${otherTeam.name} إلى ${activeTeam.name}!`
          : language === 'de'
          ? `🥷 ${t.pointsStolenAlert} ${stolen} ${t.pointsUnit} von ${otherTeam.name} an ${activeTeam.name} übertragen!`
          : `🥷 ${t.pointsStolenAlert} ${stolen} ${t.pointsUnit} transferred from ${otherTeam.name} to ${activeTeam.name}!`;
        setEventAlert(stealMsg);
      } else {
        const zeroMsg = language === 'ar'
          ? `🥷 حاول ${activeTeam.name} السرقة لكن رصيد الخصم 0 نقاط!`
          : language === 'de'
          ? `🥷 ${activeTeam.name} versuchte zu stehlen, aber der Gegner hat 0 ${t.pointsUnit}!`
          : `🥷 ${activeTeam.name} attempted a steal, but rival has 0 ${t.pointsUnit}!`;
        setEventAlert(zeroMsg);
      }
      setAdvancePendingBoth(true);
      const tid = scheduleWhenGameUncovered(nextTeamTurn, 2200, { isCovered: gameCoveredIgnoringOwnOverlays });
      timeoutsRef.current.push(tid);
    } else {
      const q = questionsPool[questionIndex % Math.max(1, questionsPool.length)] || questionsPool[0];
      answerLockRef.current = false;
      setActiveQuestion(q);
      setSelectedAnswer(null);
      setAnsweredState(null);
      setSentenceArranged([]);
      setTypedAnswer('');
      setQuestionIndex((prev) => prev + 1);
    }
  };

  const awardActiveTeamPoints = (pts: number) => {
    setTeams((prev) =>
      prev.map((tItem, idx) => (idx === activeTeamIndex ? { ...tItem, score: tItem.score + pts } : tItem))
    );
  };

  const nextTeamTurn = () => {
    setAdvancePendingBoth(false);
    turnsRef.current += 1;
    setTurnsCompleted(turnsRef.current);
    if (turnsRef.current >= maxTurns) {
      finishWheelMatch();
      return;
    }
    setActiveTeamIndex((prev) => (prev + 1) % teamsRef.current.length);
    setSelectedSegment(null);
    setActiveQuestion(null);
    setEventAlert(null);
  };

  const handleAnswerSubmit = (isCorrect: boolean) => {
    if (answeredState || answerLockRef.current) return;
    answerLockRef.current = true;

    setAnsweredState(isCorrect ? 'correct' : 'wrong');
    totalRef.current += 1;
    // P2-1 (review 2026-12-02): mirror the counter as state so the
    // Finish button can stay disabled until the first answer.
    setAnsweredCount((c) => c + 1);

    if (isCorrect) {
      correctRef.current += 1;
      if (soundEnabled) {
        playLernstudioSound('correct');
        playGermanVoiceFeedback('correct');
      }
      let pts = selectedSegment?.value || 100;
      if (selectedSegment?.type === 'double') {
        pts = 200;
      }
      triggerSparkles(50, 45, '#f59e0b');
      triggerScorePopup(`+${pts} 🎡`, 50, 35, 'positive');
      awardActiveTeamPoints(pts);
    } else {
      if (soundEnabled) {
        playLernstudioSound('wrong');
        playGermanVoiceFeedback('wrong');
      }
    }

    setAdvancePendingBoth(true);
    const tid = scheduleWhenGameUncovered(() => {
      nextTeamTurn();
    }, isCorrect ? 1600 : 2200, { isCovered: gameCoveredIgnoringOwnOverlays });
    timeoutsRef.current.push(tid);
  };

  const handleRestartWheel = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    timeoutsRef.current.forEach((cancel) => cancel());
    timeoutsRef.current = [];
    turnsRef.current = 0;
    correctRef.current = 0;
    totalRef.current = 0;
    reportedRef.current = false;
    answerLockRef.current = false;
    nonQuestionTurnsRef.current = 0;
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setTurnsCompleted(0);
    setIsGameFinished(false);
    setWheelPassed(false);
    setAnsweredCount(0);
    setIsSpinning(false);
    setAdvancePendingBoth(false);
    setSelectedSegment(null);
    setActiveQuestion(null);
    setEventAlert(null);
    setTeams(buildInitialTeams(teams.length));
    setActiveTeamIndex(0);
  };

  // Add / Remove teams
  const handleToggleTeamCount = (count: number) => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    timeoutsRef.current.forEach((cancel) => cancel());
    timeoutsRef.current = [];
    turnsRef.current = 0;
    // P2-1 (re-review 2026-12-01): a team-count change restarts the match,
    // so the accuracy refs must restart too — otherwise the 60% gate is
    // computed on answers from the abandoned match, and a stale reportedRef
    // could swallow the new match's completion report entirely.
    correctRef.current = 0;
    totalRef.current = 0;
    reportedRef.current = false;
    answerLockRef.current = false;
    nonQuestionTurnsRef.current = 0;
    setWheelPassed(false);
    setAnsweredCount(0);
    // P2-17 (review 2026-12-02): the toggle must restart the match like
    // handleRestartWheel does — clock, pool seed and the spin/question UI
    // too — otherwise the "new" match inherits the abandoned match's
    // start time (inflated durationSeconds) and stale spin/question state.
    startedAtRef.current = Date.now();
    setSessionSeed(Date.now());
    setIsSpinning(false);
    setAdvancePendingBoth(false);
    setSelectedSegment(null);
    setActiveQuestion(null);
    setEventAlert(null);
    setTurnsCompleted(0);
    setIsGameFinished(false);
    setTeams(buildInitialTeams(count));
    setActiveTeamIndex(0);
  };

  // Review20 pass2 #1: empty pool backstop (setup blocks this start) —
  // never spin a wheel with no question behind it.
  if (questionsPool.length === 0) {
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
    <div className="min-h-screen bg-slate-900 text-white flex flex-col font-sans select-none relative overflow-hidden" dir={isRtl ? 'rtl' : 'ltr'}>
      <EffectsOverlay />
      {/* Top Bar */}
      <div className="h-16 border-b border-slate-800 bg-slate-900/80 backdrop-blur px-4 sm:px-6 flex items-center justify-between shrink-0">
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
            <span>🎡 {t.wheelGameTitle}</span>
            <span className="text-xs font-normal text-slate-400">· {displaySetTitle} ({turnsCompleted}/{maxTurns})</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={finishWheelMatch}
            disabled={isGameFinished || answeredCount === 0}
            title={
              answeredCount === 0
                ? language === 'ar'
                  ? 'متاح بعد أول إجابة'
                  : 'Available after the first answer'
                : language === 'ar'
                  ? 'إنهاء وإعلان الفائز'
                  : 'Finish'
            }
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-300 text-xs font-black cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Crown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{language === 'ar' ? 'إنهاء وإعلان الفائز' : 'Finish'}</span>
          </button>

          {/* Team count switcher */}
          <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl text-xs font-bold">
            <span className="text-slate-400 px-2 flex items-center gap-1 text-[11px]">
              <Users className="w-3.5 h-3.5" /> {t.teamsLabel}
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

          <SettingsBar />
          <button
            type="button" aria-label={isRtl ? 'تشغيل أو كتم الصوت' : language === 'de' ? 'Ton an oder aus' : 'Toggle sound'} aria-pressed={soundEnabled} onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
            title={soundEnabled ? t.soundMute : t.soundUnmute}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-rose-400" />}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-4">
        <GameStageBanner
          mode="wheel"
          title={t.wheelGameTitle}
          subtitle={`${displaySetTitle} • ${language === 'ar' ? 'أدر عجلة الحظ الذهبية واكسب النقاط والمضاعفات!' : language === 'de' ? 'Drehe das goldene Glücksrad und sammle Punkte!' : 'Spin the golden wheel and earn bonus points!'}`}
          badgeText={`${t.currentTurnLabel} ${activeTeam.name}`}
        />
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 max-w-7xl mx-auto w-full items-center">
        {/* Left Column: Teams & Active Turn */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="bg-slate-800/80 border border-slate-700 rounded-3xl p-5 shadow-xl">
            <h2 className="text-xs font-black uppercase text-slate-400 tracking-wider mb-3 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" /> {t.leaderboardTitle}
            </h2>
            <div className="space-y-3">
              {teams.map((team, idx) => {
                const isCurrent = idx === activeTeamIndex;
                return (
                  <div
                    key={team.id}
                    style={{ borderColor: isCurrent ? team.color : 'transparent' }}
                    className={`p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between ${
                      isCurrent
                        ? 'bg-slate-700/80 shadow-lg scale-[1.02]'
                        : 'bg-slate-900/60 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-4 h-4 rounded-full shrink-0 shadow-sm"
                        style={{ backgroundColor: team.color }}
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-white">{team.name}</span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-slate-900 shadow-xs animate-pulse">
                              {t.activeTurnBadge}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">{t.teamNumber} {idx + 1}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xl font-black text-amber-300 font-mono">{team.score}</span>
                      <span className="text-[11px] text-slate-400 mr-1">{t.pointsUnit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Turn Guidance */}
          <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-4 text-center">
            <span className="text-xs text-slate-400 block mb-1">{t.turnNowOn}</span>
            <div className="inline-flex items-center gap-2 font-black text-base" style={{ color: activeTeam.color }}>
              <span className="w-3 h-3 rounded-full animate-ping" style={{ backgroundColor: activeTeam.color }} />
              <span>{activeTeam.name}</span>
            </div>
          </div>

          {eventAlert && (
            <div className="p-4 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-200 text-sm font-bold text-center">
              {eventAlert}
            </div>
          )}
        </div>

        {/* Center: The Wheel */}
        <div className="lg:col-span-8 flex flex-col items-center justify-center relative">
          <div className="relative p-2 flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={380}
              height={380}
              className="max-w-full drop-shadow-2xl rounded-full"
            />
            {/* Center Spin Button Overlay */}
            <button
              onClick={handleSpin}
              disabled={isSpinning || !!activeQuestion || advancePending}
              className={`absolute w-24 h-24 rounded-full flex flex-col items-center justify-center font-black text-sm transition-transform cursor-pointer shadow-2xl ${
                isSpinning
                  ? 'bg-slate-800 text-slate-400 scale-95 border-4 border-slate-700 cursor-not-allowed'
                  : 'bg-gradient-to-tr from-amber-500 via-amber-400 to-yellow-300 text-slate-950 hover:scale-105 active:scale-95 border-4 border-white'
              }`}
            >
              <Sparkles className="w-5 h-5 mb-0.5" />
              <span>{isSpinning ? t.wheelSpinning : t.wheelSpinNow}</span>
            </button>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={handleSpin}
              disabled={isSpinning || !!activeQuestion || advancePending}
              className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm shadow-xl hover:shadow-primary/30 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t.spinWheelFor} ({activeTeam.name})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Dynamic Question Modal for landed segment */}
      {activeQuestion && (
        <div data-game-own-overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="my-auto bg-slate-800 border-2 border-slate-700 rounded-3xl w-full max-w-xl shadow-2xl overflow-hidden p-6 text-white flex flex-col gap-5 animate-scale-up">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-700">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: activeTeam.color }} />
                <span className="font-bold text-sm" style={{ color: activeTeam.color }}>
                  {t.teamQuestion} {activeTeam.name}
                </span>
              </div>
              <div className="px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-black">
                {selectedSegment?.label || `100 ${t.pointsUnit}`}
              </div>
            </div>

            {/* Question Body */}
            <div className="text-center py-2 space-y-3">
              {activeQuestion.emoji && <div className="text-4xl">{activeQuestion.emoji}</div>}
              <h2 className="text-lg sm:text-xl font-black text-white" dir="auto">
                {activeQuestion.prompt}
              </h2>
              {activeQuestion.subPrompt && (
                <p
                  className="text-sm text-amber-300 font-bold bg-slate-900/70 px-3 py-1.5 rounded-xl inline-block border border-slate-700"
                  dir="auto"
                >
                  {activeQuestion.subPrompt}
                </p>
              )}
              {/* Pronunciation (2026-12-21): non-spoiler text only —
                  never the article/answer being asked. */}
              {resolveNonSpoilerSpeakText(activeQuestion) && (
                <button
                  type="button"
                  aria-label={isRtl ? 'نطق الكلمة' : language === 'de' ? 'Wort aussprechen' : 'Pronounce the word'}
                  onClick={() => speakGermanText(resolveNonSpoilerSpeakText(activeQuestion))}
                  className="mx-auto p-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 transition-colors cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Answer Options (MCQ) */}
            {!isWheelSentenceOrdering && activeQuestion.options && activeQuestion.options.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {activeQuestion.options.map((opt, i) => {
                  const isSelected = selectedAnswer === opt;
                  const isCorrect = evaluateGameQuestionAnswer(opt, activeQuestion);

                  let btnStyle = 'bg-slate-700 hover:bg-slate-600 text-white border-slate-600';
                  if (answeredState === 'correct' && isCorrect) {
                    btnStyle = 'bg-emerald-600 text-white border-emerald-400';
                  } else if (answeredState === 'wrong' && isSelected) {
                    btnStyle = 'bg-rose-600 text-white border-rose-400';
                  } else if (answeredState === 'wrong' && isCorrect) {
                    btnStyle = 'bg-emerald-600/70 text-white border-emerald-500';
                  }

                  return (
                    <button
                      key={i}
                      disabled={!!answeredState}
                      onClick={() => {
                        setSelectedAnswer(opt);
                        handleAnswerSubmit(isCorrect);
                      }}
                      className={`p-3.5 rounded-2xl border-2 text-sm font-black transition-all flex items-center justify-center cursor-pointer ${btnStyle}`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Sentence Builder / Grammar Ordering pieces */}
            {isWheelSentenceOrdering && activeQuestion.sentencePieces && (
              <div className="space-y-4">
                <div className="min-h-12 p-3 bg-slate-900 rounded-2xl border border-slate-700 flex flex-wrap gap-2 items-center justify-center" dir="ltr">
                  {sentenceArranged.length === 0 ? (
                    <span className="text-xs text-slate-500">{t.arrangeWordsOrder}</span>
                  ) : (
                    sentenceArranged.map((chunk, idx) => (
                      <span
                        key={idx}
                        role="button"
                        tabIndex={0}
                        aria-label={chunk}
                        onClick={() => {
                          if (answeredState) return;
                          setSentenceArranged((prev) => prev.filter((_, i) => i !== idx));
                        }}
                        onKeyDown={(e) => handleGameKeyActivate(e, () => {
                          if (answeredState) return;
                          setSentenceArranged((prev) => prev.filter((_, i) => i !== idx));
                        })}
                        className="px-3 py-1.5 min-h-[44px] inline-flex items-center rounded-xl bg-primary text-white text-xs font-bold cursor-pointer hover:bg-primary/80"
                      >
                        {chunk}
                      </span>
                    ))
                  )}
                </div>

                <div className="flex flex-wrap gap-2 justify-center" dir="ltr">
                  {activeQuestion.sentencePieces.map((piece, idx) => {
                    const countInArranged = sentenceArranged.filter((p) => p === piece).length;
                    const countInPieces = activeQuestion.sentencePieces!.filter((p) => p === piece).length;
                    const isUsed = countInArranged >= countInPieces;
                    return (
                      <button
                        key={idx}
                        disabled={isUsed || !!answeredState}
                        onClick={() => setSentenceArranged((prev) => [...prev, piece])}
                        className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isUsed
                            ? 'opacity-30 bg-slate-700 text-slate-400'
                            : 'bg-slate-700 hover:bg-slate-600 text-white border border-slate-600'
                        }`}
                      >
                        {piece}
                      </button>
                    );
                  })}
                </div>

                <button
                  disabled={sentenceArranged.length === 0 || !!answeredState}
                  onClick={() => {
                    const built = sentenceArranged.join(' ').trim();
                    handleAnswerSubmit(evaluateGameQuestionAnswer(built, activeQuestion));
                  }}
                  className="w-full py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm transition-colors cursor-pointer disabled:opacity-40"
                >
                  {t.confirmSentenceAnswer}
                </button>
              </div>
            )}

            {/* Typed Answer Fallback for short_answer or optionless grammar exercises */}
            {!isWheelSentenceOrdering &&
              (!activeQuestion.options || activeQuestion.options.length === 0) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!typedAnswer.trim() || answeredState) return;
                    handleAnswerSubmit(evaluateGameQuestionAnswer(typedAnswer, activeQuestion));
                  }}
                  className="space-y-3"
                >
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!!answeredState}
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder={language === 'ar' ? 'اكتب الإجابة بالألمانية...' : 'Type your German answer...'}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-900 border-2 border-slate-600 focus:border-primary text-white font-bold text-center outline-none"
                  />
                  {answeredState && (
                    <div className="text-xs font-bold text-center text-emerald-400" dir="ltr">
                      ✓ {activeQuestion.correctAnswer}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={!!answeredState || !typedAnswer.trim()}
                    className="w-full py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm transition-colors cursor-pointer disabled:opacity-40"
                  >
                    {t.confirmSentenceAnswer}
                  </button>
                </form>
              )}

            {/* Teacher Quick Override Buttons */}
            <div className="pt-3 border-t border-slate-700 flex items-center justify-between text-xs text-slate-400">
              <span>{t.teacherVerdict}</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleAnswerSubmit(true)}
                  disabled={!!answeredState}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-bold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> {t.markCorrect}
                </button>
                <button
                  onClick={() => handleAnswerSubmit(false)}
                  disabled={!!answeredState}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 font-bold transition-colors cursor-pointer flex items-center gap-1"
                >
                  <XCircle className="w-3.5 h-3.5" /> {t.markWrong}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Victory Summary Modal */}
      {isGameFinished && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="my-auto bg-slate-900 border-2 border-amber-400/50 rounded-3xl max-w-md w-full p-7 text-center space-y-5 shadow-2xl animate-scale-up">
            {wheelPassed && (
              <SharedVictoryTrophyArt className="w-24 h-24 mx-auto rounded-3xl shadow-xl border border-amber-400/40" />
            )}
            <div>
              <h2 className="text-2xl font-black text-white">
                {(() => {
                  const sorted = [...teams].sort((a, b) => b.score - a.score);
                  if (!wheelPassed) {
                    return language === 'ar'
                      ? 'انتهت جولات عجلة الحظ — حاول مرة أخرى'
                      : 'Wheel challenge over – try again';
                  }
                  return language === 'ar'
                    ? `الفائز: ${sorted[0]?.name || ''}! 🏆`
                    : `Winner: ${sorted[0]?.name || ''}! 🏆`;
                })()}
              </h2>
            </div>
            <div className="space-y-2 bg-slate-800/80 rounded-2xl p-4 border border-slate-700">
              {[...teams]
                .sort((a, b) => b.score - a.score)
                .map((tm, idx) => (
                  <div key={tm.id} className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-200">
                      #{idx + 1} {tm.name}
                    </span>
                    <span className="text-amber-300 font-mono font-black">
                      {tm.score} {t.pointsUnit}
                    </span>
                  </div>
                ))}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleRestartWheel}
                className="flex-1 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-black text-sm cursor-pointer inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.playAgain}</span>
              </button>
              <button
                type="button"
                onClick={onBack}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer min-h-[44px]"
              >
                {t.gamesPortalBack}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
