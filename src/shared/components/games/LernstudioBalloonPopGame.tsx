import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  LernstudioSet,
  LernstudioTheme,
  LernstudioItem,
  LernstudioGameCompletionPayload
} from '../../../types/lernstudio';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import {
  computeStreakArcadeMaxScore,
  computeWholeDeckAccuracy,
  decideHeartsOutGameEnd,
  decideTemplateGameEnd,
  handleGameKeyActivate,
  createGameCoveredCache
} from './useTemplateGameQuestions';
import { speakGermanText, stopGermanSpeech } from '../../../utils/audioSpeechUtils';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../../utils/lernstudioTranslations';
import {
  getSetPlayableItems,
  getItemPromptText,
  buildSeededSessionDeck,
  createSeededRandom,
  seededShuffle
} from '../../../utils/lernstudioVocabularyAdapter';
import { GameStageBanner, SharedVictoryTrophyArt } from '../GameArtAssets';
import { useGameEffects } from '../effects/useGameEffects';
import { GameEffectsOverlay, GameSettingsControls } from '../effects/GameEffectsOverlay';
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import {
  ArrowLeft,
  RotateCcw,
  Trophy,
  Heart,
  Flame,
  Volume2,
  Sparkles,
  Zap,
  CheckCircle2,
  XCircle,
  Play
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

interface Balloon {
  id: string;
  item: LernstudioItem;
  /** Article-mode only: the article this balloon offers (der/die/das). */
  article?: 'der' | 'die' | 'das';
  color: string;
  xPercent: number; // 5% to 85%
  yPercent: number; // 0 (top) to 100 (bottom)
  speed: number;
  popped: boolean;
}

const ARTICLE_CHOICES: Array<'der' | 'die' | 'das'> = ['der', 'die', 'das'];

const stripLeadingArticle = (german: string) => german.replace(/^(der|die|das)\s+/i, '').trim();

/** Normalized German for choice dedupe: article-stripped, lowercased, single-spaced. */
const normalizeGermanChoice = (german: string) =>
  stripLeadingArticle(german).trim().toLowerCase().replace(/\s+/g, ' ');

const BALLOON_COLORS = [
  'bg-red-500/90 border-red-400 text-white shadow-red-500/30',
  'bg-blue-500/90 border-blue-400 text-white shadow-blue-500/30',
  'bg-emerald-500/90 border-emerald-400 text-white shadow-emerald-500/30',
  'bg-amber-500/90 border-amber-400 text-white shadow-amber-500/30',
  'bg-purple-500/90 border-purple-400 text-white shadow-purple-500/30',
  'bg-pink-500/90 border-pink-400 text-white shadow-pink-500/30',
  'bg-cyan-500/90 border-cyan-400 text-white shadow-cyan-500/30'
];

export const LernstudioBalloonPopGame: React.FC<Props> = ({
  set,
  activeTheme,
  language = 'ar',
  gameConfig,
  onGameComplete,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displayTitle = getLocalizedSetTitle(set, language);
  const [sessionNonce, setSessionNonce] = useState(0);
  const difficulty = gameConfig?.difficulty || 'medium';
  const speedMultiplier = difficulty === 'hard' ? 1.55 : difficulty === 'easy' ? 0.65 : 1;
  const maxLives = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 2 : 3;

  const rawItems = useMemo(() => getSetPlayableItems(set), [set]);
  // 'article' question type (offered by the setup screen whenever the set has
  // articles): the round tests der/die/das instead of word meaning. Only
  // items that actually carry an article can be targets; otherwise fall back
  // to the normal word round.
  const articleItems = useMemo(() => rawItems.filter((it) => !!it.article), [rawItems]);
  const isArticleMode = gameConfig?.questionType === 'article' && articleItems.length > 0;
  const items = useMemo(() => {
    const pool = isArticleMode ? articleItems : rawItems;
    const count = gameConfig?.questionCount && gameConfig.questionCount > 0 ? gameConfig.questionCount : pool.length;
    return buildSeededSessionDeck(pool, count, `${set.id}::balloon::${sessionNonce}`);
  }, [rawItems, articleItems, isArticleMode, set.id, gameConfig?.questionCount, sessionNonce]);

  // Game States
  const [targetIndex, setTargetIndex] = useState(0);
  const [waveRev, setWaveRev] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(maxLives);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isVictory, setIsVictory] = useState(false);
  const [balloons, setBalloons] = useState<Balloon[]>([]);
  const balloonsRef = useRef<Balloon[]>([]);
  const livesRef = useRef(maxLives);
  const scoreRef = useRef(0);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const completedRef = useRef(false);
  const correctRef = useRef(0);
  const wrongRef = useRef(0);
  // S7-62: synchronous guards — state closures lag a render behind a fast
  // double-tap, so popped/streak/advance locks live in refs.
  const streakRef = useRef(0);
  const advanceLockRef = useRef(false);
  const [poppedBurst, setPoppedBurst] = useState<{ x: number; y: number; text: string; correct: boolean } | null>(null);
  const { particles, popups, triggerCorrect, triggerWrong, triggerVictory } = useGameEffects();

  useEffect(() => {
    livesRef.current = lives;
  }, [lives]);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      stopGermanSpeech();
    };
  }, []);

  const targetItem: LernstudioItem | undefined = items[targetIndex % Math.max(1, items.length)];

  const reportFinishOnce = (finalScore: number, passed: boolean) => {
    if (completedRef.current || !onGameComplete) return;
    completedRef.current = true;
    // Army24 #9: stored accuracy is whole-deck, not answered-only.
    const accuracy = computeWholeDeckAccuracy(correctRef.current, correctRef.current + wrongRef.current, items.length);
    onGameComplete({
      gameMode: 'balloon_pop',
      score: finalScore,
      maxScore: computeStreakArcadeMaxScore(items.length),
      accuracy,
      passed,
      difficulty
    });
  };

  // Spawn a wave of balloons whenever target or waveRev changes
  useEffect(() => {
    if (!targetItem || isGameOver || isVictory || items.length === 0) return;

    const rng = createSeededRandom(
      `${set.id}::balloon_wave::${sessionNonce}::${targetIndex}::${waveRev}`
    );

    // Article mode: the balloons offer der/die/das for the target noun.
    if (isArticleMode && targetItem.article) {
      const initialBalloons: Balloon[] = seededShuffle([...ARTICLE_CHOICES], rng).map((art, idx) => ({
        id: `art_${art}_${targetIndex}_${waveRev}`,
        item: targetItem,
        article: art,
        color: BALLOON_COLORS[idx % BALLOON_COLORS.length],
        xPercent: 20 + idx * 30 + (rng() * 8 - 4),
        yPercent: 85 + (idx % 2 === 0 ? 0 : 12),
        speed: (0.28 + rng() * 0.15) * speedMultiplier,
        popped: false
      }));
      balloonsRef.current = initialBalloons;
      setBalloons(initialBalloons);
      return;
    }

    // Dedupe distractors by normalized German text, not just id: the same
    // word must never appear twice as two balloons (e.g. duplicate items
    // with different ids).
    const seenGerman = new Set<string>([normalizeGermanChoice(targetItem.german)]);
    const distractors: LernstudioItem[] = [];
    for (const it of seededShuffle(
      rawItems.filter((x) => x.id !== targetItem.id),
      rng
    )) {
      const key = normalizeGermanChoice(it.german);
      if (!key || seenGerman.has(key)) continue;
      seenGerman.add(key);
      distractors.push(it);
      if (distractors.length >= 3) break;
    }

    const candidates = seededShuffle([targetItem, ...distractors], rng);

    const initialBalloons: Balloon[] = candidates.map((it, idx) => ({
      id: `${it.id}_${targetIndex}_${waveRev}_${idx}`,
      item: it,
      color: BALLOON_COLORS[idx % BALLOON_COLORS.length],
      xPercent: Math.min(82, Math.max(18, 12 + idx * 22 + (rng() * 8 - 4))),
      yPercent: 85 + (idx % 2 === 0 ? 0 : 12),
      speed: (0.28 + rng() * 0.15) * speedMultiplier,
      popped: false
    }));

    balloonsRef.current = initialBalloons;
    setBalloons(initialBalloons);
  }, [targetIndex, waveRev, isGameOver, isVictory, items.length, rawItems, targetItem, set.id, sessionNonce, speedMultiplier, isArticleMode]);

  // No auto-pronunciation of the target: speaking is only via the banner's
  // speaker button, so the child must read the word instead of matching a
  // sound to letters (P0 language bypass).

  // Floating Loop (state updates happen cleanly outside state updaters)
  useEffect(() => {
    if (isGameOver || isVictory || !targetItem) return;

    const covered = createGameCoveredCache();
    const interval = setInterval(() => {
      // Mobile08: pause while covered/hidden — balloons floated off
      // and waves respawned invisibly behind a page/modal.
      if (covered()) return;
      const prev = balloonsRef.current;
      let missedTarget = false;
      const next: Balloon[] = [];

      for (const b of prev) {
        const moved = b.popped ? b : { ...b, yPercent: b.yPercent - b.speed };
        const isTargetBalloon = isArticleMode
          ? moved.article === targetItem.article
          : moved.item.id === targetItem.id;
        if (moved.yPercent < -15 && !moved.popped && isTargetBalloon) {
          missedTarget = true;
          continue;
        }
        if (moved.yPercent >= -20) {
          next.push(moved);
        }
      }

      balloonsRef.current = next;
      setBalloons(next);

      if (missedTarget) {
        // Q24: a correct balloon floating off the top is NOT a mistake — no
        // life lost, no streak reset, no wrong-answer count. Just spawn a
        // fresh wave with the same target word so the child can try again.
        setWaveRev((r) => r + 1);
      }
    }, 40);

    return () => clearInterval(interval);
  }, [isGameOver, isVictory, targetItem, isArticleMode]);

  // Handle Popping
  const handlePopBalloon = (balloon: Balloon) => {
    // S7-62: re-check popped in the ref (updated synchronously on pop);
    // the render-closure balloon object still says popped:false on a
    // double-tap before React commits, double-counting score/lives and
    // scheduling two advance timers that skip a word.
    const liveBalloon = balloonsRef.current.find((b) => b.id === balloon.id);
    if (!liveBalloon || liveBalloon.popped || advanceLockRef.current || isGameOver || isVictory || !targetItem) return;

    const isCorrect = isArticleMode && balloon.article
      ? balloon.article === targetItem.article
      : balloon.item.id === targetItem.id;

    // Visual burst effect
    setPoppedBurst({
      x: balloon.xPercent,
      y: balloon.yPercent,
      text: isArticleMode && balloon.article ? balloon.article : balloon.item.german,
      correct: isCorrect
    });
    timeoutsRef.current.push(setTimeout(() => setPoppedBurst(null), 800));

    // Mark as popped
    const updatedBalloons = balloonsRef.current.map((b) =>
      b.id === balloon.id ? { ...b, popped: true } : b
    );
    balloonsRef.current = updatedBalloons;
    setBalloons(updatedBalloons);

    if (isCorrect) {
      correctRef.current += 1;
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) {
        playLernstudioSound('pop');
        playLernstudioSound('correct');
      }
      if (isGameAudioEnabled(gameConfig?.enableAudio)) speakGermanText(balloon.item.german);

      advanceLockRef.current = true;
      const nextStreak = streakRef.current + 1;
      streakRef.current = nextStreak;
      const points = 100 + nextStreak * 25;
      const nextScore = scoreRef.current + points;
      scoreRef.current = nextScore;
      setScore(nextScore);
      setStreak(nextStreak);
      triggerCorrect(points, nextStreak >= 2 ? `x${nextStreak} Pop!` : 'Super!', balloon.xPercent, balloon.yPercent);

      // Check if finished all words
      if (targetIndex + 1 >= items.length) {
        // OLD-12: victory gated on first-attempt accuracy >= 60%.
        const end = decideTemplateGameEnd(computeWholeDeckAccuracy(correctRef.current, correctRef.current + wrongRef.current, items.length));
        if (end.showVictory) {
          setIsVictory(true);
          triggerVictory();
          if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('victory');
        } else {
          setIsGameOver(true);
          if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
        }
        reportFinishOnce(nextScore, end.passed);
      } else {
        timeoutsRef.current.push(
          setTimeout(() => {
            advanceLockRef.current = false;
            setTargetIndex((prev) => prev + 1);
          }, 1600)
        );
      }
    } else {
      wrongRef.current += 1;
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
      triggerWrong(balloon.xPercent, balloon.yPercent);
      if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('try_again');
      streakRef.current = 0;
      setStreak(0);
      const nextL = Math.max(0, livesRef.current - 1);
      livesRef.current = nextL;
      setLives(nextL);
      if (nextL <= 0) {
        // R15-17: hearts-out still wins at >=60% accuracy.
        const end = decideHeartsOutGameEnd(correctRef.current, correctRef.current + wrongRef.current, items.length);
        if (end.showVictory) {
          setIsVictory(true);
          triggerVictory();
          if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('victory');
        } else {
          setIsGameOver(true);
        }
        reportFinishOnce(scoreRef.current, end.passed);
      }
    }
  };

  const handleRestart = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    completedRef.current = false;
    correctRef.current = 0;
    wrongRef.current = 0;
    setSessionNonce((n) => n + 1);
    setTargetIndex(0);
    setWaveRev(0);
    setScore(0);
    scoreRef.current = 0;
    streakRef.current = 0;
    advanceLockRef.current = false;
    setStreak(0);
    setLives(maxLives);
    livesRef.current = maxLives;
    setIsGameOver(false);
    setIsVictory(false);
    balloonsRef.current = [];
    setBalloons([]);
    setPoppedBurst(null);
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
              <span>🎈 فرقعة البالونات (Balloon Pop)</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                {displayTitle}
              </span>
            </h1>
            <p className="text-[11px] text-text-muted font-bold">
              {isArticleMode
                ? 'فرقع البالون الذي يحمل أداة التعريف الصحيحة!'
                : 'فرقع البالون الذي يحمل الكلمة الألمانية المطابقة!'}
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-black">
            {Array.from({ length: maxLives }).map((_, i) => (
              <Heart
                key={i}
                className={`w-4 h-4 ${i < lives ? 'fill-rose-500 text-rose-500' : 'text-slate-300 dark:text-slate-700'}`}
              />
            ))}
          </div>

          {streak >= 2 && (
            <div className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-black animate-pulse">
              <Flame className="w-4 h-4 fill-amber-500" />
              <span>x{streak} كومبو!</span>
            </div>
          )}

          <div className="px-3.5 py-1.5 rounded-xl bg-primary text-white font-black text-xs shadow-xs">
            {score} نقطة
          </div>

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
        mode="balloon_pop"
        title="فرقعة البالونات (Balloon Pop)"
        subtitle={isArticleMode ? 'فرقع البالون الذي يحمل أداة التعريف الصحيحة!' : 'فرقع البالون الطائر الذي يحمل المفردة الألمانية الصحيحة!'}
        badgeText={`${targetIndex + 1} / ${items.length}`}
      />

      {/* Target Word Banner — no emoji: matching must use the word, not a picture. */}
      {targetItem && !isGameOver && !isVictory && (
        <div className="bg-gradient-to-r from-primary-soft/40 via-surface to-primary-soft/40 border-2 border-primary/40 rounded-2xl p-4 text-center space-y-1 shadow-sm">
          <span className="text-xs font-extrabold text-primary uppercase tracking-wider block">
            {isArticleMode
              ? `ما أداة التعريف الصحيحة؟ (${targetIndex + 1} من ${items.length})`
              : `المطلوب فرقعته الآن (${targetIndex + 1} من ${items.length}):`}
          </span>
          <div className="flex items-center justify-center gap-3">
            {isArticleMode ? (
              <>
                <h2 className="text-2xl sm:text-3xl font-black text-text-main font-mono" dir="ltr" lang="de">
                  {stripLeadingArticle(targetItem.german)}
                </h2>
                <span className="text-sm font-bold text-text-muted">
                  {getItemPromptText(targetItem, language)}
                </span>
              </>
            ) : (
              <h2 className="text-2xl sm:text-3xl font-black text-text-main">
                {getItemPromptText(targetItem, language)}
              </h2>
            )}
            <button
              type="button"
              onClick={() => speakGermanText(isArticleMode ? stripLeadingArticle(targetItem.german) : targetItem.german)}
              className="p-1.5 rounded-xl bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
              title="نطق الكلمة" aria-label={isRtl ? 'نطق الكلمة' : language === 'de' ? 'Wort aussprechen' : 'Pronounce the word'}
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sky Canvas for Floating Balloons */}
      <div className="relative flex-1 min-h-[360px] sm:min-h-[420px] bg-gradient-to-b from-sky-400/10 via-sky-200/5 to-surface border border-surface-border rounded-3xl overflow-hidden shadow-inner p-4">
        {/* Sky Clouds Decoration */}
        <div className="absolute top-4 left-6 text-4xl opacity-30 select-none pointer-events-none">☁️</div>
        <div className="absolute top-12 right-12 text-3xl opacity-20 select-none pointer-events-none">☁️</div>
        <div className="absolute top-28 left-1/3 text-2xl opacity-25 select-none pointer-events-none">✨</div>

        {/* Floating Balloons */}
        {!isGameOver &&
          !isVictory &&
          balloons.map((balloon) => {
            if (balloon.popped) return null;

            return (
              <div
                key={balloon.id}
                role="button"
                tabIndex={0}
                aria-label={isArticleMode && balloon.article ? balloon.article : balloon.item.german}
                onClick={() => handlePopBalloon(balloon)}
                onKeyDown={(e) => handleGameKeyActivate(e, () => handlePopBalloon(balloon))}
                style={{
                  left: `${balloon.xPercent}%`,
                  top: `${balloon.yPercent}%`,
                  transform: 'translate(-50%, -50%)'
                }}
                className={`absolute cursor-pointer transition-transform hover:scale-110 active:scale-95 z-20 flex flex-col items-center select-none`}
              >
                {/* Balloon Body */}
                <div
                  className={`w-20 sm:w-24 h-24 sm:h-28 rounded-full border-2 flex flex-col items-center justify-center p-2 text-center shadow-lg transition-all ${balloon.color}`}
                >
                  <span className="text-xs sm:text-sm font-black font-mono leading-tight tracking-tight break-words max-w-full">
                    {isArticleMode && balloon.article ? balloon.article : balloon.item.german}
                  </span>
                </div>
                {/* Balloon Knot & String */}
                <div className="w-2.5 h-2 bg-slate-400 rounded-b-sm -mt-0.5" />
                <div className="w-0.5 h-6 bg-slate-300/80 -mt-0.5" />
              </div>
            );
          })}

        {/* Pop Burst Flash Animation */}
        {poppedBurst && (
          <div
            style={{
              left: `${poppedBurst.x}%`,
              top: `${poppedBurst.y}%`,
              transform: 'translate(-50%, -50%)'
            }}
            className="absolute z-30 pointer-events-none flex flex-col items-center animate-scale-up"
          >
            <span className="text-4xl">{poppedBurst.correct ? '💥🎉' : '❌💨'}</span>
            <span
              className={`text-xs font-black px-2 py-0.5 rounded-lg text-white shadow-md ${
                poppedBurst.correct ? 'bg-emerald-500' : 'bg-red-500'
              }`}
            >
              {poppedBurst.text}
            </span>
          </div>
        )}

        {/* Victory Screen */}
        {isVictory && (
          <div className="absolute inset-0 bg-surface/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4 animate-scale-up z-40">
            <SharedVictoryTrophyArt className="w-24 h-24 rounded-3xl shadow-xl border border-amber-400/30" />
            <h2 className="text-2xl sm:text-3xl font-black text-text-main">
              مبروك يا بطل! فرقعت كل البالونات بنجاح! 🎈🎉
            </h2>
            <p className="text-sm font-bold text-text-muted">
              {lives < maxLives ? (
                <>
                  جمعت <span className="text-primary font-black text-base">{score}</span> نقطة! 🎈
                </>
              ) : (
                <>
                  جمعت <span className="text-primary font-black text-base">{score}</span> نقطة بدون أخطاء!
                </>
              )}
            </p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleRestart}
                className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-sm shadow-md hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العب مرة أخرى</span>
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
          <div className="absolute inset-0 bg-surface/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center space-y-4 animate-scale-up z-40">
            <div className="text-5xl">💔</div>
            <h2 className="text-xl sm:text-2xl font-black text-text-main">
              انتهت المحاولات! لا بأس يا بطل
            </h2>
            <p className="text-xs sm:text-sm font-bold text-text-muted">
              حاول التركيز على الكلمات الألمانية وفرقعة البالون الصحيح. نتيجتك: {score} نقطة.
            </p>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleRestart}
                className="px-6 py-3 bg-primary text-white rounded-2xl font-black text-sm shadow-md hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة المحاولة</span>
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
    </div>
  );
};
