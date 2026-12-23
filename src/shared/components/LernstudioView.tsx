import React, { useState, useMemo } from 'react';
import { isLiveActiveRecord } from '../../utils/studentGroupGuards'; // R23 R36 variant gone spellings
import { useLocalToast } from '../useLocalToast';
import { LernstudioSet, LernstudioThemeId, LernstudioLevel, LernstudioGameMode, LernstudioSetKind } from '../../types/lernstudio';
import { Group } from '../../types';
import { LERNSTUDIO_THEMES } from './lernstudioThemes';
import { inferSetKind, hasGrammarContent, getGrammarLessonExercises, stripHeavyGrammarMediaForSync } from '../grammarEngine';
import { LernstudioGameRunner } from './LernstudioGameRunner';
import { LernstudioClassroomBoard } from './LernstudioClassroomBoard';
import { LernstudioWheelGame } from './games/LernstudioWheelGame';
import { LernstudioRaceGame } from './games/LernstudioRaceGame';
import { LernstudioMemoryGame } from './games/LernstudioMemoryGame';
import { LernstudioSortingGame } from './games/LernstudioSortingGame';
import { LernstudioSentenceGame } from './games/LernstudioSentenceGame';
import { LernstudioBalloonPopGame } from './games/LernstudioBalloonPopGame';
import { LernstudioTicTacToeGame } from './games/LernstudioTicTacToeGame';
import { LernstudioUltimateTicTacToeGame } from './games/LernstudioUltimateTicTacToeGame';
import { LernstudioBasketCatchGame } from './games/LernstudioBasketCatchGame';
import { LernstudioSpaceDefenseGame } from './games/LernstudioSpaceDefenseGame';
import { LernstudioWordDetectiveGame } from './games/LernstudioWordDetectiveGame';
import { LernstudioWhackAMoleGame } from './games/LernstudioWhackAMoleGame';
import { LernstudioTugOfWarGame } from './games/LernstudioTugOfWarGame';
import { LernstudioWordNinjaGame } from './games/LernstudioWordNinjaGame';
import { LernstudioBridgeBuilderGame } from './games/LernstudioBridgeBuilderGame';
import { LernstudioColorMasterGame } from './games/LernstudioColorMasterGame';
import { LernstudioFactoryMachineGame } from './games/LernstudioFactoryMachineGame';
import { LernstudioFollowCluesGame } from './games/LernstudioFollowCluesGame';
import { LernstudioIslandCrossingGame } from './games/LernstudioIslandCrossingGame';
import { LernstudioPitStopGame } from './games/LernstudioPitStopGame';
import { LernstudioPuzzleMastersGame } from './games/LernstudioPuzzleMastersGame';
import { LernstudioRobotRepairGame } from './games/LernstudioRobotRepairGame';
import { LernstudioRocketCountdownGame } from './games/LernstudioRocketCountdownGame';
import { LernstudioSpaceFleetGame } from './games/LernstudioSpaceFleetGame';
import { LernstudioSubmarineGame } from './games/LernstudioSubmarineGame';
import { LernstudioTargetAttackGame } from './games/LernstudioTargetAttackGame';
import { LernstudioTeamAuctionGame } from './games/LernstudioTeamAuctionGame';
import { LernstudioTowerArchitectsGame } from './games/LernstudioTowerArchitectsGame';
import { LernstudioVendingMachineGame } from './games/LernstudioVendingMachineGame';
import { LernstudioWhatsInTheBoxGame } from './games/LernstudioWhatsInTheBoxGame';
import { LernstudioWordRhythmGame } from './games/LernstudioWordRhythmGame';
import { LernstudioWordWashGame } from './games/LernstudioWordWashGame';
import { LernstudioGamesPortalView } from './LernstudioGamesPortalView';
import { LernstudioGameSetupScreen, GameSetupConfig } from './LernstudioGameSetupScreen';
import { LernstudioSetEditorModal } from './LernstudioSetEditorModal';
import { LernstudioAiModal } from './LernstudioAiModal';
import { LernstudioWorksheetModal } from './LernstudioWorksheetModal';
import { LernstudioTeachPage } from './LernstudioTeachPage';
import { LernstudioWordsModal } from './LernstudioWordsModal';
import { LernstudioHomeworkModal } from './LernstudioHomeworkModal';
import { GameEffectsProvider } from './effects/GameEffectsOverlay';
import { getLernstudioTranslations, getLocalizedSetTitle, getLocalizedSetTopic, getLocalizedGrade, getLocalizedSetDescription, PROGRAM_GRADES, matchesGradeFilter, isLiveLernstudioSet } from '../../utils/lernstudioTranslations';
import { DEFAULT_LERNSTUDIO_SETS } from '../../data/defaultLernstudioSets';
import {
  SERIES_LIST,
  SERIES_META,
  GRADE_FOLDERS,
  MINE_FOLDER_ID,
  getSetSeriesKey,
  getSetEdition,
  matchesGradeFolder,
  seriesExpectedInGrade,
  stagesForBookInGrade
} from '../seriesMeta';
import { BACK_STEP_EVENT } from '../backNavigation';
import { inAppConfirm } from '../inAppDialog';

/** Standalone Herr Abdul-rahman course portal — opened in the browser, never embedded (in-app course removed 2026-12-04). */
const COURSE_PORTAL_URL = 'https://herr-abdul-rahman.vercel.app';

const BUILTIN_SET_IDS = new Set(DEFAULT_LERNSTUDIO_SETS.map((s) => s.id));

export function isBuiltinLernstudioSet(set: Partial<LernstudioSet> | null | undefined): boolean {
  if (!set || !set.id) return false;
  return set.id.startsWith('curric_') || set.id.startsWith('set_def_') || BUILTIN_SET_IDS.has(set.id);
}

// X-P2-11 — content fingerprint of a set, used to tell "the same set synced
// twice" apart from "two different sets that happen to share a title".
// Built from the actual words (german + arabic), verb ids and grammar topic,
// NOT from item ids: a P2P/imported copy may arrive with regenerated ids
// while keeping the same words, and it must still collapse. Two sets with
// the same title but different words get different fingerprints and both show.
export function getSetContentFingerprint(set: Partial<LernstudioSet> | null | undefined): string {
  if (!set) return '';
  // FIX165 #9: fingerprint ALL item content — sets differing only in
  // plural/conjugation/examples/english/article/difficulty inputs are
  // different sets, not duplicates (the hidden one was uneditable).
  // R23 R13: imageUrl can be a multi-MB data URL — hash it (FNV-1a)
  // instead of embedding it in every dedup key.
  const imageHash = (v: unknown): string => {
    const s = String(v || '');
    if (!s) return '';
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return `img:${s.length}:${(h >>> 0).toString(36)}`;
  };
  const wordParts = (set.items || [])
    .map((it: any) =>
      [
        it.german, it.arabic, it.english, it.article, it.plural, it.wordType,
        it.category, it.exampleSentenceGerman, it.exampleSentenceArabic,
        it.verbId, it.preposition, it.prepositionCase, it.separablePrefix,
        it.conjugation
          ? [it.conjugation.ich, it.conjugation.du, it.conjugation.er_sie_es, it.conjugation.wir, it.conjugation.ihr, it.conjugation.sie_Sie].join(',')
          : '',
        (it.classifications || []).join(','),
        // R23 R13: the remaining content-bearing item fields — sets
        // differing only in syllables/image/emoji/mask/sentence/example
        // collapsed into one card and the other was uneditable.
        it.example, it.emoji, it.missingLetterWord,
        (it.syllables || []).join(','),
        (it.sentence4Elements || []).join(','),
        imageHash(it.imageUrl)
      ]
        // NFC: an NFD re-import of the same set is the same set.
        .map((v) => String(v || '').normalize('NFC').trim().toLowerCase())
        .join('␞')
    )
    .filter((p) => p.replaceAll('␞', '') !== '')
    .sort();
  const verbParts = [...(set.verbIds || [])].map((v) => String(v).trim().toLowerCase()).sort();
  const grammarParts: string[] = [];
  if (set.grammarContent?.grammarTopic) grammarParts.push(`g:${set.grammarContent.grammarTopic.trim().toLowerCase()}`);
  if (set.grammarContent?.lessonTitle) grammarParts.push(`l:${set.grammarContent.lessonTitle.trim().toLowerCase()}`);
  // Review20 #9: grammar sets differing only in rules/examples/exercises
  // (or explanations / custom exercises) are DIFFERENT sets — fingerprint
  // the actual content, not just topic/title metadata.
  const gc: any = set.grammarContent || {};
  const norm = (v: unknown) => String(v || '').normalize('NFC').trim().toLowerCase();
  // Review20 pass2 #12: fingerprint ALL content-bearing fields — rule
  // table/tip/summaries, exercise type/tokens/accepted answers/
  // explanation. Two sets differing only there are different sets.
  const exercisePart = (tag: string, e: any) =>
    `${tag}:${norm(e?.type)}␞${norm(e?.question || e?.sentenceWithBlank || e?.faultySentence)}␞${norm(e?.correctAnswer)}␞${(e?.options || []).map(norm).sort().join(',')}␞${(e?.tokens || []).map(norm).join(',')}␞${(e?.acceptedAnswers || []).map(norm).sort().join(',')}␞${norm(e?.explanationAr || e?.explanation)}␞${norm(e?.prompt)}`;
  for (const r of gc.rules || [])
    grammarParts.push(
      `gr:${norm(r?.title)}␞${norm(r?.titleAr)}␞${norm(r?.summaryAr)}␞${norm(r?.summaryDe)}␞${norm(r?.pattern)}␞${norm(r?.tipAr)}␞${norm(r?.tipDe)}␞${(r?.table?.headers || []).map(norm).join(',')}␞${(r?.table?.rows || []).map((row: any) => (row || []).map(norm).join(',')).join(';')}`
    );
  for (const e of gc.examples || [])
    grammarParts.push(`ge:${norm(e?.german)}␞${norm(e?.arabic)}␞${norm(e?.highlight)}␞${norm(e?.noteAr)}`);
  for (const e of gc.exercises || []) grammarParts.push(exercisePart('gx', e));
  if (gc.explanationAr || gc.explanationDe || gc.explanationEn)
    grammarParts.push(`gxpl:${norm(gc.explanationAr)}␞${norm(gc.explanationDe)}␞${norm(gc.explanationEn)}`);
  for (const e of (set as any).customExercises || []) grammarParts.push(exercisePart('cx', e));
  grammarParts.sort();
  const parts = [...wordParts, ...verbParts.map((v) => `v:${v}`), ...grammarParts];
  return parts.length === 0 ? '' : `${parts.length}#${parts.join('|')}`;
}

// X-P2-11 — library dedup key. Built-ins dedup by title only (fixed data).
// Custom sets dedup by title + creator teacher + level/grade/topic + content
// fingerprint, so a same-title set with different words is a different set.
// A set with no content at all (empty import) falls back to its id, so two
// distinct empty sets with the same title both stay visible.
const normMeta = (v: unknown): string => String(v || '').normalize('NFC').trim().toLowerCase();

// Perf 2026-12-22: the dedup key fingerprints every word (and hashes
// image data URLs) and was recomputed for all ~378 sets on every
// search keystroke. Cache per set object identity + teacher (sets are
// replaced immutably on edit, so a changed set is a new object).
const libraryDedupKeyCache = new WeakMap<object, Map<string, string>>();
export function getLibraryDedupKey(
  set: Partial<LernstudioSet> | null | undefined,
  effectiveTeacher: string
): string {
  if (set && typeof set === 'object') {
    let byTeacher = libraryDedupKeyCache.get(set);
    const hit = byTeacher?.get(effectiveTeacher || '');
    if (hit !== undefined) return hit;
    const out = getLibraryDedupKeyRaw(set, effectiveTeacher);
    if (!byTeacher) { byTeacher = new Map(); libraryDedupKeyCache.set(set, byTeacher); }
    byTeacher.set(effectiveTeacher || '', out);
    return out;
  }
  return getLibraryDedupKeyRaw(set, effectiveTeacher);
}
function getLibraryDedupKeyRaw(
  set: Partial<LernstudioSet> | null | undefined,
  effectiveTeacher: string
): string {
  if (!set) return '';
  const cleanTitleBase = (set.title || '').normalize('NFC').replace(/\((Copy|نسخة)\)/gi, '').trim().toLowerCase();
  if (!cleanTitleBase) return '';
  const fingerprint = getSetContentFingerprint(set);
  // Review20 #9: built-ins dedupe by title + content too — two built-in
  // grammar sets sharing a title but not exercises must both show.
  if (isBuiltinLernstudioSet(set)) {
    // Review20 pass2 #12: empty-content builtin copies (same title,
    // different synced ids) collapse to one card again — the id
    // fallback made every synced copy show. (Custom empty sets keep
    // the id fallback below: distinct teacher empties stay visible.)
    return fingerprint ? `${cleanTitleBase}::builtin::${fingerprint}` : `${cleanTitleBase}::builtin::empty`;
  }
  const teacherPart = (effectiveTeacher || '').normalize('NFC').trim().toLowerCase() || set.id || '';
  const metaPart = `${normMeta(set.level)}::${normMeta(set.grade)}::${normMeta(set.topic)}::${normMeta((set as any).series)}::${normMeta((set as any).edition)}::${normMeta((set as any).setKind)}::${normMeta((set as any).difficulty)}::${normMeta((set as any).assignedGroupId)}::${normMeta((set as any).description)}::${normMeta((set as any).category)}`;
  return fingerprint
    ? `${cleanTitleBase}::${teacherPart}::${metaPart}::${fingerprint}`
    : `${cleanTitleBase}::${teacherPart}::${metaPart}::id:${set.id || ''}`;
}

// X-P2-11 — pure library dedup pass (id dedup + title/content dedup), the same
// rule the library list uses. Exported for tests.
export function dedupeLibrarySets<T extends Partial<LernstudioSet>>(
  sets: readonly T[],
  getTeacherName: (set: T) => string
): T[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const out: T[] = [];
  for (const set of sets) {
    if (!set || !set.id || !isLiveLernstudioSet(set)) continue; // R23 R10 legacy/deleted
    if (seenIds.has(set.id)) continue;
    const key = getLibraryDedupKey(set, getTeacherName(set));
    if (key && seenKeys.has(key)) continue;
    seenIds.add(set.id);
    if (key) seenKeys.add(key);
    out.push(set);
  }
  return out;
}

// X-P2-13 — clamp the library page when the list shrinks (e.g. after deletes)
// so the view never sits on a page past the last one. Exported for tests.
/** FIX165 #12: the folder a new set inherits when created from inside
 * one (book/stage or grade/book/stage). 'mine' needs no series — the
 * mine folder is every non-builtin set. Exported for tests. */
export function folderCreationContext(input: {
  folderViewMode: 'book' | 'grade';
  selectedSeriesFolder: string | null;
  selectedStageFolder: string | null;
  selectedGradeFolder: string | null;
  selectedGradeBookFolder: string | null;
}): { initialSeries?: string; initialEdition?: string; initialGrade?: string } {
  const gradeLabel = (id: string | null): string | undefined => {
    if (!id) return undefined;
    const program = PROGRAM_GRADES.find((g) => g.id === id);
    if (program) return program.labelAr;
    if (id === 'grade_10') return 'جريد 10';
    if (id === 'klasse_11') return 'Klasse 11';
    return undefined;
  };
  if (input.folderViewMode === 'book') {
    if (!input.selectedSeriesFolder || input.selectedSeriesFolder === MINE_FOLDER_ID) return {};
    // R23 R16: grade10 stage never matched the single-digit regex.
    const stageGrade = input.selectedStageFolder?.match(/^grade(\d{1,2})$/);
    return {
      initialSeries: input.selectedSeriesFolder,
      ...(input.selectedStageFolder ? { initialEdition: input.selectedStageFolder } : {}),
      ...(stageGrade ? { initialGrade: gradeLabel(`grade_${stageGrade[1]}`) } : {})
    };
  }
  // R23 R16: the 'mine' folder is not a series in grade mode either.
  const gradeBookFolder =
    input.selectedGradeBookFolder && input.selectedGradeBookFolder !== MINE_FOLDER_ID
      ? input.selectedGradeBookFolder
      : null;
  return {
    ...(gradeBookFolder ? { initialSeries: gradeBookFolder } : {}),
    ...(gradeBookFolder && input.selectedStageFolder
      ? { initialEdition: input.selectedStageFolder }
      : {}),
    ...(gradeLabel(input.selectedGradeFolder)
      ? { initialGrade: gradeLabel(input.selectedGradeFolder) }
      : {})
  };
}

export function clampLibraryPage(currentPage: number, totalPages: number): number {
  // R23 R15: fractional/Infinity pages sliced the list at 2.5 / past end.
  const safeTotal = Number.isFinite(totalPages) ? Math.max(1, Math.floor(totalPages)) : 1;
  const safeCurrent = Number.isFinite(currentPage) ? Math.floor(currentPage) : 1;
  return Math.min(Math.max(1, safeCurrent), safeTotal);
}

