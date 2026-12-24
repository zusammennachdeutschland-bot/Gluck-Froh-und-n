import React, { useState, useEffect, useMemo, useRef } from 'react';
import { DrillInPageShell } from './DrillInPageShell';
import { useLocalToast } from '../useLocalToast';
import { LernstudioSet } from '../../types/lernstudio';
import { useApp } from '../../context/AppContext';
import {
  HomeworkAssignment,
  HomeworkAudienceMode,
  HomeworkContentSource,
  HomeworkFlowMode,
  HomeworkQuestionType,
  HomeworkBlooketMode,
  HomeworkSubmission,
  DEFAULT_HOMEWORK_QUESTION_TYPES,
  VERB_HOMEWORK_QUESTION_TYPES,
  GRAMMAR_HOMEWORK_QUESTION_TYPES
} from '../homeworkTypes';
import {
  QUESTION_TYPE_META,
  VERB_QUESTION_TYPE_META,
  GRAMMAR_QUESTION_TYPE_META,
  getQuestionTypeMeta,
  buildHomeworkShareUrl,
  buildHomeworkShareUrlForStudent,
  getLocalAssignments,
  saveLocalAssignment,
  saveAssignmentWithConfirmation,
  deleteHomeworkAssignmentWithConfirmation,
  resolveHomeworkApiUrl,
  syncAndFetchTeacherAssignments,
  fetchAssignmentDetailsWithSync,
  getLocalAssignmentDetails,
  getVercelPublicDomain,
  createHomeworkShareToken,
  createHomeworkAssignmentId,
  createHomeworkShortId,
  flushPendingHomeworkCloudWrites,
  getPendingHomeworkSyncCount,
  subscribeTeacherAuth,
  getCurrentHomeworkOwnerUid,
  getCurrentHomeworkOwnerEmail,
  migrateLegacyHomeworkForAccount,
  resolveAssignmentAudienceMode,
  resolveStageQuestionCount,
  calculateTotalHomeworkQuestions,
  setHomeworkAssignmentActiveStatus,
  updateHomeworkAssignmentMetadata,
  getPreservedSubmissionsForDeletedAssignments,
  getLocalSubmissions,
  isHomeworkAutoClosedByDeadline,
  getHomeworkLastRefreshTimestamp,
  deleteStudentHomeworkData,
  getHomeworkLocalTruncationWarning,
  ArchivedAssignmentMeta,
  isBuiltinCurriculumSetId
} from '../homeworkStorageSync';
import {
  auth,
  fetchHomeworkApi,
  getHomeworkAuthToken,
  signInTeacherWithGoogle
} from '../firebaseCloudSync';
import { inAppConfirm, inAppToast } from '../inAppDialog';
import { filterSelectableGroups, isSelectableGroup } from '../../utils/lessonUtils';
import {
  ALL_VERBS,
  BUILTIN_VERB_GROUPS,
  resolveVerbsFromSelection,
  filterVerbs,
  verbEntryToLernstudioItem
} from '../verbEngine';
import {
  isVerbGroupSet,
  extractVerbGroupsFromLernstudioSets,
  createCustomVerbGroup,
  verbGroupToLernstudioSet
} from '../verbGroupSync';
import {
  buildSelectableHomeworkSets,
  filterAndSortHomeworkSets,
  HomeworkSetKindFilter
} from '../lernstudioTranslations';
import { buildWhatsAppUrl } from '../../utils/phoneUtils';
import { loadDiscoveredGrainRecordings } from '../../services/grainService';
import type { GrainDiscoveredRecording } from '../../types/index';
import {
  collectWrongWordsFromSubmissions,
  mergeReviewLists,
  pruneLearnedReviewWords,
  loadReviewList,
  saveReviewList,
  loadDismissedReviewKeys,
  dismissReviewWord,
  filterDismissedReviewWords,
  reviewWordToLernstudioItem,
  normalizeReviewWordKey,
  filterRecordingsForHomework,
  toLinkedRecording,
  type HomeworkReviewWord
} from '../../utils/homeworkIdeas';
import { isArticleGameSupported } from '../lernstudioQuestionAdapter';
import { isHomeworkAssignmentWithinFollowUpWindow } from '../../utils/homeworkFollowUpUtils';
import { homeworkDeadlineToCairoDateInput } from '../homeworkDeadline';
import {
  hasGrammarContent,
  isGrammarSet,
  isPureGrammarSet,
  getGrammarLessonExercises,
  stripHeavyGrammarMediaForSync
} from '../grammarEngine';
import type { VerbEntry, VerbGroupCategory, VerbGroupDefinition, VerbLevel } from '../verbLibrary/verbTypes';
import {
  Sparkles,
  X,
  Send,
  Copy,
  Check,
  ExternalLink,
  CheckCircle2,
  RefreshCw,
  Users,
  Trophy,
  BarChart3,
  ArrowRight,
  Eye,
  Plus,
  ListChecks,
  Cloud,
  CloudOff,
  Share2,
  Trash2,
  Building2,
  Filter,
  Clock,
  Target,
  Activity,
  HelpCircle,
  Globe,
  BookOpen,
  Search,
  Layers,
  Lock,
  Unlock,
  Edit3
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  sets: LernstudioSet[];
  defaultSet?: LernstudioSet | null;
  initialTab?: 'create' | 'results';
  language?: string;
  initialAudienceMode?: HomeworkAudienceMode;
  initialGroupId?: string;
  initialTitle?: string;
  autoCloseOnCreate?: boolean;
  onAssignmentConfirmed?: (assignment: HomeworkAssignment) => void;
}

async function persistHomeworkAssignmentToServer(assignment: HomeworkAssignment): Promise<any> {
  const idToken = await getHomeworkAuthToken();
  const apiUrl = resolveHomeworkApiUrl('/api/teacher/assignments');
  const isCrossOrigin =
    /^https?:\/\//i.test(apiUrl) &&
    (typeof window === 'undefined' || !apiUrl.startsWith(window.location?.origin || '___'));

  const response = await fetchHomeworkApi('/api/teacher/assignments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    ...(isCrossOrigin ? {} : { credentials: 'include' as RequestCredentials }),
    body: JSON.stringify(assignment)
  });

  const responseText = await response.text();
  let data: any = {};
  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    data = {};
  }

  if (!response.ok || !data?.assignment) {
    throw new Error(data?.error || 'تعذر حفظ الواجب على الخادم؛ لم يتم إنشاء رابط مشاركة.');
  }
  return data.assignment;
}

