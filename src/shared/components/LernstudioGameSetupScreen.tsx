import React, { useState, useMemo, useEffect } from 'react';
import { isLiveActiveRecord } from '../../utils/studentGroupGuards'; // R23 R36 variant gone spellings
import { LernstudioSet, LernstudioTheme, LernstudioGameMode } from '../../types/lernstudio';
import { Group, Student } from '../../types';
import { getLernstudioTranslations, getLocalizedSetTitle } from '../../utils/lernstudioTranslations';
import { NANO_BANANA_GAME_ART_MANIFEST } from '../../data/nanoBananaGameArtManifest';
import {
  filterGroupsByDayAndTime,
  detectCurrentScheduledGroup,
  getStudentsForGroup
} from '../../utils/groupScheduleUtils';
import { isArticleGameSupported } from '../lernstudioQuestionAdapter';
import { homeworkFlagValue } from '../homeworkStorageSync';
import { getGrammarLessonExercises, hasGrammarContent, isGrammarSet } from '../grammarEngine';
import { getSetPlayableItems } from '../lernstudioVocabularyAdapter';
import { BUILTIN_VERB_GROUPS, VERBS_BY_ID, isItemVerb } from '../verbEngine';
import { isVerbGroupSet } from '../verbGroupSync';
import {
  ArrowLeft,
  Play,
  Users,
  Clock,
  HelpCircle,
  Volume2,
  Zap,
  Check,
  Shield,
  Layers,
  User,
  Sparkles
} from 'lucide-react';

export interface GameSetupConfig {
  questionCount: number; // e.g. 5, 10, 15, 20, or set.items.length
  questionType:
    | 'de_to_ar'
    | 'ar_to_de'
    | 'article'
    | 'audio'
    | 'mixed'
    | 'verb_conjugation'
    | 'verb_sentence'
    | 'grammar';
  gameMode: 'single' | 'pvp_2teams' | 'pvp_3teams' | 'pvp_4teams';
  teamNames: string[];
  timerSeconds: number; // 0 = no timer, 8, 15, 20, 30
  enableAudio: boolean;
  enableSoundFx: boolean;
  selectedGroupId?: string;
  selectedGroupObj?: Group;
  selectedStudentId?: string;
  selectedStudentObj?: Student;
  rosterMode?: 'split_teams' | 'individual' | 'custom_colors';
  assignedStudents?: { teamIdx: number; students: Student[] }[];
  extraVerbGroupIds?: string[];
  difficulty?: 'easy' | 'medium' | 'hard';
}

interface Props {
  set: LernstudioSet;
  gameModeId: LernstudioGameMode;
  activeTheme: LernstudioTheme;
  language?: string;
  groups?: Group[];
  students?: Student[];
  onStart: (config: GameSetupConfig) => void;
  onBack: () => void;
}

// N9-S1 — a 1-word vocab set is an automatic victory: every question has
// exactly one (correct) choice, so first-attempt accuracy is 100% for free
// and the >=60% victory rule is meaningless. A game may only start when the
// set can produce real multi-choice questions: at least 4 playable items
// (target + 3 distractors) for vocabulary question types. Grammar exercises
// and verb conjugation/sentence questions carry their own option lists, so
// one exercise / one verb is already a genuine multi-choice question.
export const MIN_PLAYABLE_ITEMS_FOR_GAME = 4;

/**
 * Sandbox 2026-12-22: the pool guard counted RAW items
 * (max(total, playable)), so 4 rows that are blanks/tombstones or
 * the same word repeated passed the >=4 minimum and the game
 * opened with one real choice (auto-win / duplicate options).
 * Count DISTINCT playable word+meaning pairs instead.
 */
export function countDistinctPlayableItems(
  items: ReadonlyArray<{ german?: unknown; arabic?: unknown; english?: unknown }> | null | undefined,
): number {
  const seen = new Set<string>();
  for (const item of Array.isArray(items) ? items : []) {
    const german = typeof item?.german === 'string' ? item.german.trim().toLowerCase() : '';
    if (!german) continue;
    const meaningRaw = typeof item?.arabic === 'string' && item.arabic.trim()
      ? item.arabic : item?.english;
    const meaning = typeof meaningRaw === 'string' ? meaningRaw.trim().toLowerCase() : '';
    seen.add(`${german}\u0000${meaning}`);
  }
  return seen.size;
}

// R23 R19: a padded/cased stored mode/type (' Race ', ' Grammar ')
// resolved as an unknown vocab-only game — wrong pool, wrong minimum.
const cleanGameModeId = (v: unknown): string => {
  // R23 R38b: fullwidth/Arabic type spellings missed the 1-item
  // grammar/mixed minimum and blocked a playable game.
  const key = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
        .replace(/[\s-]+/g, '_') : '';
  return ({ 'قواعد': 'grammar', 'مختلط': 'mixed', 'أدوات': 'article',
    'صوتي': 'audio' } as Record<string, string>)[key] ?? key;
};

// Minimum playable items before Start, by question type. `mixed` on a set
// with grammar/verb content can draw self-contained questions, so it shares
// the 1-item minimum; `mixed` on a pure vocab set needs the full 4.
export function getMinPlayableItemsForGame(
  questionType: GameSetupConfig['questionType'],
  hasSelfContainedContent: boolean | string | number
): number {
  const rawSelf: unknown = hasSelfContainedContent;
  const hasSelf = rawSelf === true || rawSelf === 1
    || (typeof rawSelf === 'string' && /^(نعم|yes|true|1|✓)$/i.test(rawSelf.trim()));
  const cleanType = cleanGameModeId(questionType);
  if (
    cleanType === 'grammar' ||
    cleanType === 'verb_conjugation' ||
    cleanType === 'verb_sentence'
  ) {
    return 1;
  }
  if (cleanType === 'mixed' && hasSelf) return 1;
  return MIN_PLAYABLE_ITEMS_FOR_GAME;
}

// Review 14 #58: only the template-session games consume a per-question
// timer (useTemplateGameSession). Offering the timer for the other games
// was a dead setting — the card is hidden and 0 is sent for them.
export const QUESTION_TIMER_GAME_MODES: ReadonlySet<string> = new Set([
  'bridge_builder', 'color_master', 'factory_machine', 'follow_clues',
  'island_crossing', 'pit_stop', 'puzzle_masters', 'robot_repair',
  'rocket_countdown', 'space_fleet', 'submarine_explore', 'target_attack',
  'team_auction', 'tower_architects', 'vending_machine', 'word_rhythm',
  'word_wash'
]);

export function isQuestionTimerSupported(gameModeId: string): boolean {
  return QUESTION_TIMER_GAME_MODES.has(cleanGameModeId(gameModeId));
}