// OLD-C3 — main-library search. The homework picker already searches inside
// the set's words (filterLernstudioSetsByQuery in lernstudioTranslations);
// the main library's matchQuery only checked title/topic/grade/teacher/
// grammar titles, so searching for a word a set contains found nothing.
// This keeps every field the old inline check had and adds the words
// (German + Arabic), mirroring the picker. Exported for tests.
export function matchesLibrarySearchQuery(
  set: Partial<LernstudioSet> | null | undefined,
  query: string,
  effectiveTeacher: string
): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  if (!set) return false;
  if (normalizeSearchText(set.title || '').includes(q)) return true;
  if (normalizeSearchText(set.topic || '').includes(q)) return true;
  if (normalizeSearchText(set.grade || '').includes(q)) return true;
  if (normalizeSearchText(effectiveTeacher || '').includes(q)) return true;
  if (normalizeSearchText(set.grammarContent?.lessonTitleAr || '').includes(q)) return true;
  if (normalizeSearchText(set.grammarContent?.lessonTitleDe || '').includes(q)) return true;
  // FIX165 #9: search every identifying field, not just titles/words.
  const gc: any = set.grammarContent || {};
  const extraFields = [
    gc.lessonTitle, gc.lessonTitleEn, gc.grammarTopic, gc.grammarTopicAr,
    gc.grammarTopicDe, gc.grammarTopicEn, set.description, set.category,
    set.level, set.series, set.edition,
    SERIES_META[set.series as keyof typeof SERIES_META]?.nameAr,
    SERIES_META[set.series as keyof typeof SERIES_META]?.nameDe
  ];
  if (extraFields.some((f) => f && normalizeSearchText(String(f)).includes(q))) return true;
  if (
    Array.isArray(set.items) &&
    set.items.some(
      // R23 R16: a null item row crashed library search.
      (it: any) =>
        it &&
        (normalizeSearchText(it.german || '').includes(q) ||
          normalizeSearchText(it.arabic || '').includes(q) ||
          normalizeSearchText(it.english || '').includes(q) ||
          normalizeSearchText(it.plural || '').includes(q) ||
          normalizeSearchText(it.category || '').includes(q))
    )
  ) {
    return true;
  }
  return false;
}

// OLD-C3 — newest-first ordering for the main library, same rule as the
// homework picker (filterAndSortHomeworkSets): valid createdAt descending;
// sets without a parseable date sink to the bottom in stable input order.
// Exported for tests.
export function sortSetsNewestFirst<T extends Partial<LernstudioSet>>(sets: readonly T[]): T[] {
  return [...sets].sort((a, b) => {
    const aTime = a?.createdAt ? Date.parse(a.createdAt) : NaN;
    const bTime = b?.createdAt ? Date.parse(b.createdAt) : NaN;
    // R23 R15: invalid dates sink BELOW every real date (epoch-0
    // fallback ranked them above pre-1970 sets).
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) return 0;
    if (Number.isNaN(aTime)) return 1;
    if (Number.isNaN(bTime)) return -1;
    return bTime - aTime;
  });
}

// Idea 7 — "Recently used sets" row at the top of Lernstudio. Tracked
// locally in localStorage ONLY: no sync, no Firestore, never leaves the
// device. Stores set ids only (most-recent first, capped); the row resolves
// them against the current library, so deleted/archived sets just drop out.
// Exported for tests.
export const RECENT_SETS_STORAGE_KEY = 'dl_lernstudio_recent_sets';
export const MAX_RECENT_SETS = 6;

// R23 R15: one cleaning rule for record/load/save — trimmed, deduped,
// capped. Duplicates/whitespace ids survived every path before and
// the row showed the same set twice (or never resolved a padded id).
const cleanRecentSetIds = (ids: readonly unknown[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids || []) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_RECENT_SETS) break;
  }
  return out;
};

export function recordRecentSetId(prevIds: readonly string[], setId: string): string[] {
  const id = (setId || '').trim();
  if (!id) return cleanRecentSetIds(prevIds);
  return cleanRecentSetIds([id, ...(prevIds || [])]);
}

export function loadRecentSetIds(): string[] {
  try {
    const storage = (globalThis as any).localStorage as Storage | undefined;
    if (!storage) return [];
    const raw = storage.getItem(RECENT_SETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return cleanRecentSetIds(parsed);
  } catch {
    return [];
  }
}

export function saveRecentSetIds(ids: readonly string[]): void {
  try {
    const storage = (globalThis as any).localStorage as Storage | undefined;
    if (!storage) return;
    storage.setItem(RECENT_SETS_STORAGE_KEY, JSON.stringify(cleanRecentSetIds(ids)));
  } catch {
    // Local-only history is best-effort; a full/blocked storage must never
    // break opening a set.
  }
}

export function resolveRecentSets<T extends { id: string }>(
  recentIds: readonly string[],
  sets: readonly T[]
): T[] {
  // R23 R16: padded ids never resolved; null rows crashed the row.
  const byId = new Map(
    (sets || []).filter((s) => s && s.id).map((s) => [String(s.id).trim(), s])
  );
  const out: T[] = [];
  const seen = new Set<string>();
  for (const rawId of recentIds || []) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const set = byId.get(id);
    if (set) out.push(set);
  }
  return out;
}

import { CHILDREN_LEVEL_CATEGORIES } from '../../data/childrenTopicsPreset';
import { useApp } from '../../context/AppContext';
import { auth } from '../firebaseCloudSync';
import {
  subscribeTeacherAuth,
  getCurrentHomeworkOwnerUid,
  migrateLegacyHomeworkForAccount,
  getHomeworkSummaryStats,
  homeworkFlagValue
} from '../homeworkStorageSync';
import { RandomStudentPickerModal } from '../RandomStudentPickerModal';
import { speakGermanText } from '../../utils/audioSpeechUtils';
import { normalizeSearchText } from '../../utils/nameUtils';
import { buildSeededSessionDeck } from '../lernstudioVocabularyAdapter';
import { recordLernstudioGameResult, loadLernstudioGameResults, buildSetGameStatsMap, LernstudioSetGameStats } from '../lernstudioGameResults';
import type { LernstudioGameCompletionPayload } from '../../types/lernstudio';
import {
  ALL_VERBS,
  ALL_VERB_CLASSIFICATIONS,
  ALL_VERB_TOPIC_TAGS,
  BUILTIN_VERB_GROUPS,
  buildLernstudioSetFromVerbs,
  filterVerbs,
  resolveVerbsFromSelection
} from '../verbEngine';
import {
  createCustomVerbGroup,
  extractVerbGroupsFromLernstudioSets,
  forkBuiltinVerbGroup,
  hydrateVerbGroupSet,
  isVerbGroupSet,
  updateCustomVerbGroup,
  verbGroupToLernstudioSet
} from '../verbGroupSync';
import type {
  VerbClassification,
  VerbEntry,
  VerbGroupCategory,
  VerbGroupDefinition,
  VerbLevel,
  VerbTopicTag
} from '../verbLibrary/verbTypes';

import {
  Sparkles,
  Plus,
  Gamepad2,
  Trophy,
  Printer,
  Search,
  Filter,
  Palette,
  Download,
  Copy,
  Check,
  Trash2,
  Archive,
  Edit3,
  Layers,
  Award,
  ChevronRight,
  ChevronLeft,
  Folder,
  BookOpen,
  Eye,
  Share2,
  Dices,
  Send,
  BarChart3,
  Bot,
  GraduationCap,
  Volume2,
  X,
  RefreshCw,
  Camera,
  History
} from 'lucide-react';

interface Props {
  sets: LernstudioSet[];
  groups: Group[];
  schoolName?: string;
  teacherName?: string;
  onSaveSet: (set: LernstudioSet, opts?: { silent?: boolean }) => void;
  onDeleteSet: (setId: string) => void;
  language: string;
}

