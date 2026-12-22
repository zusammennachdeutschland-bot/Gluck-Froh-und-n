import React from 'react';
import { homeworkFlagValue } from '../homeworkStorageSync';
import { LernstudioSet, LernstudioTheme, LernstudioGameMode } from '../../types/lernstudio';
import {
  isArticleGameSupported,
  extractSortingItems,
  getGameCompatibilityForSet
} from '../lernstudioQuestionAdapter';
import { hasGrammarContent, getGrammarLessonExercises } from '../grammarEngine';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../utils/lernstudioTranslations';
import { GameThumbnailArt } from './GameArtAssets';
import { GameSettingsControls } from './effects/GameEffectsOverlay';
import {
  ArrowLeft,
  Gamepad2,
  Users,
  User,
  Play
} from 'lucide-react';

interface Props {
  set: LernstudioSet;
  activeTheme: LernstudioTheme;
  language?: string;
  onBack: () => void;
  onSelectGame: (gameMode: LernstudioGameMode) => void;
}

interface GameItemConfig {
  id: LernstudioGameMode;
  titleKey: keyof ReturnType<typeof getLernstudioTranslations>;
  emoji: string;
  category: 'team' | 'solo';
  categoryKey: keyof ReturnType<typeof getLernstudioTranslations>;
  requiresArticles?: boolean;
}