/**
 * Army24 #6: question styles each game can actually consume. The picker
 * used to offer grammar/verb/ar_to_de/audio for every game, but only the
 * template games, Race, Wheel, Classroom and GameRunner read
 * `questionType` fully; Balloon/Basket consume only 'article' (else plain
 * German→meaning vocab), Tug consumes mixed/de_to_ar/article, and the
 * vocab-only games (Memory, Ninja, Box, …) never read it — a dead setting
 * whose pool guard could even block a start. Same fix shape as the
 * Review14 #58 timer: hide what the game cannot consume and send the
 * effective type the game will really play.
 */
export type GameQuestionType = GameSetupConfig['questionType'];

export const ALL_GAME_QUESTION_TYPES: GameQuestionType[] = [
  'mixed', 'grammar', 'verb_conjugation', 'verb_sentence',
  'de_to_ar', 'ar_to_de', 'article', 'audio'
];

const FULL_QUESTION_TYPE_GAME_MODES: ReadonlySet<string> = new Set([
  ...QUESTION_TIMER_GAME_MODES, 'race', 'wheel', 'classroom', 'game'
]);

export function getSupportedQuestionTypes(gameModeId: string): GameQuestionType[] {
  const mode = cleanGameModeId(gameModeId);
  if (FULL_QUESTION_TYPE_GAME_MODES.has(mode)) return [...ALL_GAME_QUESTION_TYPES];
  if (mode === 'balloon_pop' || mode === 'basket_catch') {
    return ['de_to_ar', 'article'];
  }
  if (mode === 'tug_of_war') return ['mixed', 'de_to_ar', 'article'];
  return [];
}

/**
 * The type a game will really play: the teacher's choice when supported,
 * otherwise the game's real default. Vocab-only games default to
 * 'de_to_ar' so the pool/minimum guards check vocabulary material (not a
 * grammar pool they would never use); sentence games keep 'mixed' because
 * they can run on grammar sentence material with no vocab items.
 */
export function resolveEffectiveQuestionType(
  gameModeId: string,
  chosen: GameQuestionType
): GameQuestionType {
  const supported = getSupportedQuestionTypes(gameModeId);
  if (supported.length === 0) {
    const mode = cleanGameModeId(gameModeId);
    return mode === 'sentence_builder' || mode === 'solo_sentence'
      ? 'mixed'
      : 'de_to_ar';
  }
  const cleanChosen = cleanGameModeId(chosen) as GameQuestionType;
  return supported.includes(cleanChosen) ? cleanChosen : supported[0];
}

// X-P2-14 — the "Start game" button must be disabled when the set has too
// few playable items to build real multi-choice questions. Exported for tests.
// (N9-S1: the old 0-only check let 1–3 item vocab sets start and auto-win.)
export function isGameStartDisabled(
  playablePoolCount: number,
  minPlayable: number = MIN_PLAYABLE_ITEMS_FOR_GAME
): boolean {
  // R23 R13: NaN pool compared false and enabled Start on an
  // uncountable (empty) pool — fail closed.
  if (!Number.isFinite(playablePoolCount)) return true;
  const min = Number.isFinite(minPlayable) ? minPlayable : MIN_PLAYABLE_ITEMS_FOR_GAME;
  return playablePoolCount < min;
}

/**
 * Review20 pass2 #1: does the chosen question type have ANY material in
 * this set? The old guard covered only 'grammar' with zero exercises —
 * a pure-grammar set (exercises, no words) still offered de_to_ar /
 * ar_to_de / audio, whose pool is honestly empty, and Race crashed on
 * the undefined question. Every type is checked against its own pool.
 */
export function isQuestionTypePoolEmpty(
  questionType: GameSetupConfig['questionType'],
  pools: {
    itemCount: number;
    grammarExerciseCount: number;
    hasVerbContent: boolean;
    isArticleSupported: boolean;
  }
): boolean {
  // R23 R16: NaN/negative counts compared unequal to 0, so an empty
  // pool looked playable; an unknown type must fail closed too.
  const count = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
  const itemCount = count(pools?.itemCount);
  const grammarCount = count(pools?.grammarExerciseCount);
  switch (questionType) {
    case 'grammar':
      return grammarCount === 0;
    case 'de_to_ar':
    case 'ar_to_de':
    case 'audio':
      return itemCount === 0;
    case 'article':
      return !pools.isArticleSupported;
    case 'verb_conjugation':
    case 'verb_sentence':
      return !pools.hasVerbContent;
    case 'mixed':
      return itemCount === 0 && grammarCount === 0 && !pools.hasVerbContent;
    default:
      return true;
  }
}

/** Colour-team default names for the custom_colors roster mode. */
export function getCustomColorTeamNames(isRtl: boolean): string[] {
  return isRtl
    ? ['الفريق الأحمر (🔴)', 'الفريق الأزرق (🔵)', 'الفريق الأخضر (🟢)', 'الفريق الأصفر (🟡)']
    : ['Red Team (🔴)', 'Blue Team (🔵)', 'Green Team (🟢)', 'Yellow Team (🟡)'];
}

/**
 * Review16 #23: the team names a game actually starts with, per roster
 * mode. 'individual' = every student is their own team (student names);
 * 'custom_colors'/'split_teams' = the (editable) team name inputs.
 * Before this, handleStart always sent teamNames.slice(0, activeTeamsCount)
 * — the split-teams names — so individual/custom had no effect in game.
 */
export function resolveGameSetupTeamNames(params: {
  rosterMode: 'split_teams' | 'individual' | 'custom_colors';
  groupStudentNames: string[];
  teamNames: string[];
  activeTeamsCount: number;
}): string[] {
  if (params.rosterMode === 'individual') {
    // R23 R16: blank student names became blank teams.
    const names = (params.groupStudentNames || [])
      .map((n) => (typeof n === 'string' ? n.trim() : ''))
      .filter(Boolean);
    if (names.length > 0) return names;
  }
  const teamNames = params.teamNames || [];
  // R23 R16: NaN count sliced to zero teams; fractional/negative
  // counts sliced from the end. Non-finite keeps every team.
  const count = Number.isFinite(params.activeTeamsCount)
    ? Math.max(0, Math.min(teamNames.length, Math.floor(params.activeTeamsCount)))
    : teamNames.length;
  return teamNames.slice(0, count);
}