export const LernstudioView: React.FC<Props> = ({
  sets = [],
  groups = [],
  schoolName,
  teacherName,
  onSaveSet,
  onDeleteSet,
  language = 'ar'
}) => {
  const { students, syncAllPeers, syncState } = useApp();
  const t = getLernstudioTranslations(language);

  // Local-only game result stats (IndexedDB / storageService)
  const [gameStatsMap, setGameStatsMap] = useState<Map<string, LernstudioSetGameStats>>(new Map());
  const [isP2pSyncing, setIsP2pSyncing] = useState(false);

  React.useEffect(() => {
    loadLernstudioGameResults().then(res => {
      setGameStatsMap(buildSetGameStatsMap(res));
    }).catch(() => {});
  }, []);

  // Idea 7 — recently used sets (local only, no sync, no Firestore).
  // Verb-group temp sets are not vocabulary sets, so they are never
  // recorded — the row only ever shows real library sets.
  const [recentSetIds, setRecentSetIds] = useState<string[]>(() => loadRecentSetIds());
  const recordRecentSet = React.useCallback((set: LernstudioSet | null | undefined) => {
    if (!set?.id || isVerbGroupSet(set)) return;
    setRecentSetIds((prev) => {
      const next = recordRecentSetId(prev, set.id);
      saveRecentSetIds(next);
      return next;
    });
  }, []);
  const clearRecentSets = React.useCallback(() => {
    setRecentSetIds([]);
    saveRecentSetIds([]);
  }, []);

  const handleSaveSetLocal = (set: LernstudioSet) => {
    const isBuiltin = isBuiltinLernstudioSet(set);
    const fallbackTeacherName =
      teacherName?.trim() || auth?.currentUser?.displayName?.trim() || undefined;
    // Army-learning #9: an EXISTING unattributed (shared/imported) set is
    // not claimed as mine just by saving it; only brand-new sets are
    // stamped with my name/uid.
    const isExistingUnattributed =
      !set.createdByUid?.trim() &&
      sets.some((s) => s.id === set.id && !s.createdByUid?.trim());
    const enrichedSet: LernstudioSet = isBuiltin
      ? set
      : isExistingUnattributed
        ? set
        : {
            ...set,
            createdByTeacherName: set.createdByTeacherName?.trim() || fallbackTeacherName,
            createdByUid: set.createdByUid?.trim() || activeAuthUid || undefined
          };
    onSaveSet(enrichedSet);
  };

  const handleDeleteSetLocal = (setId: string) => {
    onDeleteSet(setId);
  };

  const handleTriggerP2pSync = async () => {
    if (isP2pSyncing) return;
    setIsP2pSyncing(true);
    try {
      if (syncAllPeers) {
        await syncAllPeers();
      }
    } finally {
      setIsP2pSyncing(false);
    }
  };

  const [activeAuthUid, setActiveAuthUid] = useState<string | null>(() => getCurrentHomeworkOwnerUid());

  // Automatically backfill and fix createdByTeacherName on any local custom sets created by this teacher that lack it
  const backfilledSetIdsRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const resolvedMyName =
      teacherName?.trim() || auth?.currentUser?.displayName?.trim() || '';
    if (!resolvedMyName) return;

    sets.forEach((s) => {
      if (!s || !s.id || !isLiveLernstudioSet(s) || isBuiltinLernstudioSet(s)) return;
      if (s.createdByTeacherName?.trim()) return;
      // Army-learning #9: only stamp sets provably mine (uid matches).
      // Unattributed shared/imported sets are never claimed, and the
      // cosmetic stamp saves silently (no toast per set on open).
      if (!activeAuthUid || s.createdByUid !== activeAuthUid) return;
      if (backfilledSetIdsRef.current.has(s.id)) return;

      backfilledSetIdsRef.current.add(s.id);
      const stamped: LernstudioSet = {
        ...s,
        createdByTeacherName: resolvedMyName
      };
      onSaveSet(stamped, { silent: true });
    });
  }, [sets, teacherName, activeAuthUid]);

  const setsRef = React.useRef<LernstudioSet[]>(sets);
  React.useEffect(() => {
    setsRef.current = sets;
  }, [sets]);

  // Teach-page deep link: opening the Teach page pushes
  // `#/lernstudio/teach/<setId>` so the Android/browser Back button returns
  // to the sets list (same pattern as the homework player hash in App.tsx).
  // The visible Back button always works even if the hash cannot be used.
  const TEACH_HASH_PREFIX = '#/lernstudio/teach/';
  const teachHashPushedRef = React.useRef(false);
  const getTeachHashSetId = (): string | null => {
    if (typeof window === 'undefined') return null;
    const hash = window.location.hash || '';
    if (!hash.startsWith(TEACH_HASH_PREFIX)) return null;
    try {
      const id = decodeURIComponent(hash.slice(TEACH_HASH_PREFIX.length));
      return id || null;
    } catch {
      return null;
    }
  };
  const stripTeachHash = () => {
    try {
      if (getTeachHashSetId()) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // Hash cleanup is best-effort; the Back button always works.
    }
  };
  const openTeachPage = (set: LernstudioSet) => {
    recordRecentSet(set);
    setTeachPageSet(set);
    try {
      window.history.pushState(null, '', `${TEACH_HASH_PREFIX}${encodeURIComponent(set.id)}`);
      teachHashPushedRef.current = true;
    } catch {
      // Hash is best-effort; the page still opens.
    }
  };
  const closeTeachPage = () => {
    // Clear state synchronously so the UI responds at once, then step back
    // one history entry (the one openTeachPage pushed) so Back stays in sync.
    setTeachPageSet(null);
    if (teachHashPushedRef.current) {
      teachHashPushedRef.current = false;
      try {
        window.history.back();
        return;
      } catch {
        // Fall through to stripping the hash below.
      }
    }
    stripTeachHash();
  };
  React.useEffect(() => {
    const syncTeachHash = () => {
      const id = getTeachHashSetId();
      if (!id) {
        teachHashPushedRef.current = false;
        setTeachPageSet((cur) => (cur ? null : cur));
        return;
      }
      // Hash points at a Teach page (Back/forward or a shared link):
      // reopen it when the set is known. Temporary verb sets are not in
      // `sets`, so a stale hash for one of them simply leaves the list open.
      setTeachPageSet((cur) => {
        if (cur && cur.id === id) return cur;
        const found = (setsRef.current || []).find((s) => s.id === id && isLiveLernstudioSet(s)); // R23 R10 dead set deep link
        return found || cur;
      });
    };
    // Deep link on mount (e.g. refresh while on the Teach page).
    syncTeachHash();
    window.addEventListener('popstate', syncTeachHash);
    window.addEventListener('hashchange', syncTeachHash);
    return () => {
      window.removeEventListener('popstate', syncTeachHash);
      window.removeEventListener('hashchange', syncTeachHash);
      // Do not leave a stale Teach hash behind when this view unmounts
      // (e.g. switching tabs) — the Teach state is gone with the component.
      stripTeachHash();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme State
  const [currentThemeId, setCurrentThemeId] = useState<LernstudioThemeId>('neutral');
  const activeTheme = LERNSTUDIO_THEMES[currentThemeId];

  // Mode View State
  const [activeMode, setActiveMode] = useState<LernstudioGameMode>('hub');
  const [selectedSetForMode, setSelectedSetForMode] = useState<LernstudioSet | null>(null);
  const [gameSetupConfig, setGameSetupConfig] = useState<GameSetupConfig | null>(null);

  // Modals
  const [isSetEditorOpen, setIsSetEditorOpen] = useState(false);
  const [setToEdit, setSetToEdit] = useState<LernstudioSet | null>(null);

  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiModalInitialTab, setAiModalInitialTab] = useState<'generate' | 'import' | 'from_images'>('generate');
  const [isRandomPickerOpen, setIsRandomPickerOpen] = useState(false);

  const [isWorksheetModalOpen, setIsWorksheetModalOpen] = useState(false);
  const [selectedSetForWorksheet, setSelectedSetForWorksheet] = useState<LernstudioSet | null>(null);

  // Teach/Presentation is a FULL PAGE, not a modal: when set, renderContent()
  // renders only the Teach page instead of the sets list.
  const [teachPageSet, setTeachPageSet] = useState<LernstudioSet | null>(null);

  const [isWordsModalOpen, setIsWordsModalOpen] = useState(false);
  const [selectedSetForWordsModal, setSelectedSetForWordsModal] = useState<LernstudioSet | null>(null);
  // Boody open_dictation_practice bridge (2026-12-21): the executor
  // stamps a pending set id (sessionStorage, 30s) and fires an event;
  // we open that set's words modal, which auto-opens dictation.
  React.useEffect(() => {
    const openPending = () => {
      try {
        const raw = sessionStorage.getItem('gluck_pending_dictation');
        if (!raw) return;
        const pend = JSON.parse(raw);
        if (!pend?.setId || Date.now() - (pend.at || 0) > 30000) return;
        const found = (setsRef.current || []).find((s) => s.id === pend.setId && isLiveLernstudioSet(s)); // R23 R10
        if (!found) return;
        setSelectedSetForWordsModal(found);
        setIsWordsModalOpen(true);
      } catch { /* bridge is best-effort */ }
    };
    openPending();
    window.addEventListener('gluck-open-dictation', openPending);
    return () => window.removeEventListener('gluck-open-dictation', openPending);
  }, []);

  const [isHomeworkModalOpen, setIsHomeworkModalOpen] = useState(false);
  const [selectedSetForHomework, setSelectedSetForHomework] = useState<LernstudioSet | null>(null);
  const [homeworkModalInitialTab, setHomeworkModalInitialTab] = useState<'create' | 'results'>('create');

  // Folder browsing state lives up here (before the back-step effect below):
  // the effect's deps + handler read these, so they must be declared first
  // (2026-11-30 P1-8 — declaring them after the effect was a TDZ error).
  const [selectedSeriesFolder, setSelectedSeriesFolder] = useState<string | null>(null);
  const [selectedStageFolder, setSelectedStageFolder] = useState<string | null>(null);
  const [selectedGradeFolder, setSelectedGradeFolder] = useState<string | null>(null);
  const [selectedGradeBookFolder, setSelectedGradeBookFolder] = useState<string | null>(null);

  // Android back button: step back one inner screen (teach page, game
  // modes) with the same close functions the visible back buttons use.
  // While one of this view's own modals is open, do NOT handle the press —
  // App's generic overlay fallback closes the modal instead.
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onBackStep = (event: Event) => {
      if (isSetEditorOpen || isAiModalOpen || isRandomPickerOpen || isWorksheetModalOpen || isWordsModalOpen || isHomeworkModalOpen) {
        return;
      }
      if (teachPageSet) {
        event.preventDefault();
        closeTeachPage();
        return;
      }
      if (activeMode === 'games_portal') {
        event.preventDefault();
        setActiveMode('hub');
        setGameSetupConfig(null);
        return;
      }
      if (activeMode !== 'hub') {
        event.preventDefault();
        setActiveMode('games_portal');
        setGameSetupConfig(null);
        return;
      }
      // Folder drill-in (2026-11-30 P1-8): step back one folder level at a
      // time — deepest first (stage → book → grade → series) — instead of
      // jumping to Home. Stage is deepest in both modes (series → stage,
      // grade → book → stage).
      if (selectedStageFolder) {
        event.preventDefault();
        setSelectedStageFolder(null);
        return;
      }
      if (selectedGradeBookFolder) {
        event.preventDefault();
        setSelectedGradeBookFolder(null);
        return;
      }
      if (selectedGradeFolder) {
        event.preventDefault();
        setSelectedGradeFolder(null);
        return;
      }
      if (selectedSeriesFolder) {
        event.preventDefault();
        setSelectedSeriesFolder(null);
      }
    };
    window.addEventListener(BACK_STEP_EVENT, onBackStep);
    return () => {
      window.removeEventListener(BACK_STEP_EVENT, onBackStep);
    };
    // closeTeachPage is intentionally not a dep: it only uses refs/setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teachPageSet, activeMode, isSetEditorOpen, isAiModalOpen, isRandomPickerOpen, isWorksheetModalOpen, isWordsModalOpen, isHomeworkModalOpen, selectedSeriesFolder, selectedStageFolder, selectedGradeFolder, selectedGradeBookFolder]);
  const studentsRef = React.useRef(students);
  const groupsRef = React.useRef(groups);
  const backfilledUidsRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    studentsRef.current = students;
  }, [students]);
  React.useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  const [homeworkStats, setHomeworkStats] = useState<{ assignmentsCount: number; submissionsCount: number; inProgressCount: number }>(() =>
    getHomeworkSummaryStats(students)
  );

  React.useEffect(() => {
    const unsubAuth = subscribeTeacherAuth((user) => {
      const nextUid = user?.uid?.trim() || null;
      if (nextUid && user && !backfilledUidsRef.current.has(nextUid)) {
        const migOpts = {
          uid: nextUid,
          email: user.email,
          ownedGroupIds: (groupsRef.current || []).map((g) => g.id),
          ownedSetIds: (setsRef.current || []).map((s) => s.id),
          ownedStudentIds: (studentsRef.current || []).map((st) => st.id)
        };
        const migRes = migrateLegacyHomeworkForAccount(migOpts);
        if (migRes.status === 'failed') {
          console.warn('[LernstudioView] Legacy homework migration failed:', migRes.error);
        } else {
          backfilledUidsRef.current.add(nextUid);
        }
      }
      setActiveAuthUid(nextUid);
      setHomeworkStats(getHomeworkSummaryStats(studentsRef.current));
    });
    return () => unsubAuth();
  }, []);

  // Local event listeners for Homework Monitoring inside Lernstudio (cloud reads happen on-demand inside LernstudioHomeworkModal)
  React.useEffect(() => {
    const refreshStats = () => {
      setHomeworkStats(getHomeworkSummaryStats(studentsRef.current));
    };

    refreshStats();
    window.addEventListener('gluck-homework-deleted', refreshStats);
    window.addEventListener('glueck-homework-sync-updated', refreshStats);

    return () => {
      window.removeEventListener('gluck-homework-deleted', refreshStats);
      window.removeEventListener('glueck-homework-sync-updated', refreshStats);
    };
  }, [activeAuthUid]);

  React.useEffect(() => {
    setHomeworkStats(getHomeworkSummaryStats(students));
  }, [isHomeworkModalOpen, students, activeAuthUid]);

  // Copy Set Code State
  const [copiedSetId, setCopiedSetId] = useState<string | null>(null);
  const { toastMsg: copiedSetMessage, showToast: showCopiedSetMessage, clearToast: clearCopiedSetMessage } = useLocalToast(4500); // pass8 P3-2

  // Hub Library Switcher: Vocabulary Sets vs Verb Library (2,206) vs Verb Groups
  const [hubSection, setHubSection] = useState<'vocab' | 'verb_library' | 'verb_groups'>('vocab');

  // Verb Library Browser State
  const [verbSearch, setVerbSearch] = useState('');
  const [verbLevelFilter, setVerbLevelFilter] = useState<'all' | VerbLevel>('all');
  const [verbClassFilter, setVerbClassFilter] = useState<'all' | VerbClassification>('all');
  const [verbTopicFilter, setVerbTopicFilter] = useState<'all' | VerbTopicTag>('all');
  const [verbPage, setVerbPage] = useState(1);
  const [expandedVerbId, setExpandedVerbId] = useState<string | null>(null);
  const [selectedVerbIds, setSelectedVerbIds] = useState<string[]>([]);

  // Verb Groups State (built-in + cross-teacher custom/forked groups)
  const [verbGroupCategoryFilter, setVerbGroupCategoryFilter] = useState<'all' | VerbGroupCategory>('all');
  const [verbGroupSearch, setVerbGroupSearch] = useState('');
  const [selectedVerbGroupIds, setSelectedVerbGroupIds] = useState<string[]>([]);

  // Verb Group Editor Modal State (Create New / Non-Destructive Fork / Edit Custom)
  const [verbGroupEditor, setVerbGroupEditor] = useState<{
    mode: 'create' | 'fork' | 'edit';
    existingGroup?: VerbGroupDefinition;
    sourceBuiltinId?: string;
    basedOnBuiltinGroupId?: string;
    titleDe: string;
    titleAr: string;
    descriptionAr: string;
    creatorTeacherName: string;
    verbIds: string[];
  } | null>(null);
  const [editorVerbSearch, setEditorVerbSearch] = useState('');
  const [editorVerbLevel, setEditorVerbLevel] = useState<'all' | VerbLevel>('all');
  // FIX165 #13: verb-group editor discards only after a dirty confirm,
  // like both other editors. Snapshot taken when the editor opens.
  const verbGroupEditorSnapshotRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (verbGroupEditor && verbGroupEditorSnapshotRef.current === null) {
      verbGroupEditorSnapshotRef.current = JSON.stringify(verbGroupEditor);
    }
    if (!verbGroupEditor) verbGroupEditorSnapshotRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(verbGroupEditor)]);
  const handleCloseVerbGroupEditor = async () => {
    if (
      verbGroupEditor &&
      verbGroupEditorSnapshotRef.current !== null &&
      JSON.stringify(verbGroupEditor) !== verbGroupEditorSnapshotRef.current &&
      !(await inAppConfirm(
        language === 'ar'
          ? 'فيه تعديلات غير محفوظة على مجموعة الأفعال. تخرج وتفقدها؟'
          : 'Unsaved changes to this verb group. Leave and discard them?'
      ))
    ) {
      return;
    }
    setVerbGroupEditor(null);
  };

  const resolvedCreatorName =
    teacherName?.trim() || auth?.currentUser?.displayName?.trim() || 'المعلم';

  const customVerbGroups = useMemo(() => extractVerbGroupsFromLernstudioSets(sets), [sets]);

  const verbLibraryCounts = useMemo(() => {
    let a1 = 0;
    let a2 = 0;
    let b1 = 0;
    for (const v of ALL_VERBS) {
      if (v.level === 'A1') a1++;
      else if (v.level === 'A2') a2++;
      else b1++;
    }
    // Review21: program caps at A2 — B1 verbs are not selectable, so
    // the displayed library total is A1+A2 only.
    return { total: a1 + a2, a1, a2, b1 };
  }, []);

  const filteredVerbs = useMemo(
    () =>
      filterVerbs({
        // Review21: 'all' means A1-A2 (the A2 cap), never B1.
        levels: verbLevelFilter === 'all' ? (['A1', 'A2'] as VerbLevel[]) : [verbLevelFilter],
        classifications: verbClassFilter === 'all' ? undefined : [verbClassFilter],
        topics: verbTopicFilter === 'all' ? undefined : [verbTopicFilter],
        searchQuery: verbSearch
      }),
    [verbLevelFilter, verbClassFilter, verbTopicFilter, verbSearch]
  );

  const VERBS_PER_PAGE = 30;
  const totalVerbPages = Math.max(1, Math.ceil(filteredVerbs.length / VERBS_PER_PAGE));
  const paginatedVerbs = useMemo(() => {
    const safePage = Math.min(verbPage, totalVerbPages);
    const start = (safePage - 1) * VERBS_PER_PAGE;
    return filteredVerbs.slice(start, start + VERBS_PER_PAGE);
  }, [filteredVerbs, verbPage, totalVerbPages]);

  React.useEffect(() => {
    setVerbPage(1);
  }, [verbLevelFilter, verbClassFilter, verbTopicFilter, verbSearch]);

  const editorCandidateVerbs = useMemo(() => {
    // FIX165 #13: 'all' is labelled A1-A2 and the program caps at A2 —
    // B1 verbs must not be selectable here. Already-selected verbs are
    // pinned first so they can always be reviewed/removed, even when
    // outside the first 60 / current search (incl. legacy B1 picks).
    const candidates = filterVerbs({
      levels: editorVerbLevel === 'all' ? (['A1', 'A2'] as VerbLevel[]) : [editorVerbLevel],
      searchQuery: editorVerbSearch
    }).slice(0, 60);
    const selectedIds = verbGroupEditor?.verbIds || [];
    if (selectedIds.length === 0) return candidates;
    const candidateIds = new Set(candidates.map((v) => v.id));
    const pinned = selectedIds
      .filter((id) => !candidateIds.has(id))
      .map((id) => ALL_VERBS.find((v) => v.id === id))
      .filter((v): v is (typeof ALL_VERBS)[number] => Boolean(v));
    return [...pinned, ...candidates];
  }, [editorVerbLevel, editorVerbSearch, verbGroupEditor?.verbIds]);

  const filteredVerbGroups = useMemo(() => {
    const q = normalizeSearchText(verbGroupSearch);
    const combined: VerbGroupDefinition[] = [...customVerbGroups, ...BUILTIN_VERB_GROUPS];
    // Review21: a B1-only group (e.g. B1 Grundverben) is above the A2
    // cap and must not be offered for play/homework/set creation.
    const cappedVerbIds = new Set(
      ALL_VERBS.filter((v) => v.level === 'A1' || v.level === 'A2').map((v) => v.id)
    );
    return combined.filter((g) => {
      if (!g.verbIds.some((id) => cappedVerbIds.has(id))) return false;
      if (verbGroupCategoryFilter !== 'all' && g.category !== verbGroupCategoryFilter) return false;
      if (!q) return true;
      return (
        normalizeSearchText(g.titleDe).includes(q) ||
        normalizeSearchText(g.titleAr).includes(q) ||
        normalizeSearchText(g.createdByTeacherName).includes(q)
      );
    });
  }, [customVerbGroups, verbGroupCategoryFilter, verbGroupSearch]);

  // Filters (Vocabulary Sets tab excludes vgrp_* verb groups so the two libraries stay clearly separated)
  const [searchTerm, setSearchTerm] = useState('');
  // Folder browsing (replaces the old 3 source tabs): by book or by grade.
  // null = folder overview; a selected folder scopes the set list below.
  // Search stays global: while a search term is present, folder scope is ignored.
  const [folderViewMode, setFolderViewMode] = useState<'book' | 'grade'>('book');
  const [selectedSetKindFilter, setSelectedSetKindFilter] = useState<'all' | LernstudioSetKind>('all');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>('all');
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('all');

  const vocabSets = useMemo(
    // OLD-C3: newest first, same as the homework set picker — the list used
    // to show in raw insertion order, burying the set just created.
    () =>
      sortSetsNewestFirst(
        sets.filter((s) => s && s.id && isLiveLernstudioSet(s) && !isVerbGroupSet(s))
      ),
    [sets]
  );

  // Idea 7 — resolve the stored recent ids against the live library, so
  // deleted/archived sets silently drop out of the row.
  const recentSets = useMemo(
    () => resolveRecentSets(recentSetIds, vocabSets),
    [recentSetIds, vocabSets]
  );

  const getEffectiveSetTeacherName = React.useCallback(
    (set: LernstudioSet): string => {
      if (!set || isBuiltinLernstudioSet(set)) return '';
      const explicitName = set.createdByTeacherName?.trim();
      if (explicitName) return explicitName;
      if (!set.createdByUid || (activeAuthUid && set.createdByUid === activeAuthUid)) {
        return teacherName?.trim() || auth?.currentUser?.displayName?.trim() || '';
      }
      return '';
    },
    [teacherName, activeAuthUid]
  );

  // Review16 #45: ONE deduped library list for every counter. The list
  // removes duplicates (id + title/content key), but teacher/category/
  // folder/total counters counted raw vocabSets, so they could say 5
  // while only 4 cards exist.
  const dedupedVocabSets = useMemo(
    () => dedupeLibrarySets(vocabSets, (s) => getEffectiveSetTeacherName(s)),
    [vocabSets, getEffectiveSetTeacherName]
  );

  // Dynamic count for custom created sets (shown on the "مجموعاتي" folder).
  const customSetsCount = useMemo(
    () => dedupedVocabSets.filter((s) => !isBuiltinLernstudioSet(s)).length,
    [dedupedVocabSets]
  );

  // Dynamic Creator Teachers from custom/shared sets
  const availableTeachers = useMemo(() => {
    const map = new Map<string, number>();
    dedupedVocabSets.forEach((s) => {
      if (isBuiltinLernstudioSet(s)) return;
      const tName = getEffectiveSetTeacherName(s);
      if (tName) {
        map.set(tName, (map.get(tName) || 0) + 1);
      }
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
  }, [dedupedVocabSets, getEffectiveSetTeacherName]);

  // Dynamic Categories from available sets
  const availableCategories = useMemo(() => {
    const map = new Map<string, number>();
    dedupedVocabSets.forEach((s) => {
      const cat = s.topic?.trim() || s.category?.trim() || 'عام';
      map.set(cat, (map.get(cat) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([cat, count]) => ({ cat, count }))
      .sort((a, b) => a.cat.localeCompare(b.cat));
  }, [dedupedVocabSets]);

  // Folder counts (sets per series, per grade folder, per series+stage)
  const folderCounts = useMemo(() => {
    const bySeries = new Map<string, number>();
    const byGrade = new Map<string, number>();
    const byStage = new Map<string, number>();
    dedupedVocabSets.forEach((s) => {
      const key = getSetSeriesKey(s);
      bySeries.set(key, (bySeries.get(key) || 0) + 1);
      const ed = getSetEdition(s);
      if (ed) byStage.set(`${key}:${ed}`, (byStage.get(`${key}:${ed}`) || 0) + 1);
    });
    GRADE_FOLDERS.forEach((g) => {
      byGrade.set(g.id, dedupedVocabSets.filter((s) => matchesGradeFolder(s, g.id)).length);
    });
    return { bySeries, byGrade, byStage };
  }, [dedupedVocabSets]);

  // Filtered Sets (with Deduplication Protection)
  const filteredSets = useMemo(() => {
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();

    return vocabSets.filter((set) => {
      if (!set || !set.id || !isLiveLernstudioSet(set)) return false;

      // Deduplicate by ID
      if (seenIds.has(set.id)) return false;

      const isBuiltin = isBuiltinLernstudioSet(set);
      const effectiveTeacher = getEffectiveSetTeacherName(set);

      // Deduplicate built-in sets by title, and custom sets by
      // (title + creator teacher + level/grade/topic + content fingerprint) —
      // X-P2-11: two different sets that share a title but have different
      // words must BOTH show; only a true duplicate (same content, e.g. a
      // P2P copy) collapses.
      const cleanTitleKey = getLibraryDedupKey(set, effectiveTeacher);
      if (cleanTitleKey && seenTitles.has(cleanTitleKey)) {
        return false;
      }

      // Folder scope (book mode / grade mode). Search is global: while a
      // search term is present the folder scope is ignored.
      const q = searchTerm.trim().toLowerCase();
      const searching = q.length > 0;
      let matchFolder = true;
      if (!searching) {
        if (folderViewMode === 'book') {
          if (selectedSeriesFolder) {
            // FIX165 #2: "مجموعاتي" counts every non-builtin set, so
            // its filter must too — creation stamps series:'general'
            // (or a book), and those sets never matched key==='mine'.
            if (selectedSeriesFolder === MINE_FOLDER_ID) {
              matchFolder = !isBuiltin;
            } else {
              const key = getSetSeriesKey(set);
              matchFolder = key === selectedSeriesFolder;
              if (matchFolder && selectedStageFolder) {
                matchFolder = getSetEdition(set) === selectedStageFolder;
              }
            }
          }
        } else if (selectedGradeFolder) {
          matchFolder = matchesGradeFolder(set, selectedGradeFolder);
          if (matchFolder && selectedGradeBookFolder) {
            matchFolder = getSetSeriesKey(set) === selectedGradeBookFolder;
            if (matchFolder && selectedStageFolder) {
              matchFolder = getSetEdition(set) === selectedStageFolder;
            }
          }
        }
      }

      // Filter by Creator Teacher Name
      const matchTeacher =
        selectedTeacherFilter === 'all'
          ? true
          : !isBuiltin && effectiveTeacher === selectedTeacherFilter;

      const matchGrade = matchesGradeFilter(set, selectedGradeFilter);
      const matchKind = selectedSetKindFilter === 'all' || inferSetKind(set) === selectedSetKindFilter;
      const matchCategory =
        selectedCategoryFilter === 'all' ||
        (set.topic?.trim() || set.category?.trim() || 'عام') === selectedCategoryFilter;
      const matchGroup = selectedGroupFilter === 'all' || set.assignedGroupId === selectedGroupFilter;

      // OLD-C3: search also looks inside the set's words (German + Arabic),
      // like the homework picker — the old inline check only matched
      // title/topic/grade/teacher/grammar titles.
      const matchQuery = matchesLibrarySearchQuery(set, searchTerm, effectiveTeacher);

      if (matchFolder && matchTeacher && matchGrade && matchKind && matchCategory && matchGroup && matchQuery) {
        seenIds.add(set.id);
        if (cleanTitleKey) seenTitles.add(cleanTitleKey);
        return true;
      }
      return false;
    });
  }, [vocabSets, folderViewMode, selectedSeriesFolder, selectedStageFolder, selectedGradeFolder, selectedGradeBookFolder, selectedSetKindFilter, selectedTeacherFilter, selectedGradeFilter, selectedCategoryFilter, selectedGroupFilter, searchTerm, getEffectiveSetTeacherName]);

  // Pagination State & Logic
  const ITEMS_PER_PAGE = 12;
  const [currentPage, setCurrentPage] = useState(1);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, folderViewMode, selectedSeriesFolder, selectedStageFolder, selectedGradeFolder, selectedGradeBookFolder, selectedSetKindFilter, selectedTeacherFilter, selectedGradeFilter, selectedCategoryFilter, selectedGroupFilter]);

  const totalPages = Math.ceil(filteredSets.length / ITEMS_PER_PAGE) || 1;

  // X-P2-13: deleting sets from a late page can shrink totalPages below
  // currentPage (e.g. "page 3 of 1" with no cards) — clamp back to the last
  // existing page. (Filter changes already reset to page 1 above.)
  React.useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedSets = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredSets.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredSets, currentPage]);

  // Hydrate vgrp_* sets & merge extraVerbGroupIds when entering a game
  const hydratedSelectedSet = useMemo(() => {
    if (!selectedSetForMode) return null;
    return isVerbGroupSet(selectedSetForMode)
      ? hydrateVerbGroupSet(selectedSetForMode)
      : selectedSetForMode;
  }, [selectedSetForMode]);

  // Review20 pass2 #13: the sampling seed is frozen per game start
  // (gameSetupConfig identity). Deriving Date.now()+random inside the
  // memo meant any sets sync during play (customVerbGroups identity
  // change) re-sampled the deck under the player mid-game.
  const gameSeedRef = React.useRef<{ config: unknown; seed: string } | null>(null);
  if (gameSetupConfig && gameSeedRef.current?.config !== gameSetupConfig) {
    gameSeedRef.current = {
      config: gameSetupConfig,
      seed: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    };
  }
  if (!gameSetupConfig) gameSeedRef.current = null;

  const effectiveSetForMode = useMemo(() => {
    if (!hydratedSelectedSet) return null;
    let workingSet = hydratedSelectedSet;

    if (gameSetupConfig?.extraVerbGroupIds && gameSetupConfig.extraVerbGroupIds.length > 0) {
      const extraVerbs = resolveVerbsFromSelection({
        groupIds: gameSetupConfig.extraVerbGroupIds,
        customGroups: customVerbGroups
      });
      if (extraVerbs.length > 0) {
        const merged = buildLernstudioSetFromVerbs({
          id: `${workingSet.id}_mixed`,
          title: `${workingSet.title} + Verben`,
          titleAr: workingSet.titleTranslations?.ar
            ? `${workingSet.titleTranslations.ar} + أفعال`
            : `${workingSet.title} + أفعال`,
          verbs: extraVerbs,
          level: workingSet.level,
          topic: workingSet.topic,
          extraVocabItems: workingSet.items || [],
          setKind: 'mixed'
        });
        workingSet = {
          ...merged,
          // Review20 #12: keep the library set's id so game results count
          // on its card, and carry grammar/custom exercises through the
          // extra-verb merge instead of dropping them.
          id: workingSet.id,
          grammarContent: workingSet.grammarContent,
          customExercises: workingSet.customExercises,
          verbIds: Array.from(new Set([...(workingSet.verbIds || []), ...(merged.verbIds || [])])),
          hasArticles: workingSet.hasArticles,
          sentenceBuilderSupported: workingSet.sentenceBuilderSupported
        };
      }
    }

    if (gameSetupConfig?.questionCount && workingSet.items.length > gameSetupConfig.questionCount) {
      const cap = Math.max(4, gameSetupConfig.questionCount);
      // Review20 #11: fresh seed per game start — the fixed seed sampled
      // the same subset forever. gameSetupConfig is a new object on each
      // Start, so this memo re-samples; in-game restarts keep the deck.
      const sampled = buildSeededSessionDeck(
        workingSet.items,
        cap,
        `${workingSet.id}_${gameSeedRef.current?.seed || 'setup'}`
      );
      workingSet = {
        ...workingSet,
        items: sampled
      };
    }

    return workingSet;
  }, [hydratedSelectedSet, gameSetupConfig, customVerbGroups]);

  // Handlers
  const handleCopySetCode = async (set: LernstudioSet) => {
    const creatorName = getEffectiveSetTeacherName(set);
    const cleanedSet = stripHeavyGrammarMediaForSync(set);
    const setExportData = {
      title: cleanedSet.title,
      ...(cleanedSet.titleTranslations ? { titleTranslations: cleanedSet.titleTranslations } : {}),
      topic: cleanedSet.topic || 'ألماني',
      ...(cleanedSet.topicTranslations ? { topicTranslations: cleanedSet.topicTranslations } : {}),
      grade: cleanedSet.grade || '',
      // Army23: copy-code must not drop folder/category/verb-fork identity.
      ...(cleanedSet.series ? { series: cleanedSet.series } : {}),
      ...(cleanedSet.edition ? { edition: cleanedSet.edition } : {}),
      ...(cleanedSet.category ? { category: cleanedSet.category } : {}),
      ...(cleanedSet.basedOnBuiltinGroupId
        ? { basedOnBuiltinGroupId: cleanedSet.basedOnBuiltinGroupId }
        : {}),
      level: cleanedSet.level || 'A1',
      difficulty: cleanedSet.difficulty || 'medium',
      hasArticles: homeworkFlagValue((cleanedSet as any).hasArticles) !== false,
      sentenceBuilderSupported: homeworkFlagValue((cleanedSet as any).sentenceBuilderSupported) !== false,
      setKind: inferSetKind(cleanedSet),
      ...(cleanedSet.contentOrigin ? { contentOrigin: cleanedSet.contentOrigin } : {}),
      ...(cleanedSet.verbIds ? { verbIds: cleanedSet.verbIds } : {}),
      ...(creatorName ? { createdByTeacherName: creatorName } : {}),
      description: cleanedSet.description || `مجموعة ${cleanedSet.title}`,
      ...(cleanedSet.descriptionTranslations ? { descriptionTranslations: cleanedSet.descriptionTranslations } : {}),
      items: (cleanedSet.items || []).map((it) => ({
        german: it.german,
        article: it.article || null,
        arabic: it.arabic,
        english: it.english || '',
        plural: it.plural || '',
        exampleSentenceGerman: it.exampleSentenceGerman || '',
        exampleSentenceArabic: it.exampleSentenceArabic || '',
        ...(it.example ? { example: it.example } : {}),
        ...(it.category ? { category: it.category } : {}),
        ...(it.syllables?.length ? { syllables: it.syllables } : {}),
        emoji: it.emoji || '',
        missingLetterWord: it.missingLetterWord || '',
        sentence4Elements: it.sentence4Elements || null,
        ...(it.wordType ? { wordType: it.wordType } : {}),
        ...(it.conjugation ? { conjugation: it.conjugation } : {}),
        ...(it.verbId ? { verbId: it.verbId } : {}),
        ...(it.classifications ? { classifications: it.classifications } : {}),
        ...(it.separablePrefix ? { separablePrefix: it.separablePrefix } : {}),
        ...(it.preposition ? { preposition: it.preposition } : {}),
        ...(it.prepositionCase ? { prepositionCase: it.prepositionCase } : {}),
        // FIX165 #14: short external image URLs travel with the code
        // (data: blobs were already stripped above and stay out).
        ...(it.imageUrl && !it.imageUrl.startsWith('data:') ? { imageUrl: it.imageUrl } : {})
      })),
      ...(cleanedSet.grammarContent
        ? {
            grammarContent: {
              ...cleanedSet.grammarContent,
              // FIX165 #14: pageImageRefs carry sender-local storage
              // keys the recipient cannot resolve — export the refs
              // without them instead of dead keys.
              ...(cleanedSet.grammarContent.pageImageRefs
                ? {
                    pageImageRefs: cleanedSet.grammarContent.pageImageRefs.map(
                      ({ localStorageKey: _localKey, ...ref }) => ref
                    )
                  }
                : {})
            }
          }
        : {}),
      customExercises: cleanedSet.customExercises || []
    };

    const jsonString = JSON.stringify(setExportData, null, 2);

    try {
      // Review 17 #46: success only after the write resolves.
      await navigator.clipboard.writeText(jsonString);
      setCopiedSetId(set.id);
      showCopiedSetMessage(
        language === 'ar'
          ? `تم نسخ كود مجموعة (${set.title}) إلى الحافظة بنجاح! يمكن للطرف الآخر لصقه مباشرة في خيار (استيراد ذكي / AI Import).`
          : `Set code for (${set.title}) copied to clipboard! Share it to paste in AI Import.`
      );
      setTimeout(() => {
        setCopiedSetId(null);
      }, 4500);
    } catch (e) {
      console.warn('Clipboard write error', e);
      setCopiedSetId(null);
      showCopiedSetMessage(
        language === 'ar' ? 'تعذر نسخ كود المجموعة — جرّب تاني' : 'Could not copy the set code — try again'
      );
    }
  };

  const handleShareWhatsApp = (set: LernstudioSet) => {
    const displayTitle = getLocalizedSetTitle(set, language);
    const displayTopic = getLocalizedSetTopic(set, language);
    const items = set.items || [];

    let text = `🇩🇪 *${displayTitle}*\n`;
    text += `📌 ${displayTopic}\n`;
    text += `📚 ${items.length} ${t.vocabularyCount}:\n\n`;

    items.slice(0, 15).forEach((it, idx) => {
      text += `${idx + 1}. ${it.german} ➡️ ${it.arabic}\n`;
    });

    if (items.length > 15) {
      text += `... +${items.length - 15} ${t.vocabularyCount}\n`;
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank');
  };

  const handleGameCompletion = React.useCallback(async (payload: LernstudioGameCompletionPayload) => {
    try {
      const activeGameSet = effectiveSetForMode || hydratedSelectedSet || selectedSetForMode;
      const finalPayload = {
        ...payload,
        setId: payload.setId || activeGameSet?.id || 'unknown_set'
      };
      await recordLernstudioGameResult(finalPayload);
      const results = await loadLernstudioGameResults();
      setGameStatsMap(buildSetGameStatsMap(results));
    } catch (e) {
      console.warn('[LernstudioView] Failed to record game completion:', e);
    }
  }, [effectiveSetForMode, hydratedSelectedSet, selectedSetForMode]);

  const handleDuplicateToEdit = (set: LernstudioSet) => {
    const copySuffix = language === 'ar' ? ' (نسخة)' : ' (Copy)';
    const forked: LernstudioSet = {
      ...set,
      id: `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: `${set.title}${copySuffix}`,
      // Cross-fix P3-4: suffix EVERY title translation (en too) —
      // the old de/ar-only copy was indistinguishable in English.
      titleTranslations: set.titleTranslations
        ? {
            ...Object.fromEntries(
              Object.entries(set.titleTranslations).map(([lang, value]) => [
                lang,
                value ? `${value}${copySuffix}` : value
              ])
            ),
            de: `${set.titleTranslations.de || set.title}${copySuffix}`,
            ar: `${set.titleTranslations.ar || set.title}${copySuffix}`
          }
        : undefined,
      createdByUid: activeAuthUid || undefined,
      createdByTeacherName: resolvedCreatorName,
      // Army23 #5: copy starts unassigned — not silently in the
      // original's group (teacher picks in the editor).
      assignedGroupId: undefined,
      // Army23: fork must not inherit MCP command stamp / publish /
      // archive / sync identity from the source set.
      createdByCommandId: undefined,
      published: undefined,
      publishedAt: undefined,
      isArchived: undefined,
      deleted: undefined,
      version: undefined,
      originDeviceId: undefined,
      originRevision: undefined,
      lastSyncedAt: undefined,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now()
    };
    // R23 R10: legacy archive markers must not ride the fork either.
    delete (forked as any).archived;
    delete (forked as any).status;
    setSetToEdit(forked);
    setIsSetEditorOpen(true);
  };

  const renderContent = () => {
    // Teach/Presentation FULL PAGE: when open it replaces the sets list
    // entirely (both mobile and desktop mounts render this same component).
    if (teachPageSet) {
      return (
        <LernstudioTeachPage
          isOpen
          set={teachPageSet}
          language={language}
          onClose={closeTeachPage}
          onLaunchGame={(gMode) => {
            // Exit to games via the sets list first: clear the Teach page
            // (and its hash) synchronously, then open the game.
            const targetSet = teachPageSet;
            teachHashPushedRef.current = false;
            setTeachPageSet(null);
            stripTeachHash();
            setSelectedSetForMode(targetSet);
            setActiveMode(gMode);
          }}
          onOpenClassroomBoard={() => {
            const targetSet = teachPageSet;
            teachHashPushedRef.current = false;
            setTeachPageSet(null);
            stripTeachHash();
            setSelectedSetForMode(targetSet);
            setActiveMode('classroom');
          }}
        />
      );
    }

    const activeGameSet = effectiveSetForMode || hydratedSelectedSet || selectedSetForMode;

    if (activeMode === 'games_portal' && (hydratedSelectedSet || selectedSetForMode)) {
      return (
        <LernstudioGamesPortalView
          set={(hydratedSelectedSet || selectedSetForMode)!}
          activeTheme={activeTheme}
          language={language}
          onBack={() => {
            setActiveMode('hub');
            setGameSetupConfig(null);
          }}
          onSelectGame={(gMode) => {
            setActiveMode(gMode);
            setGameSetupConfig(null);
          }}
        />
      );
    }

    // GAME SETUP SCREEN INTERCEPTOR: Show Game Setup Screen for any selected game before starting
    // (ultimate_tictactoe has its own dedicated interactive Start Screen with 2P/AI Easy-Medium-Hard & Starter X/O/Random)
    if (
      activeMode !== 'hub' &&
      activeMode !== 'games_portal' &&
      activeMode !== 'ultimate_tictactoe' &&
      (hydratedSelectedSet || selectedSetForMode) &&
      !gameSetupConfig
    ) {
      return (
        <LernstudioGameSetupScreen
          set={(hydratedSelectedSet || selectedSetForMode)!}
          gameModeId={activeMode}
          activeTheme={activeTheme}
          language={language}
          groups={groups}
          students={students}
          onStart={(config) => setGameSetupConfig(config)}
          onBack={() => {
            setActiveMode('games_portal');
            setGameSetupConfig(null);
          }}
        />
      );
    }

    if (activeMode === 'sentence_builder' && activeGameSet) {
      return (
        <LernstudioSentenceGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          initialMode="team"
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'solo_sentence' && activeGameSet) {
      return (
        <LernstudioSentenceGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          initialMode="solo"
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'game' && activeGameSet) {
      return (
        <LernstudioGameRunner
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'classroom' && activeGameSet) {
      return (
        <LernstudioClassroomBoard
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'wheel' && activeGameSet) {
      return (
        <LernstudioWheelGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'race' && activeGameSet) {
      return (
        <LernstudioRaceGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'memory' && activeGameSet) {
      return (
        <LernstudioMemoryGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'sorting' && activeGameSet) {
      return (
        <LernstudioSortingGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'balloon_pop' && activeGameSet) {
      return (
        <LernstudioBalloonPopGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'tictactoe' && activeGameSet) {
      return (
        <LernstudioTicTacToeGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'ultimate_tictactoe' && activeGameSet) {
      return (
        <LernstudioUltimateTicTacToeGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'basket_catch' && activeGameSet) {
      return (
        <LernstudioBasketCatchGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'tug_of_war' && activeGameSet) {
      return (
        <LernstudioTugOfWarGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'word_ninja' && activeGameSet) {
      return (
        <LernstudioWordNinjaGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'space_defense' && activeGameSet) {
      return (
        <LernstudioSpaceDefenseGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'whack_a_mole' && activeGameSet) {
      return (
        <LernstudioWhackAMoleGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'word_detective' && activeGameSet) {
      return (
        <LernstudioWordDetectiveGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'bridge_builder' && activeGameSet) {
      return (
        <LernstudioBridgeBuilderGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'color_master' && activeGameSet) {
      return (
        <LernstudioColorMasterGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'factory_machine' && activeGameSet) {
      return (
        <LernstudioFactoryMachineGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'follow_clues' && activeGameSet) {
      return (
        <LernstudioFollowCluesGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'island_crossing' && activeGameSet) {
      return (
        <LernstudioIslandCrossingGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'pit_stop' && activeGameSet) {
      return (
        <LernstudioPitStopGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'puzzle_masters' && activeGameSet) {
      return (
        <LernstudioPuzzleMastersGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'robot_repair' && activeGameSet) {
      return (
        <LernstudioRobotRepairGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'rocket_countdown' && activeGameSet) {
      return (
        <LernstudioRocketCountdownGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'space_fleet' && activeGameSet) {
      return (
        <LernstudioSpaceFleetGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'submarine_explore' && activeGameSet) {
      return (
        <LernstudioSubmarineGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'target_attack' && activeGameSet) {
      return (
        <LernstudioTargetAttackGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'team_auction' && activeGameSet) {
      return (
        <LernstudioTeamAuctionGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'tower_architects' && activeGameSet) {
      return (
        <LernstudioTowerArchitectsGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'vending_machine' && activeGameSet) {
      return (
        <LernstudioVendingMachineGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'whats_in_box' && activeGameSet) {
      return (
        <LernstudioWhatsInTheBoxGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => {
            setGameSetupConfig(null);
            setActiveMode('games_portal');
          }}
        />
      );
    }

    if (activeMode === 'word_rhythm' && activeGameSet) {
      return (
        <LernstudioWordRhythmGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    if (activeMode === 'word_wash' && activeGameSet) {
      return (
        <LernstudioWordWashGame
          set={activeGameSet}
          activeTheme={activeTheme}
          language={language}
          gameConfig={gameSetupConfig || undefined}
          onGameComplete={handleGameCompletion}
          onBack={() => setActiveMode('games_portal')}
        />
      );
    }

    return (
      <div className="space-y-2 pb-2" dir={language === 'ar' ? 'rtl' : 'ltr'}>
        {/* Top Header & Compact Action Row (Glück Standard) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <h2 className="text-sm sm:text-base font-black text-text-main flex items-center gap-1.5 sm:gap-2">
            <Gamepad2 className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span>{t.hubTitle}</span>
          </h2>

          {/* Action Buttons in ONE Single Row - Icon-Only matching Glück's StudentsView / Dashboard */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 max-w-full">
            {/* 1. Add New Set (Primary Theme) */}
            <button
              type="button"
              onClick={() => {
                setSetToEdit(null);
                setIsSetEditorOpen(true);
              }}
              className="p-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl transition-colors flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title={t.createSet}
              aria-label={t.createSet}
            >
              <Plus className="w-4 h-4 shrink-0 text-white" />
            </button>

            {/* 1b. Open the standalone Herr Abdul-rahman course in the browser */}
            <button
              type="button"
              onClick={() => window.open(COURSE_PORTAL_URL, '_blank')}
              className="p-1.5 bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title={language === 'ar' ? 'افتح كورس Herr Abdul-rahman في المتصفح' : language === 'de' ? 'Herr-Abdul-rahman-Kurs im Browser öffnen' : 'Open the Herr Abdul-rahman course in the browser'}
              aria-label={language === 'ar' ? 'افتح كورس Herr Abdul-rahman في المتصفح' : 'Open the Herr Abdul-rahman course in the browser'}
            >
              <BookOpen className="w-4 h-4 shrink-0 text-primary" />
            </button>

            {/* 2. Random Student Picker */}
            <button
              type="button"
              onClick={() => setIsRandomPickerOpen(true)}
              className="p-1.5 bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title={language === 'ar' ? 'عجلة اختيار طالب عشوائي للحصة' : language === 'de' ? 'Zufallsauswahl für die Stunde' : 'Pick random student for lesson'}
              aria-label={language === 'ar' ? 'عجلة اختيار طالب عشوائي للحصة' : 'Random Student Picker'}
            >
              <Dices className="w-4 h-4 shrink-0 text-primary" />
            </button>

            {/* 3. AI Import / Generator */}
            <button
              type="button"
              onClick={() => {
                setAiModalInitialTab('generate');
                setIsAiModalOpen(true);
              }}
              className="p-1.5 bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title={t.aiImport}
              aria-label={t.aiImport}
            >
              <Bot className="w-4 h-4 shrink-0 text-primary" />
            </button>

            {/* 3b. Learning Set from Book / Textbook Images (camera or upload) */}
            <button
              type="button"
              onClick={() => {
                setAiModalInitialTab('from_images');
                setIsAiModalOpen(true);
              }}
              className="p-1.5 bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title={t.createFromBookImage}
              aria-label={t.createFromBookImage}
            >
              <Camera className="w-4 h-4 shrink-0 text-primary" />
            </button>

            {/* 4. Create Homework */}
            <button
              type="button"
              onClick={() => {
                setSelectedSetForHomework(null);
                setHomeworkModalInitialTab('create');
                setIsHomeworkModalOpen(true);
              }}
              className="p-1.5 bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center justify-center cursor-pointer shrink-0"
              title={language === 'ar' ? 'إنشاء واجب جديد للطلاب' : 'Hausaufgabe erstellen'}
              aria-label={language === 'ar' ? 'إنشاء واجب جديد للطلاب' : 'Hausaufgabe erstellen'}
            >
              <Send className="w-4 h-4 shrink-0 text-primary" />
            </button>

            {/* 5. Homework Monitoring Dashboard (Direct Access in Main App) */}
            <button
              type="button"
              onClick={() => {
                setSelectedSetForHomework(null);
                setHomeworkModalInitialTab('results');
                setIsHomeworkModalOpen(true);
              }}
              className="px-2 py-1.5 justify-center bg-surface-hover hover:bg-surface border border-surface-border active:scale-95 text-text-main rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 relative"
              title={language === 'ar' ? 'متابعة الواجبات ونتائج الطلاب لحظياً' : 'Hausaufgaben-Monitoring'}
              aria-label={language === 'ar' ? 'متابعة الواجبات ونتائج الطلاب لحظياً' : 'Hausaufgaben-Monitoring'}
            >
              <BarChart3 className="w-4 h-4 shrink-0 text-primary" />
              <span className="text-xs font-bold hidden sm:inline">
                {language === 'ar' ? 'متابعة الواجبات' : 'Monitoring'}
              </span>
              {(homeworkStats.submissionsCount > 0 || homeworkStats.inProgressCount > 0) && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums flex items-center gap-1 ${
                    homeworkStats.inProgressCount > 0
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'bg-primary/10 text-primary'
                  }`}
                >
                  {homeworkStats.inProgressCount > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                  )}
                  {homeworkStats.submissionsCount + homeworkStats.inProgressCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Idea 7 — Recently used sets: one-tap jump back into the sets opened
            most recently (local only, no sync). Compact horizontal chip row,
            icons + set title only, above the library switcher. */}
        {hubSection === 'vocab' && recentSets.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-black text-text-muted shrink-0">
              <History className="w-3.5 h-3.5 text-primary" />
              <span>{language === 'ar' ? 'آخر السيتات' : language === 'de' ? 'Zuletzt verwendet' : 'Recent'}</span>
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0 max-w-full px-0.5 py-1 scroll-px-2">
              {recentSets.map((set) => (
                <button
                  key={set.id}
                  type="button"
                  onClick={() => {
                    recordRecentSet(set);
                    setSelectedSetForWordsModal(set);
                    setIsWordsModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface border border-surface-border text-[11px] font-bold text-text-main cursor-pointer hover:border-primary/60 hover:text-primary transition-colors shrink-0 max-w-[180px]"
                  title={getLocalizedSetTitle(set, language)}
                  aria-label={getLocalizedSetTitle(set, language)}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0 text-primary" />
                  <span className="truncate">{getLocalizedSetTitle(set, language)}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearRecentSets}
              className="p-1.5 inline-flex items-center justify-center text-text-muted hover:text-primary hover:bg-surface-hover rounded-lg transition-colors cursor-pointer shrink-0"
              title={language === 'ar' ? 'مسح آخر السيتات' : language === 'de' ? 'Verlauf löschen' : 'Clear recent sets'}
              aria-label={language === 'ar' ? 'مسح آخر السيتات' : language === 'de' ? 'Verlauf löschen' : 'Clear recent sets'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Top Unified Library Switcher: Vocabulary Sets vs Verb Library (2,206) vs Verb Groups */}
        <div className="grid grid-cols-3 gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border text-[10px] sm:text-xs font-black">
          <button
            type="button"
            onClick={() => setHubSection('vocab')}
            className={`py-1 px-1 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-w-0 px-1 ${
              hubSection === 'vocab'
                ? 'bg-surface text-primary shadow-xs border border-surface-border'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight text-center whitespace-nowrap min-w-0">
              {language === 'ar' ? 'مجموعات المفردات' : language === 'de' ? 'Wortschatz-Sets' : 'Vocabulary Sets'}
            </span>
            <span className="opacity-75 tabular-nums shrink-0 hidden sm:inline">({dedupedVocabSets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setHubSection('verb_library')}
            className={`py-1 px-1 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-w-0 px-1 ${
              hubSection === 'verb_library'
                ? 'bg-surface text-primary shadow-xs border border-surface-border'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight text-center whitespace-nowrap min-w-0">
              {language === 'ar' ? 'مكتبة الأفعال' : language === 'de' ? 'Verbenbibliothek' : 'Verb Library'}
            </span>
            <span className="opacity-75 tabular-nums hidden sm:inline">({verbLibraryCounts.total})</span>
          </button>

          <button
            type="button"
            onClick={() => setHubSection('verb_groups')}
            className={`py-1 px-1 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer min-w-0 px-1 ${
              hubSection === 'verb_groups'
                ? 'bg-surface text-primary shadow-xs border border-surface-border'
                : 'text-text-muted hover:text-text-main'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight text-center whitespace-nowrap min-w-0">
              {language === 'ar' ? 'مجموعات الأفعال' : language === 'de' ? 'Verbgruppen' : 'Verb Groups'}
            </span>
            <span className="opacity-75 tabular-nums hidden sm:inline">({BUILTIN_VERB_GROUPS.length + customVerbGroups.length})</span>
          </button>
        </div>

        {/* Source Filter Segment Switcher Tabs (Vocab Section Only) */}
        {hubSection === 'vocab' && (
          <>
            {/* Folder Browser: by book or by grade (replaces the old source tabs) */}
            <div className="grid grid-cols-2 gap-1 bg-surface-hover p-1 rounded-lg text-[11px] sm:text-xs font-bold border border-surface-border">
              <button
                type="button"
                onClick={() => {
                  setFolderViewMode('book');
                  setSelectedSeriesFolder(null);
                  setSelectedStageFolder(null);
                  setSelectedGradeFolder(null);
                  setSelectedGradeBookFolder(null);
                }}
                className={`py-1 rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer truncate ${
                  folderViewMode === 'book'
                    ? 'bg-surface text-primary shadow-xs border border-surface-border'
                    : 'text-text-muted hover:text-text-main hover:bg-surface/50'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>{language === 'ar' ? 'بالكتاب' : language === 'de' ? 'Nach Buch' : 'By Book'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFolderViewMode('grade');
                  setSelectedSeriesFolder(null);
                  setSelectedStageFolder(null);
                  setSelectedGradeFolder(null);
                  setSelectedGradeBookFolder(null);
                }}
                className={`py-1 rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer truncate ${
                  folderViewMode === 'grade'
                    ? 'bg-surface text-primary shadow-xs border border-surface-border'
                    : 'text-text-muted hover:text-text-main hover:bg-surface/50'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span>{language === 'ar' ? 'بالجريد' : language === 'de' ? 'Nach Klasse' : 'By Grade'}</span>
              </button>
            </div>

            {searchTerm.trim() ? (
              <div className="text-[11px] font-bold text-text-muted px-0.5">
                {language === 'ar' ? '🔍 البحث يشمل كل المجلدات' : language === 'de' ? '🔍 Die Suche umfasst alle Ordner' : '🔍 Search covers all folders'}
              </div>
            ) : folderViewMode === 'book' ? (
              !selectedSeriesFolder ? (
                /* Book folders overview: one folder per series + "مجموعاتي" */
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SERIES_LIST.map((meta) => {
                    const count = folderCounts.bySeries.get(meta.id) || 0;
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => {
                          setSelectedSeriesFolder(meta.id);
                          setSelectedStageFolder(null);
                        }}
                        className="p-2 bg-surface border border-surface-border rounded-xl text-start cursor-pointer hover:border-primary/60 transition-colors space-y-1 min-w-0 max-w-full"
                      >
                        <span className="flex items-center gap-1.5">
                          <Folder className="w-4 h-4 shrink-0" style={{ color: meta.color }} />
                          <span className="text-xs font-black text-text-main truncate">
                            {language === 'ar' ? meta.nameAr : meta.nameDe}
                          </span>
                        </span>
                        <span className="block text-[10.5px] text-text-muted truncate">
                          {meta.publisher} · {meta.ageGroup}
                        </span>
                        <span className="block text-[11px] font-bold text-text-main tabular-nums">
                          {count === 0
                            ? (language === 'ar' ? 'لسه متعملش' : language === 'de' ? 'Noch keine Sets' : 'No sets yet')
                            : language === 'ar'
                              ? `${count} سيت`
                              : `${count} Sets`}
                          {meta.stages.length > 0 && (
                            <span className="text-text-muted font-medium">
                              {' · '}
                              {language === 'ar' ? `${meta.stages.length} مراحل` : `${meta.stages.length} Stufen`}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSeriesFolder(MINE_FOLDER_ID);
                      setSelectedStageFolder(null);
                    }}
                    className="p-2 bg-surface border border-surface-border rounded-xl text-start cursor-pointer hover:border-primary/60 transition-colors space-y-1 min-w-0 max-w-full"
                  >
                    <span className="flex items-center gap-1.5">
                      <Folder className="w-4 h-4 shrink-0 text-primary" />
                      <span className="text-xs font-black text-text-main truncate">
                        {language === 'ar' ? 'مجموعاتي' : language === 'de' ? 'Meine Sets' : 'My Sets'}
                      </span>
                    </span>
                    <span className="block text-[10.5px] text-text-muted truncate">
                      {language === 'ar' ? 'المجموعات التي أنشأتها' : language === 'de' ? 'Von mir erstellte Sets' : 'Sets I created'}
                    </span>
                    <span className="block text-[11px] font-bold text-text-main tabular-nums">
                      {customSetsCount === 0
                        ? (language === 'ar' ? 'لسه متعملش' : language === 'de' ? 'Noch keine Sets' : 'No sets yet')
                        : language === 'ar'
                          ? `${customSetsCount} سيت`
                          : `${customSetsCount} Sets`}
                    </span>
                  </button>
                </div>
              ) : (
                /* Inside a book folder: back + stage chips + sets below */
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeriesFolder(null);
                        setSelectedStageFolder(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-surface-border text-[11px] font-bold text-text-main cursor-pointer hover:bg-surface-hover"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>{language === 'ar' ? 'كل المجلدات' : language === 'de' ? 'Alle Ordner' : 'All folders'}</span>
                    </button>
                    <span className="text-xs font-black text-text-main">
                      {selectedSeriesFolder === MINE_FOLDER_ID
                        ? (language === 'ar' ? 'مجموعاتي' : language === 'de' ? 'Meine Sets' : 'My Sets')
                        : (language === 'ar' ? SERIES_META[selectedSeriesFolder as keyof typeof SERIES_META]?.nameAr : SERIES_META[selectedSeriesFolder as keyof typeof SERIES_META]?.nameDe) || selectedSeriesFolder}
                    </span>
                  </div>
                  {selectedSeriesFolder !== MINE_FOLDER_ID &&
                    SERIES_META[selectedSeriesFolder as keyof typeof SERIES_META]?.stages.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full px-0.5 py-1 scroll-px-2">
                      <button
                        type="button"
                        onClick={() => setSelectedStageFolder(null)}
                        className={`px-2.5 py-1 min-h-[36px] inline-flex items-center rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border ${
                          !selectedStageFolder
                            ? 'bg-primary text-white border-primary shadow-2xs'
                            : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                        }`}
                      >
                        {language === 'ar' ? 'كل المراحل' : language === 'de' ? 'Alle Stufen' : 'All stages'}
                      </button>
                      {SERIES_META[selectedSeriesFolder as keyof typeof SERIES_META].stages.map((stage) => {
                        const active = selectedStageFolder === stage.id;
                        const count = folderCounts.byStage.get(`${selectedSeriesFolder}:${stage.id}`) || 0;
                        return (
                          <button
                            key={stage.id}
                            type="button"
                            onClick={() => setSelectedStageFolder(active ? null : stage.id)}
                            className={`px-2.5 py-1 min-h-[36px] rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border flex items-center gap-1 ${
                              active
                                ? 'bg-primary text-white border-primary shadow-2xs'
                                : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                            }`}
                          >
                            <span>{language === 'ar' ? stage.labelAr : stage.labelDe}</span>
                            <span className="opacity-75 tabular-nums hidden sm:inline">({count})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            ) : !selectedGradeFolder ? (
              /* Grade folders overview */
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {GRADE_FOLDERS.map((g) => {
                  const count = folderCounts.byGrade.get(g.id) || 0;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSelectedGradeFolder(g.id);
                        setSelectedGradeBookFolder(null);
                        setSelectedStageFolder(null);
                      }}
                      className="p-2 bg-surface border border-surface-border rounded-xl text-start cursor-pointer hover:border-primary/60 transition-colors space-y-1 min-w-0 max-w-full"
                    >
                      <span className="flex items-center gap-1.5">
                        <GraduationCap className="w-4 h-4 shrink-0 text-primary" />
                        <span className="text-xs font-black text-text-main truncate">
                          {language === 'ar' ? g.labelAr : g.labelDe}
                        </span>
                      </span>
                      <span className="block text-[11px] font-bold text-text-main tabular-nums">
                        {count === 0
                          ? (language === 'ar' ? 'لسه متعملش' : language === 'de' ? 'Noch keine Sets' : 'No sets yet')
                          : language === 'ar'
                            ? `${count} سيت`
                            : `${count} Sets`}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Inside a grade folder: back + books of that grade + stage chips */
              <div className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGradeFolder(null);
                      setSelectedGradeBookFolder(null);
                      setSelectedStageFolder(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-surface-border text-[11px] font-bold text-text-main cursor-pointer hover:bg-surface-hover"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'كل الجريدات' : language === 'de' ? 'Alle Klassen' : 'All grades'}</span>
                  </button>
                  <span className="text-xs font-black text-text-main">
                    {language === 'ar'
                      ? GRADE_FOLDERS.find((g) => g.id === selectedGradeFolder)?.labelAr
                      : GRADE_FOLDERS.find((g) => g.id === selectedGradeFolder)?.labelDe}
                  </span>
                </div>
                {seriesExpectedInGrade(selectedGradeFolder).length > 0 && !selectedGradeBookFolder && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {seriesExpectedInGrade(selectedGradeFolder).map((seriesId) => {
                      const meta = SERIES_META[seriesId as keyof typeof SERIES_META];
                      if (!meta) return null;
                      const count = dedupedVocabSets.filter(
                        (s) => matchesGradeFolder(s, selectedGradeFolder) && getSetSeriesKey(s) === seriesId
                      ).length;
                      return (
                        <button
                          key={seriesId}
                          type="button"
                          onClick={() => {
                            setSelectedGradeBookFolder(seriesId);
                            setSelectedStageFolder(null);
                          }}
                          className="p-2 bg-surface border border-surface-border rounded-xl text-start cursor-pointer hover:border-primary/60 transition-colors space-y-1 min-w-0 max-w-full"
                        >
                          <span className="flex items-center gap-1.5">
                            <Folder className="w-4 h-4 shrink-0" style={{ color: meta.color }} />
                            <span className="text-xs font-black text-text-main truncate">
                              {language === 'ar' ? meta.nameAr : meta.nameDe}
                            </span>
                          </span>
                          <span className="block text-[11px] font-bold text-text-main tabular-nums">
                            {count === 0
                              ? (language === 'ar' ? 'لسه متعملش' : language === 'de' ? 'Noch keine Sets' : 'No sets yet')
                              : language === 'ar'
                                ? `${count} سيت`
                                : `${count} Sets`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {selectedGradeBookFolder && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full px-0.5 py-1 scroll-px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGradeBookFolder(null);
                        setSelectedStageFolder(null);
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border bg-surface hover:bg-surface-hover text-text-main border-surface-border inline-flex items-center gap-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>
                        {language === 'ar'
                          ? SERIES_META[selectedGradeBookFolder as keyof typeof SERIES_META]?.nameAr
                          : SERIES_META[selectedGradeBookFolder as keyof typeof SERIES_META]?.nameDe}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedStageFolder(null)}
                      className={`px-2.5 py-1 min-h-[36px] inline-flex items-center rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border ${
                        !selectedStageFolder
                          ? 'bg-primary text-white border-primary shadow-2xs'
                          : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                      }`}
                    >
                      {language === 'ar' ? 'كل المراحل' : language === 'de' ? 'Alle Stufen' : 'All stages'}
                    </button>
                    {stagesForBookInGrade(selectedGradeBookFolder, selectedGradeFolder).map((stage) => {
                      const active = selectedStageFolder === stage.id;
                      const count = folderCounts.byStage.get(`${selectedGradeBookFolder}:${stage.id}`) || 0;
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => setSelectedStageFolder(active ? null : stage.id)}
                          className={`px-2.5 py-1 min-h-[36px] rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border flex items-center gap-1 ${
                            active
                              ? 'bg-primary text-white border-primary shadow-2xs'
                              : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                          }`}
                        >
                          <span>{language === 'ar' ? stage.labelAr : stage.labelDe}</span>
                          <span className="opacity-75 tabular-nums hidden sm:inline">({count})</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Compact Filters Bar */}
            <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 lg:space-y-0 lg:flex lg:flex-wrap lg:items-center lg:gap-2.5">
              <div className="relative flex-1 w-full min-w-0 lg:w-auto lg:flex-[1_1_16rem]">
                <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 text-text-muted ${language === 'ar' ? 'right-3' : 'left-3'}`} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  className={`w-full min-h-[44px] py-2 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary truncate ${
                    language === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 w-full min-w-0 lg:w-auto lg:flex-[2_1_30rem]">
                <select
                  value={selectedSetKindFilter}
                  aria-label={language === 'ar' ? 'نوع المجموعة' : 'Set kind'}
                  onChange={(e) => setSelectedSetKindFilter(e.target.value as 'all' | LernstudioSetKind)}
                  className="w-full max-w-full min-h-[44px] px-2.5 py-2.5 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary min-w-0 cursor-pointer"
                >
                  <option value="all">📚 {t.setKindAll}</option>
                  <option value="vocab">🔤 {t.setKindVocab}</option>
                  <option value="grammar">📐 {t.setKindGrammar}</option>
                  <option value="mixed">🔀 {t.setKindMixed}</option>
                  <option value="verb_group">⚡ {t.setKindVerbGroup}</option>
                </select>

                <select
                  value={selectedTeacherFilter}
                  aria-label={language === 'ar' ? 'المعلم' : 'Teacher'}
                  onChange={(e) => setSelectedTeacherFilter(e.target.value)}
                  className="w-full max-w-full min-h-[44px] px-2.5 py-2.5 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary min-w-0 cursor-pointer"
                >
                  <option value="all">
                    👨‍🏫 {language === 'ar' ? 'المعلم: الكل' : language === 'de' ? 'Lehrer: Alle' : 'Teacher: All'}
                    {availableTeachers.length > 0 ? ` (${availableTeachers.length})` : ''}
                  </option>
                  {availableTeachers.map((tItem) => (
                    <option key={tItem.name} value={tItem.name}>
                      أ. {tItem.name} ({tItem.count})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedGradeFilter}
                  aria-label={language === 'ar' ? 'المرحلة' : 'Grade'}
                  onChange={(e) => setSelectedGradeFilter(e.target.value)}
                  className="w-full max-w-full min-h-[44px] px-2.5 py-2.5 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary min-w-0 cursor-pointer"
                >
                  <option value="all">🎓 {t.allEducationalLevels} ({dedupedVocabSets.length})</option>
                  {PROGRAM_GRADES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {language === 'ar' ? g.labelAr : language === 'de' ? g.labelDe : g.labelEn}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedCategoryFilter}
                  aria-label={language === 'ar' ? 'الموضوع' : 'Topic'}
                  onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                  className="w-full max-w-full min-h-[44px] px-2.5 py-2.5 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary min-w-0 cursor-pointer"
                >
                  <option value="all">📁 {t.allTopicsAndCategories} ({availableCategories.length})</option>
                  {availableCategories.map((item) => (
                    <option key={item.cat} value={item.cat}>
                      {getLocalizedSetTopic({ topic: item.cat }, language)} ({item.count})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedGroupFilter}
                  aria-label={language === 'ar' ? 'المجموعة' : 'Group'}
                  onChange={(e) => setSelectedGroupFilter(e.target.value)}
                  className="col-span-2 lg:col-span-1 w-full max-w-full min-h-[44px] px-2.5 py-2.5 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary min-w-0 cursor-pointer"
                >
                  <option value="all">👥 {t.allGroups}</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Creator Teacher Filter Strip */}
            {availableTeachers.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full px-0.5 py-1 scroll-px-2">
                <span className="text-[11px] font-bold text-text-muted shrink-0">
                  {language === 'ar' ? '👨‍🏫 فلتر المعلم:' : language === 'de' ? '👨‍🏫 Lehrer:' : '👨‍🏫 Teacher:'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTeacherFilter('all')}
                  className={`px-2.5 py-1 min-h-[36px] inline-flex items-center rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border ${
                    selectedTeacherFilter === 'all'
                      ? 'bg-primary text-white border-primary shadow-2xs'
                      : 'bg-surface hover:bg-surface-hover text-text-muted border-surface-border'
                  }`}
                >
                  {language === 'ar' ? 'الكل' : language === 'de' ? 'Alle' : 'All'}
                </button>
                {availableTeachers.map((tItem) => {
                  const active = selectedTeacherFilter === tItem.name;
                  return (
                    <button
                      key={tItem.name}
                      type="button"
                      onClick={() => {
                        setSelectedTeacherFilter(active ? 'all' : tItem.name);
                      }}
                      className={`px-2.5 py-1 min-h-[36px] rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors border flex items-center gap-1 ${
                        active
                          ? 'bg-primary text-white border-primary shadow-2xs'
                          : 'bg-surface hover:bg-surface-hover text-text-main border-surface-border'
                      }`}
                    >
                      <span>أ. {tItem.name}</span>
                      <span className="opacity-75 tabular-nums hidden sm:inline">({tItem.count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Unboxed Metadata Line (Glück Zero-Pill Discipline) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-text-muted tabular-nums">
              <div className="flex flex-wrap items-center gap-1.5">
                <span>
                  {language === 'ar' ? 'المجموعات:' : 'Sets:'}{' '}
                  <strong className="text-text-main font-bold">{dedupedVocabSets.length}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {language === 'ar' ? 'المفردات:' : 'Vocabulary:'}{' '}
                  <strong className="text-text-main font-bold">{dedupedVocabSets.reduce((acc, s) => acc + (s.items?.length || 0), 0)}</strong>
                </span>
                {filteredSets.length !== dedupedVocabSets.length && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {language === 'ar' ? 'المعروض:' : 'Filtered:'}{' '}
                      <strong className="text-primary font-bold">{filteredSets.length}</strong>
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={handleTriggerP2pSync}
                  disabled={isP2pSyncing}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-50"
                  title={language === 'ar' ? 'مزامنة المجموعات مباشرة بين أجهزتك المتصلة (P2P)' : 'Sync sets directly between paired devices (P2P)'} aria-label={language === 'ar' ? 'مزامنة المجموعات مباشرة بين أجهزتك المتصلة (P2P)' : 'Sync sets directly between paired devices (P2P)'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isP2pSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {isP2pSyncing
                      ? (language === 'ar' ? 'جاري المزامنة P2P...' : 'Syncing P2P...')
                      : (language === 'ar' ? 'مزامنة P2P للأجهزة' : 'P2P Sync Devices')}
                  </span>
                </button>
                {(selectedSeriesFolder || selectedStageFolder || selectedGradeFolder || selectedGradeBookFolder || selectedSetKindFilter !== 'all' || selectedTeacherFilter !== 'all' || selectedGradeFilter !== 'all' || selectedCategoryFilter !== 'all' || searchTerm || selectedGroupFilter !== 'all') && (
                  <button
                    onClick={() => {
                      setSelectedSeriesFolder(null);
                      setSelectedStageFolder(null);
                      setSelectedGradeFolder(null);
                      setSelectedGradeBookFolder(null);
                      setSelectedSetKindFilter('all');
                      setSelectedTeacherFilter('all');
                      setSelectedGradeFilter('all');
                      setSelectedCategoryFilter('all');
                      setSelectedGroupFilter('all');
                      setSearchTerm('');
                    }}
                    className="text-xs text-primary hover:underline font-bold cursor-pointer"
                  >
                    {t.resetFilters}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* TAB 1: VOCABULARY SETS GRID */}
        {hubSection === 'vocab' && (filteredSets.length === 0 ? (
          <div className="p-12 text-center bg-surface/80 rounded-3xl border border-surface-border space-y-4">
            <Layers className="w-12 h-12 text-primary mx-auto opacity-50" />
            <h3 className="text-base font-black text-text-main">
              {!searchTerm.trim() && (selectedSeriesFolder || selectedGradeFolder)
                ? (language === 'ar' ? 'لسه متعملش' : language === 'de' ? 'Noch keine Sets in diesem Ordner' : 'No sets in this folder yet')
                : t.noSetsFound}
            </h3>
            <p className="text-xs text-text-muted">
              {!searchTerm.trim() && (selectedSeriesFolder || selectedGradeFolder)
                ? (language === 'ar' ? 'المجلد ده لسه فاضي — اعمل أول سيت ليه من زرار الاستيراد بالذكاء الاصطناعي.' : language === 'de' ? 'Dieser Ordner ist noch leer — erstelle das erste Set über den KI-Import.' : 'This folder is still empty — create its first set with the AI import.')
                : t.noSetsDesc}
            </p>
            <button
              type="button"
              onClick={() => {
                setAiModalInitialTab('generate');
                setIsAiModalOpen(true);
              }}
              className="px-5 py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-md inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{t.aiImport}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {paginatedSets.map((set) => {
                const itemCount = set.items?.length || 0;
                const setKind = inferSetKind(set);
                const hasGrammar = hasGrammarContent(set);
                const rulesCount = set.grammarContent?.rules?.length || 0;
                const grammarExCount = hasGrammar ? getGrammarLessonExercises(set).length : 0;
                const assignedGroup = groups.find((g) => g.id === set.assignedGroupId && isLiveActiveRecord(g)); // R23 R10
                const isCustom = !isBuiltinLernstudioSet(set);
                const creatorTeacher = getEffectiveSetTeacherName(set);
                const isNonOwned = isCustom && Boolean(set.createdByUid && activeAuthUid && set.createdByUid !== activeAuthUid);
                const canEdit = !isNonOwned;
                const stats = gameStatsMap.get(set.id);
                const kindLabel =
                  setKind === 'grammar'
                    ? t.setKindGrammar
                    : setKind === 'mixed'
                    ? t.setKindMixed
                    : setKind === 'verb_group'
                    ? t.setKindVerbGroup
                    : t.setKindVocab;

                return (
                  <div
                    key={set.id}
                    className="p-3.5 sm:p-4 rounded-xl border border-surface-border bg-surface hover:border-primary/40 shadow-xs transition-colors flex flex-col justify-between space-y-3 group max-w-full overflow-hidden [content-visibility:auto] [contain-intrinsic-size:auto_300px]"
                  >
                    <div className="space-y-2.5 min-w-0 max-w-full">
                      {/* Zero-Pill Unboxed Metadata Header */}
                      <div className="flex items-center justify-between gap-1.5 text-xs text-text-muted tabular-nums flex-wrap">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium min-w-0 flex-wrap">
                          <span className={`font-black inline-flex items-center gap-1 ${setKind === 'grammar' || setKind === 'mixed' ? 'text-indigo-600 dark:text-indigo-400' : 'text-primary'}`}>
                            {(setKind === 'grammar' || setKind === 'mixed') && <GraduationCap className="w-3 h-3" />}
                            <span>{kindLabel}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          {itemCount > 0 && (
                            <span className="font-bold text-primary">{itemCount} {t.vocabularyCount}</span>
                          )}
                          {hasGrammar && (
                            <>
                              {itemCount > 0 && <span aria-hidden="true">·</span>}
                              <span className="font-bold text-indigo-600 dark:text-indigo-400">
                                {rulesCount} {t.grammarRulesCount} · {grammarExCount} {t.grammarExercisesCount}
                              </span>
                            </>
                          )}
                          {set.grade && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px] sm:max-w-none text-text-main font-semibold">
                                {getLocalizedGrade(set.grade, language)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-text-muted">
                            {isCustom
                              ? creatorTeacher
                                ? (isNonOwned ? `مشاركة P2P • أ. ${creatorTeacher}` : `👨‍🏫 أ. ${creatorTeacher}`)
                                : (language === 'ar' ? 'مجموعتي الخاصة' : language === 'de' ? 'Mein Set' : 'Custom')
                              : (language === 'ar' ? 'منهاج جاهز' : language === 'de' ? 'Lehrplan' : 'Curriculum')}
                          </span>
                          {stats && stats.attempts > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-amber-500 inline-flex items-center gap-1">
                                <Trophy className="w-3 h-3" />
                                <span>{stats.bestScore} {language === 'ar' ? 'نقطة' : 'pts'}</span>
                                <span className="opacity-75">({stats.attempts} {language === 'ar' ? 'جولة' : 'plays'})</span>
                              </span>
                            </>
                          )}
                        </div>

                        {assignedGroup && (
                          <span className="text-[10px] font-bold text-text-muted truncate max-w-[120px]">
                            {assignedGroup.name}
                          </span>
                        )}
                      </div>

                      <div
                        onClick={() => {
                          recordRecentSet(set);
                          setSelectedSetForWordsModal(set);
                          setIsWordsModalOpen(true);
                        }}
                        className="space-y-1 cursor-pointer group/title p-1 -m-1 rounded-lg hover:bg-surface-hover/50 transition-colors min-w-0 max-w-full overflow-hidden"
                      >
                        <h3 className="text-sm sm:text-base font-bold text-text-main group-hover/title:text-primary transition-colors leading-snug flex items-start justify-between gap-2 min-w-0">
                          <span className="line-clamp-2 break-words flex-1 min-w-0">{getLocalizedSetTitle(set, language)}</span>
                          <Eye className="w-3.5 h-3.5 text-text-muted opacity-40 group-hover/title:opacity-100 group-hover/title:text-primary transition-colors shrink-0 mt-0.5" />
                        </h3>
                        {set.description && (
                          <p className="text-xs text-text-muted line-clamp-2 leading-relaxed break-words">
                            {getLocalizedSetDescription(set, language)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-surface-border space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          recordRecentSet(set);
                          setSelectedSetForMode(set);
                          setActiveMode('games_portal');
                        }}
                        className="w-full py-2 px-3 rounded-lg text-xs font-bold shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white transition-colors"
                      >
                        <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{t.playGame}</span>
                      </button>

                      <div className="space-y-1.5">
                        <div className="flex items-stretch gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              openTeachPage(set);
                            }}
                            className="flex-1 min-w-0 py-1.5 px-2 bg-surface hover:bg-surface-hover text-text-main border border-surface-border rounded-lg text-[11px] leading-tight font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <BookOpen className="w-3.5 h-3.5 shrink-0 text-primary" />
                            <span className="break-words text-center">{t.teachMode}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSetForWorksheet(set);
                              setIsWorksheetModalOpen(true);
                            }}
                            className="flex-1 min-w-0 py-1.5 px-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-[11px] leading-tight font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Printer className="w-3.5 h-3.5 text-text-muted shrink-0" />
                            <span className="break-words text-center">{t.printWorksheet}</span>
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSetForHomework(set);
                              setHomeworkModalInitialTab('create');
                              setIsHomeworkModalOpen(true);
                            }}
                            className=" inline-flex items-center justify-center p-1.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-main hover:text-primary rounded-lg transition-colors cursor-pointer shrink-0"
                            title={language === 'ar' ? 'إنشاء واجب تفاعلي لهذه المجموعة' : 'Hausaufgabe für dieses Set erstellen'} aria-label={language === 'ar' ? 'إنشاء واجب تفاعلي لهذه المجموعة' : 'Hausaufgabe für dieses Set erstellen'}
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleShareWhatsApp(set)}
                            className=" inline-flex items-center justify-center p-1.5 text-text-muted hover:text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors cursor-pointer"
                            title={t.shareWhatsApp} aria-label={t.shareWhatsApp}
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopySetCode(set)}
                            className={` inline-flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer relative ${
                              copiedSetId === set.id
                                ? 'text-emerald-500 bg-emerald-500/10'
                                : 'text-text-muted hover:text-primary hover:bg-surface-hover'
                            }`}
                            title={
                              copiedSetId === set.id
                                ? (language === 'ar' ? 'تم نسخ كود المجموعة!' : 'Set Code Copied!')
                                : (language === 'ar' ? 'نسخ كود المجموعة (JSON) للمشاركة والاستيراد' : 'Copy Set Code (JSON)')
                            } aria-label={
                              copiedSetId === set.id
                                ? (language === 'ar' ? 'تم نسخ كود المجموعة!' : 'Set Code Copied!')
                                : (language === 'ar' ? 'نسخ كود المجموعة (JSON) للمشاركة والاستيراد' : 'Copy Set Code (JSON)')
                            }
                          >
                            {copiedSetId === set.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500 animate-bounce" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {canEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSetToEdit(set);
                                  setIsSetEditorOpen(true);
                                }}
                                className=" inline-flex items-center justify-center p-1.5 text-text-muted hover:text-primary hover:bg-surface-hover rounded-lg transition-colors cursor-pointer"
                                title={t.editSet} aria-label={t.editSet}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={async () => {
                                  if (await inAppConfirm(language === 'ar' ? `هل أنت متأكد من حذف مجموعة (${set.title})؟` : `Delete set (${set.title})?`)) {
                                    handleDeleteSetLocal(set.id);
                                  }
                                }}
                                className=" inline-flex items-center justify-center p-1.5 text-text-muted hover:text-red-500 hover:bg-surface-hover rounded-lg transition-colors cursor-pointer"
                                title={t.deleteSet} aria-label={t.deleteSet}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDuplicateToEdit(set)}
                              className=" inline-flex items-center justify-center p-1.5 text-text-muted hover:text-primary hover:bg-surface-hover rounded-lg transition-colors cursor-pointer"
                              title={language === 'ar' ? 'نسخ للتعديل (المجموعة تابعة لمعلم آخر)' : 'Duplicate to Edit (Owned by another teacher)'} aria-label={language === 'ar' ? 'نسخ للتعديل (المجموعة تابعة لمعلم آخر)' : 'Duplicate to Edit (Owned by another teacher)'}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between p-4 bg-surface rounded-2xl border border-surface-border shadow-2xs mt-4">
                <span className="text-xs text-text-muted font-bold">
                  {language === 'ar' ? `الصفحة ${currentPage} من ${totalPages}` : language === 'de' ? `Seite ${currentPage} von ${totalPages}` : `Page ${currentPage} of ${totalPages}`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage(p => Math.max(1, p - 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === 1}
                    className="px-3.5 py-2 rounded-xl bg-surface-hover hover:bg-surface border border-surface-border text-xs font-bold text-text-main disabled:opacity-40 cursor-pointer transition-colors"
                  >
                    {language === 'ar' ? 'السابق' : language === 'de' ? 'Zurück' : 'Previous'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPage(p => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={currentPage === totalPages}
                    className="px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-hover text-xs font-bold disabled:opacity-40 cursor-pointer transition-colors shadow-xs"
                  >
                    {language === 'ar' ? 'التالي' : language === 'de' ? 'Weiter' : 'Next'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}

        {/* TAB 2: UNIFIED GERMAN VERB LIBRARY (A1-A2, program cap) */}
        {hubSection === 'verb_library' && (
          <div className="space-y-3">
            {/* Level Stats & Filter Bar */}
            <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 text-xs font-bold">
                {(['all', 'A1', 'A2'] as const).map((lvl) => {
                  const count =
                    lvl === 'all'
                      ? verbLibraryCounts.total
                      : lvl === 'A1'
                      ? verbLibraryCounts.a1
                      : verbLibraryCounts.a2;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setVerbLevelFilter(lvl)}
                      className={`py-2 px-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between ${
                        verbLevelFilter === lvl
                          ? 'bg-primary text-white border-primary shadow-2xs'
                          : 'bg-surface-hover border-surface-border text-text-main hover:bg-surface'
                      }`}
                    >
                      <span>{lvl === 'all' ? (language === 'ar' ? 'كل المستويات' : 'All Levels') : lvl}</span>
                      <span className="tabular-nums opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="relative">
                  <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 text-text-muted ${language === 'ar' ? 'right-3' : 'left-3'}`} />
                  <input
                    type="text"
                    value={verbSearch}
                    onChange={(e) => setVerbSearch(e.target.value)}
                    placeholder={language === 'ar' ? 'ابحث بالفعل، المعنى، حرف الجر...' : 'Search verb, meaning, preposition...'}
                    className={`w-full py-2 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary ${
                      language === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                </div>

                <select
                  value={verbClassFilter}
                  aria-label={language === 'ar' ? 'تصنيف الفعل' : 'Verb classification'}
                  onChange={(e) => setVerbClassFilter(e.target.value as 'all' | VerbClassification)}
                  className="px-2.5 py-2 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="all">{language === 'ar' ? 'كل التصنيفات النحوية' : 'All Classifications'}</option>
                  {ALL_VERB_CLASSIFICATIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                <select
                  value={verbTopicFilter}
                  aria-label={language === 'ar' ? 'موضوع الفعل' : 'Verb topic'}
                  onChange={(e) => setVerbTopicFilter(e.target.value as 'all' | VerbTopicTag)}
                  className="px-2.5 py-2 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="all">{language === 'ar' ? 'كل الموضوعات (14)' : 'All Topics (14)'}</option>
                  {ALL_VERB_TOPIC_TAGS.map((tp) => (
                    <option key={tp} value={tp}>{tp}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Selected Verbs Multi-Action Toolbar */}
            {selectedVerbIds.length > 0 && (
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/30 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-primary tabular-nums">
                  {language === 'ar'
                    ? `تم تحديد ${selectedVerbIds.length} فعل من مكتبة الأفعال`
                    : `${selectedVerbIds.length} verbs selected`}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = resolveVerbsFromSelection({ verbIds: selectedVerbIds });
                      if (chosen.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `temp_verbs_${Date.now()}`,
                        title: `Ausgewählte Verben (${chosen.length})`,
                        titleAr: `أفعال مختارة (${chosen.length})`,
                        verbs: chosen,
                        setKind: 'verb_group'
                      });
                      setSelectedSetForMode(tempSet);
                      setActiveMode('games_portal');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'العب بالمحدد' : 'Play'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const chosen = resolveVerbsFromSelection({ verbIds: selectedVerbIds });
                      if (chosen.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `temp_teach_verbs_${Date.now()}`,
                        title: `Ausgewählte Verben (${chosen.length})`,
                        titleAr: `أفعال مختارة (${chosen.length})`,
                        verbs: chosen,
                        setKind: 'verb_group'
                      });
                      openTeachPage(tempSet);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-primary" />
                    <span>{t.teachMode}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const chosen = resolveVerbsFromSelection({ verbIds: selectedVerbIds });
                      if (chosen.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `temp_hw_verbs_${Date.now()}`,
                        title: `Ausgewählte Verben (${chosen.length})`,
                        titleAr: `أفعال مختارة (${chosen.length})`,
                        verbs: chosen,
                        setKind: 'verb_group'
                      });
                      setSelectedSetForHomework(tempSet);
                      setHomeworkModalInitialTab('create');
                      setIsHomeworkModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5 text-primary" />
                    <span>{language === 'ar' ? 'واجب بالمحدد' : 'Homework'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditorVerbSearch('');
                      setEditorVerbLevel('all');
                      setVerbGroupEditor({
                        mode: 'create',
                        titleDe: `Meine Verben (${selectedVerbIds.length})`,
                        titleAr: `مجموعة أفعالي (${selectedVerbIds.length})`,
                        descriptionAr: '',
                        creatorTeacherName: resolvedCreatorName,
                        verbIds: [...selectedVerbIds]
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'حفظ كمجموعة مخصصة' : 'Save as Group'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedVerbIds([])}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    {language === 'ar' ? 'إلغاء' : 'Clear'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-text-muted px-0.5 tabular-nums">
              <span>
                {language === 'ar' ? 'النتائج:' : 'Results:'}{' '}
                <strong className="text-text-main">{filteredVerbs.length}</strong> / {verbLibraryCounts.total}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pageIds = paginatedVerbs.map((v) => v.id);
                    const allSelected = pageIds.every((id) => selectedVerbIds.includes(id));
                    if (allSelected) {
                      setSelectedVerbIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                    } else {
                      setSelectedVerbIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                    }
                  }}
                  className="text-primary font-bold hover:underline cursor-pointer"
                >
                  {language === 'ar' ? 'تحديد الصفحة الحالية' : 'Toggle Page Selection'}
                </button>
              </div>
            </div>

            {/* Verbs Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {paginatedVerbs.map((v: VerbEntry) => {
                const isSelected = selectedVerbIds.includes(v.id);
                const isExpanded = expandedVerbId === v.id;
                return (
                  <div
                    key={v.id}
                    className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-primary/5 border-primary shadow-xs'
                        : 'bg-surface border-surface-border hover:border-primary/40'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0 items-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() =>
                              setSelectedVerbIds((prev) =>
                                prev.includes(v.id) ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                              )
                            }
                            className="mt-1 w-5 h-5 accent-primary cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-sm text-text-main" dir="ltr">
                                {v.infinitive}
                              </span>
                              <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                                {v.level}
                              </span>
                            </div>
                            <div className="text-xs font-bold text-text-main mt-0.5">{v.arabic}</div>
                            {v.english && (
                              <div className="text-[11px] text-text-muted">{v.english}</div>
                            )}
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => speakGermanText(v.infinitive, 0.85)}
                          className="p-1.5 rounded-lg bg-surface-hover hover:bg-surface text-primary border border-surface-border cursor-pointer shrink-0 inline-flex items-center justify-center"
                          title="Pronounce" aria-label="Pronounce"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                        {v.classifications.map((cls) => (
                          <span key={cls} className="px-1.5 py-0.5 rounded bg-surface-hover text-text-muted border border-surface-border">
                            {cls}
                          </span>
                        ))}
                        {v.preposition && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            + {v.preposition} ({v.prepositionCase})
                          </span>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="pt-2 border-t border-surface-border space-y-2 text-[11px]">
                        <div className="grid grid-cols-2 gap-1 bg-surface-hover/60 p-2 rounded-lg font-mono" dir="ltr">
                          <span>ich: <strong>{v.praesens.ich}</strong></span>
                          <span>du: <strong>{v.praesens.du}</strong></span>
                          <span>er/sie/es: <strong>{v.praesens.er_sie_es}</strong></span>
                          <span>wir: <strong>{v.praesens.wir}</strong></span>
                          <span>ihr: <strong>{v.praesens.ihr}</strong></span>
                          <span>sie/Sie: <strong>{v.praesens.sie_Sie}</strong></span>
                        </div>
                        <div className="p-2 rounded-lg bg-surface-hover/40 space-y-0.5">
                          <div className="font-semibold text-text-main" dir="ltr">{v.exampleGerman}</div>
                          <div className="text-text-muted">{v.exampleArabic}</div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedVerbId(isExpanded ? null : v.id)}
                      className="text-[11px] font-bold text-primary hover:underline text-start cursor-pointer"
                    >
                      {isExpanded
                        ? (language === 'ar' ? 'إخفاء التصريف والمثال ▲' : 'Hide Conjugation ▲')
                        : (language === 'ar' ? 'عرض التصريف والمثال ▼' : 'Show Präsens & Example ▼')}
                    </button>
                  </div>
                );
              })}
            </div>

            {totalVerbPages > 1 && (
              <div className="flex items-center justify-between p-3.5 bg-surface rounded-2xl border border-surface-border text-xs font-bold">
                <span className="text-text-muted tabular-nums">
                  {language === 'ar' ? `صفحة ${verbPage} من ${totalVerbPages}` : `Page ${verbPage} / ${totalVerbPages}`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={verbPage <= 1}
                    onClick={() => setVerbPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-surface-hover border border-surface-border disabled:opacity-40 cursor-pointer"
                  >
                    {language === 'ar' ? 'السابق' : 'Prev'}
                  </button>
                  <button
                    type="button"
                    disabled={verbPage >= totalVerbPages}
                    onClick={() => setVerbPage((p) => Math.min(totalVerbPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white disabled:opacity-40 cursor-pointer"
                  >
                    {language === 'ar' ? 'التالي' : 'Next'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: READY-MADE & TEACHER CUSTOM/FORKED VERB GROUPS */}
        {hubSection === 'verb_groups' && (
          <div className="space-y-3">
            <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                  {([
                    { id: 'all', label: language === 'ar' ? 'الكل' : 'All' },
                    { id: 'cefr', label: 'CEFR (A1-A2)' },
                    { id: 'grammar', label: language === 'ar' ? 'قواعد الأفعال' : 'Grammar' },
                    { id: 'topic', label: language === 'ar' ? 'الموضوعات' : 'Topics' },
                    { id: 'custom', label: language === 'ar' ? `مجموعات المعلمين (${customVerbGroups.length})` : `Custom (${customVerbGroups.length})` }
                  ] as const).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setVerbGroupCategoryFilter(cat.id)}
                      className={`px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                        verbGroupCategoryFilter === cat.id
                          ? 'bg-primary text-white border-primary shadow-2xs'
                          : 'bg-surface-hover border-surface-border text-text-muted hover:text-text-main'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditorVerbSearch('');
                    setEditorVerbLevel('A1');
                    setVerbGroupEditor({
                      mode: 'create',
                      titleDe: '',
                      titleAr: '',
                      descriptionAr: '',
                      creatorTeacherName: resolvedCreatorName,
                      verbIds: []
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'مجموعة أفعال جديدة' : 'New Verb Group'}</span>
                </button>
              </div>

              <div className="relative">
                <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 text-text-muted ${language === 'ar' ? 'right-3' : 'left-3'}`} />
                <input
                  type="text"
                  value={verbGroupSearch}
                  onChange={(e) => setVerbGroupSearch(e.target.value)}
                  placeholder={language === 'ar' ? 'ابحث باسم المجموعة أو اسم المعلم...' : 'Search group or teacher...'}
                  className={`w-full py-2 bg-surface-hover/70 border border-surface-border rounded-lg text-xs font-medium text-text-main focus:outline-none focus:ring-1 focus:ring-primary ${
                    language === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>
            </div>

            {selectedVerbGroupIds.length > 0 && (
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/30 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-primary tabular-nums">
                  {language === 'ar'
                    ? `تم اختيار ${selectedVerbGroupIds.length} مجموعة أفعال`
                    : `${selectedVerbGroupIds.length} groups selected`}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const combined = resolveVerbsFromSelection({
                        groupIds: selectedVerbGroupIds,
                        customGroups: customVerbGroups
                      });
                      if (combined.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `combined_vgrp_${Date.now()}`,
                        title: `Verbgruppen (${selectedVerbGroupIds.length})`,
                        titleAr: `مجموعات أفعال مدمجة (${selectedVerbGroupIds.length})`,
                        verbs: combined,
                        setKind: 'verb_group'
                      });
                      setSelectedSetForMode(tempSet);
                      setActiveMode('games_portal');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'العب معاً' : 'Play Combined'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const combined = resolveVerbsFromSelection({
                        groupIds: selectedVerbGroupIds,
                        customGroups: customVerbGroups
                      });
                      if (combined.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `combined_teach_${Date.now()}`,
                        title: `Verbgruppen (${selectedVerbGroupIds.length})`,
                        titleAr: `مجموعات أفعال (${selectedVerbGroupIds.length})`,
                        verbs: combined,
                        setKind: 'verb_group'
                      });
                      openTeachPage(tempSet);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-primary" />
                    <span>{t.teachMode}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const combined = resolveVerbsFromSelection({
                        groupIds: selectedVerbGroupIds,
                        customGroups: customVerbGroups
                      });
                      if (combined.length === 0) return;
                      const tempSet = buildLernstudioSetFromVerbs({
                        id: `combined_hw_${Date.now()}`,
                        title: `Verbgruppen (${selectedVerbGroupIds.length})`,
                        titleAr: `مجموعات أفعال (${selectedVerbGroupIds.length})`,
                        verbs: combined,
                        setKind: 'verb_group'
                      });
                      setSelectedSetForHomework(tempSet);
                      setHomeworkModalInitialTab('create');
                      setIsHomeworkModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5 text-primary" />
                    <span>{language === 'ar' ? 'واجب معاً' : 'Homework Combined'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const combined = resolveVerbsFromSelection({
                        groupIds: selectedVerbGroupIds,
                        customGroups: customVerbGroups
                      });
                      setEditorVerbSearch('');
                      setEditorVerbLevel('all');
                      setVerbGroupEditor({
                        mode: 'create',
                        titleDe: 'Kombinierte Verbgruppe',
                        titleAr: 'مجموعة أفعال مدمجة',
                        descriptionAr: '',
                        creatorTeacherName: resolvedCreatorName,
                        verbIds: combined.map((v) => v.id)
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'دمج كمجموعة جديدة' : 'Merge as New Group'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedVerbGroupIds([])}
                    className="px-2 py-1.5 text-xs font-bold text-rose-500 hover:underline cursor-pointer"
                  >
                    {language === 'ar' ? 'مسح' : 'Clear'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredVerbGroups.map((grp) => {
                const isGroupChecked = selectedVerbGroupIds.includes(grp.id);
                const launchSet = () =>
                  hydrateVerbGroupSet(verbGroupToLernstudioSet(grp, undefined, { compactForSync: true }));
                const isNonOwnedGrp =
                  !grp.isBuiltin &&
                  Boolean(grp.createdByUid && activeAuthUid && grp.createdByUid !== activeAuthUid);
                const sourceBuiltin = grp.basedOnBuiltinGroupId
                  ? BUILTIN_VERB_GROUPS.find((b) => b.id === grp.basedOnBuiltinGroupId)
                  : undefined;

                return (
                  <div
                    key={grp.id}
                    className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      isGroupChecked
                        ? 'bg-primary/5 border-primary shadow-xs'
                        : 'bg-surface border-surface-border hover:border-primary/40'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2 text-[11px] text-text-muted">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isGroupChecked}
                            onChange={() =>
                              setSelectedVerbGroupIds((prev) =>
                                prev.includes(grp.id) ? prev.filter((id) => id !== grp.id) : [...prev, grp.id]
                              )
                            }
                            className="w-5 h-5 accent-primary cursor-pointer"
                          />
                          <span className="font-bold text-primary tabular-nums">{grp.verbIds.length} {language === 'ar' ? 'فعل' : 'verbs'}</span>
                        </label>

                        <span className="font-bold">
                          {grp.isBuiltin
                            ? (language === 'ar' ? 'منهاج جاهز' : 'Built-in')
                            : `👨‍🏫 أ. ${grp.createdByTeacherName || 'المعلم'}`}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-black text-text-main">{language === 'ar' ? grp.titleAr : grp.titleDe}</h3>
                        <div className="text-xs font-mono text-text-muted" dir="ltr">{grp.titleDe}</div>
                        {sourceBuiltin && (
                          <div className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400 mt-1">
                            {language === 'ar' ? `معدّلة من: ${sourceBuiltin.titleAr}` : `Forked from: ${sourceBuiltin.titleDe}`}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-surface-border space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSetForMode(launchSet());
                          setActiveMode('games_portal');
                        }}
                        className="w-full py-2 px-3 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Gamepad2 className="w-3.5 h-3.5" />
                        <span>{t.playGame}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            openTeachPage(launchSet());
                          }}
                          className="flex-1 py-1.5 px-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="break-words text-center">{t.teachMode}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSetForHomework(launchSet());
                            setHomeworkModalInitialTab('create');
                            setIsHomeworkModalOpen(true);
                          }}
                          className="flex-1 py-1.5 px-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                        >
                          <Send className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{language === 'ar' ? 'واجب' : 'Homework'}</span>
                        </button>

                        {grp.isBuiltin || isNonOwnedGrp ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditorVerbSearch('');
                              setEditorVerbLevel('all');
                              // Army23: another teacher's verb group is
                              // fork-as-copy only — never edit/delete in place.
                              setVerbGroupEditor(
                                grp.isBuiltin
                                  ? {
                                      mode: 'fork',
                                      sourceBuiltinId: grp.id,
                                      titleDe: `${grp.titleDe} (Custom)`,
                                      titleAr: `${grp.titleAr} (نسخة معدّلة)`,
                                      descriptionAr: grp.descriptionAr || '',
                                      creatorTeacherName: resolvedCreatorName,
                                      verbIds: [...grp.verbIds]
                                    }
                                  : {
                                      mode: 'create',
                                      basedOnBuiltinGroupId: grp.basedOnBuiltinGroupId,
                                      titleDe: `${grp.titleDe} (Custom)`,
                                      titleAr: `${grp.titleAr} (نسختي)`,
                                      descriptionAr: grp.descriptionAr || '',
                                      creatorTeacherName: resolvedCreatorName,
                                      verbIds: [...grp.verbIds]
                                    }
                              );
                            }}
                            className="flex-1 py-1.5 px-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span>{language === 'ar' ? 'تخصيص' : 'Customize'}</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditorVerbSearch('');
                                setEditorVerbLevel('all');
                                setVerbGroupEditor({
                                  mode: 'edit',
                                  existingGroup: grp,
                                  titleDe: grp.titleDe,
                                  titleAr: grp.titleAr,
                                  descriptionAr: grp.descriptionAr || '',
                                  creatorTeacherName: grp.createdByTeacherName || resolvedCreatorName,
                                  verbIds: [...grp.verbIds]
                                });
                              }}
                              className="p-1.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-main hover:text-primary rounded-lg cursor-pointer inline-flex items-center justify-center"
                              title={t.editSet} aria-label={t.editSet}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (await inAppConfirm(language === 'ar' ? `حذف مجموعة الأفعال (${grp.titleAr})؟` : `Delete (${grp.titleDe})?`)) {
                                  handleDeleteSetLocal(grp.id);
                                }
                              }}
                              className="p-1.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-muted hover:text-rose-500 rounded-lg cursor-pointer inline-flex items-center justify-center"
                              title={t.deleteSet} aria-label={t.deleteSet}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Modals */}
        {isSetEditorOpen && (
          <LernstudioSetEditorModal
            isOpen={isSetEditorOpen}
            setToEdit={setToEdit}
            {...(setToEdit
              ? {}
              : folderCreationContext({
                  folderViewMode,
                  selectedSeriesFolder,
                  selectedStageFolder,
                  selectedGradeFolder,
                  selectedGradeBookFolder
                }))}
            groups={groups}
            teacherName={teacherName}
            language={language}
            onClose={() => setIsSetEditorOpen(false)}
            onSaveSet={handleSaveSetLocal}
          />
        )}

        {isAiModalOpen && (
          <LernstudioAiModal
            isOpen={isAiModalOpen}
            initialTab={aiModalInitialTab}
            {...folderCreationContext({
              folderViewMode,
              selectedSeriesFolder,
              selectedStageFolder,
              selectedGradeFolder,
              selectedGradeBookFolder
            })}
            teacherName={teacherName}
            language={language}
            onClose={() => setIsAiModalOpen(false)}
            onImportSet={handleSaveSetLocal}
          />
        )}

        {isWorksheetModalOpen && selectedSetForWorksheet && (
          <LernstudioWorksheetModal
            isOpen={isWorksheetModalOpen}
            set={selectedSetForWorksheet}
            schoolName={schoolName}
            teacherName={teacherName}
            language={language}
            onClose={() => {
              setIsWorksheetModalOpen(false);
              setSelectedSetForWorksheet(null);
            }}
          />
        )}

        {isWordsModalOpen && selectedSetForWordsModal && (
          <LernstudioWordsModal
            isOpen={isWordsModalOpen}
            set={selectedSetForWordsModal}
            language={language}
            onClose={() => {
              setIsWordsModalOpen(false);
              setSelectedSetForWordsModal(null);
            }}
            onStartGames={() => {
              setSelectedSetForMode(selectedSetForWordsModal);
              setActiveMode('games_portal');
              setIsWordsModalOpen(false);
            }}
            onStartTeach={() => {
              openTeachPage(selectedSetForWordsModal);
              setIsWordsModalOpen(false);
            }}
            onStartWorksheet={() => {
              setSelectedSetForWorksheet(selectedSetForWordsModal);
              setIsWorksheetModalOpen(true);
              setIsWordsModalOpen(false);
            }}
          />
        )}

        <RandomStudentPickerModal
          isOpen={isRandomPickerOpen}
          onClose={() => setIsRandomPickerOpen(false)}
          students={students}
          groups={groups}
        />

        <LernstudioHomeworkModal
          isOpen={isHomeworkModalOpen}
          onClose={() => {
            setIsHomeworkModalOpen(false);
            setSelectedSetForHomework(null);
          }}
          sets={sets}
          defaultSet={selectedSetForHomework}
          initialTab={homeworkModalInitialTab}
          language={language}
        />

        {/* Inline Custom / Non-Destructive Fork Verb Group Editor Modal */}
        {verbGroupEditor && (
          <div className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-4 border-b border-surface-border flex items-center justify-between">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-text-main">
                    {verbGroupEditor.mode === 'fork'
                      ? (language === 'ar' ? 'تخصيص نسخة من المجموعة الجاهزة (بدون تعديل الأصل)' : 'Fork Built-in Verb Group')
                      : verbGroupEditor.mode === 'edit'
                      ? (language === 'ar' ? 'تعديل مجموعة الأفعال المخصصة' : 'Edit Custom Verb Group')
                      : (language === 'ar' ? 'إنشاء مجموعة أفعال مخصصة (مشتركة للمعلمين)' : 'New Custom Verb Group')}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {language === 'ar'
                      ? `باسم المعلم: أ. ${verbGroupEditor.creatorTeacherName || resolvedCreatorName}`
                      : `Teacher: ${verbGroupEditor.creatorTeacherName || resolvedCreatorName}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCloseVerbGroupEditor()}
                  aria-label={language === 'ar' ? 'إغلاق' : 'Close'}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover cursor-pointer inline-flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-3 flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-text-muted block mb-1" htmlFor="ls-vw-1">
                      {language === 'ar' ? 'الاسم بالعربية:' : 'Arabic Title:'}
                    </label>
                    <input id="ls-vw-1"
                      type="text"
                      value={verbGroupEditor.titleAr}
                      onChange={(e) => setVerbGroupEditor((prev) => prev ? { ...prev, titleAr: e.target.value } : null)}
                      placeholder="مثال: أفعال السفر المهمة"
                      className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-text-muted block mb-1" htmlFor="ls-vw-2">
                      {language === 'ar' ? 'الاسم بالألمانية:' : 'German Title:'}
                    </label>
                    <input id="ls-vw-2"
                      type="text"
                      dir="ltr"
                      value={verbGroupEditor.titleDe}
                      onChange={(e) => setVerbGroupEditor((prev) => prev ? { ...prev, titleDe: e.target.value } : null)}
                      placeholder="e.g. Reiseverben A2"
                      className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-text-muted block mb-1" htmlFor="ls-vw-3">
                      {language === 'ar' ? 'اسم المعلم مُنشئ المجموعة:' : 'Creator Teacher Name:'}
                    </label>
                    <input id="ls-vw-3"
                      type="text"
                      value={verbGroupEditor.creatorTeacherName}
                      onChange={(e) => setVerbGroupEditor((prev) => prev ? { ...prev, creatorTeacherName: e.target.value } : null)}
                      placeholder={resolvedCreatorName}
                      className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main"
                    />
                  </div>
                </div>

                {/* FIX165 #13: descriptionAr was carried/saved with no input. */}
                <div>
                  <label className="text-xs font-bold text-text-muted block mb-1" htmlFor="ls-vw-desc">
                    {language === 'ar' ? 'وصف المجموعة (اختياري):' : 'Group description (optional):'}
                  </label>
                  <input id="ls-vw-desc"
                    type="text"
                    value={verbGroupEditor.descriptionAr}
                    onChange={(e) => setVerbGroupEditor((prev) => prev ? { ...prev, descriptionAr: e.target.value } : null)}
                    placeholder={language === 'ar' ? 'مثال: أفعال السفر للجريد 5' : 'e.g. Travel verbs for grade 5'}
                    className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className={`w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 text-text-muted ${language === 'ar' ? 'right-2.5' : 'left-2.5'}`} />
                    <input
                      type="text"
                      value={editorVerbSearch}
                      onChange={(e) => setEditorVerbSearch(e.target.value)}
                      placeholder={language === 'ar' ? 'ابحث لإضافة أو إزالة أفعال...' : 'Search verbs to add/remove...'}
                      className={`w-full py-1.5 rounded-lg bg-surface-hover border border-surface-border text-xs ${
                        language === 'ar' ? 'pr-8 pl-2' : 'pl-8 pr-2'
                      }`}
                    />
                  </div>
                  <select
                    value={editorVerbLevel}
                    aria-label={language === 'ar' ? 'مستوى الأفعال' : 'Verb level'}
                    onChange={(e) => setEditorVerbLevel(e.target.value as 'all' | VerbLevel)}
                    className="px-2.5 py-1.5 rounded-lg bg-surface-hover border border-surface-border text-xs font-bold"
                  >
                    <option value="all">A1-A2</option>
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                  </select>
                  <span className="text-xs font-black text-primary tabular-nums">
                    {language === 'ar' ? `${verbGroupEditor.verbIds.length} فعل مختار` : `${verbGroupEditor.verbIds.length} selected`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto overscroll-contain p-2 rounded-xl bg-surface-hover/40 border border-surface-border">
                  {editorCandidateVerbs.map((v) => {
                    const checked = verbGroupEditor.verbIds.includes(v.id);
                    return (
                      <label
                        key={v.id}
                        className={`p-2 rounded-lg border text-xs flex items-center gap-2 cursor-pointer ${
                          checked ? 'bg-primary/10 border-primary' : 'bg-surface border-surface-border'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setVerbGroupEditor((prev) => {
                              if (!prev) return null;
                              const nextIds = prev.verbIds.includes(v.id)
                                ? prev.verbIds.filter((id) => id !== v.id)
                                : [...prev.verbIds, v.id];
                              return { ...prev, verbIds: nextIds };
                            })
                          }
                          className="accent-primary shrink-0 w-5 h-5 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-mono font-bold text-text-main" dir="ltr">{v.infinitive}</span>
                          <span className="text-[10px] text-primary mx-1">({v.level})</span>
                          <div className="text-[11px] text-text-muted truncate">{v.arabic}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 border-t border-surface-border flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCloseVerbGroupEditor()}
                  className="px-4 py-2 rounded-xl bg-surface-hover text-xs font-bold text-text-main cursor-pointer"
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={verbGroupEditor.verbIds.length === 0 || (!verbGroupEditor.titleAr.trim() && !verbGroupEditor.titleDe.trim())}
                  onClick={() => {
                    if (!verbGroupEditor) return;
                    const finalTitleDe = verbGroupEditor.titleDe.trim() || verbGroupEditor.titleAr.trim();
                    const finalTitleAr = verbGroupEditor.titleAr.trim() || verbGroupEditor.titleDe.trim();
                    const finalTeacherName = verbGroupEditor.creatorTeacherName.trim() || resolvedCreatorName;
                    let nextGroup: VerbGroupDefinition;
                    if (verbGroupEditor.mode === 'fork' && verbGroupEditor.sourceBuiltinId) {
                      nextGroup = forkBuiltinVerbGroup({
                        builtinGroupId: verbGroupEditor.sourceBuiltinId,
                        titleDe: finalTitleDe,
                        titleAr: finalTitleAr,
                        verbIds: verbGroupEditor.verbIds,
                        teacherName: finalTeacherName,
                        teacherUid: activeAuthUid || undefined
                      });
                    } else if (
                      verbGroupEditor.mode === 'edit' &&
                      verbGroupEditor.existingGroup &&
                      !(
                        verbGroupEditor.existingGroup.createdByUid &&
                        activeAuthUid &&
                        verbGroupEditor.existingGroup.createdByUid !== activeAuthUid
                      )
                    ) {
                      nextGroup = updateCustomVerbGroup(verbGroupEditor.existingGroup, {
                        titleDe: finalTitleDe,
                        titleAr: finalTitleAr,
                        descriptionAr: verbGroupEditor.descriptionAr,
                        verbIds: verbGroupEditor.verbIds,
                        editedByTeacherName: finalTeacherName
                      });
                    } else {
                      nextGroup = createCustomVerbGroup({
                        titleDe: finalTitleDe,
                        titleAr: finalTitleAr,
                        descriptionAr: verbGroupEditor.descriptionAr,
                        verbIds: verbGroupEditor.verbIds,
                        teacherName: finalTeacherName,
                        teacherUid: activeAuthUid || undefined,
                        basedOnBuiltinGroupId:
                          verbGroupEditor.basedOnBuiltinGroupId ||
                          verbGroupEditor.existingGroup?.basedOnBuiltinGroupId
                      });
                    }
                    const syncSet = verbGroupToLernstudioSet(nextGroup, undefined, { compactForSync: true });
                    handleSaveSetLocal(syncSet);
                    setVerbGroupEditor(null);
                  }}
                  className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-black cursor-pointer disabled:opacity-40"
                >
                  {language === 'ar' ? 'حفظ ومزامنة للمعلمين' : 'Save & Share Group'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification Banner for Copied Set Code */}
        {/* Pass7 P3-1: persistent empty live region; visual toast below has a
            focusable close button, so it is not aria-hidden (pass8 P3-2) */}
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{copiedSetMessage ? (copiedSetMessage) : ''}</div>
        {copiedSetMessage && (
          <div className="fixed bottom-[calc(84px+env(safe-area-inset-bottom,0px))] sm:bottom-6 left-1/2 -translate-x-1/2 z-[130] bg-slate-900 text-white border border-emerald-500/50 shadow-2xl px-5 py-3.5 rounded-2xl flex items-center gap-3 animate-scale-up max-w-lg w-[92vw]" dir={language === 'ar' ? 'rtl' : 'ltr'}>
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl shrink-0">
              <Check className="w-5 h-5" />
            </div>
            <div className="text-xs font-bold leading-relaxed flex-1">
              {copiedSetMessage}
            </div>
            <button
              type="button"
              data-toast-close="true"
              onClick={clearCopiedSetMessage}
              aria-label={language === 'ar' ? 'إغلاق' : language === 'de' ? 'Schließen' : 'Close'}
              title={language === 'ar' ? 'إغلاق' : language === 'de' ? 'Schließen' : 'Close'}
              className=" flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <GameEffectsProvider>
      {renderContent()}
    </GameEffectsProvider>
  );
};