export const LernstudioGamesPortalView: React.FC<Props> = ({
  set,
  activeTheme,
  language = 'ar',
  onBack,
  onSelectGame
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const isArticleSupported = isArticleGameSupported(set);
  const sortingItems = extractSortingItems(set.items || []);
  const displayTitle = getLocalizedSetTitle(set, language);
  const hasGrammar = hasGrammarContent(set);
  const grammarExerciseCount = getGrammarLessonExercises(set).length;
  const itemsCount = set.items?.length || 0;

  const teamGames: GameItemConfig[] = [
    {
      id: 'classroom',
      titleKey: 'classroomQuizTitle',
      emoji: '🏆',
      category: 'team',
      categoryKey: 'classroomQuizCategory'
    },
    {
      id: 'tug_of_war',
      titleKey: 'tugOfWarTitle',
      emoji: '🪢',
      category: 'team',
      categoryKey: 'tugOfWarCategory'
    },
    {
      id: 'wheel',
      titleKey: 'wheelGameTitle',
      emoji: '🎡',
      category: 'team',
      categoryKey: 'wheelGameCategory'
    },
    {
      id: 'race',
      titleKey: 'raceGameTitle',
      emoji: '🏎️',
      category: 'team',
      categoryKey: 'raceGameCategory'
    },
    {
      id: 'team_auction',
      titleKey: 'teamAuctionTitle',
      emoji: '🔨',
      category: 'team',
      categoryKey: 'teamAuctionCategory'
    },
    {
      id: 'space_fleet',
      titleKey: 'spaceFleetTitle',
      emoji: '🌌',
      category: 'team',
      categoryKey: 'spaceFleetCategory'
    },
    {
      id: 'tower_architects',
      titleKey: 'towerArchitectsTitle',
      emoji: '🏰',
      category: 'team',
      categoryKey: 'towerArchitectsCategory'
    },
    {
      id: 'space_defense',
      titleKey: 'spaceDefenseTitle',
      emoji: '🛸',
      category: 'team',
      categoryKey: 'spaceDefenseCategory'
    },
    {
      id: 'tictactoe',
      titleKey: 'tictactoeTitle',
      emoji: '❌⭕',
      category: 'team',
      categoryKey: 'tictactoeCategory'
    },
    {
      id: 'ultimate_tictactoe',
      titleKey: 'ultimateTictactoeTitle',
      emoji: '👑',
      category: 'team',
      categoryKey: 'ultimateTictactoeCategory'
    },
    {
      id: 'sentence_builder',
      titleKey: 'teamSentenceTitle',
      emoji: '✍️',
      category: 'team',
      categoryKey: 'teamSentenceCategory'
    },
    {
      id: 'island_crossing',
      titleKey: 'islandCrossingTitle',
      emoji: '🏝️',
      category: 'team',
      categoryKey: 'islandCrossingCategory'
    },
    {
      id: 'puzzle_masters',
      titleKey: 'puzzleMastersTitle',
      emoji: '🧩',
      category: 'team',
      categoryKey: 'puzzleMastersCategory'
    },
    {
      id: 'target_attack',
      titleKey: 'targetAttackTitle',
      emoji: '🎯',
      category: 'team',
      categoryKey: 'targetAttackCategory'
    },
    {
      id: 'whats_in_box',
      titleKey: 'whatsInBoxTitle',
      emoji: '📦',
      category: 'team',
      categoryKey: 'whatsInBoxCategory'
    },
    {
      id: 'pit_stop',
      titleKey: 'pitStopTitle',
      emoji: '🏁',
      category: 'team',
      categoryKey: 'pitStopCategory'
    },
  ];

  const soloGames: GameItemConfig[] = [
    {
      id: 'rocket_countdown',
      titleKey: 'rocketCountdownTitle',
      emoji: '🚀',
      category: 'solo',
      categoryKey: 'rocketCountdownCategory'
    },
    {
      id: 'bridge_builder',
      titleKey: 'bridgeBuilderTitle',
      emoji: '🌉',
      category: 'solo',
      categoryKey: 'bridgeBuilderCategory'
    },
    {
      id: 'submarine_explore',
      titleKey: 'submarineExploreTitle',
      emoji: '🌊',
      category: 'solo',
      categoryKey: 'submarineExploreCategory'
    },
    {
      id: 'robot_repair',
      titleKey: 'robotRepairTitle',
      emoji: '🤖',
      category: 'solo',
      categoryKey: 'robotRepairCategory'
    },
    {
      id: 'color_master',
      titleKey: 'colorMasterTitle',
      emoji: '🎨',
      category: 'solo',
      categoryKey: 'colorMasterCategory'
    },
    {
      id: 'factory_machine',
      titleKey: 'factoryMachineTitle',
      emoji: '🏭',
      category: 'solo',
      categoryKey: 'factoryMachineCategory'
    },
    {
      id: 'vending_machine',
      titleKey: 'vendingMachineTitle',
      emoji: '🥤',
      category: 'solo',
      categoryKey: 'vendingMachineCategory'
    },
    {
      id: 'word_rhythm',
      titleKey: 'wordRhythmTitle',
      emoji: '🎵',
      category: 'solo',
      categoryKey: 'wordRhythmCategory'
    },
    {
      id: 'word_wash',
      titleKey: 'wordWashTitle',
      emoji: '🧼',
      category: 'solo',
      categoryKey: 'wordWashCategory'
    },
    {
      id: 'follow_clues',
      titleKey: 'followCluesTitle',
      emoji: '🔍',
      category: 'solo',
      categoryKey: 'followCluesCategory'
    },
    {
      id: 'word_ninja',
      titleKey: 'wordNinjaTitle',
      emoji: '🥷',
      category: 'solo',
      categoryKey: 'wordNinjaCategory'
    },
    {
      id: 'balloon_pop',
      titleKey: 'balloonPopTitle',
      emoji: '🎈',
      category: 'solo',
      categoryKey: 'balloonPopCategory'
    },
    {
      id: 'whack_a_mole',
      titleKey: 'whackAMoleTitle',
      emoji: '🔨',
      category: 'solo',
      categoryKey: 'whackAMoleCategory'
    },
    {
      id: 'basket_catch',
      titleKey: 'basketCatchTitle',
      emoji: '🧺',
      category: 'solo',
      categoryKey: 'basketCatchCategory'
    },
    {
      id: 'word_detective',
      titleKey: 'wordDetectiveTitle',
      emoji: '🕵️‍♂️',
      category: 'solo',
      categoryKey: 'wordDetectiveCategory'
    },
    {
      id: 'sorting',
      titleKey: 'sortingGameTitle',
      emoji: '📦',
      category: 'solo',
      categoryKey: 'sortingGameCategory',
      requiresArticles: true
    },
    {
      id: 'memory',
      titleKey: 'memoryGameTitle',
      emoji: '🃏',
      category: 'solo',
      categoryKey: 'memoryGameCategory'
    },
    {
      id: 'game',
      titleKey: 'comprehensivePracticeTitle',
      emoji: '🎯',
      category: 'solo',
      categoryKey: 'comprehensivePracticeCategory'
    },
    {
      id: 'solo_sentence',
      titleKey: 'soloSentenceTitle',
      emoji: '✍️',
      category: 'solo',
      categoryKey: 'soloSentenceCategory'
    }
  ];

  const adaptedBadgeText =
    language === 'de' ? 'Grammatik-Modus' : language === 'en' ? 'Grammar Adapted' : 'متكيفة للقواعد';

  return (
    <div
      className="min-h-[85vh] p-2 sm:p-4 rounded-2xl space-y-4 select-none transition-all bg-background text-text-main"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Top Bar Header */}
      <div className="bg-surface p-3 sm:p-3.5 rounded-xl border border-surface-border shadow-xs flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg bg-surface-hover text-text-main hover:bg-surface hover:text-primary transition-colors cursor-pointer border border-surface-border inline-flex items-center gap-1.5 text-xs font-bold shrink-0 min-h-[44px] min-w-[44px]"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            <span>{t.gamesPortalBack}</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <Gamepad2 className="w-5 h-5 text-primary shrink-0" />
            <h1 className="text-sm sm:text-base font-bold text-text-main truncate min-w-0">
              {t.gamesPortalTitle}
            </h1>
            <span className="text-xs font-bold text-primary truncate min-w-0 max-w-full">
              · {displayTitle}
            </span>
            <span className="text-xs text-text-muted min-w-0 break-words">
              {itemsCount > 0 && hasGrammar
                ? `(${itemsCount} ${t.vocabularyCount} + ${grammarExerciseCount} ${language === 'ar' ? 'تمرين' : language === 'de' ? 'Übungen' : 'exercises'})`
                : hasGrammar && itemsCount === 0
                ? `(${grammarExerciseCount} ${language === 'ar' ? 'تمرين قواعد' : language === 'de' ? 'Grammatik-Übungen' : 'grammar exercises'})`
                : `(${itemsCount} ${t.vocabularyCount})`}
            </span>
          </div>
        </div>

        {/* Game Settings Controls (Sound + FX Intensity) */}
        <GameSettingsControls />
      </div>

      {set.setKind === 'verb_group' && (
        <div className="px-4 py-2.5 rounded-xl bg-primary/10 border border-primary/25 text-xs font-bold text-primary flex items-center justify-between gap-2 flex-wrap">
          <span>
            {language === 'ar'
              ? '🔤 مجموعة أفعال موحدة (Präsens & Verb im Satz): متاحة في جميع الألعاب والتصريف، بينما لعبة فرز الأدوات (der/die/das) مخصصة لمجموعات الأسماء فقط.'
              : '🔤 Unified Verb Set: Verb conjugation & sentence games are active across classroom and arcade modes. Article sorting is disabled because verbs have no der/die/das articles.'}
          </span>
        </div>
      )}

      {(set.setKind === 'grammar' || (set.setKind === 'mixed' && hasGrammar)) && (
        <div className="px-4 py-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-xs font-bold text-indigo-600 dark:text-indigo-300 flex items-center justify-between gap-2 flex-wrap">
          <span>
            {language === 'ar'
              ? set.setKind === 'grammar'
                ? '📘 مجموعة قواعد متكاملة: الألعاب المتوافقة تعتمد على تمارين وأمثلة القاعدة، بينما يتم تعطيل الألعاب الخاصة بالأسماء أو الحروف غير المناسبة تلقائياً مع توضيح السبب.'
                : '🧩 مجموعة مختلطة (مفردات + قواعد): جميع ألعاب المفردات والقواعد متاحة ويمكنك التبديل بين التمارين والمفردات داخل اللعب.'
              : language === 'de'
              ? set.setKind === 'grammar'
                ? '📘 Grammatik-Set: Kompatible Spiele nutzen automatisch die Grammatikübungen & Beispielsätze dieses Sets.'
                : '🧩 Gemischtes Set (Wortschatz + Grammatik): Alle passenden Wort- und Grammatikspiele sind aktiv.'
              : set.setKind === 'grammar'
              ? '📘 Grammar Set: Compatible games automatically run on this lesson’s grammar exercises and examples. Word-only modes stay disabled with clear reasons.'
              : '🧩 Mixed Set (Vocabulary + Grammar): Both vocabulary and grammar exercises power classroom and arcade modes.'}
          </span>
        </div>
      )}

      {/* Main Container */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Section 1: Team & Classroom Contests */}
        <div className="bg-surface p-4 rounded-xl border border-surface-border space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between border-b border-surface-border pb-3">
            <div className="flex items-center gap-2">
              <span className="text-lg">🏆</span>
              <div>
                <h2 className="text-sm font-bold text-text-main">
                  {t.teamContestsSection}
                </h2>
                <p className="text-xs text-text-muted">
                  {language === 'ar' ? 'ألعاب حماسية جماعية للفرق والسبورة الذكية' : language === 'de' ? 'Spannende Gruppenspiele für Teams und Smartboard' : 'Exciting group games for teams and smartboard'}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-amber-500">
              {t.teamLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {teamGames.map((game) => {
              const compat = getGameCompatibilityForSet(game.id, set, language);
              const isDisabled = !compat.isPlayable;

              return (
                <div
                  key={game.id}
                  onClick={() => {
                    if (!isDisabled) onSelectGame(game.id);
                  }}
                  title={compat.localizedReason}
                  className={`group p-3 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-3 overflow-hidden relative ${
                    isDisabled
                      ? 'bg-surface/40 border-surface-border/50 opacity-60 cursor-not-allowed'
                      : 'bg-surface hover:bg-surface-hover border-surface-border hover:border-primary/50 cursor-pointer shadow-xs'
                  }`}
                >
                  {/* Thumbnail Header */}
                  <div className="w-full h-28 rounded-lg overflow-hidden bg-background relative shrink-0 border border-surface-border">
                    <GameThumbnailArt gameId={game.id} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    <span className="absolute top-2 end-2 px-2 py-0.5 rounded text-[10px] font-bold bg-black/60 text-white backdrop-blur-xs flex items-center gap-1">
                      <span>{game.emoji}</span>
                      <span>{t.teamLabel}</span>
                    </span>
                    {!isDisabled && compat.status === 'adapted' && (
                      <span className="absolute bottom-2 start-2 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600/85 text-white backdrop-blur-xs">
                        📘 {adaptedBadgeText}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 space-y-1">
                    <h3 className={`text-xs sm:text-sm font-bold truncate ${isDisabled ? 'text-text-muted' : 'text-text-main group-hover:text-primary transition-colors'}`}>
                      {t[game.titleKey]}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-text-muted font-medium">
                      <Users className="w-3 h-3 text-amber-500 shrink-0" />
                      <span className="truncate">{t[game.categoryKey]}</span>
                    </div>
                    {isDisabled && (
                      <p className="text-[10px] font-bold text-rose-500 line-clamp-2">
                        {compat.localizedReason}
                      </p>
                    )}
                  </div>

                  {/* Button */}
                  {isDisabled ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 px-3 rounded-lg text-xs font-bold text-text-muted bg-surface-hover border border-surface-border cursor-not-allowed shrink-0 min-h-[44px]"
                    >
                      {t.unavailableBtn}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectGame(game.id);
                      }}
                      className="w-full py-2 px-3 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 bg-primary hover:bg-primary-hover text-white transition-colors shadow-xs min-h-[44px]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t.startBtn}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Section 2: Solo & Practice Games */}
        <div className="bg-surface p-4 rounded-xl border border-surface-border space-y-3.5 shadow-xs">
          <div className="flex items-center justify-between border-b border-surface-border pb-3">
            <div className="flex items-center gap-2">
              <span className="text-lg">🎯</span>
              <div>
                <h2 className="text-sm font-bold text-text-main">
                  {t.soloPracticeSection}
                </h2>
                <p className="text-xs text-text-muted">
                  {language === 'ar' ? 'تمارين تفاعلية وتدريب فردي ممتع' : language === 'de' ? 'Interaktive Übungen und unterhaltsames Einzeltraining' : 'Interactive exercises and fun individual practice'}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-emerald-500">
              {t.soloLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {soloGames.map((game) => {
              const compat = getGameCompatibilityForSet(game.id, set, language);
              const isDisabled = !compat.isPlayable || (homeworkFlagValue((game as any).requiresArticles) === true && !isArticleSupported);

              return (
                <div
                  key={game.id}
                  onClick={() => {
                    if (!isDisabled) onSelectGame(game.id);
                  }}
                  title={compat.localizedReason}
                  className={`group p-3 rounded-xl border transition-all duration-200 flex flex-col justify-between gap-3 overflow-hidden relative ${
                    isDisabled
                      ? 'bg-surface/40 border-surface-border/50 opacity-60 cursor-not-allowed'
                      : 'bg-surface hover:bg-surface-hover border-surface-border hover:border-primary/50 cursor-pointer shadow-xs'
                  }`}
                >
                  {/* Thumbnail Header */}
                  <div className="w-full h-28 rounded-lg overflow-hidden bg-background relative shrink-0 border border-surface-border">
                    <GameThumbnailArt gameId={game.id} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    <span className="absolute top-2 end-2 px-2 py-0.5 rounded text-[10px] font-bold bg-black/60 text-white backdrop-blur-xs flex items-center gap-1">
                      <span>{game.emoji}</span>
                      <span>{t.soloLabel}</span>
                    </span>
                    {!isDisabled && compat.status === 'adapted' && (
                      <span className="absolute bottom-2 start-2 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600/85 text-white backdrop-blur-xs">
                        📘 {adaptedBadgeText}
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 space-y-1">
                    <h3 className={`text-xs sm:text-sm font-bold truncate ${isDisabled ? 'text-text-muted' : 'text-text-main group-hover:text-primary transition-colors'}`}>
                      {t[game.titleKey]}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-text-muted font-medium">
                      <User className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span className="truncate">{t[game.categoryKey]}</span>
                      {game.requiresArticles && (
                        <span className={`text-[10px] font-bold ${isArticleSupported ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {isArticleSupported
                            ? `(${sortingItems.length})`
                            : t.noNounsMsg}
                        </span>
                      )}
                    </div>
                    {isDisabled && !game.requiresArticles && (
                      <p className="text-[10px] font-bold text-rose-500 line-clamp-2">
                        {compat.localizedReason}
                      </p>
                    )}
                  </div>

                  {/* Button */}
                  {isDisabled ? (
                    <button
                      type="button"
                      disabled
                      className="w-full py-2 px-3 rounded-lg text-xs font-bold text-text-muted bg-surface-hover border border-surface-border cursor-not-allowed shrink-0 min-h-[44px]"
                    >
                      {t.unavailableBtn}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectGame(game.id);
                      }}
                      className="w-full py-2 px-3 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 bg-primary hover:bg-primary-hover text-white transition-colors shadow-xs min-h-[44px]"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t.startBtn}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