function formatDurationAr(seconds?: number): string {
  const sec = Math.max(0, Math.round(seconds || 0));
  if (sec === 0) return '—';
  if (sec < 60) return `${sec} ث`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins} د ${rem} ث` : `${mins} د`;
}

/** Review20 pass2 #7: selected ids that no longer exist in the pool. */
export function countMissingSelectedIds(
  selectedIds: readonly string[] | undefined,
  availableIds: Iterable<string>
): number {
  if (!selectedIds || selectedIds.length === 0) return 0;
  const available = new Set(availableIds);
  return [...new Set(selectedIds)].filter((id) => !available.has(id)).length;
}

export const LernstudioHomeworkModal: React.FC<Props> = ({
  isOpen,
  onClose,
  sets,
  defaultSet,
  initialTab,
  initialAudienceMode,
  initialGroupId,
  initialTitle,
  autoCloseOnCreate,
  onAssignmentConfirmed
}) => {
  const { groups, students = [], profile, saveLernstudioSet } = useApp();
  // Review18 #14: archived/deleted groups are never selectable for a
  // new homework (the results filter below still lists every group so
  // old assignments stay findable).
  const selectableGroups = useMemo(() => filterSelectableGroups(groups), [groups]);
  const [activeTab, setActiveTab] = useState<'create' | 'results'>(initialTab || 'create');

  // Keep latest students roster ref for real-time Firestore subscription callbacks
  const studentsRef = useRef(students);
  useEffect(() => {
    studentsRef.current = students;
  }, [students]);

  // Archived sets are never assignable as new homework (same rule as
  // buildSelectableHomeworkSets) — keep them out of every picker list
  // and fallback below.
  const grammarSets = useMemo(
    () => sets.filter((s) => !s.isArchived && (isGrammarSet(s) || hasGrammarContent(s))),
    [sets]
  );
  const vocabSets = useMemo(
    () => sets.filter((s) => !s.isArchived && !isVerbGroupSet(s) && !isPureGrammarSet(s)),
    [sets]
  );
  const customVerbGroups = useMemo(() => extractVerbGroupsFromLernstudioSets(sets.filter((s) => !s.isArchived)), [sets]);
  const allVerbGroups = useMemo<VerbGroupDefinition[]>(
    () =>
      // Review21: B1-only groups are above the A2 cap — not offered.
      [...BUILTIN_VERB_GROUPS, ...customVerbGroups].filter((g) =>
        g.verbIds.some((id) => {
          const v = ALL_VERBS.find((verb) => verb.id === id);
          return v && (v.level === 'A1' || v.level === 'A2');
        })
      ),
    [customVerbGroups]
  );

  // Create Homework State
  const [contentSource, setContentSource] = useState<HomeworkContentSource>(() =>
    isVerbGroupSet(defaultSet)
      ? 'verb'
      : defaultSet && (isGrammarSet(defaultSet) || isPureGrammarSet(defaultSet))
      ? 'grammar'
      : 'vocab'
  );
  const [selectedSetId, setSelectedSetId] = useState(() => {
    if (defaultSet && !isVerbGroupSet(defaultSet)) return defaultSet.id;
    return vocabSets[0]?.id || grammarSets[0]?.id || sets.find((s) => !s.isArchived)?.id || '';
  });
  const [selectedVerbGroupIds, setSelectedVerbGroupIds] = useState<string[]>(() => {
    if (isVerbGroupSet(defaultSet) && defaultSet?.id) return [defaultSet.id];
    return [];
  });
  const [selectedVerbIds, setSelectedVerbIds] = useState<string[]>(() => {
    if (isVerbGroupSet(defaultSet) && Array.isArray(defaultSet?.verbIds)) {
      return [...defaultSet.verbIds];
    }
    return [];
  });
  const [vocabSetSearchQuery, setVocabSetSearchQuery] = useState('');
  // Set-type filter for the single set list (vocab / verbs / grammar / mixed).
  const [setKindFilter, setSetKindFilter] = useState<HomeworkSetKindFilter>('all');
  // F-P1-8: the selectable source includes pure verb-group sets (vocab/mixed),
  // which used to live in neither vocabSets nor grammarSets, so the 'أفعال'
  // filter chip always matched nothing.
  const selectableSetsForSource = useMemo(
    () => buildSelectableHomeworkSets(sets, contentSource),
    [contentSource, sets]
  );
  const filteredVocabSets = useMemo(
    () => filterAndSortHomeworkSets(selectableSetsForSource, vocabSetSearchQuery, setKindFilter),
    [selectableSetsForSource, vocabSetSearchQuery, setKindFilter]
  );

  // A8 — review words the teacher tapped to add (one-tap, suggestion only) +
  // the persisted per-student 'for review' list shown below.
  const [selectedReviewWordKeys, setSelectedReviewWordKeys] = useState<string[]>([]);
  const [reviewWords, setReviewWords] = useState<HomeworkReviewWord[]>([]);
  // B7 — optional past lesson recording linked to this homework (none by default).
  const [selectedRecordingId, setSelectedRecordingId] = useState('');

  const [verbSubjectPoolMode, setVerbSubjectPoolMode] = useState<'pronouns_and_names' | 'pronouns_only'>(
    'pronouns_and_names'
  );
  const [verbGroupCategoryFilter, setVerbGroupCategoryFilter] = useState<VerbGroupCategory | 'all'>('cefr');
  const [verbSearchQuery, setVerbSearchQuery] = useState('');
  const [verbLevelFilter, setVerbLevelFilter] = useState<VerbLevel | 'all'>('all');
  const [newVerbGroupTitle, setNewVerbGroupTitle] = useState('');
  const [newVerbGroupTeacherName, setNewVerbGroupTeacherName] = useState('');
  // Pass10 P3-4: sequenced toast + persistent live region.
  const { toastMsg: verbGroupSaveSuccess, showToast: showVerbGroupSaveSuccess, clearToast: clearVerbGroupSaveSuccess } = useLocalToast(4000);

  const [audienceMode, setAudienceMode] = useState<HomeworkAudienceMode>('open');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() => filterSelectableGroups(groups)[0]?.id || '');
  const [createError, setCreateError] = useState<string | null>(null);
  // 2026-12-11: local-save failure AFTER the cloud copy exists is not a
  // lost homework — the share link still works and the record reloads
  // from the cloud. Show an amber warning and keep the created
  // assignment visible instead of the blocking red error.
  const [createWarning, setCreateWarning] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const flowMode: HomeworkFlowMode = 'teacher_then_quiz';
  const [questionTypes, setQuestionTypes] = useState<HomeworkQuestionType[]>(() =>
    isVerbGroupSet(defaultSet)
      ? [...VERB_HOMEWORK_QUESTION_TYPES]
      : defaultSet && (isGrammarSet(defaultSet) || isPureGrammarSet(defaultSet))
      ? [...GRAMMAR_HOMEWORK_QUESTION_TYPES]
      : [...DEFAULT_HOMEWORK_QUESTION_TYPES]
  );
  const [questionTypeCounts, setQuestionTypeCounts] = useState<
    Partial<Record<HomeworkQuestionType, number>>
  >({});
  const [blooketMode] = useState<HomeworkBlooketMode>('classic_quiz');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [selectedGrammarExerciseIds, setSelectedGrammarExerciseIds] = useState<string[]>([]);
  const [includeGrammarStudy, setIncludeGrammarStudy] = useState<boolean>(true);
  const [maxAttempts, setMaxAttempts] = useState(0);
  // B3: deadline / time limit are teacher-set (were hard-coded off).
  const [hasDeadline, setHasDeadline] = useState(false);
  const [deadlineDate, setDeadlineDate] = useState('');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | ''>('');
  const [isCreating, setIsCreating] = useState(false);
  const [createdAssignment, setCreatedAssignment] = useState<HomeworkAssignment | null>(null);
  const [createdShareLink, setCreatedShareLink] = useState<string | null>(null);
  const [createdCloudSynced, setCreatedCloudSynced] = useState<boolean>(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  // Reuse the same id/shortId/shareToken after an ambiguous timeout so retries are idempotent.
  const pendingHomeworkIdentityRef = useRef<{
    id: string;
    shortId: string;
    shareToken: string;
    key: string;
  } | null>(null);

  // Results & Monitoring Tab State
  const [assignmentsList, setAssignmentsList] = useState<any[]>([]);
  // Idea 9 — ids of sets already sent as homework, so the set picker can mark
  // them ("مُرسَل كواجب") and the same set isn't sent twice by mistake.
  // assignmentsList is already loaded in this modal; no new fetching.
  const assignedSetIds = useMemo(
    () =>
      new Set(
        assignmentsList
          .map((a) => a.setId || a.setSnapshot?.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      ),
    [assignmentsList]
  );
  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [loadingResults, setLoadingResults] = useState(false);
  const [selectedDetails, setSelectedDetails] = useState<any | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailSubTab, setDetailSubTab] = useState<'students' | 'questions' | 'attempts'>('students');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'not_started'>('all');
  const [inspectingSubmission, setInspectingSubmission] = useState<HomeworkSubmission | null>(null);
  const [inspectingStudentAttempts, setInspectingStudentAttempts] = useState<HomeworkSubmission[]>([]);
  const [deleteConfirmHw, setDeleteConfirmHw] = useState<HomeworkAssignment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [flushingPending, setFlushingPending] = useState<boolean>(false);
  // P2-N8: silent polling must not fail invisibly — after 2 consecutive
  // failures a quiet "auto-refresh unavailable" indicator is shown.
  const pollingFailuresRef = useRef(0);
  const [pollingUnavailable, setPollingUnavailable] = useState(false);
  const [assignmentsLastRefreshedMs, setAssignmentsLastRefreshedMs] = useState<number>(() =>
    getHomeworkLastRefreshTimestamp('assignments')
  );
  // Visible refresh failure (Q18): set when an explicit manual refresh could
  // not reach the cloud; cleared on the next successful refresh.
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [detailsSyncError, setDetailsSyncError] = useState<string | null>(null);
  const [preservedDeletedGroups, setPreservedDeletedGroups] = useState<
    { assignmentMeta: ArchivedAssignmentMeta; submissions: HomeworkSubmission[] }[]
  >([]);
  const [showArchivedResults, setShowArchivedResults] = useState<boolean>(false);
  const [detailsNextCursor, setDetailsNextCursor] = useState<string | null>(null);
  const [detailsHasMore, setDetailsHasMore] = useState<boolean>(false);
  const [loadingMoreDetails, setLoadingMoreDetails] = useState<boolean>(false);

  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const selectedDetailsIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedDetailsIdRef.current = selectedDetails?.assignment?.id || null;
  }, [selectedDetails?.assignment?.id]);

  // Ensure a valid default group ID is selected when groups load
  useEffect(() => {
    if (
      (!selectedGroupId || !selectableGroups.some((g) => g.id === selectedGroupId)) &&
      selectableGroups.length > 0
    ) {
      setSelectedGroupId(selectableGroups[0].id);
    }
  }, [selectableGroups, selectedGroupId]);

  const activeSelectedGroupStudents = useMemo(() => {
    if (audienceMode !== 'group' || !selectedGroupId) return [];
    return students.filter(
      (s) => !s.deleted && s.status !== 'archived' && s.groupId === selectedGroupId
    );
  }, [audienceMode, selectedGroupId, students]);

  // A8 — Arabic gloss lookup for review words, from every set's items.
  const arabicByGerman = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sets || []) {
      for (const it of s?.items || []) {
        const key = normalizeReviewWordKey(it.german || '');
        if (key && it.arabic && !map.has(key)) map.set(key, it.arabic);
      }
    }
    return map;
  }, [sets]);

  // B7 — past Grain/Zoom recordings for this group (matched first, then unmatched).
  const groupRecordings = useMemo<GrainDiscoveredRecording[]>(() => {
    if (!isOpen || audienceMode !== 'group' || !selectedGroupId) return [];
    try {
      return filterRecordingsForHomework(loadDiscoveredGrainRecordings(), {
        groupId: selectedGroupId,
        studentIds: activeSelectedGroupStudents.map((s) => s.id)
      });
    } catch {
      return [];
    }
  }, [isOpen, audienceMode, selectedGroupId, activeSelectedGroupStudents]);

  const selectedRecording = useMemo(
    () => groupRecordings.find((r) => r.id === selectedRecordingId) || null,
    [groupRecordings, selectedRecordingId]
  );

  // Firebase Auth + Vercel Public Domain State
  const [firebaseUser, setFirebaseUser] = useState<any | null>(null);
  const [vercelDomain] = useState<string>(() => getVercelPublicDomain());
  const activeAuthUid = (firebaseUser?.uid || getCurrentHomeworkOwnerUid() || '').trim() || null;

  const currentSet = useMemo(() => {
    if (contentSource === 'grammar') {
      return (
        grammarSets.find((s) => s.id === selectedSetId) ||
        (defaultSet && !defaultSet.isArchived && (isGrammarSet(defaultSet) || hasGrammarContent(defaultSet)) ? defaultSet : null) ||
        grammarSets[0] ||
        sets.find((s) => !s.isArchived)
      );
    }
    return (
      selectableSetsForSource.find((s) => s.id === selectedSetId) ||
      (defaultSet && !defaultSet.isArchived && !isVerbGroupSet(defaultSet) ? defaultSet : null) ||
      vocabSets[0] ||
      sets.find((s) => !s.isArchived)
    );
  }, [contentSource, grammarSets, vocabSets, selectableSetsForSource, sets, selectedSetId, defaultSet]);

  // A8 — review words the teacher tapped, as extra homework items. Words that
  // already exist in the current set are selected via selectedItemIds instead
  // (see toggleReviewWord), so this only holds words from other sets.
  const addedReviewItems = useMemo(() => {
    if (
      (contentSource !== 'vocab' && contentSource !== 'mixed') ||
      selectedReviewWordKeys.length === 0
    ) {
      return [];
    }
    const inSetKeys = new Set(
      (currentSet?.items || []).map((it) => normalizeReviewWordKey(it.german || ''))
    );
    return selectedReviewWordKeys
      .map((k) => reviewWords.find((w) => w.key === k))
      .filter((w): w is HomeworkReviewWord => Boolean(w) && !inSetKeys.has(w.key))
      .map((w) => reviewWordToLernstudioItem(w));
  }, [contentSource, selectedReviewWordKeys, reviewWords, currentSet]);

  // Sync activeTab & contextual defaults when modal opens.
  // Review18 #16: run ONLY on the closed -> open transition. `groups`
  // and `sets` are deps, so any sync update while the builder was open
  // re-ran this and wiped the teacher's content source, stages, title
  // and audience mid-setup.
  const homeworkModalWasOpenRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      homeworkModalWasOpenRef.current = false;
      return;
    }
    if (homeworkModalWasOpenRef.current) return;
    homeworkModalWasOpenRef.current = true;
    {
      if (initialTab) {
        setActiveTab(initialTab);
      } else if (defaultSet) {
        setActiveTab('create');
      }
      if (initialAudienceMode) {
        setAudienceMode(initialAudienceMode);
      }
      if (initialGroupId && isSelectableGroup(groups.find((g) => g.id === initialGroupId))) {
        setSelectedGroupId(initialGroupId);
      }
      if (initialTitle !== undefined) {
        setTitle(initialTitle);
      }
      if (autoCloseOnCreate) {
        setCreatedAssignment(null);
        setCreatedShareLink(null);
      }
      if (isVerbGroupSet(defaultSet) && defaultSet) {
        setContentSource('verb');
        const groupIdMatch = defaultSet.id;
        setSelectedVerbGroupIds(groupIdMatch ? [groupIdMatch] : []);
        const resolvedVerbs = resolveVerbsFromSelection({
          groupIds: groupIdMatch ? [groupIdMatch] : [],
          verbIds: defaultSet.verbIds,
          customGroups: customVerbGroups,
          fallbackVerbs: defaultSet.verbEntriesSnapshot
        });
        setSelectedVerbIds(resolvedVerbs.map((v) => v.id));
        setQuestionTypes([...VERB_HOMEWORK_QUESTION_TYPES]);
      } else if (defaultSet && (isGrammarSet(defaultSet) || isPureGrammarSet(defaultSet))) {
        setContentSource('grammar');
        setSelectedSetId(defaultSet.id);
        setQuestionTypes([...GRAMMAR_HOMEWORK_QUESTION_TYPES]);
      } else {
        setContentSource((prev) => (prev === 'verb' && !defaultSet ? 'verb' : 'vocab'));
        if ((!selectedSetId || !selectableSetsForSource.some((s) => s.id === selectedSetId)) && (defaultSet || vocabSets[0])) {
          setSelectedSetId((!isVerbGroupSet(defaultSet) ? defaultSet?.id : undefined) || vocabSets[0]?.id || '');
        }
        setQuestionTypes([...DEFAULT_HOMEWORK_QUESTION_TYPES]);
      }
      setIncludeGrammarStudy(true);
      setVocabSetSearchQuery('');
      setCreateError(null);
      setCreateWarning(null);
      clearVerbGroupSaveSuccess();
      setPendingSyncCount(getPendingHomeworkSyncCount());
    }
  }, [isOpen, initialTab, defaultSet, initialAudienceMode, initialGroupId, initialTitle, autoCloseOnCreate, groups, sets]);

  // Review18 #16 companion: if the initial group only becomes known /
  // selectable after opening (groups still loading), apply just that
  // selection once — without re-running the full init that wiped the
  // teacher's other settings.
  const appliedInitialGroupRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      appliedInitialGroupRef.current = null;
      return;
    }
    if (
      initialGroupId &&
      appliedInitialGroupRef.current !== initialGroupId &&
      isSelectableGroup(groups.find((g) => g.id === initialGroupId))
    ) {
      appliedInitialGroupRef.current = initialGroupId;
      setSelectedGroupId(initialGroupId);
    }
  }, [isOpen, initialGroupId, groups]);

  // Initialize selectedItemIds & selectedGrammarExerciseIds when set changes
  useEffect(() => {
    if (currentSet?.items) {
      setSelectedItemIds(currentSet.items.map((it) => it.id));
    } else {
      setSelectedItemIds([]);
    }
    const gramEx = currentSet ? getGrammarLessonExercises(currentSet) : [];
    setSelectedGrammarExerciseIds(gramEx.map((ex) => ex.id));
    setQuestionTypeCounts({});
  }, [currentSet?.id]);

  // Review20 fix3 (broad P3-3): items/exercises arriving under the
  // SAME set id after open (sync/edit of a set that initially had
  // none) left an empty selection that the counts read as "all"
  // while creation filtered by empty. Toggles keep >=1, so an empty
  // selection is never deliberate: reseed it to all when content
  // arrives. A non-empty teacher selection is never touched.
  useEffect(() => {
    if (selectedItemIds.length === 0 && (currentSet?.items?.length || 0) > 0) {
      setSelectedItemIds((currentSet?.items || []).map((it) => it.id));
    }
    if (selectedGrammarExerciseIds.length === 0 && currentSet) {
      const gramEx = getGrammarLessonExercises(currentSet);
      if (gramEx.length > 0) setSelectedGrammarExerciseIds(gramEx.map((ex) => ex.id));
    }
  }, [currentSet, selectedItemIds.length, selectedGrammarExerciseIds.length]);

  // A8 — rebuild the persisted per-student 'for review' lists from past
  // submissions whenever the modal opens for a group: fresh wrong words merge
  // in, words answered correctly since drop out, teacher-dismissed words stay out.
  const reviewWordsEffectKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      reviewWordsEffectKeyRef.current = null;
      return;
    }
    // Review18 #16: a sets/groups sync while open changes
    // arabicByGerman identity — that must not clear the teacher's
    // review-word picks or recording choice. Only a real
    // open/audience/group change rebuilds (and clears).
    const effectKey = `${audienceMode}:${selectedGroupId}`;
    if (reviewWordsEffectKeyRef.current === effectKey) return;
    reviewWordsEffectKeyRef.current = effectKey;
    setSelectedReviewWordKeys([]);
    setSelectedRecordingId('');
    if (audienceMode !== 'group' || !selectedGroupId) {
      setReviewWords([]);
      return;
    }
    const groupStudents = studentsRef.current.filter(
      (s) => !s.deleted && s.status !== 'archived' && s.groupId === selectedGroupId
    );
    if (groupStudents.length === 0) {
      setReviewWords([]);
      return;
    }
    let allSubs: HomeworkSubmission[] = [];
    try {
      allSubs = getLocalSubmissions();
    } catch {
      allSubs = [];
    }
    const merged: HomeworkReviewWord[] = [];
    for (const st of groupStudents) {
      const dismissed = loadDismissedReviewKeys(st.id);
      const fresh = filterDismissedReviewWords(
        collectWrongWordsFromSubmissions(allSubs, {
          studentIds: [st.id],
          arabicByGerman
        }),
        dismissed
      );
      const next = filterDismissedReviewWords(
        mergeReviewLists(
          pruneLearnedReviewWords(loadReviewList(st.id), allSubs, { studentIds: [st.id] }),
          fresh
        ),
        dismissed
      );
      saveReviewList(st.id, next);
      merged.push(...next);
    }
    setReviewWords(mergeReviewLists(merged));
  }, [isOpen, audienceMode, selectedGroupId, arabicByGerman]);

  useEffect(() => {
    if (defaultSet?.id && !isVerbGroupSet(defaultSet)) {
      setSelectedSetId(defaultSet.id);
    }
  }, [defaultSet?.id]);

  useEffect(() => {
    const unsubAuth = subscribeTeacherAuth((u) => {
      setFirebaseUser(u);
      // Clear previous account UI state immediately on account switch or logout
      setAssignmentsList([]);
      setSelectedDetails(null);
      setInspectingSubmission(null);
      setInspectingStudentAttempts([]);
      setCreatedAssignment(null);
      setCreatedShareLink(null);
      if (u?.uid) {
        const migOpts = {
          uid: u.uid,
          email: u.email,
          ownedGroupIds: groups.map((g) => g.id),
          ownedSetIds: sets.map((s) => s.id),
          ownedStudentIds: (studentsRef.current || []).map((st) => st.id)
        };
        const migRes = migrateLegacyHomeworkForAccount(migOpts);
        if (migRes.status === 'failed') {
          setCreateError(
            migRes.error || 'تعذر إكمال ترحيل الواجبات القديمة بسبب خطأ في التخزين. لم يتم حذف البيانات الأصلية.'
          );
        }
      }
      setPendingSyncCount(getPendingHomeworkSyncCount(u?.uid || null));
    });
    return () => unsubAuth();
  }, [groups.length, sets.length]);

  const [editingHw, setEditingHw] = useState<HomeworkAssignment | null>(null);
  const [editHwTitle, setEditHwTitle] = useState('');
  const [editHwMaxAttempts, setEditHwMaxAttempts] = useState<number>(0);
  // G3 (sixth-pass 2026-12-07): the deadline is editable here too — it used
  // to be unchangeable from the UI once set. '' = no deadline. Stored as a
  // date-only `YYYY-MM-DD` string (see the create path): the server treats
  // it as local end-of-day, so the deadline day itself stays open.
  const [editHwDeadline, setEditHwDeadline] = useState('');
  const [isSavingHwEdit, setIsSavingHwEdit] = useState(false);
  const [togglingActiveId, setTogglingActiveId] = useState<string | null>(null);

  const loadAllAssignments = async (forceCloud = false, opts?: { silent?: boolean }): Promise<boolean> => {
    const silent = Boolean(opts?.silent);
    if (!silent) {
      setLoadingResults(forceCloud);
      if (forceCloud) setRefreshError(null);
    }
    try {
      // ROOT-CAUSE FIX (Q18): a forced refresh MUST also pull student
      // submissions. It used to pass `assignmentsOnly: true`, so the manual
      // "تحديث" button only re-read the assignment list and could never show
      // a new submission, however many times the teacher tapped it.
      const refreshBeforeMs = getHomeworkLastRefreshTimestamp('assignments');
      const list = await syncAndFetchTeacherAssignments(studentsRef.current, {
        force: forceCloud,
        localOnly: !forceCloud
      });
      setAssignmentsList(list);
      setPreservedDeletedGroups(getPreservedSubmissionsForDeletedAssignments());
      setPendingSyncCount(getPendingHomeworkSyncCount());
      if (forceCloud) {
        // The sync records the 'assignments' timestamp ONLY on success, so a
        // timestamp that did not advance proves the cloud sync failed — never
        // stamp "آخر تحديث: now" on a failed refresh.
        const refreshAfterMs = getHomeworkLastRefreshTimestamp('assignments');
        if (refreshAfterMs > refreshBeforeMs) {
          setAssignmentsLastRefreshedMs(Date.now());
          if (!silent) setRefreshError(null);
        } else if (!silent && activeAuthUid) {
          setRefreshError('تعذر التحديث — تحقق من الإنترنت ثم أعد المحاولة');
        }
      } else {
        setAssignmentsLastRefreshedMs(getHomeworkLastRefreshTimestamp('assignments'));
      }
      return true;
    } catch {
      if (!silent && activeAuthUid) {
        setRefreshError('تعذر التحديث — تحقق من الإنترنت ثم أعد المحاولة');
      }
      return false;
    } finally {
      if (!silent) setLoadingResults(false);
    }
  };

  // Render instantly from local P2P/localStorage cache on open, then pull once
  // from the cloud when the cached data is stale (no continuous listener).
  useEffect(() => {
    if (!isOpen) return;
    loadAllAssignments(false);
    if (Date.now() - getHomeworkLastRefreshTimestamp('assignments') > 60_000) {
      loadAllAssignments(true, { silent: true });
    }

    // Poll at most once per 30s ONLY while the modal is open, so a submission
    // that lands while the teacher is looking at the list shows up without a
    // manual tap. (60s interval + 45s gate meant up to ~105s of delay.)
    // Stops when the modal closes (cleanup below). No onSnapshot.
    const pollId = window.setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - getHomeworkLastRefreshTimestamp('assignments') < 25_000) return;
      loadAllAssignments(true, { silent: true }).then((ok) => {
        if (ok) {
          pollingFailuresRef.current = 0;
          setPollingUnavailable(false);
        } else {
          pollingFailuresRef.current += 1;
          if (pollingFailuresRef.current >= 2) setPollingUnavailable(true);
        }
      });
    }, 30_000);

    const refreshFromLocalOrP2P = () => {
      syncAndFetchTeacherAssignments(studentsRef.current, { localOnly: true })
        .then((list) => {
          setAssignmentsList(list);
          setPreservedDeletedGroups(getPreservedSubmissionsForDeletedAssignments());
          setPendingSyncCount(getPendingHomeworkSyncCount(activeAuthUid));
        })
        .catch(() => {});

      const currentDetailId = selectedDetailsIdRef.current;
      if (currentDetailId) {
        const localDet = getLocalAssignmentDetails(currentDetailId, studentsRef.current);
        if (localDet) {
          setSelectedDetails(localDet);
        }
      }
    };

    window.addEventListener('storage', refreshFromLocalOrP2P);
    window.addEventListener('glueck-homework-sync-updated', refreshFromLocalOrP2P);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener('storage', refreshFromLocalOrP2P);
      window.removeEventListener('glueck-homework-sync-updated', refreshFromLocalOrP2P);
    };
  }, [isOpen, activeAuthUid]);

  const handleFlushPendingSync = async () => {
    setFlushingPending(true);
    try {
      const res = await flushPendingHomeworkCloudWrites();
      setPendingSyncCount(res.remainingPending);
      await loadAllAssignments(false);
      if (selectedDetails?.assignment?.id) {
        const d = await fetchAssignmentDetailsWithSync(
          selectedDetails.assignment.id,
          studentsRef.current,
          selectedDetails.assignment,
          { limit: 100 }
        );
        if (d) {
          setSelectedDetails(d);
          setDetailsNextCursor(d.nextCursor || null);
          setDetailsHasMore(Boolean(d.hasMore));
        }
      }
    } finally {
      setFlushingPending(false);
    }
  };

  const switchContentSource = (nextSource: HomeworkContentSource) => {
    setContentSource(nextSource);
    setCreateError(null);
    setVocabSetSearchQuery('');
    setQuestionTypeCounts({});
    if (nextSource === 'grammar') {
      setQuestionTypes([...GRAMMAR_HOMEWORK_QUESTION_TYPES]);
      if (grammarSets.length > 0 && !grammarSets.some((s) => s.id === selectedSetId)) {
        setSelectedSetId(grammarSets[0].id);
      }
    } else if (nextSource === 'verb' || nextSource === 'mixed') {
      setQuestionTypes([...VERB_HOMEWORK_QUESTION_TYPES]);
      if (nextSource === 'mixed' && vocabSets.length > 0 && !selectableSetsForSource.some((s) => s.id === selectedSetId)) {
        setSelectedSetId(vocabSets[0].id);
      }
    } else {
      setQuestionTypes([...DEFAULT_HOMEWORK_QUESTION_TYPES]);
      if (vocabSets.length > 0 && !selectableSetsForSource.some((s) => s.id === selectedSetId)) {
        setSelectedSetId(vocabSets[0].id);
      }
    }
  };

  const resolvedSelectedVerbs = useMemo<VerbEntry[]>(() => {
    // Review21: homework content caps at A2 — a mixed/legacy group or
    // a stale selection must never smuggle B1 verbs into an assignment.
    const capped = (verbs: VerbEntry[]) =>
      verbs.filter((v) => v.level === 'A1' || v.level === 'A2');
    if (selectedVerbIds.length > 0) {
      return capped(
        resolveVerbsFromSelection({
          verbIds: selectedVerbIds,
          customGroups: customVerbGroups
        })
      );
    }
    if (selectedVerbGroupIds.length > 0) {
      return capped(
        resolveVerbsFromSelection({
          groupIds: selectedVerbGroupIds,
          customGroups: customVerbGroups
        })
      );
    }
    return [];
  }, [selectedVerbIds, selectedVerbGroupIds, customVerbGroups]);

  const filteredBrowseVerbs = useMemo<VerbEntry[]>(() => {
    if (verbSearchQuery.trim()) {
      return filterVerbs({
        // Review21: 'all' means A1-A2 (the A2 cap), never B1.
        levels: verbLevelFilter === 'all' ? (['A1', 'A2'] as VerbLevel[]) : [verbLevelFilter],
        searchQuery: verbSearchQuery
      });
    }
    if (selectedVerbGroupIds.length > 0) {
      return filterVerbs({
        groupIds: selectedVerbGroupIds,
        customGroups: customVerbGroups,
        levels: verbLevelFilter === 'all' ? (['A1', 'A2'] as VerbLevel[]) : [verbLevelFilter]
      });
    }
    if (verbLevelFilter !== 'all') {
      return filterVerbs({ levels: [verbLevelFilter] });
    }
    return ALL_VERBS.filter((v) => v.level === 'A1' || v.level === 'A2');
  }, [verbSearchQuery, verbLevelFilter, selectedVerbGroupIds, customVerbGroups]);

  const toggleVerbGroupSelection = (group: VerbGroupDefinition) => {
    setCreateError(null);
    setSelectedVerbGroupIds((prev) => {
      const exists = prev.includes(group.id);
      const nextGroups = exists ? prev.filter((id) => id !== group.id) : [...prev, group.id];
      if (!exists) {
        // Add group's verbs into selectedVerbIds
        setSelectedVerbIds((prevIds) => Array.from(new Set([...prevIds, ...group.verbIds])));
      } else {
        // Recompute remaining verbs from remaining selected groups
        const remainingIds = new Set<string>();
        for (const gid of nextGroups) {
          const gObj = allVerbGroups.find((x) => x.id === gid);
          gObj?.verbIds.forEach((vid) => remainingIds.add(vid));
        }
        const removedGroupSet = new Set(group.verbIds);
        setSelectedVerbIds((prevIds) =>
          prevIds.filter((vid) => remainingIds.has(vid) || !removedGroupSet.has(vid))
        );
      }
      return nextGroups;
    });
  };

  const toggleSingleVerbId = (verbId: string) => {
    setCreateError(null);
    setSelectedVerbIds((prev) =>
      prev.includes(verbId) ? prev.filter((id) => id !== verbId) : [...prev, verbId]
    );
  };

  const handleSaveInlineCustomVerbGroup = async () => {
    const cleanTitle = newVerbGroupTitle.trim();
    if (!cleanTitle || resolvedSelectedVerbs.length === 0) return;
    const defaultProfileName =
      profile?.displayNameAr?.trim() ||
      profile?.nameAr?.trim() ||
      profile?.displayName?.trim() ||
      profile?.nameEn?.trim() ||
      firebaseUser?.displayName?.trim() ||
      'المعلم';
    const myName = newVerbGroupTeacherName.trim() || defaultProfileName;
    const baseGroupId = selectedVerbGroupIds.length === 1 ? selectedVerbGroupIds[0] : undefined;
    const newGroup = createCustomVerbGroup({
      titleDe: cleanTitle,
      titleAr: cleanTitle,
      verbIds: resolvedSelectedVerbs.map((v) => v.id),
      teacherName: myName,
      teacherUid: activeAuthUid || undefined,
      basedOnBuiltinGroupId: baseGroupId?.startsWith('vgrp_builtin_') ? baseGroupId : undefined
    });
    const asSet = verbGroupToLernstudioSet(newGroup, resolvedSelectedVerbs);
    saveLernstudioSet(asSet);
    setSelectedVerbGroupIds([newGroup.id]);
    setNewVerbGroupTitle('');
    showVerbGroupSaveSuccess(`تم حفظ مجموعة "${cleanTitle}" (${resolvedSelectedVerbs.length} فعل) باسم ${myName}`, 4000);
  };

  const hasArticleItems = useMemo(() => {
    if (contentSource === 'verb' || contentSource === 'grammar' || !currentSet) return false;
    return isArticleGameSupported(currentSet);
  }, [contentSource, currentSet]);

  const currentGrammarExercises = useMemo(
    () => (currentSet ? getGrammarLessonExercises(currentSet) : []),
    [currentSet]
  );
  const hasGrammarForSet = currentGrammarExercises.length > 0;

  const activeQuestionMetaList = useMemo(() => {
    if (contentSource === 'grammar') {
      return GRAMMAR_QUESTION_TYPE_META;
    }
    const articleMeta = hasArticleItems ? [getQuestionTypeMeta('article_quiz')] : [];
    const grammarMeta = hasGrammarForSet ? GRAMMAR_QUESTION_TYPE_META : [];
    if (contentSource === 'verb') {
      return [...QUESTION_TYPE_META, ...VERB_QUESTION_TYPE_META];
    }
    if (contentSource === 'mixed') {
      return [...QUESTION_TYPE_META, ...articleMeta, ...VERB_QUESTION_TYPE_META, ...grammarMeta];
    }
    return [...QUESTION_TYPE_META, ...articleMeta, ...grammarMeta];
  }, [contentSource, hasArticleItems, hasGrammarForSet]);

  const activeQuestionTypesForSource = useMemo(() => {
    const allowedIds = new Set(activeQuestionMetaList.map((m) => m.id));
    const filtered = questionTypes.filter((qt) => allowedIds.has(qt));
    if (filtered.length > 0) return filtered;
    return [activeQuestionMetaList[0].id];
  }, [questionTypes, activeQuestionMetaList]);

  const toggleQuestionType = (type: HomeworkQuestionType) => {
    setQuestionTypes((prev) => {
      const allowedIds = new Set(activeQuestionMetaList.map((m) => m.id));
      const activePrev = prev.filter((t) => allowedIds.has(t));
      if (activePrev.includes(type)) {
        if (activePrev.length === 1) return activePrev;
        return activePrev.filter((t) => t !== type);
      }
      const next = [...activePrev, type];
      const canonicalOrder = activeQuestionMetaList.map((m) => m.id);
      return next.sort((a, b) => canonicalOrder.indexOf(a) - canonicalOrder.indexOf(b));
    });
  };

  const toggleWordItem = (id: string) => {
    setSelectedItemIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev; // Keep at least 1 word
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  // A8 — one-tap add of a review word (suggestion only, never auto-added):
  // if the word already exists in the current set, select it there; otherwise
  // stage it as an extra homework item. Tapping an already-added word that
  // lives outside the set removes it again.
  const toggleReviewWord = (word: HomeworkReviewWord) => {
    const setItem = currentSet?.items?.find(
      (it) => normalizeReviewWordKey(it.german || '') === word.key
    );
    if (setItem) {
      setSelectedItemIds((prev) =>
        prev.includes(setItem.id) ? prev : [...prev, setItem.id]
      );
      return;
    }
    setSelectedReviewWordKeys((prev) =>
      prev.includes(word.key) ? prev.filter((k) => k !== word.key) : [...prev, word.key]
    );
  };

  const isReviewWordAdded = (word: HomeworkReviewWord): boolean => {
    const setItem = currentSet?.items?.find(
      (it) => normalizeReviewWordKey(it.german || '') === word.key
    );
    if (setItem) return selectedItemIds.includes(setItem.id);
    return selectedReviewWordKeys.includes(word.key);
  };

  // A8 — remove a word from every group student's persisted review list.
  const removeReviewWord = (word: HomeworkReviewWord) => {
    for (const st of activeSelectedGroupStudents) {
      dismissReviewWord(st.id, word.key);
      saveReviewList(
        st.id,
        loadReviewList(st.id).filter((w) => w.key !== word.key)
      );
    }
    setReviewWords((prev) => prev.filter((w) => w.key !== word.key));
    setSelectedReviewWordKeys((prev) => prev.filter((k) => k !== word.key));
  };

  const toggleGrammarExerciseItem = (id: string) => {
    setSelectedGrammarExerciseIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  // Review20 fix3 (broad P3-3): empty selection = empty everywhere.
  // `selected.length || wholeSet.length` made the display + the B4
  // zero-question guard pass while creation built a 0-item (vocab)
  // or all-exercises (grammar) homework.
  const effectiveVocabCount =
    contentSource === 'verb' || contentSource === 'grammar'
      ? 0
      : selectedItemIds.length + addedReviewItems.length;
  const effectiveVerbCount =
    contentSource === 'vocab' || contentSource === 'grammar' ? 0 : resolvedSelectedVerbs.length;
  const effectiveGrammarCount =
    contentSource === 'verb'
      ? 0
      : contentSource === 'grammar' || activeQuestionTypesForSource.includes('grammar_exercise')
      ? selectedGrammarExerciseIds.length
      : 0;
  const effectiveWordStageCount =
    contentSource === 'verb'
      ? effectiveVerbCount
      : contentSource === 'grammar'
      ? effectiveGrammarCount
      : effectiveVocabCount;
  const maxStageWords = Math.max(1, effectiveWordStageCount || 1);

  const getStageMaxCount = (type: HomeworkQuestionType): number => {
    if (type === 'verb_conjugation') return Math.max(1, effectiveVerbCount * 6);
    if (type === 'verb_sentence') return Math.max(1, effectiveVerbCount);
    if (type === 'grammar_exercise') return Math.max(1, effectiveGrammarCount);
    return maxStageWords;
  };

  const getStageQuestionCount = (type: HomeworkQuestionType): number =>
    resolveStageQuestionCount(
      type,
      effectiveVocabCount,
      questionTypeCounts,
      effectiveVerbCount,
      effectiveGrammarCount
    );

  const setSingleStageQuestionCount = (type: HomeworkQuestionType, nextCount: number) => {
    const stageMax = getStageMaxCount(type);
    const clamped = Math.min(stageMax, Math.max(1, Math.round(nextCount)));
    setQuestionTypeCounts((prev) => {
      const next = { ...prev };
      if (clamped >= stageMax) {
        delete next[type];
      } else {
        next[type] = clamped;
      }
      return next;
    });
  };

  const setAllStagesQuestionCount = (nextCount: number | 'all') => {
    if (nextCount === 'all') {
      setQuestionTypeCounts({});
      return;
    }
    const next: Partial<Record<HomeworkQuestionType, number>> = {};
    for (const meta of activeQuestionMetaList) {
      const stageMax = getStageMaxCount(meta.id);
      const clamped = Math.min(stageMax, Math.max(1, Math.round(nextCount)));
      if (clamped < stageMax) {
        next[meta.id] = clamped;
      }
    }
    setQuestionTypeCounts(next);
  };

  const totalConfiguredQuestions = useMemo(
    () =>
      calculateTotalHomeworkQuestions(
        effectiveVocabCount,
        activeQuestionTypesForSource,
        questionTypeCounts,
        effectiveVerbCount,
        effectiveGrammarCount
      ),
    [
      effectiveVocabCount,
      activeQuestionTypesForSource,
      questionTypeCounts,
      effectiveVerbCount,
      effectiveGrammarCount
    ]
  );

  const fullMaxQuestions = useMemo(
    () =>
      calculateTotalHomeworkQuestions(
        effectiveVocabCount,
        activeQuestionTypesForSource,
        {},
        effectiveVerbCount,
        effectiveGrammarCount
      ),
    [effectiveVocabCount, activeQuestionTypesForSource, effectiveVerbCount, effectiveGrammarCount]
  );
  const hasCustomStageCounts = totalConfiguredQuestions < fullMaxQuestions;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contentSource !== 'verb' && !currentSet) return;
    if (contentSource === 'grammar' && currentGrammarExercises.length === 0) {
      setCreateError('المجموعة المختارة لا تحتوي على تمارين قواعد صالحة.');
      return;
    }
    if ((contentSource === 'verb' || contentSource === 'mixed') && resolvedSelectedVerbs.length === 0) {
      setCreateError('يرجى اختيار فعل واحد أو مجموعة أفعال واحدة على الأقل من مكتبة الأفعال.');
      return;
    }
    // Review 12 #22: "has deadline" checked but the date left empty
    // silently created a homework with NO deadline, and a past date
    // created one already expired. Both block with an honest message
    // (today is allowed — the deadline day runs to local end-of-day).
    if (hasDeadline) {
      const now = new Date();
      const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (!deadlineDate) {
        setCreateError('فعّلتَ «له موعد تسليم» لكن لم تختر تاريخ التسليم — اختر التاريخ أو ألغِ تفعيل الموعد.');
        return;
      }
      if (deadlineDate < todayLocal) {
        setCreateError('تاريخ التسليم في الماضي — الواجب سيكون منتهياً من لحظة إنشائه. اختر تاريخاً من اليوم فصاعداً.');
        return;
      }
    }
    // Review20 fix3 (broad P3-3): a chosen stage that ends empty
    // blocks creation — vocab with no selected words (and no review
    // words), or a grammar stage with no selected exercises, must
    // never silently become an empty/all-content homework.
    if (
      contentSource === 'vocab' &&
      !(currentSet?.items || []).some((it) => selectedItemIds.includes(it.id)) &&
      addedReviewItems.length === 0
    ) {
      setCreateError('مفيش كلمات مختارة للواجب — اختر كلمة واحدة على الأقل من المجموعة.');
      return;
    }
    if (
      (contentSource === 'grammar' || activeQuestionTypesForSource.includes('grammar_exercise')) &&
      !currentGrammarExercises.some((ex) => selectedGrammarExerciseIds.includes(ex.id))
    ) {
      setCreateError('مفيش تمارين قواعد مختارة للواجب — اختر تمرين واحد على الأقل.');
      return;
    }
    // B4: a homework with 0 questions must never be created (it would
    // auto-complete at 0%). This also covers the missing vocab-empty guard:
    // an empty vocab set with no verbs/grammar selected configures 0.
    if (totalConfiguredQuestions === 0) {
      setCreateError('لا يمكن إنشاء واجب بدون أسئلة — اختر مجموعة تحتوي على كلمات أو أفعال أو تمارين قواعد، أو فعّل مرحلة واحدة على الأقل.');
      return;
    }
    setCreateError(null);
    setCreateWarning(null);

    const isGroupMode = audienceMode === 'group';
    const targetGroup = isGroupMode ? selectableGroups.find((g) => g.id === selectedGroupId) : undefined;

    if (isGroupMode) {
      if (!selectedGroupId || !targetGroup) {
        setCreateError('يرجى اختيار المجموعة المستهدفة أولاً قبل إنشاء الواجب.');
        return;
      }
      if (activeSelectedGroupStudents.length === 0) {
        setCreateError(`المجموعة المختارة (${targetGroup.name}) لا تحتوي على طلاب نشطين حالياً.`);
        return;
      }
    }

    // Review20 #8: if the set changed under the open modal (sync/edit)
    // and none of the selected ids exist any more, block instead of
    // silently falling back to the WHOLE set. Same for grammar exercises.
    if (
      contentSource !== 'verb' &&
      contentSource !== 'grammar' &&
      selectedItemIds.length > 0 &&
      (currentSet?.items || []).length > 0 &&
      !(currentSet?.items || []).some((it) => selectedItemIds.includes(it.id))
    ) {
      setCreateError('تغيّرت كلمات المجموعة أثناء فتح النافذة ولم تعد الاختيارات موجودة — أغلق النافذة وافتحها من جديد لاختيار الكلمات.');
      return;
    }
    if (
      (contentSource === 'grammar' || activeQuestionTypesForSource.includes('grammar_exercise')) &&
      selectedGrammarExerciseIds.length > 0 &&
      currentGrammarExercises.length > 0 &&
      !currentGrammarExercises.some((ex) => selectedGrammarExerciseIds.includes(ex.id))
    ) {
      setCreateError('تغيّرت تمارين القواعد أثناء فتح النافذة ولم تعد الاختيارات موجودة — أغلق النافذة وافتحها من جديد لاختيار التمارين.');
      return;
    }
    // Review20 pass2 #7: PARTIALLY stale selection (3 of 10 chosen ids
    // vanished in a sync while the modal was open) used to create a
    // 7-item homework silently. Confirm naming the missing counts.
    const missingItemCount =
      contentSource !== 'verb' && contentSource !== 'grammar'
        ? countMissingSelectedIds(selectedItemIds, (currentSet?.items || []).map((it) => it.id))
        : 0;
    const missingGrammarCount =
      contentSource === 'grammar' || activeQuestionTypesForSource.includes('grammar_exercise')
        ? countMissingSelectedIds(selectedGrammarExerciseIds, currentGrammarExercises.map((ex) => ex.id))
        : 0;
    const missingVerbCount =
      contentSource === 'verb' || contentSource === 'mixed'
        ? countMissingSelectedIds(selectedVerbIds, resolvedSelectedVerbs.map((v) => v.id))
        : 0;
    const missingParts = [
      ...(missingItemCount > 0 ? [`${missingItemCount} كلمة مختارة`] : []),
      ...(missingGrammarCount > 0 ? [`${missingGrammarCount} تمرين قواعد مختار`] : []),
      ...(missingVerbCount > 0 ? [`${missingVerbCount} فعل مختار`] : [])
    ];
    if (
      missingParts.length > 0 &&
      !(await inAppConfirm(
        `فيه ${missingParts.join(' و')} لم تعد موجودة في المجموعة (اتغيّرت أثناء فتح النافذة) والواجب هيتعمل من غيرها. تكمل إنشاء الواجب؟`
      ))
    ) {
      return;
    }

    setIsCreating(true);
    const resolvedOwnerUid = activeAuthUid || getCurrentHomeworkOwnerUid() || undefined;
    const resolvedOwnerEmail = firebaseUser?.email || getCurrentHomeworkOwnerEmail() || undefined;
    try {
      const chosenVocabItems =
        contentSource === 'verb' || contentSource === 'grammar'
          ? []
          : (currentSet?.items || []).filter((it) => selectedItemIds.includes(it.id));
      // Review20 #8: never resurrect the whole set when the selection
      // matches nothing — stale selections are blocked above, and an
      // empty selection means empty (plus any review words).
      const finalVocabItems =
        contentSource === 'verb' || contentSource === 'grammar'
          ? []
          : [...chosenVocabItems, ...addedReviewItems];

      const finalVerbs =
        contentSource === 'vocab' || contentSource === 'grammar' ? [] : resolvedSelectedVerbs;
      const useCompactVerbItems = finalVerbs.length > 180;
      const finalVerbItems = finalVerbs.map((v) =>
        verbEntryToLernstudioItem(v, { compact: useCompactVerbItems })
      );

      const finalItems =
        contentSource === 'verb'
          ? finalVerbItems
          : contentSource === 'grammar'
          ? []
          : contentSource === 'mixed'
          ? [...finalVocabItems, ...finalVerbItems]
          : finalVocabItems;

      const includesGrammarStage =
        contentSource === 'grammar' || activeQuestionTypesForSource.includes('grammar_exercise');
      const finalGrammarExercises =
        includesGrammarStage && currentGrammarExercises.length > 0
          ? (() => {
              const selSet = new Set(selectedGrammarExerciseIds);
              const filtered = currentGrammarExercises.filter((ex) => selSet.has(ex.id));
              // Review20 #8: no whole-set resurrection on stale/empty selection.
              return filtered;
            })()
          : [];
      const finalGrammarCount = includesGrammarStage ? finalGrammarExercises.length : 0;

      const sanitizedCounts: Partial<Record<HomeworkQuestionType, number>> = {};
      const wordStageCap = contentSource === 'verb' ? finalVerbs.length : finalVocabItems.length;
      for (const qt of activeQuestionTypesForSource) {
        const cap =
          qt === 'verb_conjugation'
            ? finalVerbs.length * 6
            : qt === 'verb_sentence'
            ? finalVerbs.length
            : qt === 'grammar_exercise'
            ? finalGrammarCount
            : wordStageCap;
        const c = resolveStageQuestionCount(
          qt,
          finalVocabItems.length,
          questionTypeCounts,
          finalVerbs.length,
          finalGrammarCount
        );
        if (c > 0 && c < cap) {
          sanitizedCounts[qt] = c;
        }
      }
      const totalQ = calculateTotalHomeworkQuestions(
        finalVocabItems.length,
        activeQuestionTypesForSource,
        sanitizedCounts,
        finalVerbs.length,
        finalGrammarCount
      );
      const retryKey = JSON.stringify({
        contentSource,
        setId: currentSet?.id || '',
        title: title.trim(),
        audienceMode,
        groupId: isGroupMode ? selectedGroupId : '',
        itemIds: finalItems.map((item) => item.id),
        reviewItemIds: addedReviewItems.map((it) => it.id),
        recordingId: selectedRecording?.id || '',
        verbIds: finalVerbs.map((v) => v.id),
        grammarIds: finalGrammarExercises.map((ex) => ex.id),
        // Review20 #7: every material setting + the actual content must
        // be in the retry identity — changing any of them after a lost
        // cloud response must mint a NEW assignment/link, never overwrite
        // the already-shared one.
        includeGrammarStudy,
        verbSubjectPoolMode,
        selectedVerbGroupIds: [...selectedVerbGroupIds].sort(),
        contentHash: (() => {
          const raw = JSON.stringify({
            items: finalItems,
            verbs: finalVerbs,
            grammar: finalGrammarExercises,
            grammarContent: currentSet?.grammarContent || null,
            setTitle: currentSet?.title || ''
          });
          let h1 = 5381;
          let h2 = 52711;
          for (let i = 0; i < raw.length; i++) {
            const c = raw.charCodeAt(i);
            h1 = ((h1 << 5) + h1 + c) >>> 0;
            h2 = ((h2 << 5) + h2) ^ c;
            h2 = h2 >>> 0;
          }
          return `${raw.length}:${h1.toString(36)}:${h2.toString(36)}`;
        })(),
        questionTypes: activeQuestionTypesForSource,
        questionCounts: sanitizedCounts,
        maxAttempts,
        flowMode,
        blooketMode,
        deadline: hasDeadline && deadlineDate ? deadlineDate : '',
        ...(timeLimitMinutes !== '' ? { timeLimitMinutes: Number(timeLimitMinutes) } : {}),
        ownerUid: resolvedOwnerUid || '',
        groupName: isGroupMode && targetGroup ? targetGroup.name : '',
        assignedStudents: isGroupMode
          ? activeSelectedGroupStudents
              .map((student) => ({
                id: student.id,
                name: student.name,
                code: (student as any).code || '',
                groupId: selectedGroupId
              }))
              .sort((a, b) => a.id.localeCompare(b.id))
          : []
      });
      const pendingIdentity =
        pendingHomeworkIdentityRef.current?.key === retryKey
          ? pendingHomeworkIdentityRef.current
          : {
              id: createHomeworkAssignmentId(),
              shortId: createHomeworkShortId(7),
              shareToken: createHomeworkShareToken(),
              key: retryKey
            };
      pendingHomeworkIdentityRef.current = pendingIdentity;
      const generatedId = pendingIdentity.id;

      const assignedStudentsList = isGroupMode
        ? activeSelectedGroupStudents.map((s) => ({
            id: s.id,
            name: s.name,
            ...((s as any).code ? { code: (s as any).code } : {}),
            groupId: selectedGroupId
          }))
        : undefined;

      const selectedGroupTitles = selectedVerbGroupIds
        .map((gid) => allVerbGroups.find((g) => g.id === gid)?.titleAr || '')
        .filter(Boolean)
        .slice(0, 2)
        .join(' + ');

      const defaultTitle =
        contentSource === 'verb'
          ? `واجب أفعال: ${selectedGroupTitles || `${finalVerbs.length} فعل`}`
          : contentSource === 'grammar'
          ? `واجب قواعد: ${currentSet?.title || ''}`
          : contentSource === 'mixed'
          ? `واجب مختلط: ${currentSet?.title || ''} + أفعال`
          : `واجب: ${currentSet?.title || ''}`;

      const immutableVerbSnapshot: VerbEntry[] | undefined =
        finalVerbs.length > 0 ? JSON.parse(JSON.stringify(finalVerbs)) : undefined;

      const strippedSet =
        contentSource !== 'verb' && currentSet
          ? stripHeavyGrammarMediaForSync(currentSet)
          : null;
      const resolvedGrammarSnapshot =
        strippedSet?.grammarContent && (includesGrammarStage || hasGrammarForSet)
          ? {
              ...strippedSet.grammarContent,
              // Review20 fix3 (broad P3-3): the snapshot carries ONLY
              // the selected exercises — keeping the set's full list
              // when none were selected made the player serve all.
              exercises: JSON.parse(JSON.stringify(finalGrammarExercises))
            }
          : strippedSet?.grammarContent;

      const payload: HomeworkAssignment = {
        id: generatedId,
        shortId: pendingIdentity.shortId,
        shareToken: pendingIdentity.shareToken,
        ...(resolvedOwnerUid ? { ownerUid: resolvedOwnerUid } : {}),
        ...(resolvedOwnerEmail ? { ownerEmail: resolvedOwnerEmail } : {}),
        title: title.trim() || defaultTitle,
        contentSource,
        ...(contentSource !== 'verb' && currentSet?.id ? { setId: currentSet.id } : {}),
        // B7 — optional past lesson recording (none by default).
        ...(selectedRecording ? { linkedRecording: toLinkedRecording(selectedRecording) } : {}),
        ...(selectedVerbGroupIds.length > 0 ? { selectedVerbGroupIds: [...selectedVerbGroupIds] } : {}),
        ...(finalVerbs.length > 0 ? { selectedVerbIds: finalVerbs.map((v) => v.id) } : {}),
        ...(immutableVerbSnapshot ? { verbSnapshot: immutableVerbSnapshot } : {}),
        ...(contentSource === 'verb' || contentSource === 'mixed' ? { verbSubjectPoolMode } : {}),
        ...(finalGrammarExercises.length > 0
          ? {
              selectedGrammarExerciseIds: finalGrammarExercises.map((ex) => ex.id),
              includeGrammarStudy
            }
          : {}),
        setSnapshot: {
          id:
            contentSource === 'verb'
              ? selectedVerbGroupIds[0] || 'verb_library_custom'
              : currentSet?.id || 'vocab_set',
          title:
            contentSource === 'verb'
              ? selectedGroupTitles || `أفعال (${finalVerbs.length})`
              : currentSet?.title || 'تدريب',
          category: contentSource === 'verb' ? 'Verben' : (currentSet as any)?.category || currentSet?.topic || '',
          ...(contentSource === 'verb'
            ? { setKind: 'verb_group', verbIds: finalVerbs.map((v) => v.id) }
            : contentSource === 'grammar'
            ? { setKind: 'grammar', ...(strippedSet?.level ? { level: strippedSet.level } : {}) }
            : contentSource === 'mixed'
            ? { setKind: 'mixed', verbIds: finalVerbs.map((v) => v.id) }
            : {}),
          ...(resolvedGrammarSnapshot ? { grammarContent: resolvedGrammarSnapshot } : {}),
          items: finalItems
        },
        selectedItemIds: finalItems.map((it) => it.id),
        flowMode,
        questionTypes: activeQuestionTypesForSource,
        ...(Object.keys(sanitizedCounts).length > 0 ? { questionTypeCounts: sanitizedCounts } : {}),
        blooketMode,
        allowedGameModes: [blooketMode],
        questionCount: totalQ,
        targetQuestionCount: totalQ,
        audienceMode,
        groupId: isGroupMode ? selectedGroupId : undefined,
        groupName: isGroupMode && targetGroup ? targetGroup.name : undefined,
        assignedStudents: isGroupMode ? assignedStudentsList : undefined,
        // G3 (sixth-pass 2026-12-07): store the date-only string as-is.
        // `new Date('YYYY-MM-DD').toISOString()` is UTC midnight = 02:00
        // Cairo, so a homework "due Dec 10" used to close at 02:00 on Dec
        // 10 and lose its whole deadline day. The server treats a
        // `YYYY-MM-DD` deadline as local end-of-day (23:59:59.999) — the
        // same convention as the dueDate branch.
        deadline: hasDeadline && deadlineDate ? deadlineDate : undefined,
        ...(timeLimitMinutes !== '' ? { timeLimitMinutes: Number(timeLimitMinutes) } : {}),
        maxAttempts,
        allowReplay: maxAttempts !== 1,
        isActive: true,
        status: 'active',
        createdAt: new Date().toISOString(),
        createdBy: 'Teacher'
      };

      // Persist assignment directly to Firestore (with Vercel API fallback)
      const confirmRes = await saveAssignmentWithConfirmation(payload);
      // Only fall back to HTTP server endpoint if direct Firestore confirmation did not complete
      const serverAssignment = confirmRes.cloudSynced
        ? null
        : await persistHomeworkAssignmentToServer(confirmRes.assignment).catch(() => null);
      const isCloudSynced = Boolean(confirmRes.cloudSynced || serverAssignment?.id);

      const finalAssignment: HomeworkAssignment = {
        ...confirmRes.assignment,
        ...(serverAssignment || {}),
        id: payload.id,
        shortId: confirmRes.assignment.shortId || serverAssignment?.shortId || payload.shortId,
        ...(serverAssignment?.ownerUid || resolvedOwnerUid
          ? { ownerUid: serverAssignment?.ownerUid || resolvedOwnerUid }
          : {}),
        audienceMode,
        cloudSynced: isCloudSynced,
        cloudCreatePending: !isCloudSynced
      };

      try {
        saveLocalAssignment(finalAssignment, false, { throwOnError: true });
      } catch (localErr: any) {
        if (isCloudSynced) {
          // The homework exists in the cloud and the share link works —
          // only the on-device cache missed. Warn, don't lose the
          // creation: the record reloads from the cloud on next open.
          setCreateWarning(
            `تم إنشاء الواجب وحفظه في السحابة، لكن لم يُحفظ محلياً على الجهاز: ${String(localErr?.message || 'سبب غير معروف')} الرابط يعمل، وسيظهر الواجب بعد إعادة التحميل من السحابة.`
          );
        } else {
          throw localErr;
        }
      }
      window.dispatchEvent(new CustomEvent('glueck-homework-sync-updated'));
      setAssignmentsList((prev) => [
        {
          ...finalAssignment,
          status: 'active',
          submissionCount: 0,
          completedStudentsCount: 0,
          inProgressStudentsCount: 0,
          assignedStudentsCount: isGroupMode ? (assignedStudentsList?.length || 0) : 0,
          avgAccuracy: 0,
          avgScore: 0,
          recentSubmissions: []
        },
        ...prev.filter((a) => a.id !== finalAssignment.id)
      ]);
      if (isCloudSynced) {
        pendingHomeworkIdentityRef.current = null;
      }
      setCreatedCloudSynced(isCloudSynced);
      setCreatedAssignment(finalAssignment);
      setCreatedShareLink(buildHomeworkShareUrl(finalAssignment, vercelDomain));
      setPendingSyncCount(getPendingHomeworkSyncCount());

      if (onAssignmentConfirmed) {
        onAssignmentConfirmed(finalAssignment);
      }

      if (autoCloseOnCreate && isCloudSynced) {
        loadAllAssignments(false).catch(() => {});
        onClose();
        return;
      }
      if (!isCloudSynced) {
        setCreateError(
          'تم الحفظ محلياً (بانتظار المزامنة السحابية) — لم يتم تأكيد الرفع إلى السحابة بسبب عدم الاتصال أو خطأ بالشبكة.'
        );
      }

      await loadAllAssignments(false).catch(() => {});
      const refreshedLocal = getLocalAssignments().find((a) => a.id === finalAssignment.id);
      if (refreshedLocal?.cloudSynced) {
        pendingHomeworkIdentityRef.current = null;
        setCreatedCloudSynced(true);
      }
    } catch (err: any) {
      const rawMessage = String(err?.message || '').trim();
      const friendlyMessage = /failed to fetch|networkerror|load failed/i.test(rawMessage)
        ? 'تعذر الاتصال بخادم الواجبات. تأكد من اتصال الإنترنت ثم حاول مرة أخرى.'
        : rawMessage;
      setCreateError(friendlyMessage || 'حدث خطأ غير متوقع أثناء إنشاء الواجب.');
    } finally {
      setIsCreating(false);
    }
  };

  // Review 17 #46: announce success only after the clipboard write
  // actually resolves — a denied permission used to show "copied" while
  // the clipboard still held the old content.
  const handleCopy = async (linkText: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(linkText);
      setCopiedId(idKey);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      inAppToast('تعذر النسخ — انسخ الرابط يدويًا');
    }
  };

  const handleOpenDetails = async (
    hwId: string,
    fallbackHw?: HomeworkAssignment | null,
    options?: { forceCloud?: boolean }
  ) => {
    setActiveTab('results');
    setInspectingSubmission(null);
    setInspectingStudentAttempts([]);
    setStudentStatusFilter('all');

    const matchedHw =
      fallbackHw ||
      assignmentsList.find((a) => a.id === hwId) ||
      (selectedDetails?.assignment?.id === hwId ? selectedDetails.assignment : null);

    // 1. Open report immediately from local cache ONLY (0 cloud reads unless teacher explicitly clicks Refresh Report)
    const instantDetails = getLocalAssignmentDetails(hwId, studentsRef.current, matchedHw);
    if (instantDetails) {
      setSelectedDetails(instantDetails);
    }
    if (!options?.forceCloud) {
      setDetailsNextCursor(null);
      setDetailsHasMore(false);
    }
    if (modalBodyRef.current) {
      modalBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }

    if (!options?.forceCloud) {
      return;
    }

    // 2. Explicit manual report refresh (reads ONLY this assignment + paginated submissions)
    setLoadingDetails(true);
    setDetailsSyncError(null);
    try {
      const details = await fetchAssignmentDetailsWithSync(hwId, studentsRef.current, matchedHw, {
        limit: 100
      });
      if (details) {
        setSelectedDetails(details);
        setDetailsNextCursor(details.nextCursor || null);
        setDetailsHasMore(Boolean(details.hasMore));
        // cloudSyncOk === false means the cloud did not answer (timeout /
        // offline): the numbers on screen are still the stale local ones.
        setDetailsSyncError(
          details.cloudSyncOk === false ? 'تعذر جلب أحدث التسليمات — تحقق من الإنترنت ثم أعد المحاولة' : null
        );
      }
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleLoadMoreDetails = async () => {
    if (!selectedDetails?.assignment?.id || !detailsNextCursor || loadingMoreDetails) return;
    setLoadingMoreDetails(true);
    setDetailsSyncError(null);
    try {
      const details = await fetchAssignmentDetailsWithSync(
        selectedDetails.assignment.id,
        studentsRef.current,
        selectedDetails.assignment,
        { limit: 100, cursor: detailsNextCursor }
      );
      if (details) {
        setSelectedDetails(details);
        setDetailsNextCursor(details.nextCursor || null);
        setDetailsHasMore(Boolean(details.hasMore));
        setDetailsSyncError(
          details.cloudSyncOk === false ? 'تعذر جلب باقي التسليمات — تحقق من الإنترنت ثم أعد المحاولة' : null
        );
      }
    } finally {
      setLoadingMoreDetails(false);
    }
  };

  const handleInspectStudent = (studentRow: any) => {
    const attempts: HomeworkSubmission[] = Array.isArray(studentRow.attempts) ? studentRow.attempts : [];
    if (attempts.length === 0) return;
    setInspectingStudentAttempts(attempts);
    setInspectingSubmission(attempts[0]);
  };

  const handleInspectSingleSubmission = (sub: HomeworkSubmission) => {
    if (selectedDetails?.studentStatusSummary) {
      const matchedStudent = selectedDetails.studentStatusSummary.find((st: any) => {
        if (sub.studentId && st.studentId === sub.studentId) return true;
        if (sub.participantId && st.participantId === sub.participantId) return true;
        if (!sub.studentId && !sub.participantId) {
          return (st.studentName || '').trim().toLowerCase() === (sub.studentName || '').trim().toLowerCase();
        }
        return false;
      });
      if (matchedStudent && Array.isArray(matchedStudent.attempts) && matchedStudent.attempts.length > 0) {
        setInspectingStudentAttempts(matchedStudent.attempts);
      } else {
        setInspectingStudentAttempts([sub]);
      }
    } else {
      setInspectingStudentAttempts([sub]);
    }
    setInspectingSubmission(sub);
  };

  // S7-36: teacher-requested erasure of one student's data for this
  // assignment (server tombstone prevents resurrection from other devices).
  const handleDeleteStudentData = async (sub: HomeworkSubmission) => {
    if (!sub.studentId && !sub.participantId) return;
    if (!(await inAppConfirm(`حذف بيانات ${sub.studentName} في هذا الواجب نهائياً من السيرفر وهذا الجهاز؟`))) return;
    const res = await deleteStudentHomeworkData({
      assignmentId: sub.assignmentId,
      studentId: sub.studentId,
      participantId: sub.participantId
    });
    if (!res.success) {
      inAppToast(res.error || 'تعذر حذف بيانات الطالب');
      return;
    }
    await loadAllAssignments(true, { silent: true });
    if (selectedDetails?.assignment?.id) {
      const d = await fetchAssignmentDetailsWithSync(
        selectedDetails.assignment.id, studentsRef.current, selectedDetails.assignment, { limit: 100 }
      );
      if (d) setSelectedDetails(d);
    }
  };

  const handleDeleteAssignment = async () => {
    if (!deleteConfirmHw) return;
    setIsDeleting(true);
    try {
      const targetId = deleteConfirmHw.id;
      const targetShortId = deleteConfirmHw.shortId;
      const res = await deleteHomeworkAssignmentWithConfirmation(targetId, {
        shortIdHint: targetShortId,
        ownerUidHint: deleteConfirmHw.ownerUid
      });
      // Review20 fix3 (army19 #5): a failed delete must not look
      // exactly like a successful one — toast and keep the confirm.
      if (!res.deletedLocally) {
        inAppToast('تعذر حذف الواجب — لم يُحذف. حاول مرة أخرى.');
        return;
      }
      setAssignmentsList((prev) => prev.filter((a) => a.id !== targetId));
      setPreservedDeletedGroups(getPreservedSubmissionsForDeletedAssignments());
      if (selectedDetails?.assignment?.id === targetId) {
        setSelectedDetails(null);
      }
      setPendingSyncCount(getPendingHomeworkSyncCount());
      setDeleteConfirmHw(null);
    } catch (error: any) {
      console.error('Failed to delete assignment:', error);
      inAppToast('تعذر حذف الواجب — لم يُحذف. حاول مرة أخرى.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleAssignmentActive = async (hw: HomeworkAssignment) => {
    if (!hw?.id || togglingActiveId) return;
    const isCurrentlyClosed =
      hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw);
    const nextActive = isCurrentlyClosed;
    setTogglingActiveId(hw.id);
    try {
      const res = await setHomeworkAssignmentActiveStatus(hw.id, nextActive);
      if (!res.assignment) {
        // Review20 fix3 (army19 #5): silent no-op looked like success.
        inAppToast(nextActive ? 'تعذر إعادة فتح الواجب — حاول مرة أخرى.' : 'تعذر إغلاق الواجب — حاول مرة أخرى.');
        return;
      }
      if (res.assignment) {
        setAssignmentsList((prev) =>
          prev.map((item) =>
            item.id === hw.id
              ? {
                  ...item,
                  ...res.assignment,
                  isActive: nextActive,
                  status: nextActive ? 'active' : 'closed',
                  cloudSynced: res.cloudSynced
                }
              : item
          )
        );
        if (selectedDetails?.assignment?.id === hw.id) {
          setSelectedDetails((prev: any) =>
            prev
              ? {
                  ...prev,
                  assignment: {
                    ...prev.assignment,
                    ...res.assignment,
                    isActive: nextActive,
                    status: nextActive ? 'active' : 'closed',
                    cloudSynced: res.cloudSynced
                  }
                }
              : prev
          );
        }
      }
      setPendingSyncCount(getPendingHomeworkSyncCount());
    } catch (error: any) {
      console.error('Failed to toggle assignment:', error);
      inAppToast(nextActive ? 'تعذر إعادة فتح الواجب — حاول مرة أخرى.' : 'تعذر إغلاق الواجب — حاول مرة أخرى.');
    } finally {
      setTogglingActiveId(null);
    }
  };

  const handleOpenEditAssignment = (hw: HomeworkAssignment) => {
    if (!hw) return;
    setEditingHw(hw);
    setEditHwTitle(hw.title || '');
    setEditHwMaxAttempts(typeof hw.maxAttempts === 'number' ? hw.maxAttempts : 0);
    // Review20 fix3 (army19 #5): legacy ISO instants convert via
    // Cairo date parts — slicing the UTC date shifted the day.
    setEditHwDeadline(homeworkDeadlineToCairoDateInput(hw.deadline));
  };

  const handleSaveEditAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHw) return;
    // Review20 fix3 (army19 #5): same past-deadline rule as create —
    // moving the deadline into the past silently auto-closed the
    // assignment on save. An UNCHANGED already-past deadline stays
    // editable (title/attempts fix on an expired homework).
    const nextDeadline = editHwDeadline.trim();
    const originalDeadline = homeworkDeadlineToCairoDateInput(editingHw.deadline);
    const todayCairo = homeworkDeadlineToCairoDateInput(new Date().toISOString());
    if (nextDeadline && nextDeadline !== originalDeadline && todayCairo && nextDeadline < todayCairo) {
      inAppToast('تاريخ التسليم في الماضي — الواجب هيتقفل فوراً. اختر تاريخاً من اليوم فصاعداً أو امسح الموعد.');
      return;
    }
    setIsSavingHwEdit(true);
    try {
      const res = await updateHomeworkAssignmentMetadata(editingHw.id, {
        title: editHwTitle.trim() || editingHw.title,
        maxAttempts: editHwMaxAttempts,
        allowReplay: editHwMaxAttempts !== 1,
        // '' clears the deadline (every reader treats '' as "no deadline").
        deadline: editHwDeadline.trim()
      });
      if (!res.assignment) {
        // Review20 fix3 (army19 #5): keep the form open, say it failed.
        inAppToast('تعذر حفظ تعديلات الواجب — لم تُحفظ. حاول مرة أخرى.');
        return;
      }
      if (res.assignment) {
        setAssignmentsList((prev) =>
          prev.map((item) =>
            item.id === editingHw.id
              ? {
                  ...item,
                  ...res.assignment,
                  cloudSynced: res.cloudSynced
                }
              : item
          )
        );
        if (selectedDetails?.assignment?.id === editingHw.id) {
          setSelectedDetails((prev: any) =>
            prev
              ? {
                  ...prev,
                  assignment: {
                    ...prev.assignment,
                    ...res.assignment,
                    cloudSynced: res.cloudSynced
                  }
                }
              : prev
          );
        }
      }
      setPendingSyncCount(getPendingHomeworkSyncCount());
      setEditingHw(null);
    } catch (error: any) {
      console.error('Failed to edit assignment:', error);
      inAppToast('تعذر حفظ تعديلات الواجب — لم تُحفظ. حاول مرة أخرى.');
    } finally {
      setIsSavingHwEdit(false);
    }
  };

  // Follow-up list hides assignments older than 8 days (Abdo
  // 2026-12-10; display only, data untouched). Tab count uses the
  // same visible set so counts stay consistent.
  const followUpAssignments = useMemo(
    () =>
      assignmentsList.filter(
        (a) =>
          a?.deleted !== true &&
          a?.status !== 'deleted' &&
          isHomeworkAssignmentWithinFollowUpWindow(a)
      ),
    [assignmentsList]
  );

  const filteredAssignments = useMemo(() => {
    const visibleAssignments = followUpAssignments;
    if (filterGroup === 'all') return visibleAssignments;
    if (filterGroup === 'open_only') {
      return visibleAssignments.filter((a) => resolveAssignmentAudienceMode(a) === 'open');
    }
    return visibleAssignments.filter(
      (a) => resolveAssignmentAudienceMode(a) === 'group' && a.groupId === filterGroup
    );
  }, [followUpAssignments, filterGroup]);

  const filteredStudentRows = useMemo(() => {
    const rows: any[] = selectedDetails?.studentStatusSummary || [];
    if (studentStatusFilter === 'all') return rows;
    return rows.filter((r) => r.status === studentStatusFilter);
  }, [selectedDetails?.studentStatusSummary, studentStatusFilter]);

  if (!isOpen) return null;

  return (
    <DrillInPageShell
      pageId="lernstudio-homework"
      title="واجبات وتدريبات الطلاب التفاعلية"
      onBack={onClose}
      backLabel="رجوع"
      width="wide"
      dir="rtl"
    >
      <div className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col text-text-main">
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{verbGroupSaveSuccess ?? ''}</div>

        {/* Header (Glück Standard - Mobile Responsive) */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-surface-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface">
          <div className="flex items-center justify-between gap-2.5 w-full sm:w-auto">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                <Send className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs sm:text-base font-bold text-text-main truncate">
                  واجبات وتدريبات الطلاب التفاعلية
                </h2>
                <p className="text-[10px] sm:text-[11px] text-text-muted hidden sm:block">
                  إنشاء روابط التدريب، ومتابعة إجابات ومحاولات الطلاب لحظياً عبر السحابة
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <div className="grid grid-cols-2 gap-1 bg-surface-hover p-1 rounded-lg border border-surface-border w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('create');
                  setSelectedDetails(null);
                  setCreatedShareLink(null);
                }}
                className={`min-h-[44px] px-3 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'create'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إنشاء واجب</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('results');
                  loadAllAssignments();
                }}
                className={`min-h-[44px] px-3 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'results'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span className="truncate">متابعة الواجبات ({followUpAssignments.length})</span>
              </button>
            </div>

          </div>
        </div>

        {/* Unauthenticated Cloud Sync Warning Banner */}
        {!activeAuthUid && (
          <div className="px-4 py-2.5 bg-rose-500/10 border-b border-rose-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-bold">
              <CloudOff className="w-4 h-4 shrink-0" />
              <span>أنت غير مسجل الدخول حالياً بحساب Google؛ لن يتم رفع الواجبات للسحابة أو استقبال حلول الطلاب حتى تسجل الدخول.</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await signInTeacherWithGoogle();
                  await handleFlushPendingSync();
                } catch {
                  // Ignore sign-in popup cancellation
                }
              }}
              className="min-h-[44px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>تسجيل الدخول بحساب Google وتفعيل المزامنة</span>
            </button>
          </div>
        )}

        {/* Pending Cloud Sync Banner (distinguishes local-only data from confirmed cloud data) */}
        {activeAuthUid && pendingSyncCount > 0 && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-bold">
              <CloudOff className="w-3.5 h-3.5 shrink-0" />
              <span>يوجد {pendingSyncCount} عنصر محفوظ محلياً بانتظار المزامنة السحابية مع Firestore</span>
            </div>
            <button
              type="button"
              disabled={flushingPending}
              onClick={handleFlushPendingSync}
              className="min-h-[44px] px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3 h-3 ${flushingPending ? 'animate-spin' : ''}`} />
              <span>{flushingPending ? 'جاري المزامنة...' : 'إعادة محاولة المزامنة'}</span>
            </button>
          </div>
        )}

        {getHomeworkLocalTruncationWarning() && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-xs font-bold text-amber-700 dark:text-amber-300">
            ⚠ {getHomeworkLocalTruncationWarning()}
          </div>
        )}

        {/* Modal Body */}
        <div ref={modalBodyRef} className="p-4 pb-6 sm:p-6 overflow-y-auto flex-1 min-h-0 space-y-4">
          
          {activeTab === 'create' ? (
            !createdShareLink ? (
              /* ================= CREATE HOMEWORK FORM ================= */
              <form onSubmit={handleCreate} className="space-y-4">
                
                {createError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-between gap-2">
                    <span>⚠️ {createError}</span>
                    <button
                      type="button"
                      onClick={() => setCreateError(null)}
                      className="text-rose-500 hover:underline text-[11px] cursor-pointer shrink-0 min-h-[44px]"
                    >
                      إغلاق
                    </button>
                  </div>
                )}
                {createWarning && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-bold flex items-center justify-between gap-2">
                    <span>⚠️ {createWarning}</span>
                    <button
                      type="button"
                      onClick={() => setCreateWarning(null)}
                      className="text-amber-600 hover:underline text-[11px] cursor-pointer shrink-0 min-h-[44px]"
                    >
                      إغلاق
                    </button>
                  </div>
                )}

                {/* 0. Unified Content Source Switcher (Vocab | Grammar | Verbs A1–A2 | Mixed) */}
                <div className="p-2.5 rounded-xl bg-surface-hover/70 border border-surface-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-primary" />
                      <span>مصدر محتوى الواجب:</span>
                    </label>
                    <span className="text-[10px] font-bold text-text-muted">
                      مكتبة الأفعال: {ALL_VERBS.filter((v) => v.level === 'A1' || v.level === 'A2').length} فعل · دروس القواعد: {grammarSets.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-surface p-1 rounded-xl border border-surface-border">
                    {[
                      { id: 'vocab' as HomeworkContentSource, label: '📚 مجموعات الكلمات' },
                      { id: 'grammar' as HomeworkContentSource, label: '📘 دروس القواعد' },
                      { id: 'verb' as HomeworkContentSource, label: '🔤 مكتبة الأفعال A1–A2' },
                      { id: 'mixed' as HomeworkContentSource, label: '🔀 مختلط (كلمات + أفعال)' }
                    ].map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => switchContentSource(src.id)}
                        className={`py-2 px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                          contentSource === src.id
                            ? 'bg-primary text-white shadow-xs'
                            : 'text-text-muted hover:text-text-main hover:bg-surface-hover'
                        } min-h-[44px]`}
                      >
                        {src.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 1. Vocabulary / Grammar Set & Audience Mode Selection Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {contentSource !== 'verb' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                          <span>{contentSource === 'grammar' ? '📘' : '📚'}</span>
                          <span>
                            {contentSource === 'grammar'
                              ? 'درس القواعد المستهدف:'
                              : 'مجموعة الكلمات المفتاحية:'}
                          </span>
                        </label>
                        {vocabSetSearchQuery.trim() && (
                          <span className="text-[10.5px] font-bold text-primary tabular-nums">
                            {filteredVocabSets.length > 0
                              ? `${filteredVocabSets.length} نتيجة من ${selectableSetsForSource.length}`
                              : 'لا توجد نتائج مطابقة'}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={vocabSetSearchQuery}
                          onChange={(e) => {
                            const nextQuery = e.target.value;
                            setVocabSetSearchQuery(nextQuery);
                            const nextFiltered = filterAndSortHomeworkSets(
                              selectableSetsForSource,
                              nextQuery,
                              setKindFilter
                            );
                            if (
                              nextFiltered.length > 0 &&
                              !nextFiltered.some((s) => s.id === selectedSetId)
                            ) {
                              setSelectedSetId(nextFiltered[0].id);
                            }
                          }}
                          placeholder={
                            contentSource === 'grammar'
                              ? 'ابحث عن درس قواعد (بالاسم، المستوى، أو الموضوع)...'
                              : 'ابحث عن مجموعة كلمات (بالاسم، الصف، المعلم، أو كلمة)...'
                          }
                          className="w-full pr-8 pl-12 py-1.5 bg-surface border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                        />
                        {vocabSetSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setVocabSetSearchQuery('')}
                            className="absolute left-0 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-main p-0.5 cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                            title="مسح البحث" aria-label="مسح البحث"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {/* Set-type filter + newest-first ordering for the single set list */}
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { id: 'all', label: 'الكل' },
                            { id: 'vocab', label: 'مفردات' },
                            { id: 'verb_group', label: 'أفعال' },
                            { id: 'grammar', label: 'قواعد' },
                            { id: 'mixed', label: 'مختلط' },
                          ] as { id: HomeworkSetKindFilter; label: string }[]
                        ).map((kind) => (
                          <button
                            key={kind.id}
                            type="button"
                            onClick={() => {
                              setSetKindFilter(kind.id);
                              const nextFiltered = filterAndSortHomeworkSets(
                                selectableSetsForSource,
                                vocabSetSearchQuery,
                                kind.id
                              );
                              if (
                                nextFiltered.length > 0 &&
                                !nextFiltered.some((s) => s.id === selectedSetId)
                              ) {
                                setSelectedSetId(nextFiltered[0].id);
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer border ${
                              setKindFilter === kind.id
                                ? 'bg-primary text-white border-primary shadow-2xs'
                                : 'bg-surface text-text-muted border-surface-border hover:text-text-main hover:bg-surface-hover'
                            } min-h-[44px]`}
                          >
                            {kind.label}
                          </button>
                        ))}
                        <span className="ml-auto self-center text-[10px] font-bold text-text-muted">
                          الأحدث أولاً
                        </span>
                      </div>
                      <select
                        value={selectedSetId}
                        aria-label="المجموعة المستهدفة"
                        onChange={(e) => setSelectedSetId(e.target.value)}
                        className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                      >
                        {filteredVocabSets.length === 0 ? (
                          <option value="" disabled>
                            -- لا توجد مجموعات تطابق البحث --
                          </option>
                        ) : (
                          filteredVocabSets.map((s) => {
                            const exCount = getGrammarLessonExercises(s).length;
                            const countText =
                              contentSource === 'grammar' || isPureGrammarSet(s)
                                ? `${exCount} تمرين قواعد`
                                : `${s.items?.length || 0} كلمة${exCount > 0 ? ` + ${exCount} قواعد` : ''}`;
                            // Idea 9 — mark sets already sent as homework so the
                            // teacher doesn't send the same set twice by mistake.
                            const alreadySentAsHomework = assignedSetIds.has(s.id);
                            return (
                              <option key={s.id} value={s.id}>
                                {alreadySentAsHomework ? '✓ مُرسَل كواجب · ' : ''}
                                {s.title} ({countText})
                                {s.createdByTeacherName ? ` — أ. ${s.createdByTeacherName}` : ''}
                              </option>
                            );
                          })
                        )}
                      </select>
                      {selectedSetId && assignedSetIds.has(selectedSetId) && (
                        <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          ✓ هذا السيت مُرسَل كواجب من قبل — تأكد قبل إعادة إرساله
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-text-main flex items-center gap-1.5" htmlFor="ls-hw-1">
                        <BookOpen className="w-3.5 h-3.5 text-primary" />
                        <span>ضمائر وأسماء التصريف:</span>
                      </label>
                      <select id="ls-hw-1"
                        value={verbSubjectPoolMode}
                        onChange={(e) => setVerbSubjectPoolMode(e.target.value as any)}
                        className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                      >
                        <option value="pronouns_and_names">الضمائر بتوضيح عربي + أسماء ومركّبات (Ahmed / Mona / Ahmed und ich)</option>
                        <option value="pronouns_only">الضمائر الشخصية فقط بتوضيح عربي (ich / du / er / sie / Sie...)</option>
                      </select>
                    </div>
                  )}

                  {/* Select Homework Audience Mode */}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      <span>من يمكنه فتح وحل الواجب؟</span>
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-surface-hover rounded-xl border border-surface-border">
                      <button
                        type="button"
                        onClick={() => {
                          setAudienceMode('open');
                          setCreateError(null);
                        }}
                        className={`min-h-[44px] px-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          audienceMode === 'open'
                            ? 'bg-surface text-primary shadow-xs'
                            : 'text-text-muted hover:text-text-main'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span>مفتوح لأي اسم</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAudienceMode('group');
                          setCreateError(null);
                          if (!selectedGroupId && selectableGroups.length > 0) {
                            setSelectedGroupId(selectableGroups[0].id);
                          }
                        }}
                        className={`min-h-[44px] px-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          audienceMode === 'group'
                            ? 'bg-surface text-primary shadow-xs'
                            : 'text-text-muted hover:text-text-main'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>جروب معين</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Subject pool selector for Mixed mode too */}
                {contentSource === 'mixed' && (
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5" htmlFor="ls-hw-2">
                      <BookOpen className="w-3.5 h-3.5 text-primary" />
                      <span>ضمائر وأسماء أسئلة تصريف الأفعال:</span>
                    </label>
                    <select id="ls-hw-2"
                      value={verbSubjectPoolMode}
                      onChange={(e) => setVerbSubjectPoolMode(e.target.value as any)}
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                    >
                      <option value="pronouns_and_names">الضمائر بتوضيح عربي + أسماء ومركّبات (Ahmed / Mona / Ahmed und ich)</option>
                      <option value="pronouns_only">الضمائر الشخصية فقط بتوضيح عربي (ich / du / er / sie / Sie...)</option>
                    </select>
                  </div>
                )}

                {/* Unified Verb Library Group & Verb Picker (shown for 'verb' & 'mixed') */}
                {(contentSource === 'verb' || contentSource === 'mixed') && (
                  <div className="p-3 rounded-xl bg-surface-hover/70 border border-surface-border space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <BookOpen className="w-4 h-4 text-primary" />
                        <span className="text-xs font-black text-text-main">
                          مجموعات الأفعال واختيار الأفعال ({resolvedSelectedVerbs.length} فعل محدد)
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {[
                          { id: 'cefr' as const, label: 'المستويات (3)' },
                          { id: 'grammar' as const, label: 'القواعد (6)' },
                          { id: 'topic' as const, label: 'الموضوعات (14)' },
                          { id: 'custom' as const, label: `مخصصة (${customVerbGroups.length})` },
                          { id: 'all' as const, label: 'الكل' }
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setVerbGroupCategoryFilter(tab.id)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              verbGroupCategoryFilter === tab.id
                                ? 'bg-primary text-white'
                                : 'bg-surface border border-surface-border text-text-muted hover:text-text-main'
                            } min-h-[44px]`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Built-in & Custom Verb Group Chips */}
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto overscroll-contain p-2 bg-surface rounded-xl border border-surface-border">
                      {allVerbGroups
                        .filter((g) => verbGroupCategoryFilter === 'all' || g.category === verbGroupCategoryFilter)
                        .map((g) => {
                          const isSelected = selectedVerbGroupIds.includes(g.id);
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => toggleVerbGroupSelection(g)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                                isSelected
                                  ? 'bg-primary text-white border-primary shadow-2xs'
                                  : 'bg-surface-hover text-text-main border-surface-border hover:border-primary/40'
                              } min-h-[44px]`}
                            >
                              <span>{g.titleDe}</span>
                              <span className="text-[10px] opacity-80">({g.verbIds.length})</span>
                              {g.createdByTeacherName && (
                                <span className={`text-[9px] px-1.5 py-0.5 rounded ${isSelected ? 'bg-white/20' : 'bg-primary/10 text-primary'}`}>
                                  أ. {g.createdByTeacherName}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      {verbGroupCategoryFilter === 'custom' && customVerbGroups.length === 0 && (
                        <span className="text-[11px] text-text-muted p-1">
                          لا توجد مجموعات مخصصة بعد — اختر مجموعة أو أفعالاً أدناه واحفظها كمجموعة مشتركة للمعلمين.
                        </span>
                      )}
                    </div>

                    {/* Search & Quick Selection Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="w-3.5 h-3.5 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={verbSearchQuery}
                          onChange={(e) => setVerbSearchQuery(e.target.value)}
                          placeholder="ابحث عن فعل بالألماني أو العربي (مثال: aufstehen، يعمل، mit)..."
                          className="w-full pr-8 pl-3 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        {(['all', 'A1', 'A2'] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setVerbLevelFilter(lvl)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                              verbLevelFilter === lvl
                                ? 'bg-primary text-white border-primary'
                                : 'bg-surface border-surface-border text-text-muted'
                            } min-h-[44px]`}
                          >
                            {lvl === 'all' ? 'كل المستويات' : lvl}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedVerbIds(filteredBrowseVerbs.slice(0, 20).map((v) => v.id))}
                          className="px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[10px] font-bold cursor-pointer min-h-[44px]"
                        >
                          أول 20 فعل
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedVerbIds(filteredBrowseVerbs.slice(0, 10).map((v) => v.id))}
                          className="px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[10px] font-bold cursor-pointer min-h-[44px]"
                        >
                          أول 10
                        </button>
                        {resolvedSelectedVerbs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedVerbGroupIds([]);
                              setSelectedVerbIds([]);
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-500/10 text-rose-600 text-[10px] font-bold cursor-pointer min-h-[44px]"
                          >
                            مسح ({resolvedSelectedVerbs.length})
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Verb Selection Pills (capped display 80 for fast UI) */}
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto overscroll-contain p-2 bg-surface rounded-xl border border-surface-border">
                      {filteredBrowseVerbs.slice(0, 80).map((v) => {
                        const isChecked = resolvedSelectedVerbs.some((sv) => sv.id === v.id);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => toggleSingleVerbId(v.id)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                              isChecked
                                ? 'bg-primary text-white'
                                : 'bg-surface-hover text-text-main border border-surface-border hover:border-primary/40'
                            } min-h-[44px]`}
                          >
                            <span dir="ltr">{v.infinitive}</span>
                            <span className="text-[10px] opacity-80">({v.arabic})</span>
                            <span className="text-[9px] opacity-70">{v.level}</span>
                          </button>
                        );
                      })}
                      {filteredBrowseVerbs.length > 80 && (
                        <span className="text-[10px] text-text-muted self-center px-2">
                          +{filteredBrowseVerbs.length - 80} فعل آخر (استخدم البحث أو الفلتر)
                        </span>
                      )}
                    </div>

                    {/* Save selection as shared Custom Teacher Verb Group */}
                    {resolvedSelectedVerbs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-surface-border">
                        <input
                          type="text"
                          value={newVerbGroupTitle}
                          onChange={(e) => setNewVerbGroupTitle(e.target.value)}
                          placeholder="اسم مجموعة مخصصة لحفظ هذه الأفعال لكل المعلمين..."
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-[11px] font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                        />
                        <input
                          type="text"
                          value={newVerbGroupTeacherName}
                          onChange={(e) => setNewVerbGroupTeacherName(e.target.value)}
                          placeholder="اسم المعلم (اختياري)"
                          className="w-36 px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-[11px] font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                        />
                        <button
                          type="button"
                          disabled={!newVerbGroupTitle.trim()}
                          onClick={handleSaveInlineCustomVerbGroup}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer shrink-0 min-h-[44px]"
                        >
                          + حفظ كمجموعة مشتركة
                        </button>
                        {verbGroupSaveSuccess && (
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            ✓ {verbGroupSaveSuccess}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Conditional Group Selection when audienceMode === 'group' */}
                {audienceMode === 'group' ? (
                  <div className="p-3 rounded-xl bg-surface-hover/70 border border-surface-border space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-primary" />
                        <span>اختر المجموعة المستهدفة:</span>
                      </label>
                      <span className="text-[11px] font-bold text-primary tabular-nums">
                        طلاب المجموعة النشطون: {activeSelectedGroupStudents.length} طالب
                      </span>
                    </div>
                    {selectableGroups.length === 0 ? (
                      <p className="text-xs text-rose-500 font-semibold">
                        لا توجد مجموعات مسجلة حالياً. أنشئ مجموعة أولاً أو اختر «مفتوح لأي اسم».
                      </p>
                    ) : (
                      <select
                        value={selectedGroupId}
                        aria-label="المجموعة / الفصل"
                        onChange={(e) => {
                          setSelectedGroupId(e.target.value);
                          setCreateError(null);
                        }}
                        className="w-full px-3 py-2 bg-surface border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                      >
                        {selectableGroups.map((g) => {
                          const groupCount = students.filter(
                            (st) => !st.deleted && st.status !== 'archived' && st.groupId === g.id
                          ).length;
                          return (
                            <option key={g.id} value={g.id}>
                              🏫 {g.name} ({groupCount} طالب)
                            </option>
                          );
                        })}
                      </select>
                    )}
                    <p className="text-[11px] text-text-muted">
                      سيظهر لطلاب هذه المجموعة فقط أسماؤهم المسجلة لاختيار اسمهم، ولن يظهر أي طالب من المجموعات الأخرى.
                    </p>
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-xl bg-surface-hover/50 border border-surface-border text-[11px] text-text-muted flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                      وضع <strong className="text-text-main">مفتوح لأي اسم</strong>: يكتب الطالب أو المشارك اسمه مباشرة عند فتح الرابط دون إظهار قائمة طلابك المسجلين.
                    </span>
                  </div>
                )}

                {/* 1b. Optional lesson recording link (B7) — none by default. */}
                {audienceMode === 'group' && groupRecordings.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5" htmlFor="ls-hw-3">
                      <span>🎥</span>
                      <span>تسجيل الحصة (اختياري):</span>
                    </label>
                    <select id="ls-hw-3"
                      value={selectedRecordingId}
                      onChange={(e) => setSelectedRecordingId(e.target.value)}
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                    >
                      <option value="">— بدون تسجيل —</option>
                      {groupRecordings.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                          {r.startDatetime ? ` — ${r.startDatetime.slice(0, 10)}` : ''}
                          {r.sourcePlatform === 'google_meet' ? ' (Meet)' : r.sourcePlatform === 'zoom' ? ' (Zoom)' : ''}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-text-muted">
                      لو اخترت تسجيلاً، سيظهر لولي الأمر في البوابة «شاهد التسجيل أولاً ثم حل الواجب» قبل زر فتح الواجب.
                    </p>
                  </div>
                )}

                {/* 2. Custom Title & Max Attempts Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5" htmlFor="ls-hw-4">
                      <span>✏️</span>
                      <span>عنوان الواجب (اختياري):</span>
                    </label>
                    <input id="ls-hw-4"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        contentSource === 'verb'
                          ? 'مثال: واجب تصريف الأفعال A1'
                          : `مثال: واجب ${currentSet?.title || 'الألماني'}`
                      }
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-text-main flex items-center gap-1.5" htmlFor="ls-hw-5">
                      <Target className="w-3.5 h-3.5 text-primary" />
                      <span>عدد المحاولات للطالب:</span>
                    </label>
                    <select id="ls-hw-5"
                      value={maxAttempts}
                      onChange={(e) => setMaxAttempts(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                    >
                      <option value={0}>♾️ مفتوح (تحسين الدرجة)</option>
                      <option value={1}>1️⃣ محاولة واحدة فقط</option>
                      <option value={2}>2️⃣ محاولتان كحد أقصى</option>
                      <option value={3}>3️⃣ 3 محاولات كحد أقصى</option>
                    </select>
                  </div>
                </div>

                {/* 2b. Deadline & Time Limit (B3) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-xs font-bold text-text-main cursor-pointer min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={hasDeadline}
                      onChange={(e) => setHasDeadline(e.target.checked)}
                      className="w-5 h-5 accent-primary cursor-pointer"
                    />
                    <span>📅 له موعد تسليم (Deadline)</span>
                  </label>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-text-main" htmlFor="ls-hw-6">تاريخ التسليم:</label>
                    <input id="ls-hw-6"
                      type="date"
                      min={(() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })()}
                      value={deadlineDate}
                      disabled={!hasDeadline}
                      onChange={(e) => setDeadlineDate(e.target.value)}
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary disabled:opacity-50 min-h-[44px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-text-main" htmlFor="ls-hw-7">الحد الزمني الكلي (دقائق — اختياري):</label>
                    <input id="ls-hw-7"
                      type="number"
                      min={1}
                      value={timeLimitMinutes}
                      onChange={(e) => {
                        const v = e.target.value;
                        setTimeLimitMinutes(v === '' ? '' : Math.max(1, Math.round(Number(v) || 1)));
                      }}
                      placeholder="مثال: 30"
                      className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-xl text-text-main text-xs font-semibold outline-none focus:ring-1 focus:ring-primary min-h-[44px]"
                    />
                  </div>
                </div>

                {/* 3. Progressive Stages Grid */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-text-main">
                      مراحل التدريب المتدرجة في رابط الواجب ({activeQuestionTypesForSource.length} من {activeQuestionMetaList.length}):
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeQuestionTypesForSource.length === activeQuestionMetaList.length) {
                          setQuestionTypes([activeQuestionMetaList[0].id]);
                        } else {
                          setQuestionTypes(activeQuestionMetaList.map((m) => m.id));
                        }
                      }}
                      className="text-[11px] font-bold text-primary hover:underline cursor-pointer min-h-[44px]"
                    >
                      {activeQuestionTypesForSource.length === activeQuestionMetaList.length ? 'مرحلة واحدة فقط' : 'تحديد كل المراحل'}
                    </button>
                  </div>

                  {/* Quick Per-Stage Question Count Preset Bar */}
                  {(effectiveWordStageCount > 1 || effectiveVerbCount > 0) && (
                    <div className="p-2.5 rounded-xl bg-surface-hover border border-surface-border flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-text-main flex items-center gap-1.5">
                        <span>🎯 عدد الأسئلة لكل نوع (اختياري للتقليل):</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {[3, 5, 10, 20, 30]
                          .filter((n) => n < Math.max(effectiveWordStageCount, effectiveVerbCount * 6))
                          .map((preset) => {
                            const allActiveMatchPreset =
                              activeQuestionTypesForSource.length > 0 &&
                              activeQuestionTypesForSource.every((qt) => getStageQuestionCount(qt) === Math.min(getStageMaxCount(qt), preset));
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setAllStagesQuestionCount(preset)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                                  allActiveMatchPreset
                                    ? 'bg-primary text-white shadow-2xs'
                                    : 'bg-surface border border-surface-border text-text-muted hover:text-text-main'
                                } min-h-[44px]`}
                              >
                                {preset} أسئلة
                              </button>
                            );
                          })}
                        <button
                          type="button"
                          onClick={() => setAllStagesQuestionCount('all')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                            !hasCustomStageCounts
                              ? 'bg-primary text-white shadow-2xs'
                              : 'bg-surface border border-surface-border text-text-muted hover:text-text-main'
                          } min-h-[44px]`}
                        >
                          الكل ({fullMaxQuestions})
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-2">
                    {activeQuestionMetaList.map((meta, idx) => {
                      const active = activeQuestionTypesForSource.includes(meta.id);
                      const stageMax = getStageMaxCount(meta.id);
                      const stageCount = getStageQuestionCount(meta.id);
                      const isReduced = active && stageCount < stageMax;
                      return (
                        <div
                          key={meta.id}
                          onClick={() => toggleQuestionType(meta.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleQuestionType(meta.id);
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-start transition-all flex flex-col justify-between gap-2 cursor-pointer select-none overflow-hidden min-w-0 ${
                            active
                              ? 'bg-primary/10 border-primary text-primary'
                              : 'bg-surface-hover border-surface-border text-text-muted hover:text-text-main'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">
                                {meta.badgeEmoji} {idx + 1}. {meta.labelAr}
                              </div>
                              <div className="text-[10px] text-text-muted truncate">
                                {meta.descAr}
                              </div>
                            </div>
                            <div
                              className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                                active ? 'bg-primary text-white' : 'border border-surface-border'
                              }`}
                            >
                              {active ? '✓' : ''}
                            </div>
                          </div>

                          {/* Per-Type Question Count Selector inside each active card */}
                          {active && stageMax > 1 && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="pt-1.5 mt-0.5 border-t border-primary/20 flex flex-wrap items-center justify-between gap-1 min-w-0 w-full overflow-hidden"
                            >
                              <span className="text-[10px] font-bold text-text-muted shrink-0">
                                الأسئلة (حد أقصى {stageMax}):
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={stageCount <= 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSingleStageQuestionCount(meta.id, stageCount - 1);
                                  }}
                                  className="w-11 h-11 rounded-md bg-surface border border-surface-border text-text-main flex items-center justify-center text-xs font-black hover:bg-primary hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer shrink-0 transition-colors min-h-[44px]"
                                  title="تقليل عدد أسئلة هذا النوع" aria-label="تقليل عدد أسئلة هذا النوع"
                                >
                                  −
                                </button>
                                {stageMax <= 40 ? (
                                  <select
                                    value={stageCount}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setSingleStageQuestionCount(meta.id, Number(e.target.value));
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className={`px-1 py-0.5 rounded-md text-[10px] font-black outline-none cursor-pointer border max-w-[80px] shrink-0 text-center ${
                                      isReduced
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                                        : 'bg-surface border-surface-border text-primary'
                                    } min-h-[44px]`}
                                    title="اختر عدد الأسئلة لهذا النوع" aria-label="اختر عدد الأسئلة لهذا النوع"
                                  >
                                    {Array.from({ length: stageMax }, (_, i) => i + 1).map((num) => (
                                      <option key={num} value={num}>
                                        {num === stageMax ? `${num} (الكل)` : `${num}`}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="number"
                                    min={1}
                                    max={stageMax}
                                    value={stageCount}
                                    aria-label="عدد أسئلة هذا النوع"
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      setSingleStageQuestionCount(meta.id, Number(e.target.value) || 1);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className={`w-14 px-1 py-0.5 rounded-md text-[10px] font-black outline-none border text-center ${
                                      isReduced
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                                        : 'bg-surface border-surface-border text-primary'
                                    } min-h-[44px]`}
                                  />
                                )}
                                <button
                                  type="button"
                                  disabled={stageCount >= stageMax}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSingleStageQuestionCount(meta.id, stageCount + 1);
                                  }}
                                  className="w-11 h-11 rounded-md bg-surface border border-surface-border text-text-main flex items-center justify-center text-xs font-black hover:bg-primary hover:text-white disabled:opacity-30 disabled:pointer-events-none cursor-pointer shrink-0 transition-colors min-h-[44px]"
                                  title="زيادة عدد أسئلة هذا النوع" aria-label="زيادة عدد أسئلة هذا النوع"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Words Selector Pills (when vocab or mixed is active) */}
                {contentSource !== 'verb' &&
                  contentSource !== 'grammar' &&
                  currentSet?.items &&
                  currentSet.items.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-text-main">
                          الكلمات المتضمنة بالواجب ({selectedItemIds.length} من {currentSet.items.length}):
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedItemIds.length === currentSet.items.length) {
                              setSelectedItemIds([currentSet.items[0].id]);
                            } else {
                              setSelectedItemIds(currentSet.items.map((i) => i.id));
                            }
                          }}
                          className="text-[11px] font-bold text-primary hover:underline cursor-pointer min-h-[44px]"
                        >
                          {selectedItemIds.length === currentSet.items.length ? 'إلغاء التحديد' : 'تحديد الكل'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto overscroll-contain p-2 bg-surface-hover rounded-xl border border-surface-border">
                        {currentSet.items.map((it) => {
                          const active = selectedItemIds.includes(it.id);
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => toggleWordItem(it.id)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                                active
                                  ? 'bg-primary text-white'
                                  : 'bg-surface text-text-muted border border-surface-border'
                              } min-h-[44px]`}
                            >
                              <span>{it.german}</span>
                              <span className="text-[10px] opacity-75">({it.arabic})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* 5a. Words for review, from past wrong answers (A8) — suggestion only. */}
                {audienceMode === 'group' &&
                  (contentSource === 'vocab' || contentSource === 'mixed') &&
                  reviewWords.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-text-main">
                          🔁 كلمات للمراجعة ({reviewWords.length}) — من أخطاء سابقة:
                        </label>
                        <span className="text-[10.5px] font-bold text-text-muted">
                          اضغط على كلمة لإضافتها للواجب (اختياري)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto overscroll-contain p-2 bg-surface-hover rounded-xl border border-surface-border">
                        {reviewWords.map((w) => {
                          const added = isReviewWordAdded(w);
                          return (
                            <span
                              key={w.key}
                              className={`inline-flex items-center gap-1 rounded-lg text-xs font-bold transition-all ${
                                added
                                  ? 'bg-amber-500 text-white'
                                  : 'bg-surface text-text-muted border border-surface-border'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleReviewWord(w)}
                                className="px-2.5 py-1 cursor-pointer flex items-center gap-1 min-h-[44px]"
                                title={
                                  added
                                    ? 'مضافة للواجب — اضغط مرة أخرى لإزالتها (لو كانت من خارج المجموعة)'
                                    : 'أضف هذه الكلمة للواجب'
                                } aria-label={
                                  added
                                    ? 'مضافة للواجب — اضغط مرة أخرى لإزالتها (لو كانت من خارج المجموعة)'
                                    : 'أضف هذه الكلمة للواجب'
                                }
                              >
                                <span>{w.germanWord}</span>
                                {w.arabic ? (
                                  <span className="text-[10px] opacity-75">({w.arabic})</span>
                                ) : null}
                                <span className="text-[10px] opacity-75">×{w.incorrectCount}</span>
                                {added ? <span aria-hidden>✓</span> : null}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeReviewWord(w)}
                                className="ps-1 pe-1.5 py-1 cursor-pointer opacity-70 hover:opacity-100 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                                title="إزالة من قائمة المراجعة" aria-label="إزالة من قائمة المراجعة"
                              >
                                ✕
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* 5b. Grammar Exercises & Study Cards Selector */}
                {(contentSource === 'grammar' ||
                  (contentSource !== 'verb' &&
                    hasGrammarForSet &&
                    activeQuestionTypesForSource.includes('grammar_exercise'))) &&
                  currentGrammarExercises.length > 0 && (
                    <div className="space-y-2 p-3 rounded-xl bg-surface-hover/70 border border-surface-border">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                          <span>📘</span>
                          <span>
                            تمارين القواعد المتضمنة ({selectedGrammarExerciseIds.length} من{' '}
                            {currentGrammarExercises.length}):
                          </span>
                        </label>
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-text-main cursor-pointer min-h-[44px]">
                            <input
                              type="checkbox"
                              checked={includeGrammarStudy}
                              onChange={(e) => setIncludeGrammarStudy(e.target.checked)}
                              className="rounded border-surface-border text-primary w-5 h-5 shrink-0"
                            />
                            <span>عرض شرح القاعدة والأمثلة قبل الاختبار</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedGrammarExerciseIds.length === currentGrammarExercises.length) {
                                setSelectedGrammarExerciseIds([currentGrammarExercises[0].id]);
                              } else {
                                setSelectedGrammarExerciseIds(currentGrammarExercises.map((ex) => ex.id));
                              }
                            }}
                            className="text-[11px] font-bold text-primary hover:underline cursor-pointer min-h-[44px]"
                          >
                            {selectedGrammarExerciseIds.length === currentGrammarExercises.length
                              ? 'تمرين واحد فقط'
                              : 'تحديد كل التمارين'}
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto overscroll-contain p-2 bg-surface rounded-xl border border-surface-border">
                        {currentGrammarExercises.map((ex, idx) => {
                          const active = selectedGrammarExerciseIds.includes(ex.id);
                          const label = (ex.question || ex.sentenceWithBlank || ex.faultySentence || ex.prompt || ex.correctAnswer || '').slice(0, 48);
                          return (
                            <button
                              key={ex.id}
                              type="button"
                              onClick={() => toggleGrammarExerciseItem(ex.id)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 text-start ${
                                active
                                  ? 'bg-primary text-white'
                                  : 'bg-surface-hover text-text-muted border border-surface-border'
                              } min-h-[44px]`}
                            >
                              <span className="text-[10px] opacity-80">#{idx + 1}</span>
                              <span dir="auto" className="truncate max-w-[220px]">
                                {label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* Submit Action Banner */}
                <div className="bg-surface-hover border border-surface-border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-text-main">
                      الأسئلة الإجمالية:{' '}
                      <span className="text-primary font-black">
                        {totalConfiguredQuestions} سؤال
                      </span>{' '}
                      {hasCustomStageCounts ? (
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                          (مُخفّضة من {fullMaxQuestions} سؤال عبر {activeQuestionTypesForSource.length} مراحل)
                        </span>
                      ) : contentSource === 'grammar' ? (
                        <span>
                          ({effectiveGrammarCount} تمرين قواعد)
                        </span>
                      ) : contentSource === 'verb' ? (
                        <span>
                          ({effectiveVerbCount} فعل عبر {activeQuestionTypesForSource.length} مراحل)
                        </span>
                      ) : contentSource === 'mixed' ? (
                        <span>
                          ({selectedItemIds.length + addedReviewItems.length} كلمة + {effectiveVerbCount} فعل عبر {activeQuestionTypesForSource.length} مراحل)
                        </span>
                      ) : (
                        <span>
                          ({selectedItemIds.length + addedReviewItems.length} كلمة × {activeQuestionTypesForSource.length} مراحل)
                        </span>
                      )}
                    </div>
                    {hasCustomStageCounts && (
                      <div className="text-[10px] text-text-muted flex flex-wrap items-center gap-1.5">
                        <span>تم تخصيص عدد الأسئلة لبعض المراحل</span>
                        <button
                          type="button"
                          onClick={() => setAllStagesQuestionCount('all')}
                          className="text-primary font-bold hover:underline cursor-pointer min-h-[44px]"
                        >
                          (إعادة للكل: {fullMaxQuestions} سؤال)
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isCreating}
                    className="px-5 py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold rounded-xl shadow-xs flex items-center gap-2 text-xs cursor-pointer transition-all min-h-[44px]"
                  >
                    {isCreating ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>جاري تجهيز الواجب...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>إنشاء الواجب ورابط الطلاب</span>
                      </>
                    )}
                  </button>
                </div>

              </form>
            ) : (
              /* ================= CREATED SHARE SCREEN ================= */
              <div className="space-y-4 text-center py-4">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto border ${
                    createdCloudSynced
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                  }`}
                >
                  {createdCloudSynced ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <CloudOff className="w-6 h-6" />
                  )}
                </div>

                <div className="space-y-1">
                  <h4 className="text-base sm:text-lg font-black text-text-main">
                    {createdCloudSynced
                      ? 'تم تجهيز الواجب والرابط القصير بنجاح'
                      : 'تم الحفظ محلياً (بانتظار المزامنة السحابية)'}
                  </h4>
                  <p className="text-xs text-text-muted">
                    {createdCloudSynced
                      ? 'انسخ الرابط القصير وأرسله للطلاب — ستظهر إجابات ومحاولات كل طالب لحظياً داخل التطبيق'
                      : 'تحذير المزامنة السحابية: تم الحفظ على جهازك فقط ولن يفتح الرابط عند الطلاب حتى تكتمل المزامنة مع السحابة.'}
                  </p>
                  <div className="pt-1">
                    {createdCloudSynced ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold">
                        <Cloud className="w-3 h-3" /> تمت مزامنة الرابط القصير سحابياً مع Firestore ✓
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-bold">
                        <CloudOff className="w-3 h-3" /> محفوظ محلياً (بانتظار المزامنة السحابية) — اضغط تأكيد المزامنة بالأسفل
                      </span>
                    )}
                  </div>
                </div>

                {createdCloudSynced ? (
                  <>
                    <div className="bg-surface-hover border border-surface-border rounded-xl p-2.5 flex items-center gap-2 max-w-xl mx-auto">
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={createdShareLink}
                        aria-label="رابط الواجب"
                        className="bg-transparent text-text-main font-mono text-xs flex-1 outline-none truncate focus-visible:ring-2 focus-visible:ring-primary rounded min-h-[44px]"
                      />
                      <button
                        onClick={() => handleCopy(createdShareLink, 'created')}
                        className="px-3 py-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs min-h-[44px]"
                      >
                        {copiedId === 'created' ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> تم النسخ!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> نسخ الرابط
                          </>
                        )}
                      </button>
                    </div>

                    {createdAssignment?.assignedStudents?.some((st) => st.secret) && (
                      <div className="max-w-xl mx-auto space-y-2">
                        <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          الرابط العام فوق للمشاهدة والتجربة بس — التسليم بيتم من الرابط الخاص بكل طالب (بيوصل تلقائياً في تقرير ولي الأمر وبوابة ولي الأمر، أو انسخه من هنا):
                        </p>
                        <div className="flex flex-wrap gap-1.5 justify-center">
                          {createdAssignment.assignedStudents
                            .filter((st) => st.secret && !st.secretRevoked)
                            .map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() =>
                                  handleCopy(
                                    buildHomeworkShareUrlForStudent(createdAssignment, st.id, vercelDomain),
                                    `student-link-${st.id}`
                                  )
                                }
                                className="px-2.5 py-1.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-[11px] font-semibold rounded-lg flex items-center gap-1 cursor-pointer min-h-[44px]"
                              >
                                {copiedId === `student-link-${st.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>{st.name}</span>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          const groupLabel = createdAssignment?.groupName ? ` [${createdAssignment.groupName}]` : '';
                          const msg = `🇩🇪 *واجب الألماني التفاعلي (Glück Lernstudio)*${groupLabel}\n📚 *${createdAssignment?.title || 'واجب جديد'}*\n\nيرجى الضغط على الرابط التالي لبدء حل الواجب:\n${createdShareLink}`;
                          window.open(buildWhatsAppUrl(undefined, msg), '_blank', 'noopener,noreferrer');
                        }}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs min-h-[44px]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>فتح واتساب برسالة الواجب</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const groupLabel = createdAssignment?.groupName ? ` [${createdAssignment.groupName}]` : '';
                          const msg = `🇩🇪 *واجب الألماني التفاعلي (Glück Lernstudio)*${groupLabel}\n📚 *${createdAssignment?.title || 'واجب جديد'}*\n\nيرجى الضغط على الرابط التالي لبدء حل الواجب:\n${createdShareLink}`;
                          void handleCopy(msg, 'whatsapp_msg');
                        }}
                        className="px-3.5 py-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>
                          {copiedId === 'whatsapp_msg'
                            ? 'تم نسخ رسالة واتساب! ✓'
                            : 'نسخ الرسالة (لو واتساب مش متاح)'}
                        </span>
                      </button>

                      <a
                        href={
                          createdAssignment?.shortId
                            ? `/Herr-Abdul-rahman/${createdAssignment.shortId}`
                            : createdShareLink
                        }
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (createdAssignment?.shortId && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                            e.preventDefault();
                            window.history.pushState({}, '', `/Herr-Abdul-rahman/${createdAssignment.shortId}`);
                            window.dispatchEvent(new Event('glueck-route-change'));
                          }
                        }}
                        className="px-3.5 py-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-primary" /> فتح الواجب تجريبياً
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="max-w-md mx-auto bg-amber-500/5 border border-amber-500/20 rounded-xl p-4 space-y-3">
                    <p className="text-xs text-text-muted leading-relaxed">
                      تم حفظ الواجب على جهازك، ولكن لم يتم تأكيد رفعه إلى Firestore بعد. يرجى التأكد من اتصالك بالإنترنت والضغط على الزر أدناه لتفعيل الرابط القصير قبل إرساله للطلاب.
                    </p>
                    <button
                      type="button"
                      disabled={flushingPending}
                      onClick={async () => {
                        if (!createdAssignment) return;
                        setFlushingPending(true);
                        try {
                          const retryRes = await saveAssignmentWithConfirmation(createdAssignment);
                          const serverHw = await persistHomeworkAssignmentToServer(retryRes.assignment).catch(() => null);
                          const synced = Boolean(retryRes.cloudSynced || serverHw?.id);
                          const updatedHw: HomeworkAssignment = {
                            ...retryRes.assignment,
                            ...(serverHw || {}),
                            // P2 (2026-12-08): keep the original id (as the
                            // create path does) — a server-echoed different
                            // id would orphan the lesson report's link.
                            id: createdAssignment.id,
                            cloudSynced: synced,
                            cloudCreatePending: !synced
                          };
                          saveLocalAssignment(updatedHw, false);
                          setCreatedAssignment(updatedHw);
                          setCreatedCloudSynced(synced);
                          setCreatedShareLink(buildHomeworkShareUrl(updatedHw, vercelDomain));
                          setPendingSyncCount(getPendingHomeworkSyncCount());
                        } finally {
                          setFlushingPending(false);
                        }
                      }}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 cursor-pointer shadow-xs min-h-[44px]"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${flushingPending ? 'animate-spin' : ''}`} />
                      <span>{flushingPending ? 'جاري تأكيد الحفظ السحابي...' : 'تأكيد الحفظ السحابي وتفعيل الرابط القصير'}</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('results');
                      if (createdAssignment) {
                        handleOpenDetails(createdAssignment.id, createdAssignment);
                      } else {
                        loadAllAssignments();
                      }
                    }}
                    className="px-3.5 py-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-primary" /> متابعة طلاب هذا الواجب
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCreatedShareLink(null);
                      setCreatedAssignment(null);
                    }}
                    className="px-3 py-2 text-text-muted hover:text-text-main hover:bg-surface-hover text-xs font-medium rounded-xl cursor-pointer min-h-[44px]"
                  >
                    + إنشاء واجب آخر
                  </button>
                </div>
              </div>
            )
          ) : (
            /* ================= TAB 2: HOMEWORK MONITORING & MANAGEMENT ================= */
            <div className="space-y-4">
              
              {selectedDetails ? (
                /* ================= ASSIGNMENT DETAILED MONITORING VIEW ================= */
                <div className="space-y-3.5">
                  {/* Top Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-surface-border">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDetails(null);
                        setInspectingSubmission(null);
                        setInspectingStudentAttempts([]);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>العودة لكل الواجبات</span>
                    </button>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenDetails(selectedDetails.assignment.id, selectedDetails.assignment, {
                            forceCloud: true
                          })
                        }
                        disabled={loadingDetails}
                        className="px-3 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 border border-primary/25 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingDetails ? 'animate-spin' : ''}`} />
                        <span>{loadingDetails ? 'جاري التحديث...' : 'تحديث التقرير'}</span>
                      </button>

                      {detailsHasMore && (
                        <button
                          type="button"
                          onClick={handleLoadMoreDetails}
                          disabled={loadingMoreDetails}
                          className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-bold cursor-pointer min-h-[44px]"
                        >
                          {loadingMoreDetails ? 'جاري التحميل...' : 'تحميل المزيد'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(buildHomeworkShareUrl(selectedDetails.assignment, vercelDomain), selectedDetails.assignment.id)
                        }
                        className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                      >
                        {copiedId === selectedDetails.assignment.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-500" /> تم نسخ الرابط
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> نسخ الرابط
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditAssignment(selectedDetails.assignment)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-surface-border text-text-main text-xs font-semibold flex items-center gap-1 cursor-pointer min-h-[44px]"
                        title="تعديل عنوان وإعدادات الواجب" aria-label="تعديل عنوان وإعدادات الواجب"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-primary" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        disabled={togglingActiveId === selectedDetails.assignment.id}
                        onClick={() => handleToggleAssignmentActive(selectedDetails.assignment)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                          selectedDetails.assignment.isActive === false ||
                          selectedDetails.assignment.status === 'closed' ||
                          isHomeworkAutoClosedByDeadline(selectedDetails.assignment)
                            ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                            : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-600 dark:text-amber-400'
                        } min-h-[44px]`}
                      >
                        {selectedDetails.assignment.isActive === false ||
                        selectedDetails.assignment.status === 'closed' ||
                        isHomeworkAutoClosedByDeadline(selectedDetails.assignment) ? (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>إعادة فتح الواجب</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>إغلاق الواجب</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteConfirmHw(selectedDetails.assignment)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>

                  {/* Assignment Header & Overall Statistics */}
                  <div className="bg-surface-hover border border-surface-border rounded-xl p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-black text-text-main">{selectedDetails.assignment.title}</h3>
                          {resolveAssignmentAudienceMode(selectedDetails.assignment) === 'group' ? (
                            <span className="text-[11px] font-bold text-primary">
                              · 🏫 جروب معين: {selectedDetails.assignment.groupName || 'مجموعة محددة'}
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                              · 🌍 مفتوح لأي اسم
                            </span>
                          )}
                          <span className="text-[10px] font-semibold text-text-muted tabular-nums">
                            {selectedDetails.lastRefreshedAtMs
                              ? `· آخر تحديث: ${new Date(selectedDetails.lastRefreshedAtMs).toLocaleTimeString('ar-EG', {
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })}`
                              : '· محفوظ محلياً (اضغط تحديث التقرير لجلب أحدث التسليمات)'}
                          </span>
                          {detailsSyncError && (
                            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              · ⚠ {detailsSyncError}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-text-muted mt-0.5">
                          {selectedDetails.assignment.setSnapshot?.title} · 📖 التعلم والنطق + مراحل الأسئلة ·{' '}
                          {selectedDetails.assignment.allowReplay === false || selectedDetails.assignment.maxAttempts === 1
                            ? 'محاولة واحدة'
                            : selectedDetails.assignment.maxAttempts > 1
                            ? `${selectedDetails.assignment.maxAttempts} محاولات`
                            : 'محاولات مفتوحة'}
                        </p>
                      </div>
                    </div>

                    {/* 5 Compact Statistics Metric Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-nums">
                      <div className="bg-surface border border-surface-border rounded-lg p-2.5 text-center">
                        <div className="text-sm sm:text-base font-black text-text-main">
                          {selectedDetails.metrics?.totalAssigned ?? selectedDetails.studentStatusSummary?.length ?? 0}
                        </div>
                        <div className="text-[10px] text-text-muted font-semibold">
                          {resolveAssignmentAudienceMode(selectedDetails.assignment) === 'group'
                            ? 'طلاب المجموعة'
                            : 'المشاركون'}
                        </div>
                      </div>

                      <div className="bg-surface border border-surface-border rounded-lg p-2.5 text-center">
                        <div className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
                          {selectedDetails.metrics?.completedCount ?? 0}
                          <span className="text-[10px] font-bold mr-1 opacity-80">
                            ({selectedDetails.metrics?.completionPercentage ?? 0}%)
                          </span>
                        </div>
                        <div className="text-[10px] text-text-muted font-semibold">مكتمل ✓</div>
                      </div>

                      <div className="bg-surface border border-surface-border rounded-lg p-2.5 text-center">
                        <div className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400">
                          {selectedDetails.metrics?.inProgressCount ?? 0}
                        </div>
                        <div className="text-[10px] text-text-muted font-semibold">قيد الحل الآن ⚡</div>
                      </div>

                      <div className="bg-surface border border-surface-border rounded-lg p-2.5 text-center">
                        <div className="text-sm sm:text-base font-black text-text-muted">
                          {selectedDetails.metrics?.notStartedCount ?? 0}
                        </div>
                        <div className="text-[10px] text-text-muted font-semibold">لم يبدأ بعد</div>
                      </div>

                      <div className="bg-surface border border-surface-border rounded-lg p-2.5 text-center col-span-2 sm:col-span-1">
                        <div className="text-sm sm:text-base font-black text-primary">
                          {selectedDetails.metrics?.completedCount > 0 || (selectedDetails.submissions?.length || 0) > 0
                            ? `${selectedDetails.metrics?.averageScorePercentage ?? 0}%`
                            : '—'}
                        </div>
                        <div className="text-[10px] text-text-muted font-semibold">متوسط الدقة العام</div>
                      </div>
                    </div>
                  </div>

                  {/* Individual Student Question Responses Inspector Panel */}
                  {inspectingSubmission ? (
                    <div className="bg-surface border-2 border-primary/30 rounded-xl p-4 space-y-3 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-surface-border">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm font-black text-text-main">
                              إجابات الطالب: {inspectingSubmission.studentName}
                            </h4>
                            {inspectingSubmission.status === 'in_progress' && !inspectingSubmission.completedAt ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                                {(inspectingSubmission.responses?.length || 0) === 0
                                  ? inspectingSubmission.completedStudyPhase
                                    ? `دخل الواجب · يحل الآن السؤال 1 من ${inspectingSubmission.totalQuestions}`
                                    : `دخل الواجب الآن · في مرحلة تعلم الكلمات (قبل السؤال 1 من ${inspectingSubmission.totalQuestions})`
                                  : `يحل الآن مباشرة · في السؤال ${Math.min(
                                      inspectingSubmission.totalQuestions || 1,
                                      (inspectingSubmission.responses?.length || 0) + 1
                                    )} من ${inspectingSubmission.totalQuestions} (أجاب على ${inspectingSubmission.responses?.length || 0})`}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                                مكتمل ✓
                              </span>
                            )}
                            {inspectingSubmission.cloudSynced !== false ? (
                              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-0.5">
                                <Cloud className="w-3 h-3" /> سحابي
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-0.5">
                                <CloudOff className="w-3 h-3" /> محلي
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-muted mt-0.5 tabular-nums">
                            المحاولة #{inspectingSubmission.attemptNumber || 1} · النتيجة:{' '}
                            <strong className="text-text-main">
                              {inspectingSubmission.correctAnswersCount ?? inspectingSubmission.score ?? 0} / {inspectingSubmission.totalQuestions}
                            </strong>{' '}
                            ({inspectingSubmission.scorePercentage ?? inspectingSubmission.accuracy ?? 0}%) · الوقت:{' '}
                            <strong className="text-text-main">{formatDurationAr(inspectingSubmission.timeSpentSeconds)}</strong> · 💰{' '}
                            {inspectingSubmission.goldEarned || 0} نقطة
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setInspectingSubmission(null);
                            setInspectingStudentAttempts([]);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-xs font-bold text-text-main cursor-pointer min-h-[44px]"
                        >
                          إغلاق التفاصيل ✕
                        </button>
                      </div>

                      {/* Multi-Attempt Switcher if student has multiple attempts */}
                      {inspectingStudentAttempts.length > 1 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-bold text-text-muted">تبديل المحاولة:</span>
                          {inspectingStudentAttempts.map((att, idx) => {
                            const isCurrent = att.id === inspectingSubmission.id;
                            const attScore = att.scorePercentage ?? att.accuracyPercent ?? att.accuracy ?? 0;
                            const isAttCompleted = att.status === 'completed' || Boolean(att.completedAt);
                            return (
                              <button
                                key={att.id || idx}
                                type="button"
                                onClick={() => setInspectingSubmission(att)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                  isCurrent
                                    ? 'bg-primary text-white border-primary'
                                    : 'bg-surface-hover text-text-main border-surface-border hover:border-primary/40'
                                } min-h-[44px]`}
                              >
                                المحاولة #{att.attemptNumber || idx + 1} ({attScore}%{isAttCompleted ? '' : ' · قيد الحل'})
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Individual Question Responses List */}
                      {(!inspectingSubmission.responses || inspectingSubmission.responses.length === 0) ? (
                        <div className="p-4 text-center text-xs text-text-muted bg-surface-hover rounded-lg">
                          بدأ الطالب الواجب ولم يرسل إجابة السؤال الأول بعد...
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-64 overflow-y-auto overscroll-contain pe-0.5 overscroll-contain">
                          {inspectingSubmission.responses.map((r, idx) => (
                            <div
                              key={idx}
                              className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border text-xs ${
                                r.isCorrect
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-text-main flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-surface-border text-text-muted tabular-nums">
                                    س{idx + 1}
                                  </span>
                                  <span dir="ltr">{r.infinitive || r.germanWord}</span>
                                  {r.subject && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-bold">
                                      {r.subject}
                                    </span>
                                  )}
                                  {r.timeSpentSeconds ? (
                                    <span className="text-[10px] text-text-muted font-normal">
                                      ({r.timeSpentSeconds} ث)
                                    </span>
                                  ) : null}
                                </div>
                                {(r.sentence || r.promptText) && (
                                  <span className="text-[10px] text-text-muted block mt-0.5" dir="auto">
                                    {r.sentence || r.promptText}
                                  </span>
                                )}
                              </div>
                              <div className="text-left font-bold">
                                <div>
                                  {r.isCorrect ? '✓ ' : '✗ '}إجابة الطالب: <span dir="auto">{r.studentAnswer}</span>
                                </div>
                                {!r.isCorrect && (
                                  <div className="text-[10px] text-amber-600 dark:text-amber-400">
                                    الصواب: <span dir="auto">{r.correctAnswer}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Sub-Navigation Tabs inside Assignment Details */}
                  <div className="grid grid-cols-3 gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setDetailSubTab('students')}
                      className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        detailSubTab === 'students'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-text-muted hover:text-text-main'
                      } min-h-[44px]`}
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span className="leading-tight text-center break-words min-w-0">
                        الطلاب ({selectedDetails.studentStatusSummary?.length || 0})
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailSubTab('questions')}
                      className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        detailSubTab === 'questions'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-text-muted hover:text-text-main'
                      } min-h-[44px]`}
                    >
                      <ListChecks className="w-3.5 h-3.5 shrink-0" />
                      <span className="leading-tight text-center break-words min-w-0">
                        تحليل الأسئلة ({selectedDetails.questionAccuracy?.length || 0})
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailSubTab('attempts')}
                      className={`py-1.5 px-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        detailSubTab === 'attempts'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-text-muted hover:text-text-main'
                      } min-h-[44px]`}
                    >
                      <Activity className="w-3.5 h-3.5 shrink-0" />
                      <span className="leading-tight text-center break-words min-w-0">
                        المحاولات ({selectedDetails.submissions?.length || 0})
                      </span>
                    </button>
                  </div>

                  {/* SUB-TAB 1: ASSIGNED & PARTICIPATING STUDENTS STATUS */}
                  {detailSubTab === 'students' && (
                    <div className="space-y-2.5">
                      {/* Status Filter Pills */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1">
                          {[
                            { id: 'all', label: `الكل (${selectedDetails.studentStatusSummary?.length || 0})` },
                            { id: 'completed', label: `مكتمل (${selectedDetails.metrics?.completedCount || 0})` },
                            { id: 'in_progress', label: `قيد الحل (${selectedDetails.metrics?.inProgressCount || 0})` },
                            { id: 'not_started', label: `لم يبدأ (${selectedDetails.metrics?.notStartedCount || 0})` }
                          ].map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setStudentStatusFilter(f.id as any)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                                studentStatusFilter === f.id
                                  ? 'bg-primary text-white'
                                  : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                              } min-h-[44px]`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredStudentRows.length === 0 ? (
                        <div className="bg-surface-hover/50 border border-surface-border rounded-xl p-6 text-center space-y-2">
                          <Users className="w-8 h-8 text-text-muted mx-auto opacity-50" />
                          <p className="text-xs font-bold text-text-main">
                            {studentStatusFilter === 'all'
                              ? resolveAssignmentAudienceMode(selectedDetails.assignment) === 'open'
                                ? 'لم يقم أي طالب بفتح رابط الواجب وتسجيل اسمه بعد'
                                : 'لا يوجد طلاب مسجلين في هذه المجموعة حالياً'
                              : 'لا يوجد طلاب في هذا التصنيف حالياً'}
                          </p>
                          {studentStatusFilter === 'all' &&
                            resolveAssignmentAudienceMode(selectedDetails.assignment) === 'open' && (
                              <div className="space-y-2 pt-1">
                                <p className="text-[11px] text-text-muted max-w-md mx-auto">
                                  هذا الواجب مفتوح لأي اسم — بمجرد أن يفتح أي طالب الرابط ويكتب اسمه ستظهر إجاباته ودرجته هنا لحظياً.
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(
                                      buildHomeworkShareUrl(selectedDetails.assignment, vercelDomain),
                                      `empty_${selectedDetails.assignment.id}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-bold cursor-pointer shadow-xs min-h-[44px]"
                                >
                                  {copiedId === `empty_${selectedDetails.assignment.id}` ? (
                                    <>
                                      <Check className="w-3.5 h-3.5" /> تم نسخ الرابط!
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" /> نسخ رابط الواجب للطلاب
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredStudentRows.map((st: any) => {
                            const isCompleted = st.status === 'completed';
                            const isInProgress = st.status === 'in_progress';
                            return (
                              <div
                                key={st.studentId || st.studentName}
                                className="bg-surface border border-surface-border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs"
                              >
                                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                                  <div
                                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black shrink-0 border ${
                                      isCompleted
                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                                        : isInProgress
                                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
                                        : 'bg-surface-hover border-surface-border text-text-muted'
                                    }`}
                                  >
                                    {isCompleted ? '✓' : isInProgress ? '⚡' : '⏳'}
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-xs sm:text-sm font-bold text-text-main truncate">
                                        {st.studentName}
                                      </span>
                                      {isCompleted ? (
                                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                          · مكتمل ✓
                                        </span>
                                      ) : isInProgress ? (
                                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                          · <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />{' '}
                                          {(st.answeredCount || 0) === 0
                                            ? st.latestAttempt?.completedStudyPhase
                                              ? `دخل الواجب · يحل السؤال 1 من ${st.totalQuestions}`
                                              : `دخل الواجب الآن · يدرس الكلمات (0/${st.totalQuestions})`
                                            : `يحل الآن · في السؤال ${Math.min(
                                                st.totalQuestions || 1,
                                                (st.answeredCount || 0) + 1
                                              )} من ${st.totalQuestions} (أجاب على ${st.answeredCount})`}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-semibold text-text-muted">
                                          · لم يبدأ بعد
                                        </span>
                                      )}
                                    </div>

                                    {st.attemptsCount > 0 ? (
                                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-text-muted mt-0.5 tabular-nums">
                                        <span>
                                          المحاولات: <strong className="text-text-main">{st.attemptsCount}</strong>
                                        </span>
                                        <span>·</span>
                                        <span>
                                          أفضل درجة: <strong className="text-emerald-600 dark:text-emerald-400">{st.bestScore}%</strong>
                                        </span>
                                        <span>·</span>
                                        <span>
                                          آخر درجة: <strong className="text-text-main">{st.latestScore}%</strong>
                                        </span>
                                        <span>·</span>
                                        <span className="flex items-center gap-0.5">
                                          <Clock className="w-3 h-3" /> {formatDurationAr(st.totalTimeSpent)}
                                        </span>
                                      </div>
                                    ) : (
                                      <p className="text-[11px] text-text-muted mt-0.5">
                                        لم يسجل أي محاولة حتى الآن
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {st.attemptsCount > 0 && (
                                  <div className="flex items-center justify-end gap-2 shrink-0">
                                    <span
                                      className={`px-2 py-0.5 rounded-lg text-xs font-black tabular-nums ${
                                        (st.bestScore || 0) >= 80
                                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                          : (st.bestScore || 0) >= 50
                                          ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      {st.bestScore}%
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() => handleInspectStudent(st)}
                                      className="px-2.5 py-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-text-main text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[44px]"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-primary" />
                                      <span>إجابات الطالب</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUB-TAB 2: PER-QUESTION ACCURACY & RESPONSES BREAKDOWN */}
                  {detailSubTab === 'questions' && (
                    <div className="space-y-2">
                      {(!selectedDetails.questionAccuracy || selectedDetails.questionAccuracy.length === 0) ? (
                        <div className="bg-surface-hover/50 border border-surface-border rounded-xl p-6 text-center space-y-1.5">
                          <HelpCircle className="w-8 h-8 text-text-muted mx-auto opacity-50" />
                          <p className="text-xs font-bold text-text-main">لا توجد إجابات مسجلة لتحليل الأسئلة بعد</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {selectedDetails.questionAccuracy.map((qa: any, i: number) => {
                            const accPct = qa.accuracyPercent ?? qa.accuracyPercentage ?? 0;
                            const wrongCnt = qa.incorrectCount ?? qa.wrongCount ?? 0;
                            const promptLabel = qa.prompt || qa.promptText || '';
                            return (
                            <div
                              key={qa.questionId || i}
                              className="bg-surface border border-surface-border rounded-xl p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-xs sm:text-sm font-bold text-text-main" dir="ltr">
                                    {qa.germanWord}
                                  </span>
                                  <span className="text-[11px] text-text-muted block">
                                    {promptLabel} · الصواب: <strong className="text-text-main">{qa.correctAnswer}</strong>
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    ✓ {qa.correctCount} صحيح
                                  </span>
                                  <span>·</span>
                                  <span className="text-rose-600 dark:text-rose-400">
                                    ✗ {wrongCnt} خطأ
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-lg ${
                                      accPct >= 80
                                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                        : accPct >= 50
                                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {accPct}%
                                  </span>
                                </div>
                              </div>

                              <div className="h-1.5 bg-surface-hover rounded-full overflow-hidden">
                                <div
                                  className={`h-full transition-all ${
                                    accPct >= 80
                                      ? 'bg-emerald-500'
                                      : accPct >= 50
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                  }`}
                                  style={{ width: `${accPct}%` }}
                                />
                              </div>
                            </div>
                          );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUB-TAB 3: ALL ATTEMPTS LOG */}
                  {detailSubTab === 'attempts' && (
                    <div className="space-y-2">
                      {!selectedDetails.submissions || selectedDetails.submissions.length === 0 ? (
                        <div className="bg-surface-hover/50 border border-surface-border rounded-xl p-6 text-center space-y-1.5">
                          <Trophy className="w-8 h-8 text-text-muted mx-auto opacity-50" />
                          <p className="text-xs font-bold text-text-main">لم يقم أي طالب ببدء الواجب حتى الآن</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {selectedDetails.submissions.map((sub: HomeworkSubmission, idx: number) => {
                            const acc = sub.accuracy ?? sub.scorePercentage ?? 0;
                            const isSubInProgress = sub.status === 'in_progress' && !sub.completedAt;
                            return (
                              <div
                                key={sub.id || idx}
                                className="bg-surface border border-surface-border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs"
                              >
                                <div className="flex items-center gap-2.5">
                                  <span className="w-7 h-7 rounded-lg bg-surface-hover border border-surface-border text-text-main font-bold text-xs flex items-center justify-center shrink-0">
                                    #{sub.attemptNumber || 1}
                                  </span>
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs sm:text-sm font-bold text-text-main">{sub.studentName}</span>
                                      {isSubInProgress ? (
                                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                          ·{' '}
                                          {(sub.responses?.length || 0) === 0
                                            ? sub.completedStudyPhase
                                              ? `دخل الواجب · يحل السؤال 1 من ${sub.totalQuestions}`
                                              : `دخل الواجب الآن · يدرس الكلمات (0/${sub.totalQuestions})`
                                            : `في السؤال ${Math.min(
                                                sub.totalQuestions || 1,
                                                (sub.responses?.length || 0) + 1
                                              )} من ${sub.totalQuestions} (أجاب على ${sub.responses?.length || 0})`}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                          · مكتمل ✓
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-text-muted tabular-nums">
                                      الوقت: {formatDurationAr(sub.timeSpentSeconds)} ·{' '}
                                      {sub.completedAt
                                        ? new Date(sub.completedAt).toLocaleTimeString('ar-EG', {
                                            hour: '2-digit',
                                            minute: '2-digit'
                                          })
                                        : 'يحل الآن'}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 tabular-nums">
                                  <span className="text-xs font-bold text-text-muted">
                                    {sub.correctAnswersCount ?? sub.score ?? 0} / {sub.totalQuestions}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-xs font-bold ${
                                      acc >= 80
                                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                        : acc >= 50
                                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                        : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                    }`}
                                  >
                                    {acc}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleInspectSingleSubmission(sub)}
                                    className="px-2.5 py-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-text-main text-xs font-bold flex items-center gap-1 cursor-pointer min-h-[44px]"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-primary" />
                                    <span>تفاصيل الإجابات</span>
                                  </button>
                                  {(sub.studentId || sub.participantId) && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteStudentData(sub)}
                                      className="p-1.5 rounded-lg text-text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                                      title="حذف بيانات هذا الطالب في الواجب"
                                      aria-label="حذف بيانات هذا الطالب في الواجب"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* ================= HOMEWORK CARDS LIST ================= */
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-text-main">
                        جميع الواجبات ({filteredAssignments.length}):
                      </span>

                      {/* Audience / Group Filter Dropdown */}
                      <div className="flex items-center gap-1.5 bg-surface-hover px-2.5 py-1 rounded-lg border border-surface-border">
                        <Filter className="w-3 h-3 text-text-muted" />
                        <select
                          value={filterGroup}
                           aria-label="تصفية حسب المجموعة"
                          onChange={(e) => setFilterGroup(e.target.value)}
                          className="bg-transparent text-text-main font-bold text-xs outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-primary rounded min-h-[44px]"
                        >
                          <option value="all">كل الواجبات</option>
                          <option value="open_only">🌍 مفتوح لأي اسم</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              🏫 {g.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {assignmentsLastRefreshedMs > 0 && (
                        <span className="text-[11px] text-text-muted tabular-nums">
                          آخر تحديث: {new Date(assignmentsLastRefreshedMs).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                      {refreshError && (
                        <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          ⚠ {refreshError}
                        </span>
                      )}
                      {pollingUnavailable && !refreshError && (
                        <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          ⚠ التحديث التلقائي متعذر حالياً — دوس "تحديث" للمحاولة يدوياً
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => loadAllAssignments(true)}
                        disabled={loadingResults}
                        className="px-3 py-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-xs font-bold text-text-main flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingResults ? 'animate-spin' : ''}`} />
                        <span>{loadingResults ? 'جاري التحديث...' : 'تحديث'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('create')}
                        className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center gap-1 cursor-pointer shadow-xs min-h-[44px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إنشاء واجب</span>
                      </button>
                    </div>
                  </div>

                  {filteredAssignments.length === 0 ? (
                    <div className="bg-surface-hover/40 border border-surface-border rounded-xl p-8 text-center space-y-3">
                      <Trophy className="w-10 h-10 text-text-muted mx-auto opacity-50" />
                      <h4 className="text-sm font-bold text-text-main">لا يوجد واجبات منشأة في هذه القائمة</h4>
                      <p className="text-xs text-text-muted">
                        اضغط على «إنشاء واجب» للبدء وتوزيع التدريبات التفاعلية على طلابك
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('create')}
                        className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs cursor-pointer shadow-xs inline-flex items-center gap-1.5 min-h-[44px]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إنشاء أول واجب تفاعلي</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredAssignments.map((hw) => {
                        const shareUrl = buildHomeworkShareUrl(hw, vercelDomain);
                        const isGroupHw = resolveAssignmentAudienceMode(hw) === 'group';
                        const completedCount = hw.completedStudentsCount ?? hw.submissionCount ?? 0;
                        const inProgressCount = hw.inProgressStudentsCount ?? hw.inProgressCount ?? 0;
                        const totalAssigned = hw.assignedStudentsCount ?? hw.totalAssignedCount ?? 0;
                        const notStartedCount = isGroupHw
                          ? Math.max(0, totalAssigned - completedCount - inProgressCount)
                          : 0;
                        const avgAcc = hw.avgAccuracy || 0;

                        return (
                          <div
                            key={hw.id}
                            className="bg-surface border border-surface-border hover:border-primary/40 rounded-xl p-4 transition-all space-y-3 shadow-xs relative overflow-hidden group"
                          >
                            {/* Card Header & Title */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h4 className="text-sm font-bold text-text-main group-hover:text-primary transition-colors truncate">
                                    {hw.title}
                                  </h4>
                                  {hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw) ? (
                                    <span className="text-[10px] font-black text-amber-600 dark:text-amber-400">
                                      · 🔒 مغلق
                                    </span>
                                  ) : null}
                                  {hw.cloudSynced !== false ? (
                                    <span title="متزامن سحابياً مع Firestore" className="text-emerald-500 shrink-0">
                                      <Cloud className="w-3.5 h-3.5" />
                                    </span>
                                  ) : (
                                    <span title="محفوظ محلياً (بانتظار المزامنة السحابية)" className="text-amber-500 shrink-0">
                                      <CloudOff className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-text-muted truncate">
                                  {hw.setSnapshot?.title || 'مجموعة الكلمات'}
                                </p>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditAssignment(hw)}
                                  className="p-1.5 rounded-lg text-text-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                                  title="تعديل عنوان وإعدادات الواجب" aria-label="تعديل عنوان وإعدادات الواجب"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={togglingActiveId === hw.id}
                                  onClick={() => handleToggleAssignmentActive(hw)}
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw)
                                      ? 'text-amber-500 hover:bg-emerald-500/10 hover:text-emerald-500'
                                      : 'text-text-muted hover:text-amber-500 hover:bg-amber-500/10'
                                  } min-h-[44px] min-w-[44px] inline-flex items-center justify-center`}
                                  title={
                                    hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw)
                                      ? 'إعادة فتح الواجب للطلاب'
                                      : 'إغلاق الواجب مؤقتاً'
                                  } aria-label={
                                    hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw)
                                      ? 'إعادة فتح الواجب للطلاب'
                                      : 'إغلاق الواجب مؤقتاً'
                                  }
                                >
                                  {hw.isActive === false || hw.status === 'closed' || isHomeworkAutoClosedByDeadline(hw) ? (
                                    <Unlock className="w-3.5 h-3.5" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmHw(hw)}
                                  className="p-1.5 rounded-lg text-text-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                                  title="حذف الواجب نهائياً" aria-label="حذف الواجب نهائياً"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Unboxed Metadata (Zero-Pill Rule) */}
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted pt-0.5 tabular-nums">
                              {isGroupHw ? (
                                <span className="flex items-center gap-1 text-primary font-bold">
                                  <Building2 className="w-3 h-3" />
                                  <span>{hw.groupName || 'جروب معين'}</span>
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-bold">
                                  <Globe className="w-3 h-3" />
                                  <span>مفتوح لأي اسم</span>
                                </span>
                              )}
                              <span>·</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                ✓ {completedCount}{isGroupHw && totalAssigned > 0 ? `/${totalAssigned}` : ''} مكتمل
                              </span>
                              {inProgressCount > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                                    {inProgressCount} يحل الآن
                                  </span>
                                </>
                              )}
                              {isGroupHw && totalAssigned > 0 && notStartedCount > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{notStartedCount} لم يبدأ</span>
                                </>
                              )}
                              {(completedCount > 0 || inProgressCount > 0) && (
                                <>
                                  <span>·</span>
                                  <span className="font-bold text-text-main">
                                    🎯 {avgAcc}% دقة
                                  </span>
                                </>
                              )}
                            </div>

                            {/* Action Buttons Bar */}
                            <div className="pt-2 border-t border-surface-border flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(shareUrl, hw.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-text-main font-bold text-xs flex items-center gap-1 cursor-pointer min-h-[44px]"
                                >
                                  {copiedId === hw.id ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-500" /> تم النسخ
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" /> نسخ الرابط
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const groupText = hw.groupName ? ` [${hw.groupName}]` : '';
                                    const msg = `🇩🇪 *واجب الألماني التفاعلي (Glück Lernstudio)*${groupText}\n📚 *${hw.title}*\n\nيرجى فتح الرابط لبدء حل الواجب:\n${shareUrl}`;
                                    window.open(buildWhatsAppUrl(undefined, msg), '_blank', 'noopener,noreferrer');
                                  }}
                                  className="p-1.5 rounded-lg bg-surface-hover hover:bg-surface border border-surface-border text-emerald-600 dark:text-emerald-400 cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                                  title="فتح واتساب برسالة الواجب" aria-label="فتح واتساب برسالة الواجب"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleOpenDetails(hw.id, hw)}
                                className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center gap-1 cursor-pointer shadow-xs active:scale-95 min-h-[44px]"
                              >
                                <BarChart3 className="w-3.5 h-3.5" />
                                <span>متابعة الطلاب ({completedCount + inProgressCount})</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Preserved Historical Submissions for Deleted Assignments */}
                  {preservedDeletedGroups.length > 0 && (
                    <div className="border-t border-surface-border pt-3 space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowArchivedResults((prev) => !prev)}
                        className="w-full px-3 py-2 rounded-xl bg-surface-hover hover:bg-surface border border-surface-border text-xs font-bold text-text-main flex items-center justify-between cursor-pointer min-h-[44px]"
                      >
                        <span className="flex items-center gap-2">
                          <BarChart3 className="w-3.5 h-3.5 text-primary" />
                          <span>
                            نتائج واجبات محذوفة محفوظة ({preservedDeletedGroups.length})
                          </span>
                        </span>
                        <span className="text-[11px] text-text-muted">
                          {showArchivedResults ? 'إخفاء' : 'عرض السجلات التاريخية'}
                        </span>
                      </button>

                      {showArchivedResults && (
                        <div className="space-y-2">
                          {preservedDeletedGroups.map((grp) => (
                            <div
                              key={grp.assignmentMeta.id}
                              className="p-3 rounded-xl bg-surface border border-surface-border space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h5 className="text-xs font-bold text-text-main">
                                    {grp.assignmentMeta.title}
                                  </h5>
                                  <p className="text-[11px] text-text-muted">
                                    حُذف في{' '}
                                    {new Date(grp.assignmentMeta.deletedAt).toLocaleDateString('ar-EG')} ·{' '}
                                    {grp.submissions.length} تسليم محفوظ
                                  </p>
                                </div>
                              </div>
                              <div className="space-y-1 max-h-40 overflow-y-auto">
                                {grp.submissions.map((sub) => (
                                  <div
                                    key={sub.id}
                                    className="px-2.5 py-1.5 rounded-lg bg-surface-hover/60 border border-surface-border flex items-center justify-between text-xs tabular-nums"
                                  >
                                    <span className="font-bold text-text-main truncate">
                                      {sub.studentName} (#{sub.attemptNumber || 1})
                                    </span>
                                    <span className="text-text-muted">
                                      {sub.correctAnswersCount ?? sub.score ?? 0}/{sub.totalQuestions} ·{' '}
                                      <strong className="text-primary">
                                        {sub.scorePercentage ?? sub.accuracyPercent ?? sub.accuracy ?? 0}%
                                      </strong>
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>
          )}

        </div>

      </div>

      {/* Edit Assignment Metadata Modal */}
      {editingHw && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditAssignment}
            className="bg-surface border border-surface-border rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-surface-border pb-2.5">
              <h3 className="text-sm font-black text-text-main flex items-center gap-1.5">
                <Edit3 className="w-4 h-4 text-primary" />
                <span>تعديل إعدادات الواجب</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingHw(null)}
                aria-label="إغلاق"
                className="p-1 rounded-lg text-text-muted hover:text-text-main cursor-pointer min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1" htmlFor="ls-hw-8">عنوان الواجب:</label>
                <input id="ls-hw-8"
                  type="text"
                  value={editHwTitle}
                  onChange={(e) => setEditHwTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main outline-none focus:border-primary min-h-[44px]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-text-main mb-1" htmlFor="ls-hw-9">عدد المحاولات للطالب:</label>
                <select id="ls-hw-9"
                  value={editHwMaxAttempts}
                  onChange={(e) => setEditHwMaxAttempts(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main outline-none focus:border-primary cursor-pointer min-h-[44px]"
                >
                  <option value={0}>♾️ مفتوح (تحسين الدرجة)</option>
                  <option value={1}>1️⃣ محاولة واحدة فقط (امتحان)</option>
                  <option value={2}>2️⃣ محاولتان كحد أقصى</option>
                  <option value={3}>3️⃣ 3 محاولات كحد أقصى</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-text-main mb-1" htmlFor="ls-hw-10">آخر موعد للتسليم (اختياري):</label>
                <input id="ls-hw-10"
                  type="date"
                  value={editHwDeadline}
                  onChange={(e) => setEditHwDeadline(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-hover border border-surface-border text-xs font-bold text-text-main outline-none focus:border-primary min-h-[44px]"
                />
                <p className="text-[10px] text-text-muted mt-1">الواجب يبقى مفتوحاً حتى نهاية هذا اليوم. اتركه فارغاً لإلغاء الموعد.</p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={isSavingHwEdit}
                className="flex-1 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs cursor-pointer shadow-xs min-h-[44px]"
              >
                {isSavingHwEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
              <button
                type="button"
                disabled={isSavingHwEdit}
                onClick={() => setEditingHw(null)}
                className="flex-1 py-2 rounded-xl bg-surface-hover hover:bg-surface border border-surface-border text-text-main font-bold text-xs cursor-pointer min-h-[44px]"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmHw && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-surface-border rounded-2xl p-6 max-w-md w-full text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center justify-center mx-auto text-xl">
              <Trash2 className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-text-main">حذف الواجب نهائياً؟</h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                هل أنت متأكد من حذف الواجب <span className="text-rose-500 font-bold">"{deleteConfirmHw.title}"</span>؟
                سيتم إيقاف رابط المشاركة وإزالة بطاقة الواجب مع الاحتفاظ بسجلات ودرجات الطلاب التاريخية في التقارير.
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteAssignment}
                className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-xs transition-colors min-h-[44px]"
              >
                {isDeleting ? 'جاري الحذف...' : 'نعم، احذف الواجب'}
              </button>

              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmHw(null)}
                className="flex-1 py-2 rounded-xl bg-surface-hover hover:bg-surface border border-surface-border text-text-main font-bold text-xs cursor-pointer min-h-[44px]"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

    </DrillInPageShell>
  );
};
