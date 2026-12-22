import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LernstudioSet,
  LernstudioTheme,
  LernstudioItem,
  LernstudioGameCompletionPayload
} from '../../../types/lernstudio';
import { playLernstudioSound, playGermanVoiceFeedback, isGameAudioEnabled } from '../../../utils/lernstudioAudioUtils';
import {
  computeWholeDeckAccuracy,
  decideHeartsOutGameEnd,
  computeWordNinjaMaxScore,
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
import { GameSetupConfig } from '../LernstudioGameSetupScreen';
import {
  ArrowLeft,
  RotateCcw,
  Trophy,
  Volume2,
  Heart,
  Flame,
  Sparkles,
  Zap,
  Bomb,
  Swords,
  ShieldAlert
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  gameConfig?: GameSetupConfig;
  onGameComplete?: (result: LernstudioGameCompletionPayload) => void;
  onBack: () => void;
}

/** Normalized German for choice dedupe: article-stripped, lowercased, single-spaced. */
const normalizeGermanChoice = (german: string) =>
  german
    .replace(/^(der|die|das)\s+/i, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

interface FloatingFruit {
  id: string;
  item?: LernstudioItem;
  text: string;
  emoji?: string;
  isBomb?: boolean;
  isBonus?: boolean;
  isTarget: boolean;
  x: number; // percentage (10 to 85)
  y: number; // percentage (10 to 80)
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  colorClass: string;
  isSliced: boolean;
}

const FRUIT_COLORS = [
  'from-amber-500 to-orange-600 border-amber-300 text-white',
  'from-emerald-500 to-teal-600 border-emerald-300 text-white',
  'from-purple-600 to-indigo-700 border-purple-300 text-white',
  'from-rose-500 to-pink-600 border-rose-300 text-white',
  'from-cyan-500 to-blue-600 border-cyan-300 text-white'
];

export const LernstudioWordNinjaGame: React.FC<Props> = ({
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
  const speedMultiplier = difficulty === 'hard' ? 1.45 : difficulty === 'easy' ? 0.7 : 1;
  const maxLives = difficulty === 'easy' ? 4 : difficulty === 'hard' ? 2 : 3;

  const rawItems = useMemo(() => getSetPlayableItems(set), [set]);
  const items = useMemo(() => {
    const count = gameConfig?.questionCount && gameConfig.questionCount > 0 ? gameConfig.questionCount : rawItems.length;
    return buildSeededSessionDeck(rawItems, count, `${set.id}::ninja::${sessionNonce}`);
  }, [rawItems, set.id, gameConfig?.questionCount, sessionNonce]);

  const { triggerSparkles, triggerScorePopup, triggerCelebration, EffectsOverlay, SettingsBar } = useGameEffects(language);

  // Game Progress
  const [currentTargetIndex, setCurrentTargetIndex] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [lives, setLives] = useState<number>(maxLives);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [isVictory, setIsVictory] = useState<boolean>(false);
  const [slashPoints, setSlashPoints] = useState<{ x: number; y: number }[]>([]);
  const isMouseDownRef = useRef<boolean>(false);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const completedRef = useRef(false);
  const correctRef = useRef(0);
  const wrongRef = useRef(0);
  // L18 (2026-12-06): mirror of the score state — the bomb game-over branch
  // runs inside a setLives updater and must report the score as of THIS
  // slice, not the render closure's (possibly one slice stale) `score`.
  const scoreRef = useRef(0);
  // S7-62: synchronous slice guards — fruit.isSliced/combo from the render
  // closure lag a fast double-slice, double-counting score and attempts.
  const slicedFruitIdsRef = useRef<Set<string>>(new Set());
  const comboRef = useRef(0);
  const advanceLockRef = useRef(false);

  useEffect(() => {
    return () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
      stopGermanSpeech();
    };
  }, []);

  const safeTimeout = (fn: () => void, ms: number) => {
    const tid = setTimeout(fn, ms);
    timeoutsRef.current.push(tid);
    return tid;
  };

  // Floating Fruits on Canvas
  const [fruits, setFruits] = useState<FloatingFruit[]>([]);
  const targetItem: LernstudioItem | undefined = items[currentTargetIndex % Math.max(1, items.length)];

  // FIX165: No auto-pronunciation of the target (same P0 language
  // bypass removed from BalloonPop/BasketCatch) — the prompt shows the
  // meaning and the fruits carry German words, so auto-speaking the
  // target let the child sound-match instead of reading/recalling.
  // Manual speaker button + post-correct pronunciation remain.

  // Spawn new wave of floating fruits whenever target changes
  useEffect(() => {
    if (isGameOver || isVictory || !targetItem || !items.length) return;

    const rng = createSeededRandom(`${set.id}::ninja_wave::${sessionNonce}::${currentTargetIndex}`);
    // Dedupe decoys by normalized German text, not just id: the same word
    // must never appear as two different fruits.
    const decoyCount = difficulty === 'hard' ? 4 : 3;
    const seenGerman = new Set<string>([normalizeGermanChoice(targetItem.german)]);
    const decoys: LernstudioItem[] = [];
    for (const it of seededShuffle(
      rawItems.filter((x) => x.id !== targetItem.id),
      rng
    )) {
      const key = normalizeGermanChoice(it.german);
      if (!key || seenGerman.has(key)) continue;
      seenGerman.add(key);
      decoys.push(it);
      if (decoys.length >= decoyCount) break;
    }

    const newWave: FloatingFruit[] = [];

    // Target fruit
    newWave.push({
      id: `target-${currentTargetIndex}-${sessionNonce}`,
      item: targetItem,
      text: targetItem.german,
      emoji: targetItem.emoji || '🎯',
      isTarget: true,
      x: 20 + rng() * 60,
      y: 20 + rng() * 50,
      vx: (rng() - 0.5) * 0.42 * speedMultiplier,
      vy: (rng() - 0.5) * 0.42 * speedMultiplier,
      rotation: (rng() - 0.5) * 20,
      vRot: (rng() - 0.5) * 1.5,
      colorClass: FRUIT_COLORS[Math.floor(rng() * FRUIT_COLORS.length)],
      isSliced: false
    });

    // Decoy fruits
    decoys.forEach((decoy, i) => {
      newWave.push({
        id: `decoy-${i}-${currentTargetIndex}-${sessionNonce}`,
        item: decoy,
        text: decoy.german,
        emoji: decoy.emoji || '🍏',
        isTarget: false,
        x: 20 + rng() * 60,
        y: 15 + rng() * 60,
        vx: (rng() - 0.5) * 0.42 * speedMultiplier,
        vy: (rng() - 0.5) * 0.42 * speedMultiplier,
        rotation: (rng() - 0.5) * 20,
        vRot: (rng() - 0.5) * 1.5,
        colorClass: FRUIT_COLORS[(i + 1) % FRUIT_COLORS.length],
        isSliced: false
      });
    });

    // Occasional Bomb (scaled by difficulty)
    const bombChance = difficulty === 'hard' ? 0.55 : difficulty === 'easy' ? 0.2 : 0.35;
    if (rng() < bombChance) {
      newWave.push({
        id: `bomb-${currentTargetIndex}-${sessionNonce}`,
        text: 'قنبلة 💣',
        emoji: '💣',
        isBomb: true,
        isTarget: false,
        x: 25 + rng() * 50,
        y: 20 + rng() * 50,
        vx: (rng() - 0.5) * 0.35 * speedMultiplier,
        vy: (rng() - 0.5) * 0.35 * speedMultiplier,
        rotation: 0,
        vRot: (rng() - 0.5) * 2,
        colorClass: 'from-zinc-900 to-black border-red-500 text-red-400',
        isSliced: false
      });
    }

    setFruits(newWave);
  }, [currentTargetIndex, isGameOver, isVictory, targetItem, items.length, rawItems, set.id, sessionNonce, difficulty, speedMultiplier]);

  // Gentle float motion loop
  useEffect(() => {
    if (isGameOver || isVictory) return;

    const covered = createGameCoveredCache();
    const interval = setInterval(() => {
      // Mobile08: pause float motion while covered/hidden.
      if (covered()) return;
      setFruits((prev) =>
        prev.map((f) => {
          if (f.isSliced) return f;

          let nextX = f.x + f.vx;
          let nextY = f.y + f.vy;
          let nextVx = f.vx;
          let nextVy = f.vy;

          // Bounce off boundary walls
          if (nextX <= 18 || nextX >= 82) nextVx = -nextVx;
          if (nextY <= 12 || nextY >= 78) nextVy = -nextVy;

          return {
            ...f,
            x: Math.max(18, Math.min(82, nextX)),
            y: Math.max(12, Math.min(78, nextY)),
            vx: nextVx,
            vy: nextVy,
            rotation: f.rotation + f.vRot
          };
        })
      );
    }, 40);

    return () => clearInterval(interval);
  }, [isGameOver, isVictory]);

  const reportResultOnce = (finalScore: number, passed: boolean) => {
    if (completedRef.current || !onGameComplete) return;
    completedRef.current = true;
    // Army24 #9: stored accuracy is whole-deck, not answered-only.
    const accuracy = computeWholeDeckAccuracy(correctRef.current, correctRef.current + wrongRef.current, items.length);
    onGameComplete({
      gameMode: 'word_ninja',
      score: finalScore,
      maxScore: computeWordNinjaMaxScore(items.length),
      accuracy,
      passed,
      difficulty
    });
  };

  // Slash / Slice handler
  const handleSliceFruit = (fruit: FloatingFruit) => {
    if (
      fruit.isSliced ||
      slicedFruitIdsRef.current.has(fruit.id) ||
      advanceLockRef.current ||
      isGameOver ||
      isVictory
    ) {
      return;
    }
    slicedFruitIdsRef.current.add(fruit.id);

    // Mark as sliced
    setFruits((prev) =>
      prev.map((f) => (f.id === fruit.id ? { ...f, isSliced: true } : f))
    );

    if (fruit.isBomb) {
      wrongRef.current += 1;
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('powerup_boom');
      comboRef.current = 0;
      setCombo(0);
      setLives((prev) => {
        const next = prev - 1;
        if (next <= 0) {
          // R15-17: hearts-out still wins at >=60% accuracy.
          const end = decideHeartsOutGameEnd(correctRef.current, correctRef.current + wrongRef.current, items.length);
          if (end.showVictory) {
            setIsVictory(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('victory');
            if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('victory');
          } else {
            setIsGameOver(true);
          }
          // L18: scoreRef is current as of this slice; the `score` state
          // in this closure can lag one slice behind.
          reportResultOnce(scoreRef.current, end.passed);
        }
        return Math.max(0, next);
      });
      return;
    }

    if (fruit.isTarget) {
      correctRef.current += 1;
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('slice');
      if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('correct');
      triggerSparkles(fruit.x, fruit.y, '#10b981');
      if (isGameAudioEnabled(gameConfig?.enableAudio) && fruit.item?.german) {
        speakGermanText(fruit.item.german);
      }

      advanceLockRef.current = true;
      const nextCombo = comboRef.current + 1;
      comboRef.current = nextCombo;
      setCombo(nextCombo);
      setMaxCombo((prev) => Math.max(prev, nextCombo));
      const pointsAdded = 20 * Math.min(4, nextCombo);
      triggerScorePopup(`+${pointsAdded} 🥷`, fruit.x, Math.max(12, fruit.y - 8), 'positive');
      const nextScore = scoreRef.current + pointsAdded;
      setScore(nextScore);
      scoreRef.current = nextScore;

      // Check if finished whole set
      if (currentTargetIndex + 1 >= items.length) {
        safeTimeout(() => {
          // OLD-12: victory gated on first-attempt accuracy >= 60%.
          const end = decideTemplateGameEnd(computeWholeDeckAccuracy(correctRef.current, correctRef.current + wrongRef.current, items.length));
          if (end.showVictory) {
            setIsVictory(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('victory');
            if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('victory');
            triggerCelebration('نينجا الكلمات الأسطوري! 🥷✨', `النتيجة: ${nextScore} نقطة`);
          } else {
            setIsGameOver(true);
            if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
          }
          reportResultOnce(nextScore, end.passed);
        }, 600);
      } else {
        safeTimeout(() => {
          advanceLockRef.current = false;
          setCurrentTargetIndex((idx) => idx + 1);
        }, 500);
      }
    } else {
      wrongRef.current += 1;
      if (isGameAudioEnabled(gameConfig?.enableSoundFx)) playLernstudioSound('wrong');
      if (isGameAudioEnabled(gameConfig?.enableAudio)) playGermanVoiceFeedback('wrong');
      comboRef.current = 0;
      setCombo(0);
    }
  };

  const restartGame = () => {
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    completedRef.current = false;
    correctRef.current = 0;
    wrongRef.current = 0;
    scoreRef.current = 0;
    comboRef.current = 0;
    slicedFruitIdsRef.current = new Set();
    advanceLockRef.current = false;
    setSessionNonce((n) => n + 1);
    setCurrentTargetIndex(0);
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setLives(maxLives);
    setIsGameOver(false);
    setIsVictory(false);
    setFruits([]);
  };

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
            <span className="text-2xl">🥷</span>
            <div>
              <h1 className="text-sm sm:text-base font-black text-text-main">
                {t.wordNinjaTitle}
              </h1>
              <p className="text-[11px] text-text-muted font-bold truncate">
                {displayTitle} • الكلمة {currentTargetIndex + 1} من {items.length}
              </p>
            </div>
          </div>
        </div>

        {/* Stats & Lives */}
        <div className="flex items-center gap-3 flex-wrap">
          <SettingsBar />
          {/* Combo Indicator */}
          {combo > 1 && (
            <div className="px-3 py-1 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/30 text-xs font-black flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 fill-current" />
              <span>{combo}x كومبو!</span>
            </div>
          )}

          {/* Score */}
          <div className="px-3 py-1 bg-surface-hover rounded-xl border border-surface-border text-xs font-black">
            <span>{score} نقطة</span>
          </div>

          {/* Hearts / Lives */}
          <div className="flex items-center gap-1 bg-surface-hover px-2.5 py-1 rounded-xl border border-surface-border">
            {Array.from({ length: maxLives }, (_, i) => i + 1).map((heart) => (
              <Heart
                key={heart}
                className={`w-4 h-4 transition-all ${
                  heart <= lives
                    ? 'text-rose-500 fill-rose-500 scale-100'
                    : 'text-text-muted opacity-30 scale-75'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={restartGame}
            className="p-2 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl border border-surface-border transition-all cursor-pointer min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
            title="إعادة اللعبة" aria-label={isRtl ? 'إعادة اللعبة' : language === 'de' ? 'Spiel neu starten' : 'Restart game'}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <GameStageBanner
        mode="word_ninja"
        title={t.wordNinjaTitle}
        subtitle={`${displayTitle} • اقطع فواكه الكلمات الصحيحة بسيف النينجا وتجنب القنابل!`}
        badgeText={`🥷 ${score} نقطة`}
      />

      {/* Target Mission Banner */}
      <div className="bg-surface/90 backdrop-blur-sm p-4 sm:p-5 rounded-2xl border border-primary/30 shadow-xs flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-3xl shadow-inner">
            {targetItem?.emoji || '🥷'}
          </div>
          <div>
            <div className="text-[11px] font-black text-primary uppercase tracking-wider">
              المطلوب تقطيعه بسيف النينجا 🗡️:
            </div>
            <div className="text-base sm:text-xl font-black text-text-main flex items-center gap-2">
              <span>{getItemPromptText(targetItem, language)}</span>
            </div>
          </div>
        </div>

        {targetItem?.german && (
          <button
            type="button"
            onClick={() => speakGermanText(targetItem.german)}
            className="px-3.5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5 active:scale-95"
          >
            <Volume2 className="w-4 h-4 animate-pulse" />
            <span>نطق الكلمة</span>
          </button>
        )}
      </div>

      {/* Ninja Dojo Slicing Arena */}
      <div className="relative min-h-[460px] sm:min-h-[500px] bg-gradient-to-b from-stone-900 via-zinc-950 to-stone-900 rounded-3xl border border-surface-border shadow-inner overflow-hidden select-none cursor-crosshair">
        {/* Dojo Tatami / Bamboo Ambient Background */}
        <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none" />

        {/* Floating Slicable Fruits & Bombs */}
        {!isGameOver && !isVictory && (
          <>
            {fruits.map((fruit) => {
              if (fruit.isSliced) {
                // Sliced in half animation
                return (
                  <div
                    key={fruit.id}
                    className="absolute pointer-events-none transition-all duration-700 ease-out"
                    style={{
                      left: `${fruit.x}%`,
                      top: `${fruit.y}%`,
                      transform: 'translate(-50%, -50%)'
                    }}
                  >
                    <div className="flex items-center gap-3 animate-ping opacity-60">
                      <span className="text-3xl">✨</span>
                      <span className="text-rose-400 font-black text-sm">SLICED!</span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={fruit.id}
                  role="button"
                  tabIndex={0}
                  aria-label={fruit.text}
                  onClick={() => handleSliceFruit(fruit)}
                  onKeyDown={(e) => handleGameKeyActivate(e, () => handleSliceFruit(fruit))}
                  onTouchStart={() => handleSliceFruit(fruit)}
                  className={`absolute p-3 sm:p-4 rounded-2xl border shadow-lg cursor-pointer transform -translate-x-1/2 -translate-y-1/2 transition-all hover:scale-110 active:scale-95 group select-none bg-gradient-to-br ${fruit.colorClass}`}
                  style={{
                    left: `${fruit.x}%`,
                    top: `${fruit.y}%`,
                    transform: `translate(-50%, -50%) rotate(${fruit.rotation}deg)`
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-2xl sm:text-3xl select-none filter drop-shadow">
                      {fruit.emoji}
                    </span>
                    <span className="text-xs sm:text-sm font-black tracking-wide font-mono" dir="ltr">
                      {fruit.text}
                    </span>
                  </div>

                  {/* Ninja Katana Sheen Hover Glow */}
                  <div className="absolute inset-0 rounded-2xl bg-white/20 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                </div>
              );
            })}
          </>
        )}

        {/* Game Over Screen */}
        {isGameOver && (
          <div className="absolute inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-20">
            <div className="max-w-md w-full bg-surface p-6 rounded-3xl border border-surface-border text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 rounded-3xl bg-rose-500/10 text-rose-500 border border-rose-500/20 mx-auto flex items-center justify-center text-3xl shadow-inner">
                💥
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-text-main">
                انتهت المحاولات!
              </h2>
              <p className="text-xs font-bold text-text-muted">
                احذر من القنابل والكلمات الخاطئة في المرة القادمة!
              </p>

              <div className="p-3 bg-surface-hover rounded-2xl border border-surface-border text-center">
                <div className="text-xs font-bold text-text-muted">مجموع النقاط المحققة</div>
                <div className="text-2xl font-black text-primary">{score} نقطة</div>
                <div className="text-[11px] text-text-muted mt-0.5">أعلى كومبو: {maxCombo}x 🔥</div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={restartGame}
                  className="flex-1 py-3 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>محاولة جديدة</span>
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="py-3 px-4 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer min-h-[44px]"
                >
                  بوابة الألعاب
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Victory Screen */}
        {isVictory && (
          <div className="absolute inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-20">
            <div className="max-w-md w-full bg-surface p-6 rounded-3xl border border-surface-border text-center space-y-4 shadow-2xl">
              <div className="flex justify-center">
                <SharedVictoryTrophyArt className="w-28 h-28 rounded-3xl shadow-xl border-2 border-amber-400/50" />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-text-main">
                نينجا الكلمات الأسطوري! 🥷✨
              </h2>
              <p className="text-xs font-bold text-text-muted">
                أحسنت! قطعت جميع كلمات المجموعة بدقة وسرعة نينجا فائقة!
              </p>

              <div className="p-4 bg-surface-hover rounded-2xl border border-surface-border space-y-1">
                <div className="text-xs font-bold text-text-muted">النتيجة النهائية</div>
                <div className="text-3xl font-black text-amber-500">{score} نقطة</div>
                <div className="text-xs font-bold text-emerald-500">أعلى كومبو متتالي: {maxCombo}x 🔥</div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={restartGame}
                  className="flex-1 py-3 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>اللعب مرة أخرى</span>
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="py-3 px-4 bg-surface-hover hover:bg-surface-border text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer min-h-[44px]"
                >
                  بوابة الألعاب
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