export const LernstudioGameSetupScreen: React.FC<Props> = ({
  set,
  gameModeId,
  activeTheme,
  language = 'ar',
  groups = [],
  students = [],
  onStart,
  onBack
}) => {
  const t = getLernstudioTranslations(language);
  const isRtl = language === 'ar';
  const displaySetTitle = getLocalizedSetTitle(set, language);
  const totalItemsCount = set.items?.length || 0;
  const hasGrammar = useMemo(() => hasGrammarContent(set), [set]);
  const grammarExerciseCount = useMemo(() => getGrammarLessonExercises(set).length, [set]);
  const isPureGrammarSet = useMemo(() => isGrammarSet(set) && totalItemsCount === 0, [set, totalItemsCount]);
  const playablePoolCount = useMemo(() => {
    const playable = countDistinctPlayableItems(getSetPlayableItems(set));
    return isPureGrammarSet ? Math.max(grammarExerciseCount, playable) : playable;
  }, [set, isPureGrammarSet, grammarExerciseCount]);

  const isArticleSupported = useMemo(() => isArticleGameSupported(set), [set]);
  const isPureVerbSet = useMemo(() => {
    if (isVerbGroupSet(set)) return true;
    const items = set.items || [];
    return items.length > 0 && items.every((it) => isItemVerb(it));
  }, [set]);

  // Retrieve game metadata from manifest if available
  const gameArtSpec = NANO_BANANA_GAME_ART_MANIFEST[gameModeId];
  const gameTitle = gameArtSpec?.titleAr || gameModeId;

  // Determine if this game is naturally a SOLO / Single-Player Game
  const isSoloGame = useMemo(() => {
    return (
      gameArtSpec?.category === 'solo' ||
      gameModeId === 'solo_sentence' ||
      gameModeId === 'balloon_pop' ||
      gameModeId === 'word_ninja' ||
      gameModeId === 'whack_a_mole' ||
      gameModeId === 'basket_catch' ||
      gameModeId === 'word_detective' ||
      gameModeId === 'sorting' ||
      gameModeId === 'memory' ||
      // Army24 #3: whats_in_box rotates teams — it is a team game
      // (manifest category now 'team'); do not force solo setup here.
      gameModeId === 'word_rhythm' ||
      gameModeId === 'word_wash'
    );
  }, [gameArtSpec, gameModeId]);

  // Setup options state
  const [questionCount, setQuestionCount] = useState<number>(() =>
    playablePoolCount > 0 ? Math.min(10, playablePoolCount) : 10
  );
  const [questionType, setQuestionType] = useState<GameSetupConfig['questionType']>(() =>
    isGrammarSet(set) && (set.items?.length || 0) === 0 ? 'grammar' : 'mixed'
  );
  const [extraVerbGroupIds, setExtraVerbGroupIds] = useState<string[]>([]);
  const [showMixedVerbPicker, setShowMixedVerbPicker] = useState(false);

  const hasVerbContent = useMemo(
    () =>
      isPureVerbSet ||
      extraVerbGroupIds.length > 0 ||
      (set.items || []).some((it) => isItemVerb(it)),
    [isPureVerbSet, extraVerbGroupIds.length, set.items]
  );

  // If set has no articles and teacher previously landed on 'article', fall back safely
  useEffect(() => {
    if (questionType === 'article' && !isArticleSupported) {
      setQuestionType(isPureGrammarSet ? 'grammar' : 'mixed');
    }
  }, [questionType, isArticleSupported, isPureGrammarSet]);

  const [gameMode, setGameMode] = useState<'single' | 'pvp_2teams' | 'pvp_3teams' | 'pvp_4teams'>(
    isSoloGame ? 'single' : 'pvp_2teams'
  );

  // Class & Student Roster State
  // Army23: preselect the set's assigned group (when still selectable)
  // so its roster/team names load instead of generic teams.
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() =>
    set.assignedGroupId &&
    groups.some((g) => g.id === set.assignedGroupId && isLiveActiveRecord(g))
      ? set.assignedGroupId
      : ''
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [filterDay, setFilterDay] = useState<string>('all');
  const [filterTime, setFilterTime] = useState<string>('all');
  const [isCurrentClassNotice, setIsCurrentClassNotice] = useState<string | null>(null);
  const [rosterMode, setRosterMode] = useState<'split_teams' | 'individual' | 'custom_colors'>('split_teams');

  const [teamNames, setTeamNames] = useState<string[]>([
    isRtl ? 'الفريق الأوّل (🔴)' : 'Team 1 (🔴)',
    isRtl ? 'الفريق الثاني (🔵)' : 'Team 2 (🔵)',
    isRtl ? 'الفريق الثالث (🟢)' : 'Team 3 (🟢)',
    isRtl ? 'الفريق الرابع (🟡)' : 'Team 4 (🟡)'
  ]);

  const [timerSeconds, setTimerSeconds] = useState<number>(15);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>(() => {
    // R23 R38b: difficulty:'صعب'/'ＥＡＳＹ' reset to medium.
    // R39: feminine/tatweel/German difficulty reset to medium.
    const d = String((set as any).difficulty || '').normalize('NFKC')
      .replace(/[\u0640\u064b-\u065f]/g, '').trim().toLowerCase();
    return d === 'easy' || d === 'سهل' || d === 'سهلة' || d === 'leicht' ? 'easy'
      : d === 'hard' || d === 'صعب' || d === 'صعبة' || d === 'schwer' ? 'hard' : 'medium';
  });
  const [enableAudio, setEnableAudio] = useState<boolean>(true);
  const [enableSoundFx, setEnableSoundFx] = useState<boolean>(true);

  // Lock gameMode to 'single' if this is a solo game
  useEffect(() => {
    if (isSoloGame && gameMode !== 'single') {
      setGameMode('single');
    }
  }, [isSoloGame, gameMode]);

  // Filtered Groups based on day & time
  const filteredAppGroups = useMemo(() => {
    return filterGroupsByDayAndTime(groups, filterDay, filterTime);
  }, [groups, filterDay, filterTime]);

  // Selected Group Obj & Students
  const selectedGroupObj = useMemo(() => {
    return groups.find((g) => g.id === selectedGroupId && isLiveActiveRecord(g)); // R23 R10 stale selection
  }, [groups, selectedGroupId]);

  const groupStudents = useMemo(() => {
    return getStudentsForGroup(students, selectedGroupId);
  }, [students, selectedGroupId]);

  const selectedStudentObj = useMemo(() => {
    return students.find((s) => s.id === selectedStudentId && isLiveActiveRecord(s)); // R23 R10 stale selection
  }, [students, selectedStudentId]);

  const activeTeamsCount =
    isSoloGame || gameMode === 'single'
      ? 1
      : gameMode === 'pvp_2teams'
      ? 2
      : gameMode === 'pvp_3teams'
      ? 3
      : 4;

  // Assigned Students by Team (for Multiplayer / Team Games)
  const assignedStudents = useMemo(() => {
    if (isSoloGame || !groupStudents || groupStudents.length === 0) return [];

    if (rosterMode === 'individual') {
      return groupStudents.map((st, i) => ({
        teamIdx: i,
        students: [st]
      }));
    }

    if (rosterMode === 'split_teams') {
      return Array.from({ length: activeTeamsCount }).map((_, teamIdx) => ({
        teamIdx,
        students: groupStudents.filter((_, sIdx) => sIdx % activeTeamsCount === teamIdx)
      }));
    }

    // custom_colors: colour teams with no auto-assigned students — the
    // teacher assigns students to colours in class.
    return Array.from({ length: activeTeamsCount }).map((_, teamIdx) => ({
      teamIdx,
      students: []
    }));
  }, [isSoloGame, groupStudents, rosterMode, activeTeamsCount]);

  // Sync team names with class roster when class or roster mode changes.
  // Army23: when the roster source changes away from a split roster
  // (group cleared/empty, custom colours), reset stale student names
  // instead of starting the game with the previous class's names.
  const teamNameSourceRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (isSoloGame) return;
    const sourceKey = `${selectedGroupId}::${rosterMode}::${activeTeamsCount}`;
    const sourceChanged = teamNameSourceRef.current !== sourceKey;
    teamNameSourceRef.current = sourceKey;
    if (selectedGroupId && groupStudents.length > 0 && rosterMode === 'split_teams') {
      setTeamNames((prev) => {
        const next = [...prev];
        for (let teamIdx = 0; teamIdx < activeTeamsCount; teamIdx++) {
          const teamSts = groupStudents.filter((_, sIdx) => sIdx % activeTeamsCount === teamIdx);
          if (teamSts.length > 0) {
            const namesList = teamSts.map((s) => s.name).join(', ');
            next[teamIdx] = namesList;
          }
        }
        return next;
      });
    } else if (sourceChanged) {
      setTeamNames(
        rosterMode === 'custom_colors'
          ? getCustomColorTeamNames(isRtl)
          : [
              isRtl ? 'الفريق الأوّل (🔴)' : 'Team 1 (🔴)',
              isRtl ? 'الفريق الثاني (🔵)' : 'Team 2 (🔵)',
              isRtl ? 'الفريق الثالث (🟢)' : 'Team 3 (🟢)',
              isRtl ? 'الفريق الرابع (🟡)' : 'Team 4 (🟡)'
            ]
      );
    }
  }, [isSoloGame, selectedGroupId, groupStudents, rosterMode, activeTeamsCount, isRtl]);

  // Auto-detect current active scheduled class ("⚡ Current Active Class ⚡")
  const handleDetectCurrentClass = () => {
    const match = detectCurrentScheduledGroup(groups, new Date());
    if (match.group) {
      setSelectedGroupId(match.group.id);
      setSelectedStudentId('');
      setIsCurrentClassNotice(`${t.currentClassActiveNote} (${match.group.name})`);
    } else {
      setIsCurrentClassNotice(t.noCurrentClassFound);
    }
    setTimeout(() => setIsCurrentClassNotice(null), 4500);
  };

  const toggleExtraVerbGroup = (groupId: string) => {
    setExtraVerbGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  // Army24 #6: only styles this game consumes are offered (picker below),
  // and guards/start use the effective type it will really play.
  const supportedQuestionTypes = getSupportedQuestionTypes(gameModeId);
  const effectiveQuestionType = resolveEffectiveQuestionType(gameModeId, questionType);

  // N9-S1: the minimum depends on the question type — vocab questions draw
  // their choices from the item pool (need 4), grammar/verb questions carry
  // their own options (1 exercise/verb is already a real question).
  const minPlayableForStart = useMemo(
    () => getMinPlayableItemsForGame(effectiveQuestionType, hasGrammar || hasVerbContent),
    [effectiveQuestionType, hasGrammar, hasVerbContent]
  );

  // Review20 #14 + pass2 #1: ANY chosen type whose own pool is empty
  // must not start (grammar with zero exercises, vocab types on a
  // pure-grammar set, verb types with no verbs, …) — the pool is
  // honestly empty now, no mixed leak, and games crash/open dead on it.
  const questionTypePoolEmpty = isQuestionTypePoolEmpty(effectiveQuestionType, {
    itemCount: countDistinctPlayableItems(getSetPlayableItems(set)),
    grammarExerciseCount,
    hasVerbContent,
    isArticleSupported
  });

  const handleStartGame = () => {
    // X-P2-14: never start a game with zero playable items — the runner
    // would open a dead-end "no groups" screen. The Start button is also
    // disabled below the N9-S1 minimum; this is the backstop.
    if (questionTypePoolEmpty || isGameStartDisabled(playablePoolCount, minPlayableForStart)) return;
    onStart({
      questionCount,
      questionType: effectiveQuestionType,
      gameMode: isSoloGame ? 'single' : gameMode,
      teamNames: isSoloGame
        ? [selectedStudentObj?.name || 'لاعب فردي']
        : resolveGameSetupTeamNames({
            rosterMode,
            groupStudentNames: groupStudents.map((s) => s.name),
            teamNames,
            activeTeamsCount
          }),
      timerSeconds: isQuestionTimerSupported(gameModeId) ? timerSeconds : 0,
      enableAudio,
      enableSoundFx,
      selectedGroupId,
      selectedGroupObj,
      selectedStudentId,
      selectedStudentObj,
      rosterMode: isSoloGame ? undefined : rosterMode,
      assignedStudents,
      difficulty,
      ...(extraVerbGroupIds.length > 0 ? { extraVerbGroupIds } : {})
    });
  };

  const updateTeamName = (index: number, newName: string) => {
    setTeamNames((prev) => {
      const next = [...prev];
      next[index] = newName;
      return next;
    });
  };

  const questionStyleOptions: Array<{
    id: GameSetupConfig['questionType'];
    labelAr: string;
    labelEn: string;
    descAr: string;
    disabled?: boolean;
  }> = [
    ...(grammarExerciseCount > 0
      ? [
          {
            id: 'grammar' as const,
            labelAr: `📘 تمارين القواعد (${grammarExerciseCount})`,
            labelEn: `📘 Grammar Exercises (${grammarExerciseCount})`,
            descAr: 'أسئلة القواعد المتنوعة: اختيار من متعدد، أكمل الفراغ، تصحيح الأخطاء، وترتيب الجمل'
          }
        ]
      : []),
    {
      id: 'mixed' as const,
      labelAr: '🔀 أسئلة عشوائية ومختلطة (شامل)',
      labelEn: '🔀 Mixed & Random Questions',
      descAr: hasGrammar
        ? 'دمج ذكي بين تمارين القواعد والأمثلة والمفردات'
        : hasVerbContent
        ? 'ترجمة، تصريف الأفعال، أفعال في جمل، واستماع متنوع'
        : 'ترجمة، أدوات der/die/das، واستماع بشكل متنوع'
    },
    ...(hasVerbContent
      ? [
          {
            id: 'verb_conjugation' as const,
            labelAr: '🔤 تصريف الأفعال (Präsens)',
            labelEn: '🔤 Verb Conjugation (Präsens)',
            descAr: 'تصريف مع الضمائر (ich / du / sie هي / sie هم / Sie حضرتك والأسماء)'
          },
          {
            id: 'verb_sentence' as const,
            labelAr: '✍️ الفعل داخل الجملة (Verb im Satz)',
            labelEn: '✍️ Verb in Sentence Gap',
            descAr: 'جملة بفراغ مع المصدر بين قوسين ودعم الأفعال المنفصلة'
          }
        ]
      : []),
    {
      id: 'de_to_ar' as const,
      labelAr: '🇩🇪 ⬅️ 🇪🇬 ألماني ⬅️ عربي',
      labelEn: '🇩🇪 ⬅️ 🇪🇬 German to Arabic',
      descAr: 'عرض الكلمة أو المثال بالألمانية وتخمين المعنى العربي',
      disabled: totalItemsCount === 0
    },
    {
      id: 'ar_to_de' as const,
      labelAr: '🇪🇬 ⬅️ 🇩🇪 عربي ⬅️ ألماني',
      labelEn: '🇪🇬 ⬅️ 🇩🇪 Arabic to German',
      descAr: 'عرض المعنى العربي واختيار التعبير الألماني الصحيح',
      disabled: totalItemsCount === 0
    },
    {
      id: 'article' as const,
      labelAr: '🏷️ أدوات المعرفة (der / die / das)',
      labelEn: '🏷️ Articles (der / die / das)',
      descAr: isArticleSupported
        ? 'التركيز على حصر وتحديد أداة الاسم الصحيحة'
        : 'غير متاح لمجموعات الأفعال والقواعد فقط (يتطلب أسماء بأدوات)',
      disabled: !isArticleSupported
    },
    {
      id: 'audio' as const,
      labelAr: '🎧 استماع ونطق بصوت ألماني',
      labelEn: '🎧 Listening & Pronunciation',
      descAr: 'الاستماع للصوت الألماني النقي وتخمين المفهوم',
      disabled: totalItemsCount === 0
    }
    // Army24 #6: only styles this game actually consumes.
  ].filter((item) => supportedQuestionTypes.includes(item.id));

  return (
    <div
      className="p-3 sm:p-5 rounded-2xl min-h-[85vh] flex flex-col justify-between bg-background text-text-main relative overflow-hidden"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* 1. TOP HEADER BAR */}
      <div className="bg-surface border border-surface-border p-3.5 sm:p-4 rounded-xl shadow-xs flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg bg-surface-hover text-text-main hover:bg-surface border border-surface-border cursor-pointer transition-colors min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
            title={isRtl ? 'رجوع للألعاب' : 'Back to Games Hub'} aria-label={isRtl ? 'رجوع للألعاب' : 'Back to Games Hub'}
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-primary">
                ⚙️ {isRtl ? 'إعدادات اللعبة' : 'Game Setup'}
              </span>
              <span className="text-xs text-text-muted">
                · {displaySetTitle} ({isPureGrammarSet
                  ? `${grammarExerciseCount} ${isRtl ? 'تمرين قواعد' : 'grammar'}`
                  : `${totalItemsCount} ${isPureVerbSet ? (isRtl ? 'فعل' : 'verbs') : (isRtl ? 'كلمة' : 'words')}`})
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-bold text-text-main flex items-center gap-2 mt-0.5">
              <span>{gameTitle}</span>
              {isSoloGame && (
                <span className="text-xs text-text-muted font-normal">
                  ({isRtl ? 'لعبة فردية' : 'Solo Game'})
                </span>
              )}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-text-muted">
            {activeTheme.name}
          </span>
        </div>
      </div>

      {/* 2. SETUP BODY CARDS */}
      <div className="max-w-3xl w-full mx-auto my-4 space-y-4">
        {/* Banner Intro Card */}
        <div className="bg-surface border border-surface-border text-text-main rounded-xl p-4 sm:p-5 shadow-xs flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-text-main">
              {isRtl ? `تجهيز إعدادات "${gameTitle}"` : `Configure "${gameTitle}"`}
            </h2>
            <p className="text-xs text-text-muted max-w-lg leading-relaxed">
              {isRtl
                ? isSoloGame
                  ? 'اختر عدد الأسئلة، الفصل أو الطالب، والوقت المسموح قبل بدء التحدي الفردي.'
                  : 'اختر عدد الأسئلة، المجموعات والطلاب، طريقة تقسيم الفرق، والوقت المسموح لكل سؤال.'
                : isSoloGame
                ? 'Select question count, student, and timer before starting solo challenge.'
                : 'Select questions, students, team mode, and timer before launching.'}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-surface-hover border border-surface-border flex items-center justify-center shrink-0 text-2xl">
            {isSoloGame ? '🎯' : '🚀'}
          </div>
        </div>

        {/* SECTION 1: QUESTION COUNT & TYPES */}
        <div className="bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2.5 border-b border-surface-border pb-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 font-bold">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {isRtl ? '1. عدد ونوع الأسئلة' : '1. Question Count & Types'}
                </h3>
                <p className="text-[11px] text-text-muted">
                  {isRtl ? 'تحديد كمية العناصر ونوعية الأسئلة المعروضة في اللعبة' : 'Set question subset & style'}
                </p>
              </div>
            </div>

            {/* Army24 #6: verb-group merging only affects games that
                consume the full question-type pool. */}
            {!isPureVerbSet && supportedQuestionTypes.length === ALL_GAME_QUESTION_TYPES.length && (
              <button
                type="button"
                onClick={() => setShowMixedVerbPicker((p) => !p)}
                className={`px-3 py-1.5 min-h-[44px] rounded-xl text-[11px] font-black border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  extraVerbGroupIds.length > 0 || showMixedVerbPicker
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface-hover text-primary border-primary/30 hover:bg-primary/10'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {extraVerbGroupIds.length > 0
                    ? isRtl
                      ? `وضع مختلط (+${extraVerbGroupIds.length} مجموعة أفعال)`
                      : `Mixed (+${extraVerbGroupIds.length} verb groups)`
                    : isRtl
                    ? '+ دمج أفعال (وضع مختلط)'
                    : '+ Mix Verb Groups'}
                </span>
              </button>
            )}
          </div>

          {/* Optional Mixed Verb Group Merger for Vocabulary Sets */}
          {showMixedVerbPicker && !isPureVerbSet && (
            <div className="p-3.5 rounded-2xl bg-primary/5 border border-primary/20 space-y-2.5 animate-scale-up">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-primary">
                  {isRtl
                    ? 'اختر مجموعات من مكتبة الأفعال لدمجها مع المفردات في هذه اللعبة:'
                    : 'Select Verb Library groups to mix with this vocabulary set:'}
                </span>
                {extraVerbGroupIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraVerbGroupIds([])}
                    className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer min-h-[44px]"
                  >
                    {isRtl ? 'مسح' : 'Clear'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto overscroll-contain pe-1 overscroll-contain">
                {/* R23 R20: B1-only group is above the A2 cap — not offered (same rule as homework modal / library). */}
                {BUILTIN_VERB_GROUPS.filter((vg) => vg.verbIds.some((id) => { const v = VERBS_BY_ID.get(id); return v && v.level !== 'B1'; })).map((vg) => {
                  const selected = extraVerbGroupIds.includes(vg.id);
                  return (
                    <button
                      key={vg.id}
                      type="button"
                      onClick={() => toggleExtraVerbGroup(vg.id)}
                      className={`p-2 rounded-xl border text-start text-[11px] font-bold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        selected
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                      } min-h-[44px]`}
                    >
                      <span className="truncate">
                        {isRtl ? vg.titleAr : vg.titleDe} ({vg.titleDe})
                      </span>
                      <span className={`text-[10px] tabular-nums shrink-0 ${selected ? 'text-white/90' : 'text-text-muted'}`}>
                        {vg.verbIds.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Question Count Selector */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-text-muted block">
              {isRtl ? 'عدد الأسئلة المراد لعبها:' : 'Number of Questions:'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[5, 10, 15, 20, Math.min(40, playablePoolCount)].map((cnt, idx) => {
                if (idx === 4 && (playablePoolCount <= 20 || cnt === 0)) return null;
                const isAll = idx === 4;
                const targetCount = isAll ? Math.min(40, playablePoolCount) : cnt;
                const displayLabel = isAll
                  ? isRtl
                    ? playablePoolCount > 40
                      ? `مجموعة كبيرة (40 من ${playablePoolCount})`
                      : `كل المجموعة (${playablePoolCount})`
                    : `All (${targetCount})`
                  : isRtl
                  ? `${cnt} أسئلة`
                  : `${cnt} Items`;
                const isSelected = questionCount === targetCount;

                return (
                  <button
                    key={`${idx}_${cnt}`}
                    type="button"
                    onClick={() => setQuestionCount(targetCount)}
                    className={`${isAll ? 'col-span-2 sm:col-span-1 ' : ''}py-2.5 px-3 rounded-2xl text-xs font-black border transition-all cursor-pointer text-center ${
                      isSelected
                        ? 'bg-primary text-white border-primary shadow-sm ring-2 ring-primary/40'
                        : 'bg-surface-hover text-text-main border-surface-border hover:border-primary/40'
                    } min-h-[44px]`}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Question Type Selector — Army24 #6: hidden for vocab-only
              games that never read questionType (timer-fix shape). */}
          {supportedQuestionTypes.length > 0 && (
          <div className="space-y-2 pt-2">
            <label className="text-xs font-bold text-text-muted block">
              {isRtl ? 'نمط ونوع الأسئلة:' : 'Question Quiz Style:'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {questionStyleOptions.map((item) => {
                const isSelected = effectiveQuestionType === item.id;
                const isDisabled = homeworkFlagValue((item as any).disabled) === true;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (!isDisabled) setQuestionType(item.id);
                    }}
                    className={`p-3 rounded-2xl text-start border transition-all flex items-start gap-3 ${
                      isDisabled
                        ? 'bg-surface/40 border-surface-border/50 text-text-muted opacity-55 cursor-not-allowed'
                        : isSelected
                        ? 'bg-primary/10 border-primary text-primary shadow-2xs font-black cursor-pointer'
                        : 'bg-surface-hover border-surface-border text-text-main hover:bg-surface cursor-pointer'
                    } min-h-[44px]`}
                  >
                    <div className={`p-1.5 rounded-xl text-xs ${isSelected ? 'bg-primary text-white' : 'bg-surface text-text-muted'}`}>
                      {isSelected ? <Check className="w-3.5 h-3.5" /> : <HelpCircle className="w-3.5 h-3.5" />}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-xs font-black">{isRtl ? item.labelAr : item.labelEn}</div>
                      <div className="text-[10.5px] text-text-muted leading-tight">{item.descAr}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Difficulty Selector */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-bold text-text-muted block">
              {isRtl ? 'مستوى الصعوبة والسرعة:' : language === 'de' ? 'Schwierigkeitsgrad:' : 'Difficulty Level:'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'easy', labelAr: '🟢 سهل', labelDe: '🟢 Leicht', labelEn: '🟢 Easy' },
                  { id: 'medium', labelAr: '🟡 متوسط', labelDe: '🟡 Mittel', labelEn: '🟡 Medium' },
                  { id: 'hard', labelAr: '🔴 صعب', labelDe: '🔴 Schwer', labelEn: '🔴 Hard' }
                ] as const
              ).map((lvl) => {
                const isSelected = difficulty === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setDifficulty(lvl.id)}
                    className={`py-2.5 px-3 rounded-2xl text-xs font-black border transition-all cursor-pointer text-center ${
                      isSelected
                        ? 'bg-primary text-white border-primary shadow-sm ring-2 ring-primary/40'
                        : 'bg-surface-hover text-text-main border-surface-border hover:border-primary/40'
                    } min-h-[44px]`}
                  >
                    {isRtl ? lvl.labelAr : language === 'de' ? lvl.labelDe : lvl.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* SECTION 2: CHOOSE CLASS & STUDENTS FROM APP */}
        <div className="bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-surface-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary font-bold">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {t.selectGroupHeader}
                </h3>
                <p className="text-[11px] text-text-muted">
                  {isRtl ? 'اختيار فصول المواعيد والطلاب من التطبيق' : 'Select scheduled class & active student roster'}
                </p>
              </div>
            </div>

            {/* Current Active Class Button */}
            <button
              type="button"
              onClick={handleDetectCurrentClass}
              className="px-3.5 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md transition-all transform hover:scale-105 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5 fill-white" />
              <span>{t.currentClassBtn}</span>
            </button>
          </div>

          {/* Current Class Toast Notice */}
          {isCurrentClassNotice && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-2xl text-xs font-extrabold text-amber-600 dark:text-amber-400 animate-scale-up flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>{isCurrentClassNotice}</span>
            </div>
          )}

          {/* Day & Time Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-surface-hover/50 rounded-2xl border border-surface-border">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-text-muted shrink-0">{t.filterByDay}</span>
              <select
                value={filterDay}
                aria-label={isRtl ? 'اليوم' : 'Day'}
                onChange={(e) => setFilterDay(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1.5 rounded-xl border border-surface-border bg-surface text-xs font-bold text-text-main focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">{t.allDays}</option>
                <option value="sunday">الأحد / Sunday</option>
                <option value="monday">الإثنين / Monday</option>
                <option value="tuesday">الثلاثاء / Tuesday</option>
                <option value="wednesday">الأربعاء / Wednesday</option>
                <option value="thursday">الخميس / Thursday</option>
                <option value="friday">الجمعة / Friday</option>
                <option value="saturday">السبت / Saturday</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-text-muted shrink-0">{t.filterByTime}</span>
              <select
                value={filterTime}
                aria-label={isRtl ? 'الوقت' : 'Time'}
                onChange={(e) => setFilterTime(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] px-2.5 py-1.5 rounded-xl border border-surface-border bg-surface text-xs font-bold text-text-main focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">{t.allTimes}</option>
                <option value="morning">{t.morningTime}</option>
                <option value="afternoon">{t.afternoonTime}</option>
                <option value="evening">{t.eveningTime}</option>
              </select>
            </div>
          </div>

          {/* Group Selector Dropdown */}
          <div className="space-y-2">
            <select
              value={selectedGroupId}
              aria-label={isRtl ? 'المجموعة' : 'Group'}
              onChange={(e) => {
                setSelectedGroupId(e.target.value);
                setSelectedStudentId('');
              }}
              className="w-full px-4 py-2.5 bg-surface border border-surface-border rounded-2xl text-xs font-black text-text-main focus:outline-none focus:border-primary shadow-xs cursor-pointer min-h-[44px]"
            >
              <option value="">-- {t.allGroups} --</option>
              {filteredAppGroups.map((g) => {
                const sCount = getStudentsForGroup(students, g.id).length;
                return (
                  <option key={g.id} value={g.id}>
                    🏫 {g.name} ({sCount} {t.vocabularyCount}) • {g.grade || 'جريد'}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Active Student Picker for Solo Games */}
          {isSoloGame && selectedGroupId && groupStudents.length > 0 && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl space-y-2 animate-scale-up">
              <label className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5" htmlFor="ls-gs-1">
                <User className="w-4 h-4 text-emerald-600" />
                <span>{isRtl ? 'اختيار الطالب الذي يخوض التحدي الفردي الآن (اختياري):' : 'Select Active Student for Solo Challenge:'}</span>
              </label>
              <select id="ls-gs-1"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3.5 py-2 bg-surface border border-emerald-500/40 rounded-xl text-xs font-bold text-text-main focus:outline-none focus:border-emerald-500 cursor-pointer min-h-[44px]"
              >
                <option value="">-- {isRtl ? 'جميع طلاب الفصل (تحدي فردي عام)' : 'All Class Students (General Solo)'} --</option>
                {groupStudents.map((st) => (
                  <option key={st.id} value={st.id}>
                    👤 {st.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* SECTION 3: TEAM SETUP & ROSTER MODE (SHOWN ONLY FOR MULTIPLAYER / TEAM GAMES) */}
        {!isSoloGame ? (
          <div className="bg-surface border border-surface-border rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-surface-border pb-3">
              <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 font-bold">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {t.playStyleHeader}
                </h3>
                <p className="text-[11px] text-text-muted">
                  {isRtl ? 'اختر نمط اللعب وتقسيم الفرق واللاعبين' : 'Configure roster mode & team distribution'}
                </p>
              </div>
            </div>

            {/* Roster & Team Mode Selector Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setRosterMode('split_teams')}
                className={`p-3 rounded-2xl border transition-all text-center cursor-pointer ${
                  rosterMode === 'split_teams'
                    ? 'bg-primary text-white border-primary shadow-sm font-black'
                    : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                } min-h-[44px]`}
              >
                {t.splitGroupTeams}
              </button>

              <button
                type="button"
                onClick={() => setRosterMode('individual')}
                className={`p-3 rounded-2xl border transition-all text-center cursor-pointer ${
                  rosterMode === 'individual'
                    ? 'bg-primary text-white border-primary shadow-sm font-black'
                    : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                } min-h-[44px]`}
              >
                {t.individualStudents}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRosterMode('custom_colors');
                  // Review16 #23: custom colours start from colour team
                  // names, not the split-teams student-name lists.
                  setTeamNames(getCustomColorTeamNames(isRtl));
                }}
                className={`p-3 rounded-2xl border transition-all text-center cursor-pointer ${
                  rosterMode === 'custom_colors'
                    ? 'bg-primary text-white border-primary shadow-sm font-black'
                    : 'bg-surface hover:bg-surface-hover border-surface-border text-text-main'
                } min-h-[44px]`}
              >
                {t.customTeams}
              </button>
            </div>

            {/* PVP Teams Count Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
              {[
                { id: 'single', labelAr: '👤 لاعب فردي', labelEn: '👤 Single Player' },
                { id: 'pvp_2teams', labelAr: '🔴 🔵 فريقين (2)', labelEn: '🔴 🔵 2 Teams' },
                { id: 'pvp_3teams', labelAr: '🔴 🔵 🟢 3 فرق', labelEn: '🔴 🔵 🟢 3 Teams' },
                { id: 'pvp_4teams', labelAr: '🔴 🔵 🟢 🟡 4 فرق', labelEn: '🔴 🔵 🟢 🟡 4 Teams' }
              ].map((m) => {
                const isSelected = gameMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setGameMode(m.id as any)}
                    className={`p-3 rounded-2xl text-xs font-black border transition-all cursor-pointer text-center ${
                      isSelected
                        ? 'bg-primary text-white border-primary shadow-sm ring-2 ring-primary/40'
                        : 'bg-surface-hover text-text-main border-surface-border hover:border-indigo-400'
                    } min-h-[44px]`}
                  >
                    {isRtl ? m.labelAr : m.labelEn}
                  </button>
                );
              })}
            </div>

            {/* Custom Team Names Inputs */}
            {/* Review16 #23: in individual mode teams are the students — name inputs would be dead. */}
            {gameMode !== 'single' && rosterMode !== 'individual' && (
              <div className="space-y-3 pt-2">
                <label className="text-xs font-bold text-text-muted block">
                  {isRtl ? 'أسماء الفرق للمنافسة:' : 'Customize Team Names:'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Array.from({ length: activeTeamsCount }).map((_, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs font-black text-text-muted shrink-0 w-16">
                        {isRtl ? `فريق ${idx + 1}:` : `Team ${idx + 1}:`}
                      </span>
                      <input
                        type="text"
                        value={teamNames[idx] || ''}
                        onChange={(e) => updateTeamName(idx, e.target.value)}
                        placeholder={isRtl ? `اسم الفريق ${idx + 1}` : `Team ${idx + 1} Name`}
                        aria-label={isRtl ? `اسم الفريق ${idx + 1}` : `Team ${idx + 1} Name`}
                        className="flex-1 min-w-0 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:border-indigo-500 min-h-[44px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Assigned Student Roster Badges Preview if Group Selected */}
            {selectedGroupId && groupStudents.length > 0 && rosterMode !== 'custom_colors' && (
              <div className="pt-2 space-y-2 border-t border-surface-border/60">
                <label className="text-[11px] font-black text-primary block">
                  👥 {isRtl ? 'توزيع أعضاء الفصل على الفرق:' : 'Class Roster Distribution:'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {assignedStudents.map((groupTeam) => {
                    if (rosterMode === 'split_teams' && groupTeam.teamIdx >= activeTeamsCount) return null;
                    return (
                      <div
                        key={groupTeam.teamIdx}
                        className="p-2.5 rounded-2xl bg-surface-hover/80 border border-surface-border text-xs space-y-1"
                      >
                        <div className="font-black text-text-main flex items-center justify-between">
                          <span>{isRtl ? `فريق ${groupTeam.teamIdx + 1}` : `Team ${groupTeam.teamIdx + 1}`}</span>
                          <span className="text-[10px] text-text-muted font-bold">
                            ({groupTeam.students.length} {isRtl ? 'طلاب' : 'students'})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {groupTeam.students.map((st) => (
                            <span
                              key={st.id}
                              className="px-2 py-0.5 rounded-lg bg-primary/10 text-primary font-bold text-[10.5px]"
                            >
                              👤 {st.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Clean Solo Mode Card when game is a solo game */
          <div className="bg-surface border border-surface-border rounded-3xl p-5 space-y-2 shadow-2xs">
            <div className="flex items-center gap-2.5 border-b border-surface-border pb-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 font-bold">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {isRtl ? '3. وضع اللعب الفردي (شخصي)' : '3. Solo Player Mode'}
                </h3>
                <p className="text-[11px] text-text-muted">
                  {isRtl
                    ? 'هذه اللعبة مخصصة للتحدي الفردي المستقل بدون تقسيم فرق.'
                    : 'This is a solo arcade game. Player challenges independently without teams.'}
                </p>
              </div>
            </div>

            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {selectedStudentObj
                    ? isRtl
                      ? `اللاعب المحدد: ${selectedStudentObj.name}`
                      : `Active Player: ${selectedStudentObj.name}`
                    : selectedGroupObj
                    ? isRtl
                      ? `فصل ${selectedGroupObj.name} (تحدي فردي مخصص)`
                      : `Class ${selectedGroupObj.name} (Solo Challenge)`
                    : isRtl
                    ? 'تحدي فردي شخصي مباشر'
                    : 'Direct Solo Challenge'}
                </span>
              </div>
              <span className="px-2.5 py-1 bg-emerald-500 text-white rounded-lg text-[10px] font-black uppercase tracking-wider">
                Solo 👤
              </span>
            </div>
          </div>
        )}

        {/* SECTION 4: TIMER & AUDIO CONTROLS */}
        <div className={`grid grid-cols-1 gap-4 ${isQuestionTimerSupported(gameModeId) ? 'sm:grid-cols-2' : ''}`}>
          {/* Timer Card (template-session games only — review 14 #58) */}
          {isQuestionTimerSupported(gameModeId) && (
          <div className="bg-surface border border-surface-border rounded-3xl p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-surface-border pb-2.5">
              <Clock className="w-4 h-4 text-rose-500" />
              <h4 className="text-xs sm:text-sm font-black text-text-main">
                {isRtl ? 'توقيت ومؤقت السؤال' : 'Question Timer'}
              </h4>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { val: 0, labelAr: '⏳ بدون مؤقت', labelEn: '⏳ No Timer' },
                { val: 30, labelAr: '🟢 30 ثانية (هادئ)', labelEn: '🟢 30s Easy' },
                { val: 15, labelAr: '🟡 15 ثانية (قياسي)', labelEn: '🟡 15s Standard' },
                { val: 8, labelAr: '🔴 8 ثوان (سريع)', labelEn: '🔴 8s Fast' }
              ].map((tItem) => {
                const isSelected = timerSeconds === tItem.val;
                return (
                  <button
                    key={tItem.val}
                    type="button"
                    onClick={() => setTimerSeconds(tItem.val)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer text-center ${
                      isSelected
                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                        : 'bg-surface-hover text-text-main border-surface-border'
                    } min-h-[44px]`}
                  >
                    {isRtl ? tItem.labelAr : tItem.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Sound & Voice Card */}
          <div className="bg-surface border border-surface-border rounded-3xl p-5 space-y-3 shadow-2xs">
            <div className="flex items-center gap-2 border-b border-surface-border pb-2.5">
              <Volume2 className="w-4 h-4 text-emerald-500" />
              <h4 className="text-xs sm:text-sm font-black text-text-main">
                {isRtl ? 'الصوت والنطق الألماني' : 'Audio & Voice'}
              </h4>
            </div>
            <div className="space-y-2">
              <label className="flex items-center justify-between p-2 rounded-xl bg-surface-hover border border-surface-border cursor-pointer min-h-[44px]">
                <span className="text-xs font-bold text-text-main">
                  {isRtl ? '🎧 النطق الألماني التلقائي' : '🎧 German Speech'}
                </span>
                <input
                  type="checkbox"
                  checked={enableAudio}
                  onChange={(e) => setEnableAudio(e.target.checked)}
                  className="w-5 h-5 rounded text-primary accent-primary cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between p-2 rounded-xl bg-surface-hover border border-surface-border cursor-pointer min-h-[44px]">
                <span className="text-xs font-bold text-text-main">
                  {isRtl ? '🎵 التأثيرات والمؤثرات الصوتية' : '🎵 Sound FX'}
                </span>
                <input
                  type="checkbox"
                  checked={enableSoundFx}
                  onChange={(e) => setEnableSoundFx(e.target.checked)}
                  className="w-5 h-5 rounded text-primary accent-primary cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 3. FOOTER START BUTTON */}
      <div className="bg-surface border border-surface-border p-3.5 sm:p-4 rounded-xl shadow-xs flex items-center justify-between gap-3 max-w-3xl w-full mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2.5 rounded-xl bg-surface-hover text-text-muted hover:text-text-main text-xs font-bold border border-surface-border cursor-pointer transition-colors min-h-[44px]"
        >
          {isRtl ? 'إلغاء وعودة' : 'Cancel'}
        </button>

        <button
          type="button"
          onClick={handleStartGame}
          disabled={questionTypePoolEmpty || isGameStartDisabled(playablePoolCount, minPlayableForStart)}
          title={
            isGameStartDisabled(playablePoolCount, minPlayableForStart)
              ? isRtl
                ? `المجموعة صغيرة جداً — يلزم ${minPlayableForStart} عناصر على الأقل لأسئلة اختيار من متعدد حقيقية`
                : `Set is too small — at least ${minPlayableForStart} playable items are needed for real multiple-choice questions`
              : undefined
          } aria-label={
            isGameStartDisabled(playablePoolCount, minPlayableForStart)
              ? isRtl
                ? `المجموعة صغيرة جداً — يلزم ${minPlayableForStart} عناصر على الأقل لأسئلة اختيار من متعدد حقيقية`
                : `Set is too small — at least ${minPlayableForStart} playable items are needed for real multiple-choice questions`
              : undefined
          }
          className="flex-1 max-w-md py-2.5 px-6 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold text-sm shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-primary min-h-[44px]"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>{isRtl ? 'ابدأ اللعبة الآن' : 'Start Game Now'}</span>
        </button>
      </div>
    </div>
  );
};
