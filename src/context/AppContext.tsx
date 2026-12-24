import { DEFAULT_FINANCE_CATEGORIES } from "../data/defaultFinanceCategories";
import { DEFAULT_LERNSTUDIO_SETS } from "../data/defaultLernstudioSets";
import { applyAccentToDocument } from '../utils/colorUtils';
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { LernstudioSet, LernstudioGameResult } from '../types/lernstudio';
import { 
  TeacherProfile, Group, Student, Lesson, PaymentRecord, NotificationItem, 
  LessonReport, StudentDocument, PaymentStatus, LessonStatus, AttendanceStatus, HomeworkStatus, SyncStatus, BackupData, BackupIntegrityReport, StudentPaymentDetail, AppLanguage, AccentColor, RecentlyDeletedData, PurgedRecordTombstone, ActiveLessonSession,
  InspirationSettings, InspirationMessage, InspirationFrequency, InspirationDisplayMethod, InspirationSource,
  NotificationSettings, ScheduledNotificationItem, TeacherSettingsRecord, SyncCycleReport, PendingOutboxSummary, SyncHistoryEntry,
  CertificateRecord, HodGermanStudent, Complaint, StudentActionPlan, VisitRecord, SchoolNote,
  FinanceAccount, FinanceCategory, FinanceTransaction, FinanceRecurring, FinanceInstallment, FinanceNotification,
  TodoItem, PaymentPlanType, AICertificateBackground,
  GroupWeeklySession, ZoomMeetingRecord, ZoomMeetingHistory, GrainRecordingMatch,
  P2pHostStartResult, PresenceRoomState
} from '../types';
import { recalculateAllAccountBalances, computeAccountBalance, shouldSettlePendingCycleRecord, splitPaymentAcrossLessons, resolveFinanceAccountId, resolveFinanceTransactionAccountId, sanitizeFinanceAccountNumber, sanitizeFinanceAccountNumbers, canDeleteFinanceAccount, ensureLiveDefaultFinanceAccount, financeAccountTypeCurrencyLock, recomputeInstallmentRemainingAmount, installmentStatusForRemaining, isBalanceAdjustmentTransaction, investmentCapitalAfterDelta, appendPaymentHistory } from '../services/financeService';
import { scheduleFinanceSnapshotPublish } from '../services/financeSnapshotService';
import { maybeScheduleFinanceSnapshot } from '../services/financeSnapshotAuthTrigger';
import { 
  clearActiveLessonNotification, getPendingScheduledNotifications, 
  cancelScheduledNotification, cancelAllScheduledNotifications, rebuildAllNotificationSchedules,
  sendSystemNotification, scheduleSnoozedLessonAlarm, cancelDeliveredLessonNotifications, getCairoNowParts
} from '../services/notificationService';
import { App as CapacitorApp } from '@capacitor/app';
import { storage, recordStoragePersistenceFailure } from '../services/storageService';
import { captureWipePreservedBackups, restoreWipePreservedBackups, getSanitizeCorruptKeys } from '../services/dataSanitizer';
import { getStudentCyclePricing, calculateEstimatedPastDate, sanitizePaymentLessonDates, allocateAdvancePaymentFifo, buildMovedStudentRecord, recalculatePendingPaymentsForGroupPriceChange, buildCyclePaymentId, cleanInvented200FeesForLesson, convertPaidOnZeroEntriesToPending, formatPaymentLessonDateLabel, linkPaidLessonsToAdvanceCredit, shouldSkipFallbackPaymentMatch, removeStudentPaymentFromLessons, calculateDuePaymentCycles, selectDueCycleForQuickPay, isLessonBeforeStudentJoinedGroup, computeProratedFirstCycleAmountDue, resolveCycleBundleSize, planStartupIncomeReconcile, hasExplicitCustomStudentPlan, shouldRepairPendingRecordBundle, isQuickPayableRecord, resolveMarkCycleRecordScope, freshShareBundleSize, normalizeRecordedToken, enrichStudentsWithPackageProgress } from '../utils/paymentUtils';
import { compressPageImageFile } from '../shared/lernstudioPageImageStore';
import { GlobalToast } from '../shared/components/GlobalToast';
import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence, getAlternatingWeek, buildProjectedSlotTombstones, projectStandingGroupSlotsForDate, syncStudentRecurrenceOnGroupFlip, alignStudentRecurrenceForGroup, findStandingConflictedSlots, normalizeDayToDisplay, isSweepableStaleAutoLesson, isStandingSlotLesson } from '../utils/scheduleUtils';
import { IMAGE_DECODE_MAX_EDGE_PX, IMAGE_DECODE_MAX_PIXELS, STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES, isImageDimensionsTooLargeError, isStudentDocumentImageRawSizeValid } from '../utils/fileImportGuards';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate, parseTime, isValidTimeString } from '../utils/timeUtils';
import { getPrunedLessonIds, addPrunedLessonIds, setPrunedLessonIds, PRUNED_LESSON_IDS_CHANGED_EVENT, executeLessonCleanup, analyzeLessonCleanup, formatLocalDateStr, LAST_CLEANUP_DATE_KEY, PRUNED_LESSONS_BACKUP_KEY, recordLastAutoCleanupSummary, repairFutureAutoLessonTombstones, repairFutureAutoLessonTombstonesFromStorage, isTombstonedLessonStillPrunable } from '../services/lessonCleanupService';
import { isPendingStatus, areDuplicateLessons, deduplicateLessonList, deduplicateLessonsById, detectLostLessonSave, deduplicatePaymentsList, checkOverlap, checkOverlapIncludingSameGroup, isHistoricalOrLockedLesson, isSurvivingSameGroupLesson, isReplaceableStaleAutoLesson, groupScheduleChangedAt, isHandledLessonForSlotTimes, getGroupCycleInfo, calculateSequentialSessionNumber, resolveLessonCycleNumber, assignSessionNumberForNewLesson, getLessonSessionNumber, buildGroupCycleAnchorFields, buildPreservedAnchorFieldsForBareStartingChange, compareLessonsChronologically, resequenceScheduledLessonsAfterChange, isGroupPerLesson, resolveDefaultGrade, shouldRetainLessonInActiveWindow, findInvalidBiweeklyAutoLessons, buildLessonSlotSet, buildBlockedLessonSlotSet, makeLessonSlotKey, normalizeTime, stripAbsentStudentGradesFromReport, isEffectivelyOfflineLesson, isSelectableGroup, isFutureLessonOfDeletedStudent } from '../utils/lessonUtils';
import { findDuplicateNameInGroup, findMoveDuplicateConflict, hasTrashBatchStamp, filterTrashBatch, selectGroupArchiveRestoreBatch, normalizeStudentNameForGuard } from '../utils/studentGroupGuards';
import { normalizeExtraGroupIds, promoteExtraGroupAfterPrimaryLoss } from '../utils/studentGroups';
import { filterActiveLessonsList, mergeLessonListsMonotonically, normalizeStudentPaymentsForLesson } from '../services/lessonPersistenceEngine';
// DIAG-FLIP (temporary): diagnostic logging for the lesson flip-back bug —
// observation only, zero behavior change. See src/utils/diagFlipLog.ts.
import { appendLessonDeletionAudit, classifyLessonDeletionAudit, LESSON_DELETION_AUDIT_KEY, lessonDeletionReasonLabel } from '../utils/lessonDeletionAudit';
import { findMissingStandingLessons, takeUntoastedHealedLessons } from '../utils/missingStandingLessons';
import { diagFlipLog, diagFlipMergeDecisions, diagFlipRefAssign, diagFlipScanDuplicates, diagFlipShortId, diagFlipStorageOp } from '../utils/diagFlipLog';
import { arTranslations } from '../i18n/translationsAr';
import type { TranslationKey } from '../i18n/translationTypes';
import { interpolateTranslation, cleanLegacyPlaceholderNote, TranslationParams } from '../utils/translationParams';
import { syncTodayLessonsToWidget } from '../services/widgetService';
import { runSyncMigration } from '../services/sync/syncMigration';
import { trackLocalMutation, trackLocalDeletion, getActiveRecords, detectLocalOriginPlatform } from '../services/sync/mutationTracker';
import { hydrateVerbGroupSet } from '../shared/verbGroupSync';
import { normalizeLernstudioSet, stripHeavyGrammarMediaForSync } from '../shared/grammarEngine';
import { SyncDataSource, runSyncMergeExclusive } from '../services/sync/syncOrchestrator';
import { calculatePendingOutbox } from '../services/sync/deltaBuilder';
import { startLocalServer, regeneratePairingPin } from '../services/sync/localServer';
import { sanitizeSyncStateForStorage } from '../services/sync/syncMigration';
import { connectivityEngine } from '../services/sync/connectivityEngine';
import { presenceService } from '../services/sync/presenceService';
import { presenceRoom, unpinPresenceKey } from '../services/sync/presenceRoom';
import { rediscoverPairedPeers, startRediscoveryLoop } from '../services/sync/discoveryService';
import { autoSyncEngine } from '../services/sync/autoSyncEngine';
import { createRevisionCounterCoalescer } from '../services/sync/revisionCounterCoalescer';
import { syncHistoryService } from '../services/sync/syncHistoryService';
import { syncEventQueue } from '../services/sync/syncEventQueue';
import { applyRestoreSyncSafeguards } from '../services/sync/backupSafetyService';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import {
  collectLessonGrainRecordingIds,
  hasAnyRecordingMirror
} from '../shared/recordingMirrors';
import { getAllAIBackgroundsIncludingDeleted } from '../utils/aiBackgroundUtils';
import { readMergedPickerNames, writeSyncedPickerNames } from '../utils/pickerNamesUtils';
import { SyncStateMetadata, PairedPeer, DevicePresenceState, SyncConnectionState } from '../types';

import { 
  INITIAL_TEACHER_PROFILE, INITIAL_GROUPS, INITIAL_STUDENTS, 
  INITIAL_LESSONS, INITIAL_PAYMENT_RECORDS, INITIAL_NOTIFICATIONS,
  INITIAL_INSPIRATION_SETTINGS, INITIAL_INSPIRATION_MESSAGES,
  DEFAULT_NOTIFICATION_SETTINGS,
  INITIAL_TODOS, INITIAL_CERTIFICATES, INITIAL_SCHOOL_NOTES,
  INITIAL_HOD_STUDENTS, INITIAL_HOD_VISITS, INITIAL_HOD_ACTION_PLANS, INITIAL_HOD_COMPLAINTS,
  INITIAL_FINANCE_TRANSACTIONS, INITIAL_FINANCE_ACCOUNTS, INITIAL_FINANCE_RECURRING, INITIAL_FINANCE_INSTALLMENTS, INITIAL_FINANCE_NOTIFICATIONS
} from '../data/initialData';

import { alarmAudioService } from '../services/alarmAudioService';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
// Bundle team C (2026-12-23): backupEngine (~700 KB of sanitizers and
// synonym tables) is only needed by the three async backup paths
// below (performBackup / importBackupFile / exportBackupFile), so it
// loads as its own chunk on first backup use instead of being parsed
// in the entry chunk on every cold start.
const loadBackupEngine = () => import('../utils/backupEngine');
import { collectDispatchedSentState, restoreDispatchedSentState, pruneStaleDispatchedSentState } from '../utils/whatsappQueueUtils';
import {
  collectBackupLocalState, restoreBackupLocalState,
  captureBackupLocalStateExact, restoreBackupLocalStateExact
} from '../services/backupLocalState';
import { replaceRestoreCollection } from '../utils/restorePointUtils';
import { clearAllWidgetData, syncAllWidgetsToNative } from '../services/widgetService';
import { saveToPhoneSubfolderAndRegister, shareFileNative, getDownloadedFilesRegistry, toDownloadedFileSyncMeta, mergeDownloadedFilesMetadata, saveDownloadedFilesRegistry } from '../services/downloadedFilesService';
import { collectIntegrationSyncState, applyIntegrationSyncState, INTEGRATION_SYNC_CHANGED_EVENT } from '../services/integrationSyncState';
import { getCachedMirrorProviderLocally, cacheMirrorProviderLocally, MIRROR_PROVIDER_CHANGED_EVENT } from '../shared/mirrorSettings';
import type { MirrorProvider } from '../shared/mirrorSettings';
import { DEFAULT_AUTO_BACKUP_PREFS, type AutoBackupPrefs } from '../types';
import { clampBottomNavTabCount, BOTTOM_NAV_TAB_COUNT_DEFAULT, BOTTOM_NAV_TAB_COUNT_KEY } from '../utils/bottomNavTabs';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { DEFAULT_ZOOM_TIMEZONE, reconcileGroupWeeklySessions, resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';
import { hasArabicText, toEnglishGroupName, englishizeGroupNames, normalizeSearchText } from '../utils/nameUtils';

// ---------------------------------------------------------------------------
// Bundle team E (2026-12-23): AppContext static-import cuts.
// zoomService, grainService (and grainSummaryComposer behind it),
// lernstudioGameResults, mergeEngine, homeworkStorageSync,
// calendarSyncService, firebaseCloudSync and parentPortalService are
// no longer statically imported here, so Vite emits them as lazy
// chunks instead of parsing them in the entry chunk on every cold
// start. Each module loads on demand (async paths await its loader;
// the provider also preloads the sync-critical ones on idle after
// first paint). Sync call sites keep their exact names/signatures via
// the wrappers below: once loaded they delegate verbatim; before the
// chunk arrives (or if it fails) they fail closed — no write, no
// merge, no claim — and trigger the load. backupEngine is NOT done
// here: bundle team C already converted it (verified in
// .bundle-c-20261223), so E leaves that hunk to C to avoid a duplicate.
// ---------------------------------------------------------------------------
type ZoomServiceModule = typeof import('../services/zoomService');
type GrainServiceModule = typeof import('../services/grainService');
type LernstudioGameResultsModule = typeof import('../shared/lernstudioGameResults');
type MergeEngineModule = typeof import('../services/sync/mergeEngine');
type HomeworkStorageSyncModule = typeof import('../shared/homeworkStorageSync');
type CalendarSyncServiceModule = typeof import('../services/calendarSyncService');
type FirebaseCloudSyncModule = typeof import('../shared/firebaseCloudSync');
type ParentPortalServiceModule = typeof import('../shared/parentPortalService');
type ZoomPersistenceVerificationResult = import('../services/zoomService').ZoomPersistenceVerificationResult;

const makeLazyModule = <M,>(load: () => Promise<M>) => {
  let loaded: M | null = null;
  let promise: Promise<M> | null = null;
  const loadModule = (): Promise<M> => {
    if (!promise) {
      promise = load()
        .then((m) => { loaded = m; return m; })
        .catch((err) => { promise = null; throw err; });
    }
    return promise;
  };
  return {
    load: loadModule,
    peek: (): M | null => loaded,
    // Fire-and-forget warm-up for sync call sites; failures stay
    // fail-closed in the wrappers and the next call retries.
    warm: (): void => { void loadModule().catch(() => undefined); },
  };
};

const zoomServiceLazy = makeLazyModule<ZoomServiceModule>(() => import('../services/zoomService'));
const grainServiceLazy = makeLazyModule<GrainServiceModule>(() => import('../services/grainService'));
const lernstudioGameResultsLazy = makeLazyModule<LernstudioGameResultsModule>(() => import('../shared/lernstudioGameResults'));
const mergeEngineLazy = makeLazyModule<MergeEngineModule>(() => import('../services/sync/mergeEngine'));
const homeworkStorageSyncLazy = makeLazyModule<HomeworkStorageSyncModule>(() => import('../shared/homeworkStorageSync'));
const calendarSyncServiceLazy = makeLazyModule<CalendarSyncServiceModule>(() => import('../services/calendarSyncService'));
const firebaseCloudSyncLazy = makeLazyModule<FirebaseCloudSyncModule>(() => import('../shared/firebaseCloudSync'));
const parentPortalServiceLazy = makeLazyModule<ParentPortalServiceModule>(() => import('../shared/parentPortalService'));

// --- zoomService wrappers ---
const loadZoomUiMeta = (): ReturnType<ZoomServiceModule['loadZoomUiMeta']> => {
  const m = zoomServiceLazy.peek();
  if (m) return m.loadZoomUiMeta();
  zoomServiceLazy.warm();
  return {
    defaultTimezone: DEFAULT_ZOOM_TIMEZONE,
    connected: false,
    hasCredentials: false,
    maskedAccountId: null,
    maskedClientId: null,
    planType: 'unknown',
    isBasicPlan: false,
    maxMeetingMinutes: null,
    hostEmail: null,
    lastTestedAt: null,
    lastMigrationAt: null,
    lastError: null,
  };
};
const sanitizeZoomRecordForStorage = <T,>(item: T): T => {
  const m = zoomServiceLazy.peek();
  if (m) return m.sanitizeZoomRecordForStorage(item);
  zoomServiceLazy.warm();
  // Fail closed for persistence: zoom persist effects below await the
  // chunk before writing, so an unsanitized record is never stored.
  return item;
};
const persistZoomWorkspaceDurably = (
  snapshot: Parameters<ZoomServiceModule['persistZoomWorkspaceDurably']>[0]
): Promise<ZoomPersistenceVerificationResult> =>
  zoomServiceLazy.load()
    .then((m) => m.persistZoomWorkspaceDurably(snapshot))
    .catch((err) => ({
      ok: false,
      verified: false,
      error: err instanceof Error ? err.message : 'zoomService chunk failed to load',
    }));
const autoSyncPendingZoomSessions = (
  params: Parameters<ZoomServiceModule['autoSyncPendingZoomSessions']>[0]
): ReturnType<ZoomServiceModule['autoSyncPendingZoomSessions']> =>
  zoomServiceLazy.load().then((m) => m.autoSyncPendingZoomSessions(params));
const mergeAutoSyncRowsPreservingNewerLocal = <T extends { id: string; updatedAt?: number }>(
  resultRows: T[],
  currentRows: T[],
  startRowIds: ReadonlySet<string>
): { rows: T[]; preservedIds: string[] } => {
  const m = zoomServiceLazy.peek();
  if (m) return m.mergeAutoSyncRowsPreservingNewerLocal(resultRows, currentRows, startRowIds);
  zoomServiceLazy.warm();
  // Fail closed: keep current local rows untouched rather than
  // wholesale-replacing them with the pre-edit snapshot.
  return { rows: currentRows, preservedIds: [] };
};

// --- grainService wrappers (grainSummaryComposer rides behind it) ---
const GRAIN_LIBRARY_CHANGED_EVENT = 'gluck-grain-library-changed';
const loadRemovedGrainLibraryIds = (): string[] => {
  const m = grainServiceLazy.peek();
  if (m) return m.loadRemovedGrainLibraryIds();
  grainServiceLazy.warm();
  return [];
};
const addRemovedGrainLibraryIds = (ids: Iterable<string>): boolean => {
  const m = grainServiceLazy.peek();
  if (m) return m.addRemovedGrainLibraryIds(ids);
  const list = Array.from(ids);
  void grainServiceLazy.load().then((mod) => mod.addRemovedGrainLibraryIds(list)).catch(() => undefined);
  return false;
};
const loadGrainRemovedLibraryState = (): ReturnType<GrainServiceModule['loadGrainRemovedLibraryState']> => {
  const m = grainServiceLazy.peek();
  if (m) return m.loadGrainRemovedLibraryState();
  grainServiceLazy.warm();
  return {};
};
const applyGrainRemovedLibraryState = (
  incoming: Parameters<GrainServiceModule['applyGrainRemovedLibraryState']>[0]
): boolean => {
  const m = grainServiceLazy.peek();
  if (m) return m.applyGrainRemovedLibraryState(incoming);
  void grainServiceLazy.load().then((mod) => mod.applyGrainRemovedLibraryState(incoming)).catch(() => undefined);
  return false;
};
const loadGrainGroupLearningRecords = (
  activeGroups?: Parameters<GrainServiceModule['loadGrainGroupLearningRecords']>[0]
): ReturnType<GrainServiceModule['loadGrainGroupLearningRecords']> => {
  const m = grainServiceLazy.peek();
  if (m) return m.loadGrainGroupLearningRecords(activeGroups);
  grainServiceLazy.warm();
  return [];
};
const saveGrainGroupLearningRecords = (
  records: Parameters<GrainServiceModule['saveGrainGroupLearningRecords']>[0],
  activeGroups?: Parameters<GrainServiceModule['saveGrainGroupLearningRecords']>[1]
): ReturnType<GrainServiceModule['saveGrainGroupLearningRecords']> => {
  const m = grainServiceLazy.peek();
  if (m) return m.saveGrainGroupLearningRecords(records, activeGroups);
  void grainServiceLazy.load()
    .then((mod) => mod.saveGrainGroupLearningRecords(records, activeGroups))
    .catch(() => undefined);
  return records;
};
const sanitizeGrainGroupLearningRecord = (
  raw: any,
  activeGroups?: Parameters<GrainServiceModule['sanitizeGrainGroupLearningRecord']>[1]
): ReturnType<GrainServiceModule['sanitizeGrainGroupLearningRecord']> => {
  const m = grainServiceLazy.peek();
  if (m) return m.sanitizeGrainGroupLearningRecord(raw, activeGroups);
  grainServiceLazy.warm();
  return null;
};
const loadGrainIntegrationMeta = (): ReturnType<GrainServiceModule['loadGrainIntegrationMeta']> => {
  const m = grainServiceLazy.peek();
  if (m) return m.loadGrainIntegrationMeta();
  grainServiceLazy.warm();
  // Fail closed: triggerBackgroundGrainFetch awaits the chunk first;
  // any other early read sees "not connected" and does nothing.
  return { connected: false, enabled: false } as ReturnType<GrainServiceModule['loadGrainIntegrationMeta']>;
};
const syncGrainRecordingsIncrementally = (
  options: Parameters<GrainServiceModule['syncGrainRecordingsIncrementally']>[0]
): ReturnType<GrainServiceModule['syncGrainRecordingsIncrementally']> =>
  grainServiceLazy.load().then((m) => m.syncGrainRecordingsIncrementally(options));

// --- lernstudioGameResults wrappers ---
const LERNSTUDIO_GAME_RESULTS_STORAGE_KEY = 'dl_lernstudio_game_results';
const loadLernstudioGameResults = (): ReturnType<LernstudioGameResultsModule['loadLernstudioGameResults']> =>
  lernstudioGameResultsLazy.load().then((m) => m.loadLernstudioGameResults());
const mergeLernstudioGameResults = (
  local: Parameters<LernstudioGameResultsModule['mergeLernstudioGameResults']>[0],
  incoming: Parameters<LernstudioGameResultsModule['mergeLernstudioGameResults']>[1]
): ReturnType<LernstudioGameResultsModule['mergeLernstudioGameResults']> => {
  const m = lernstudioGameResultsLazy.peek();
  if (m) return m.mergeLernstudioGameResults(local, incoming);
  lernstudioGameResultsLazy.warm();
  // Fail closed: keep local results; the sync apply path awaits the
  // chunk first, so this only guards an early sync save.
  return Array.isArray(local) ? local : [];
};
const sanitizeLernstudioGameResult = (
  raw: Parameters<LernstudioGameResultsModule['sanitizeLernstudioGameResult']>[0]
): ReturnType<LernstudioGameResultsModule['sanitizeLernstudioGameResult']> => {
  const m = lernstudioGameResultsLazy.peek();
  if (m) return m.sanitizeLernstudioGameResult(raw);
  lernstudioGameResultsLazy.warm();
  // Boot state keeps the raw saved rows until the mount effect
  // reloads them sanitized via loadLernstudioGameResults.
  return raw as ReturnType<LernstudioGameResultsModule['sanitizeLernstudioGameResult']>;
};

// --- mergeEngine wrappers ---
const mergeEntities: MergeEngineModule['mergeEntities'] = ((
  localArray: any[],
  incomingArray: any[],
  entityTypeNameOrOptions?: any
) => {
  const m = mergeEngineLazy.peek();
  if (m) return (m.mergeEntities as any)(localArray, incomingArray, entityTypeNameOrOptions);
  mergeEngineLazy.warm();
  // Fail closed: async restore/sync paths await the chunk first; an
  // early call keeps local data exactly as it is.
  return {
    merged: localArray,
    changed: false,
    createdCount: 0,
    updatedCount: 0,
    deletedCount: 0,
    conflicts: [],
    diff: { created: 0, updated: 0, deleted: 0, conflicts: 0 },
  };
}) as MergeEngineModule['mergeEntities'];
const mergeRecentlyDeleted = (
  localRec: Parameters<MergeEngineModule['mergeRecentlyDeleted']>[0],
  incomingRec: Parameters<MergeEngineModule['mergeRecentlyDeleted']>[1]
): ReturnType<MergeEngineModule['mergeRecentlyDeleted']> => {
  const m = mergeEngineLazy.peek();
  if (m) return m.mergeRecentlyDeleted(localRec, incomingRec);
  mergeEngineLazy.warm();
  return (localRec || incomingRec || {
    students: [], groups: [], lessons: [], sets: [], payments: [], purgedRecords: [],
  }) as ReturnType<MergeEngineModule['mergeRecentlyDeleted']>;
};
const mergePurgedTombstones = (
  localPurged: Parameters<MergeEngineModule['mergePurgedTombstones']>[0],
  incomingPurged: Parameters<MergeEngineModule['mergePurgedTombstones']>[1]
): ReturnType<MergeEngineModule['mergePurgedTombstones']> => {
  const m = mergeEngineLazy.peek();
  if (m) return m.mergePurgedTombstones(localPurged, incomingPurged);
  mergeEngineLazy.warm();
  return Array.isArray(localPurged) ? localPurged : [];
};
const mergeDismissedDashboardLessons = (
  localDismissed: Parameters<MergeEngineModule['mergeDismissedDashboardLessons']>[0],
  incomingDismissed: Parameters<MergeEngineModule['mergeDismissedDashboardLessons']>[1],
  isDelta?: boolean
): string[] => {
  const m = mergeEngineLazy.peek();
  if (m) return m.mergeDismissedDashboardLessons(localDismissed, incomingDismissed, isDelta);
  mergeEngineLazy.warm();
  return Array.isArray(localDismissed) ? localDismissed : [];
};
const enforcePurgedTombstonesOnWorkspace = <T extends Record<string, any>>(
  workspace: T,
  extraPurgedRecords?: Parameters<MergeEngineModule['enforcePurgedTombstonesOnWorkspace']>[1]
): T => {
  const m = mergeEngineLazy.peek();
  if (m) return (m.enforcePurgedTombstonesOnWorkspace as any)(workspace, extraPurgedRecords);
  mergeEngineLazy.warm();
  return workspace;
};
const isExplicitlyRestoredAfterPurge = (item: any, purgedTimeMs: number): boolean => {
  const m = mergeEngineLazy.peek();
  if (m) return m.isExplicitlyRestoredAfterPurge(item, purgedTimeMs);
  mergeEngineLazy.warm();
  return false;
};
const stampFieldTimestamps = <T extends Record<string, any>>(
  prevItem: T | undefined | null,
  nextItem: T,
  timestampMs?: number
): T => {
  const m = mergeEngineLazy.peek();
  if (m) return m.stampFieldTimestamps(prevItem, nextItem, timestampMs);
  mergeEngineLazy.warm();
  // Fail closed: the record itself (with updatedAt) still saves; only
  // per-field stamps wait for the chunk (preloaded on idle).
  return nextItem;
};
const parseTimestampMs = (val: any): number => {
  const m = mergeEngineLazy.peek();
  if (m) return m.parseTimestampMs(val);
  mergeEngineLazy.warm();
  return 0;
};

// --- homeworkStorageSync wrappers ---
const isAssignmentDeletedLocally = (assignmentId?: string | null, explicitUid?: string | null): boolean => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.isAssignmentDeletedLocally(assignmentId, explicitUid);
  homeworkStorageSyncLazy.warm();
  // Fail closed in restore filtering: treat as deleted until known.
  return true;
};
const markAssignmentDeletedLocally = (assignmentId: string, explicitUid?: string | null): void => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) { m.markAssignmentDeletedLocally(assignmentId, explicitUid); return; }
  void homeworkStorageSyncLazy.load()
    .then((mod) => mod.markAssignmentDeletedLocally(assignmentId, explicitUid))
    .catch(() => undefined);
};
const markShortIdRevokedLocally = (shortId?: string | null): void => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) { m.markShortIdRevokedLocally(shortId); return; }
  void homeworkStorageSyncLazy.load()
    .then((mod) => mod.markShortIdRevokedLocally(shortId))
    .catch(() => undefined);
};
const getDeletedAssignmentIds = (explicitUid?: string | null): Set<string> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getDeletedAssignmentIds(explicitUid);
  homeworkStorageSyncLazy.warm();
  return new Set<string>();
};
const getManualDeletedAssignmentIds = (explicitUid?: string | null): Set<string> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getManualDeletedAssignmentIds(explicitUid);
  homeworkStorageSyncLazy.warm();
  return new Set<string>();
};
const getRevokedShortIdsLocally = (): Set<string> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getRevokedShortIdsLocally();
  homeworkStorageSyncLazy.warm();
  return new Set<string>();
};
const getLocalAssignments = (
  explicitUid?: string | null
): ReturnType<HomeworkStorageSyncModule['getLocalAssignments']> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getLocalAssignments(explicitUid);
  homeworkStorageSyncLazy.warm();
  return [];
};
const getLocalSubmissions = (
  explicitUid?: string | null
): ReturnType<HomeworkStorageSyncModule['getLocalSubmissions']> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getLocalSubmissions(explicitUid);
  homeworkStorageSyncLazy.warm();
  return [];
};
const writeLocalAssignmentsForScope = (
  list: Parameters<HomeworkStorageSyncModule['writeLocalAssignmentsForScope']>[0],
  explicitUid?: string | null
): void => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) { m.writeLocalAssignmentsForScope(list, explicitUid); return; }
  void homeworkStorageSyncLazy.load()
    .then((mod) => mod.writeLocalAssignmentsForScope(list, explicitUid))
    .catch(() => undefined);
};
const writeLocalSubmissionsForScope = (
  list: Parameters<HomeworkStorageSyncModule['writeLocalSubmissionsForScope']>[0],
  explicitUid?: string | null
): void => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) { m.writeLocalSubmissionsForScope(list, explicitUid); return; }
  void homeworkStorageSyncLazy.load()
    .then((mod) => mod.writeLocalSubmissionsForScope(list, explicitUid))
    .catch(() => undefined);
};
const preserveLocalHomeworkRecordsOnSyncSave = <T extends { id: string }>(
  localRecords: T[],
  incomingRecords: T[]
): T[] => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.preserveLocalHomeworkRecordsOnSyncSave(localRecords, incomingRecords);
  homeworkStorageSyncLazy.warm();
  // Fail closed: keep every local record rather than dropping any.
  const incomingIds = new Set((incomingRecords || []).map((r) => r && r.id));
  return [...(incomingRecords || []), ...(localRecords || []).filter((r) => r && !incomingIds.has(r.id))];
};
const getAssignmentsStorageKey = (explicitUid?: string | null): string => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getAssignmentsStorageKey(explicitUid);
  homeworkStorageSyncLazy.warm();
  return '';
};
const getSubmissionsStorageKey = (explicitUid?: string | null): string => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getSubmissionsStorageKey(explicitUid);
  homeworkStorageSyncLazy.warm();
  return '';
};
// Hang hunt 2026-12-24: getLocalData's homework fingerprint reads
// these keys too. Same lazy-wrapper shape as above ('' until the
// module lands — the fingerprint then simply misses its cache).
const getDeletedAssignmentsStorageKey = (explicitUid?: string | null): string => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getDeletedAssignmentsStorageKey(explicitUid);
  homeworkStorageSyncLazy.warm();
  return '';
};
const getArchivedAssignmentsMetaKey = (explicitUid?: string | null): string => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getArchivedAssignmentsMetaKey(explicitUid);
  homeworkStorageSyncLazy.warm();
  return '';
};
// Literal copy of homeworkStorageSync's exported constant (a lazy
// peek at module init would always miss); keep in sync with it.
const UNAUTHENTICATED_HOMEWORK_SCOPE = 'local_unauthenticated';
const getCurrentHomeworkOwnerUid = (): string | null => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getCurrentHomeworkOwnerUid();
  homeworkStorageSyncLazy.warm();
  return null;
};
const getCurrentHomeworkOwnerEmail = (): string | null => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.getCurrentHomeworkOwnerEmail();
  homeworkStorageSyncLazy.warm();
  return null;
};
const canAccountClaimLegacyHomework = (
  hw: Parameters<HomeworkStorageSyncModule['canAccountClaimLegacyHomework']>[0],
  options: Parameters<HomeworkStorageSyncModule['canAccountClaimLegacyHomework']>[1]
): ReturnType<HomeworkStorageSyncModule['canAccountClaimLegacyHomework']> => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.canAccountClaimLegacyHomework(hw, options);
  homeworkStorageSyncLazy.warm();
  return { provableForTarget: false, belongsToDifferentAccount: false };
};
const sanitizeDocId = (rawId: string): string => {
  const m = homeworkStorageSyncLazy.peek();
  if (m) return m.sanitizeDocId(rawId);
  homeworkStorageSyncLazy.warm();
  return '';
};

// --- calendarSyncService wrappers ---
const getGoogleCalendarConnectionState = (): ReturnType<CalendarSyncServiceModule['getGoogleCalendarConnectionState']> => {
  const m = calendarSyncServiceLazy.peek();
  if (m) return m.getGoogleCalendarConnectionState();
  calendarSyncServiceLazy.warm();
  return { status: 'disconnected', accountEmail: null } as ReturnType<CalendarSyncServiceModule['getGoogleCalendarConnectionState']>;
};
const verifyOrSilentlyReauthorizeGoogleCalendar = (
  options?: Parameters<CalendarSyncServiceModule['verifyOrSilentlyReauthorizeGoogleCalendar']>[0]
): ReturnType<CalendarSyncServiceModule['verifyOrSilentlyReauthorizeGoogleCalendar']> =>
  calendarSyncServiceLazy.load().then((m) => m.verifyOrSilentlyReauthorizeGoogleCalendar(options));
const syncSessionsToGoogleCalendar = (
  params: Parameters<CalendarSyncServiceModule['syncSessionsToGoogleCalendar']>[0]
): ReturnType<CalendarSyncServiceModule['syncSessionsToGoogleCalendar']> =>
  calendarSyncServiceLazy.load().then((m) => m.syncSessionsToGoogleCalendar(params));

// --- firebaseCloudSync wrappers ---
const clearFirestoreLocalCacheForWipe = (): Promise<void> =>
  firebaseCloudSyncLazy.load().then((m) => m.clearFirestoreLocalCacheForWipe());
const getActiveCloudUser = (): ReturnType<FirebaseCloudSyncModule['getActiveCloudUser']> => {
  const m = firebaseCloudSyncLazy.peek();
  if (m) return m.getActiveCloudUser();
  firebaseCloudSyncLazy.warm();
  return null;
};
const subscribeTeacherAuth = (
  cb: Parameters<FirebaseCloudSyncModule['subscribeTeacherAuth']>[0]
): (() => void) => {
  const m = firebaseCloudSyncLazy.peek();
  if (m) return m.subscribeTeacherAuth(cb);
  let unsub: (() => void) | null = null;
  let cancelled = false;
  void firebaseCloudSyncLazy.load()
    .then((mod) => {
      if (cancelled) return;
      unsub = mod.subscribeTeacherAuth(cb);
    })
    .catch(() => undefined);
  return () => { cancelled = true; if (unsub) unsub(); };
};

// --- parentPortalService wrappers ---
const revokePortalAccessForArchivedStudent = (
  studentId: string,
  ownerUid?: string
): Promise<boolean> =>
  parentPortalServiceLazy.load()
    .then((m) => m.revokePortalAccessForArchivedStudent(studentId, ownerUid))
    .catch(() => false);
const revokePortalAccessForArchivedStudents = (
  studentIds: string[],
  ownerUid?: string
): Promise<string[]> =>
  parentPortalServiceLazy.load()
    .then((m) => m.revokePortalAccessForArchivedStudents(studentIds, ownerUid))
    .catch(() => []);

// Review23 Round11: legacy archived:true with status 'active'/unset
// is archived = does not exist, exactly like status:'archived'.
// Every archived-ness check in this file goes through this helper;
// archive/restore writes set/clear BOTH markers (normalizeArchivedUpdate
// at the updateStudent/updateGroup choke points, explicit archived
// true/false at the direct writes) so the two never drift apart again.
const isArchivedRecord = (x: any): boolean => !!x && (normalizeRecordedToken(x['status']) === 'archived' || x.archived === true || x.archived === 1 || ['true','yes','on','y','1','نعم','ايوه','أيوه'].includes(String(x.archived ?? '').trim().toLowerCase())); // R38 raw archived flag/status
const normalizeArchivedUpdate = (updates: any, existing: any): any => {
  if (!updates || typeof updates !== 'object') return updates;
  if (normalizeRecordedToken(updates.status) === 'archived' || (updates.status === undefined && updates.archived === true)) {
    return { ...updates, status: 'archived', archived: true };
  }
  if (normalizeRecordedToken(updates.status) === 'active' || (updates.status === undefined && updates.archived === false && isArchivedRecord(existing))) {
    return { ...updates, status: 'active', archived: false };
  }
  if (updates.status === undefined && updates.archived === false) {
    return { ...updates, archived: false };
  }
  return updates;
};

// Standing rule (2026-12-21): every group name is English. This wraps
// englishizeGroupNames for every groups ingress in this file: Arabic
// names convert (known students via certificateName/nameEn), distinct
// ids are never merged (a conversion landing on a live group's name
// gets a " (2)" suffix from englishizeGroupNames), pre-existing
// English names are left exactly as they are, and each converted
// group keeps its Arabic name in originalArabicName for undo/backup.
// candidateId marks a single incoming/renamed group whose FINAL name
// is already English (duplicate "(Kopie)", a converted rename): if it
// collides with another live group it suffixes here, because
// englishizeGroupNames only suffixes Arabic conversions. Returns the
// input array unchanged (same identity) when nothing converted.
const englishizeGroupsPreservingOriginal = (
  groups: Group[],
  students: Student[],
  candidateId?: string
): { groups: Group[]; changedIds: Set<string>; changes: Array<{ id: string; from: string; to: string }> } => {
  if (!Array.isArray(groups) || groups.length === 0) {
    return { groups, changedIds: new Set<string>(), changes: [] };
  }
  const { groups: converted, changes } = englishizeGroupNames(groups, students);
  let finalGroups = converted;
  const allChanges = [...changes];
  if (candidateId) {
    const candidate = converted.find(g => g.id === candidateId);
    const candidateInactive = !candidate || candidate.deleted === true || isArchivedRecord(candidate);
    if (candidate && !candidateInactive && !hasArabicText(candidate.name)) {
      const nameKey = (n: string) => normalizeSearchText(n).replace(/\s+/g, ' ').trim();
      const taken = new Set(
        converted
          .filter(g => g.id !== candidateId && !g.deleted && !isArchivedRecord(g))
          .map(g => nameKey(g.name))
      );
      if (taken.has(nameKey(candidate.name))) {
        let n = 2;
        while (taken.has(nameKey(`${candidate.name} (${n})`))) n++;
        const suffixedName = `${candidate.name} (${n})`;
        finalGroups = converted.map(g => (g.id === candidateId ? { ...g, name: suffixedName } : g));
        const existingChange = allChanges.find(c => c.id === candidateId);
        if (existingChange) existingChange.to = suffixedName;
        else allChanges.push({ id: candidateId, from: candidate.name, to: suffixedName });
      }
    }
  }
  if (allChanges.length === 0) {
    return { groups, changedIds: new Set<string>(), changes: [] };
  }
  const changeById = new Map(allChanges.map(c => [c.id, c]));
  const withOriginal = finalGroups.map(g => {
    const change = changeById.get(g.id);
    if (!change || !hasArabicText(change.from)) return g;
    return { ...g, originalArabicName: change.from };
  });
  return { groups: withOriginal, changedIds: new Set(allChanges.map(c => c.id)), changes: allChanges };
};

export const DEFAULT_BOTTOM_NAV_ORDER = [
  'home',
  'schedule',
  'students',
  'grainRecordings',
  'lernstudio',
  'parentPortal',
  'payments',
  'hod',
  'history',
  'reports',
  'certificates',
  'freeTime',
  'schoolSchedule',
  'settings',
  'worship'
];

// ---------------------------------------------------------------------------
// F-P1-4 / F-P1-5 — payment-record amount helpers (pure; unit-tested in
// src/tests/cyclePaymentFixes.test.ts). A payment record is 'paid' ONLY when
// nothing remains due: any positive amount paid against a positive remaining
// balance is 'partial', never 'paid'. Marking one lesson of a cycle paid
// must therefore leave the cycle partial with the rest still due.
// ---------------------------------------------------------------------------

const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

/** Remaining balance of a payment record, never below zero. */
export const computePaymentRemainingBalance = (amountDue: number, amountPaid: number, discountAmount?: number): number =>
  Math.max(0, round2((Number(amountDue) || 0) - (Number(amountPaid) || 0) - (Number(discountAmount) || 0)));

/** Derive a payment record's status from its amounts — never from the status a caller asked for. */
export const derivePaymentRecordStatus = (amountPaid: number, amountDue: number, discountAmount?: number): PaymentStatus => {
  const paid = round2(amountPaid);
  const remaining = computePaymentRemainingBalance(amountDue, paid, discountAmount);
  // F10 (fourth-pass 2026-12-07): a record with no money moved, no price
  // and no discount is NOT paid — it is a fee-not-set record. The old
  // `remaining <= 0` rule returned 'paid' for the 0/0/0 case, so cancelling
  // one lesson of a 0-due multi-lesson record flipped it to paid 0/0 and
  // the surviving lesson could never be billed again. A discount that
  // settles the due (discount > 0) still counts as an explicit exemption.
  if (remaining <= 0) {
    if (paid === 0 && (Number(amountDue) || 0) === 0 && (Number(discountAmount) || 0) === 0) return 'pending';
    return 'paid';
  }
  if (paid > 0) return 'partial';
  return 'pending';
};

/**
 * F-P1-4: apply one lesson's payment to a record that may already cover
 * other lessons of the same cycle. The lesson's previous contribution is
 * swapped out for the new amount instead of being added on top, so paying
 * a second lesson accumulates (600 + 600 = 1200 of 2400) while re-saving
 * an already-paid lesson is a no-op and correcting the amount adjusts the
 * total instead of double-counting it.
 */
export const applyLessonPaymentToRecord = (prevAmountPaid: number, prevLessonContribution: number, newLessonPayment: number): number =>
  Math.max(0, round2(round2(prevAmountPaid) - round2(prevLessonContribution) + round2(newLessonPayment)));

/** F-P1-5: take one lesson's contribution back out of a record's collected amount (un-pay / cancel). Never below zero. */
export const removeLessonPaymentFromRecord = (prevAmountPaid: number, lessonContribution: number): number =>
  Math.max(0, round2(round2(prevAmountPaid) - round2(lessonContribution)));

/**
 * Review 2026-12-16 (#25): removing ONE lesson from a multi-lesson
 * record (cancel / exempt / absent) shrinks amountDue by that lesson's
 * share — the discount must shrink by the same proportion, or the
 * removed lesson's slice of the discount stays behind and hides money
 * still due on the surviving lessons (due 1600, discount 400, remove
 * one of 4: remaining read 800 instead of 900).
 */
export const scaleDiscountAfterLessonRemoval = (
  discountAmount: number,
  lessonCountBefore: number,
  lessonsRemoved: number = 1
): number => {
  const discount = Math.max(0, Number(discountAmount) || 0);
  const n = Math.floor(Number(lessonCountBefore) || 0);
  const removed = Math.max(0, Math.floor(Number(lessonsRemoved) || 0));
  if (discount <= 0 || n <= 1 || removed <= 0) return discount;
  // Review17 #6: a partial exemption removes SEVERAL lessons at once —
  // the discount shrinks by the same proportion (1600 due, 400
  // discount, 1 of 4 exempted: discount 300, remaining 900, not 800).
  return round2(discount * Math.max(0, n - removed) / n);
};

/**
 * Review 2026-12-16 (#2): the income booked for a cycle settle. Linked
 * income already on the record (a prior instalment, or the advance
 * remainder's cash — 200 of a 1600 cycle) is money already counted:
 * the consolidated transaction must read linked + NEW cash, never the
 * new cash alone (overwriting the 200 advance tx with the 1400 settle
 * erased it: cash 1600, income 1400). With no linked tx, only a
 * partial record's prior instalment is re-booked with the new cash;
 * a pending remainder's prior money was booked under the advance
 * record, so only the new cash books here.
 */
export const resolveCycleIncomeTxAmount = (opts: {
  linkedIncomeTotal: number | null;
  prevRecordStatus?: string;
  prevAmountPaid: number;
  newCash: number;
}): number => {
  const newCash = Math.max(0, round2(opts.newCash));
  if (opts.linkedIncomeTotal !== null) return round2(Math.max(0, opts.linkedIncomeTotal) + newCash);
  const prior = opts.prevRecordStatus === 'partial' ? Math.max(0, round2(opts.prevAmountPaid)) : 0;
  return round2(prior + newCash);
};

/**
 * Review 2026-12-16 P1: the report-save payment updater runs AFTER the
 * modal's updateLessonPaymentStatus write (its payment op is chained
 * behind the lesson write, the toggle/save payment op is enqueued
 * synchronously). On a first offline save the pre-save lesson has no
 * paid entry, so prevLessonContribution reads 0 while the record the
 * concurrent writer just created/updated already holds this lesson's
 * money — adding the share again doubled it (400 -> 800). A billing
 * record that contains the lesson at updater time but did NOT contain
 * it when the save started was written by that concurrent writer, so
 * this lesson's contribution is already inside it (capped at the new
 * amount; a 0-amount pending record contributes 0 and the share is
 * still added). A record that already contained the lesson at save
 * start keeps the old rule: prev entry decides, paying adds.
 */
export const resolveSavePrevLessonContribution = (
  prevLessonContribution: number,
  recordContainedLessonAtSaveStart: boolean,
  newLessonAmount: number,
  recordAmountPaid: number
): number => {
  if (prevLessonContribution > 0 || recordContainedLessonAtSaveStart) {
    return prevLessonContribution;
  }
  return Math.min(Math.max(0, Number(recordAmountPaid) || 0), Math.max(0, Number(newLessonAmount) || 0));
};

/**
 * Push 17 — one lesson = one payment record. Find ANY existing payment
 * record for a student that already contains a lesson — even if already
 * 'paid' (the report-save open-cycle lookup only sees unpaid records, so
 * a settled cycle was invisible and every re-save minted a twin record).
 * Deleted records never count: a deleted record is not a billing. The
 * caller decides what to do with the hit — an 'exempted' record must be
 * left untouched, never re-billed.
 */
export const isAdvanceOrExemptionRecord = (p: any): boolean =>
  // R38: إعفاء/مقدم/عربون/مجاناً records read as real billings and
  // minted twin records on report re-save.
  !!p && (normalizeRecordedToken(p.paymentType) === 'advance_payment' || normalizeRecordedToken(p.paymentType) === 'exemption' || normalizeRecordedToken(p.paymentType) === 'exempted' || normalizeRecordedToken(p.status) === 'exempted' || normalizeRecordedToken(p.status) === 'exemption'); // R39 either field

export const findAlreadyBilledPaymentRecord = (
  payments: Array<PaymentRecord | undefined | null>,
  studentId: string,
  lessonId: string
): PaymentRecord | undefined => {
  const matches = payments.filter((p): p is PaymentRecord =>
    !!p && !p.deleted && p.studentId === studentId &&
    ((p.lessonIds || []).includes(lessonId) || p.lessonId === lessonId)
  );
  // Review 2026-12-15 P2-8: an advance/exemption record containing
  // the lesson is NOT its billing — when a real billing record also
  // contains it, the billing record must win. First-match used to
  // return the advance/exemption, suppress the open-cycle lookup,
  // and the report save created/updated no billing record at all.
  return matches.find(p => !isAdvanceOrExemptionRecord(p)) ?? matches[0];
};

/**
 * Review 2026-12-15 P2-17: re-saving a report with the student ABSENT
 * must reverse a lesson that was already billed (the old code just
 * skipped absent students, leaving the lesson + its money in the
 * record). Mirrors cancelLesson's reversal: advance credit only
 * unlinks (cash not refunded), exemption untouched, a single-lesson
 * record is soft-deleted (deleted flag — caller wraps), otherwise
 * the lesson id/date leave and due/paid shrink by its share.
 * Idempotent: a record no longer containing the lesson is untouched.
 */
export const applyAbsentLessonPaymentReversal = (
  payments: PaymentRecord[],
  opts: { studentId: string; lessonId: string; lessonDateIso?: string; contribution?: number; lessonFee?: number }
): { payments: PaymentRecord[]; reversedAmount: number; recordId?: string } => {
  let reversedAmount = 0;
  let recordId: string | undefined;
  const next = payments.map(p => {
    if (!p || p.deleted || p.studentId !== opts.studentId) return p;
    if (!(p.lessonId === opts.lessonId || (p.lessonIds || []).includes(opts.lessonId))) return p;
    if (normalizeRecordedToken(p.paymentType) === 'exemption' || normalizeRecordedToken(p.status) === 'exempted') return p; // R38
    const remainingIds = (p.lessonIds || []).filter(id => id !== opts.lessonId);
    if (normalizeRecordedToken(p.paymentType) === 'advance_payment') { // R38
      return {
        ...p,
        lessonId: p.lessonId === opts.lessonId ? (remainingIds[0] || undefined) : p.lessonId,
        lessonIds: remainingIds
      } as PaymentRecord;
    }
    const realIds = [...new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])])]
      .filter(id => id && !id.startsWith('virtual_'));
    const singleLesson = realIds.length <= 1;
    const contribution = singleLesson
      ? (Number(p.amountPaid) || 0)
      : Math.min(Number(p.amountPaid) || 0, Math.max(0, Number(opts.contribution) || 0));
    if (!recordId) { recordId = p.id; reversedAmount = contribution; }
    if (singleLesson) {
      return { ...p, deleted: true, amountPaid: 0, remainingBalance: 0 } as PaymentRecord;
    }
    const fee = (Number(opts.lessonFee) || 0) > 0
      ? Number(opts.lessonFee)
      : Math.round(((Number(p.amountDue) || 0) / Math.max(1, realIds.length)) * 100) / 100;
    const nextPaid = removeLessonPaymentFromRecord(p.amountPaid || 0, contribution);
    const nextDue = Math.max(0, round2((Number(p.amountDue) || 0) - fee));
    const discount = scaleDiscountAfterLessonRemoval(Number(p.discountAmount || 0), realIds.length);
    const remainingDates = (p.lessonDates || []).filter(d => {
      if (!opts.lessonDateIso) return true;
      const m = d?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
      return !(m && normalizeDateToISO(m[1]) === opts.lessonDateIso);
    });
    return {
      ...p,
      amountDue: nextDue,
      amountPaid: nextPaid,
      discountAmount: discount > 0 ? discount : p.discountAmount,
      // #3: the record now covers one lesson fewer — bundleSize must
      // say so, or cycle expansion waives the replacement lesson.
      bundleSize: p.bundleSize ? Math.max(1, p.bundleSize - 1) : p.bundleSize,
      remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
      status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
      lessonId: p.lessonId === opts.lessonId ? (remainingIds[0] || undefined) : p.lessonId,
      lessonIds: remainingIds,
      lessonDates: remainingDates,
      paidDate: nextPaid > 0 ? p.paidDate : undefined
    } as PaymentRecord;
  });
  return { payments: next, reversedAmount, recordId };
};

export interface IncomeReversalAction {
  id: string;
  action: 'delete' | 'update';
  /** New amount for an 'update' action (tx shrunk by the reversed remainder). */
  amount?: number;
}

/**
 * N7 (review 2026-12-07): options for importBackupFile.
 * replaceLessonsAndPayments restores lessons/payments with the simple
 * restore's REPLACE semantics (the backup's collection IS the
 * collection) instead of the default merge (newer local records win).
 * Used by the automatic-snapshot restore, which otherwise could never
 * undo a bad edit made after the snapshot.
 */
export interface ImportBackupOptions {
  replaceLessonsAndPayments?: boolean;
  /**
   * F7 (fourth-pass review 2026-12-07): an explicit user-initiated file
   * restore must apply the file's profile/theme/settings even when the
   * file predates the last auto-backup — otherwise routing the Backup
   * Center's simple restore through importBackupFile would silently
   * drop the settings on every same-device export (the post-export
   * performBackup() always stamps a NEWER last-backup time than the
   * file's own timestamp). Auto-snapshot restores do NOT pass this: for
   * them the timestamp gate keeps its merge meaning.
   */
  forceSettings?: boolean;
  /** R13-20: caller already holds the sync merge lock (Backup Center
   * snapshot+restore) — the queue is not reentrant, so skip re-locking. */
  alreadyLocked?: boolean;
}

/**
 * F-P1-5: walk the income transactions linked to a payment record, newest
 * first, and consume the reversed amount: a transaction fully covered by
 * the reversal is deleted, a partly-covered one is shrunk by the rest.
 * Any amount with no linked transaction has no money to reverse.
 */
export const planIncomeReversal = (
  transactions: { id: string; amount: number }[],
  amountToReverse: number
): IncomeReversalAction[] => {
  let remaining = round2(amountToReverse);
  const actions: IncomeReversalAction[] = [];
  if (remaining <= 0) return actions;
  for (const tx of transactions) {
    if (remaining <= 0) break;
    const txAmount = round2(tx.amount);
    if (txAmount <= 0) continue;
    if (txAmount <= remaining) {
      actions.push({ id: tx.id, action: 'delete' });
      remaining = round2(remaining - txAmount);
    } else {
      actions.push({ id: tx.id, action: 'update', amount: round2(txAmount - remaining) });
      remaining = 0;
    }
  }
  return actions;
};

/**
 * P1-2 (re-review 2026-12-01): resolve the price a partial group update
 * stamps onto the stored group — NEVER invent one. A price-less group
 * stays price-less (0), so isGroupMissingPricing keeps flagging it and
 * Finance/portal never charge a number Abdo never set ("صفر وأنا أكتب
 * السعر بنفسي"). The per-lesson branch already fell back to 0; the
 * package branch fell back to 1200 via the nullish operator — the 9th
 * AppContext site the games5 patch missed because it only swept the
 * `|| 1200` forms. Any partial update (e.g. reactivating an archived
 * group, saving a WhatsApp link) used to stamp the invented 1200 into
 * stored data.
 * Pure: testable without a React/DOM harness.
 */
export const resolveGroupUpdatePrice = (
  isPerLesson: boolean,
  updates: { pricePerSession?: number; monthlyPackagePrice?: number },
  existingGroup: { pricePerSession?: number; monthlyPackagePrice?: number }
): number =>
  isPerLesson
    ? (updates.pricePerSession ?? existingGroup.pricePerSession ?? updates.monthlyPackagePrice ?? existingGroup.monthlyPackagePrice ?? 0)
    : (updates.monthlyPackagePrice ?? existingGroup.monthlyPackagePrice ?? 0);

/**
 * F-P1-5(b): derive a group lesson's overall payment status from the
 * per-student entries that remain — never from the stale lesson-level
 * paymentStatus. Un-marking one student of a fully-paid group leaves
 * 'partial' (or 'pending' when nobody remains paid), never 'paid'.
 * Students with no entry count as unpaid.
 */
export const deriveGroupLessonPaymentStatus = (
  studentPayments: Record<string, { paymentStatus?: PaymentStatus; status?: PaymentStatus } | undefined>,
  groupStudentIds: string[]
): PaymentStatus => {
  if (groupStudentIds.length === 0) return 'pending';
  const paidCount = groupStudentIds.filter(id => {
    const sp = studentPayments[id];
    // S8-99: an exempted entry is settled — it must not keep the group
    // lesson 'partial' forever.
    // R38: مسددة/خالصة/مجاناً entries kept the group lesson
    // partial/pending forever.
    return ['paid', 'exempted'].includes(normalizeRecordedToken(sp?.paymentStatus))
      || ['paid', 'exempted'].includes(normalizeRecordedToken(sp?.status));
  }).length;
  if (paidCount === groupStudentIds.length) return 'paid';
  if (paidCount > 0) return 'partial';
  // R39: a partial entry (دفع جزء) with nobody fully paid derived
  // 'pending', hiding money already collected.
  const anyPartial = groupStudentIds.some(id => {
    const sp = studentPayments[id];
    return normalizeRecordedToken(sp?.paymentStatus) === 'partial'
      || normalizeRecordedToken(sp?.status) === 'partial';
  });
  return anyPartial ? 'partial' : 'pending';
};

/**
 * N9-F1: exempt ONE student from ONE lesson of a cycle. Pure helper —
 * unit-tested in src/tests/ninthFFinance.test.ts. For a SHARED group
 * lesson (more than one active student in the group) only that student's
 * entries are exempted and the overall status is re-derived via
 * deriveGroupLessonPaymentStatus — the lesson-level amountDue/amountPaid
 * are NEVER zeroed, or every other student's fee is wiped with them
 * (S8-18 fixed exactly this spillover for exemptSingleLesson only).
 * A solo lesson (or a group with no other active student) is exempted
 * wholesale, as before.
 */
export const applyCycleExemptionToLesson = (
  lesson: Lesson,
  studentId: string,
  groupStudentIds: string[]
): Lesson => {
  const clearStudentEntry = (entries: Record<string, any> | undefined) => {
    if (!entries || !studentId || !entries[studentId]) return entries;
    return {
      ...entries,
      [studentId]: {
        ...entries[studentId],
        // Review 2026-12-16 P18: clear BOTH entry shapes — the report
        // map reads status/amount, so leaving status:'paid' + amount
        // made exempted students read as "paid with money".
        paymentStatus: 'exempted' as const,
        status: 'exempted' as const,
        amountPaid: 0,
        amount: 0,
        amountDue: 0
      }
    };
  };
  const updatedStudentPayments = clearStudentEntry(lesson.studentPayments as any);
  const updatedReportStudentPayments = clearStudentEntry(lesson.report?.studentPayments as any);
  const anyReportEntryStillPaid = updatedReportStudentPayments
    ? Object.values(updatedReportStudentPayments).some((sp: any) => normalizeRecordedToken(sp?.paymentStatus) === 'paid' || normalizeRecordedToken(sp?.status) === 'paid') // R38
    : false;
  const reportTotalPaid = updatedReportStudentPayments
    ? Object.values(updatedReportStudentPayments).reduce((sum: number, sp: any) => sum + (Number(sp?.amountPaid ?? sp?.amount ?? 0) || 0), 0)
    : 0;
  if (lesson.groupId && groupStudentIds.length > 1) {
    return {
      ...lesson,
      paymentStatus: deriveGroupLessonPaymentStatus(updatedStudentPayments as any, groupStudentIds),
      studentPayments: updatedStudentPayments,
      report: lesson.report ? {
        ...lesson.report,
        paymentStatus: deriveGroupLessonPaymentStatus((updatedReportStudentPayments || {}) as any, groupStudentIds),
        amountPaid: anyReportEntryStillPaid ? reportTotalPaid : 0,
        studentPayments: updatedReportStudentPayments
      } : undefined
    } as Lesson;
  }
  return {
    ...lesson,
    paymentStatus: 'exempted' as PaymentStatus,
    amountDue: 0,
    amountPaid: 0,
    studentPayments: updatedStudentPayments,
    report: lesson.report ? {
      ...lesson.report,
      paymentStatus: anyReportEntryStillPaid ? lesson.report.paymentStatus : 'exempted',
      amountPaid: anyReportEntryStillPaid ? reportTotalPaid : 0,
      studentPayments: updatedReportStudentPayments
    } : undefined
  } as Lesson;
};

/**
 * F-P2-8: fields stripped from a lesson report when the lesson is
 * cancelled, so the cancelled lesson contributes nothing — no grades, no
 * per-student performance, no homework, no attendance, no per-student
 * payment entries. Teacher notes survive (they carry the cancel note) and
 * are set separately by the caller.
 */
const CANCELLED_LESSON_REPORT_STRIP: Partial<LessonReport> = {
  attendanceStatus: undefined,
  studentAttendance: undefined,
  homeworkStatus: 'not_completed',
  homeworkTitle: undefined,
  homeworkDescription: undefined,
  quizScore: undefined,
  examScore: undefined,
  participationScore: undefined,
  dictationScore: undefined,
  arabicExamScore: undefined,
  arabicPerformance: undefined,
  arabicHomeworkOption: undefined,
  arabicHomeworkRequired: undefined,
  arabicPreviousHomework: undefined,
  previousHomeworkDescription: undefined,
  studentHomeworkDone: undefined,
  studentDictationGrade: undefined,
  studentExamGrade: undefined,
  studentHomeworkGrade: undefined,
  studentPerformance: undefined,
  studentNotes: undefined,
  scores: undefined,
  studentScores: undefined,
  onlineHomeworkAssignmentId: undefined,
  onlineHomeworkShortId: undefined,
  onlineHomeworkTitle: undefined,
  studentPayments: undefined,
  paymentStatus: 'pending'
};

interface AppContextType {
  todos: TodoItem[];
  setTodos: React.Dispatch<React.SetStateAction<TodoItem[]>>;
  addTodo: (text: string, options?: { completed?: boolean; dueDate?: string; category?: string }) => TodoItem;
  updateTodo: (id: string, updates: Partial<TodoItem>) => void;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;
  // Navigation & Theme & Language & Accent
  theme: 'light' | 'dark' | 'amoled' | 'tinted';
  setTheme: (t: 'light' | 'dark' | 'amoled' | 'tinted') => void;
  toggleTheme: () => void;
  language: AppLanguage;
  isRtl: boolean;
  setLanguage: (lang: AppLanguage) => void;
  reportLanguage: AppLanguage;
  setReportLanguage: (lang: AppLanguage) => void;
  reportT: (ar: string, en: string, de?: string) => string;
  // S7 (sixth pass): Lernstudio game results, synced P2P as their own
  // collection (append-only by id, cap 200).
  lernstudioGameResults: import('../types/lernstudio').LernstudioGameResult[];
  // S12 (sixth pass): absent-names flag is report CONTENT, so it lives in
  // the synced settings record — the setter below is the only writer.
  showAbsentNamesInGroupReport: boolean;
  setShowAbsentNamesInGroupReport: (show: boolean) => void;
  // S11 (sixth pass): auto-backup schedule prefs, synced in the settings
  // record. The backup blobs themselves stay per-device by design.
  autoBackupPrefs: AutoBackupPrefs;
  setAutoBackupPrefs: (prefs: AutoBackupPrefs) => void;
  accentColor: AccentColor;
  setAccentColor: (color: AccentColor) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  _t: (ar: string, en: string, de?: string) => string;
  activeTab: 'home' | 'assistant' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings' | 'worship';
  setActiveTab: (tab: 'home' | 'assistant' | 'schedule' | 'students' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings' | 'worship') => void;

  // Lernstudio Sets
  lernstudioSets: LernstudioSet[];
  setLernstudioSets: React.Dispatch<React.SetStateAction<LernstudioSet[]>>;
  saveLernstudioSet: (set: LernstudioSet, opts?: { silent?: boolean }) => void;
  deleteLernstudioSet: (setId: string) => void;

  // Certificates
  certificates: CertificateRecord[];
  addCertificate: (cert: Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string }) => CertificateRecord;
  addCertificatesBulk: (certs: (Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string })[]) => CertificateRecord[];
  updateCertificate: (id: string, updates: Partial<CertificateRecord>) => void;
  deleteCertificate: (id: string) => void;
  setCertificates: React.Dispatch<React.SetStateAction<CertificateRecord[]>>;
  updateStudentCertificateName: (studentId: string, certName: string) => void;
  updateStudentCertificateNamesBulk: (updates: { studentId: string; certificateName: string }[]) => void;

  // Global Search & Recently Deleted Modals
  isGlobalSearchOpen: boolean;
  setIsGlobalSearchOpen: (open: boolean) => void;
  // R15-36: transient "open this item" target from a global-search result.
  // The destination view (Students / Finance) consumes and clears it, so a
  // result opens the student/group/payment itself, not just its tab.
  globalSearchTarget: { kind: 'student' | 'group' | 'payment'; id: string; nonce: number } | null;
  setGlobalSearchTarget: (
    target: { kind: 'student' | 'group' | 'payment'; id: string; nonce: number } | null
  ) => void;
  isRecentlyDeletedModalOpen: boolean;
  setIsRecentlyDeletedModalOpen: (open: boolean) => void;

  // Teacher Profile
  profile: TeacherProfile;
  updateProfile: (updates: Partial<TeacherProfile>) => void;
  registerFinanceActivity: () => void;
  refreshCalendarAndDashboard: () => void;

  // Backup System
  lastBackupTime: string;
  performBackup: () => Promise<string>;
  importBackupFile: (customJson?: string, options?: ImportBackupOptions) => Promise<boolean>;
  exportBackupFile: () => void;
  verifyBackupIntegrity: () => BackupIntegrityReport;
  executeSmartLessonCleanup: (forceFull?: boolean) => Promise<{ prunedCount: number; remainingCount: number }>;

  // Groups
  groups: Group[];
  addGroup: (group: Omit<Group, 'id'>, opts?: { silent?: boolean }) => Group;
  duplicateGroup: (groupId: string) => Group;
  updateGroup: (id: string, updates: Partial<Group>) => void;
  deleteGroup: (id: string) => void;
  archiveGroup: (id: string) => void;
  cascadeDeleteGroup: (id: string) => void;

  // Students
  students: Student[];
  addStudent: (student: Omit<Student, 'id' | 'documents' | 'joinedDate'>, opts?: { silent?: boolean }) => Student;
  updateStudent: (id: string, updates: Partial<Student>, opts?: { duplicateScopeGroupId?: string }) => boolean;
  deleteStudent: (id: string) => void;
  deleteStudentsBulk: (ids: string[]) => void;
  deleteStudentsByGroup: (groupId: string) => void;
  moveStudent: (studentId: string, newGroupId: string) => boolean;
  moveStudentsBulk: (studentIds: string[], newGroupId: string) => boolean;
  archiveStudent: (id: string) => void;
  uploadStudentDocument: (studentId: string, file: File, category: 'homework' | 'exam' | 'doc') => void;
  deleteStudentDocument: (studentId: string, docId: string) => void;

  // Lessons
  lessons: Lesson[];
  addLesson: (lesson: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string }, repeatWeeks?: number, opts?: { silent?: boolean }) => Lesson[];
  addQuickLesson: (data: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage' | 'groupId' | 'groupName'> & {
    studentName: string;
    quickStudentPhone?: string;
    quickParentPhone?: string;
    quickNotes?: string;
  }) => Lesson;
  convertQuickLessonToStudent: (lessonId: string) => Student | null;
  updateLesson: (id: string, updates: Partial<Lesson>, lessonSnapshot?: Lesson) => Promise<Lesson[]>;
  deleteLesson: (id: string, lessonSnapshot?: Lesson) => Promise<Lesson[]>;
  deleteFutureGroupLessons: (groupId: string, fromDate: string, currentLessonId?: string, lessonSnapshot?: Lesson) => Promise<Lesson[]>;
  deleteAllGroupLessons: (groupId: string, onlyScheduled?: boolean, lessonSnapshot?: Lesson) => Promise<Lesson[]>;
  saveLessonReport: (lessonId: string, report: LessonReport, packageCount?: number, sessionNumber?: number, lessonSnapshot?: Lesson) => void;
  cancelLesson: (lessonId: string, notes?: string, lessonSnapshot?: Lesson) => void;
  generateGroupScheduleLessons: (groupId: string, days: string[], time: string, numWeeks?: number, customDayTimes?: Record<string, string>, groupOverride?: Group) => void;
  previewInvalidBiweeklyAutoLessons: () => Promise<Lesson[]>;
  cleanupInvalidBiweeklyAutoLessons: (lessonIds?: string[]) => Promise<number>;

  // Recently Deleted (Soft Delete)
  recentlyDeleted: RecentlyDeletedData;
  setRecentlyDeleted: React.Dispatch<React.SetStateAction<RecentlyDeletedData>>;
  restoreItem: (type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) => void;
  permanentlyDeleteItem: (type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) => void;
  clearRecentlyDeleted: () => void;

  // Payments
  payments: PaymentRecord[];
  recordPayment: (
    paymentId: string, 
    paidAmount: number, 
    method: 'cash' | 'vodafone_cash' | 'bank_transfer' | 'instapay' | 'paypal', 
    notes?: string,
    discountAmount?: number,
    advanceAmount?: number,
    refundAmount?: number,
    accountId?: string
  ) => void;
  addPaymentRecord: (record: Omit<PaymentRecord, 'id'>) => void;
  markCyclePaymentPaid: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
    accountId?: string;
    // Review 2026-12-14 (#30): package size for the minted record;
    // resolved from the lesson-date labels when the caller omits it.
    bundleSize?: number;
    cycleLength?: number;
    // Review 2026-12-16 (13th) P3: changing the receiving account is
    // not a new payment — move the record + its income tx to the new
    // account only, amounts/lessons/status untouched.
    accountChangeOnly?: boolean;
    // Review17 #4: the day the money actually arrived (detected
    // transfer date). Defaults to today; a future/invalid date clamps
    // to today so income never books into a future month.
    paidDate?: string;
    discountAmount?: number;
    // F-P2-18: resolves when the payment + lesson storage writes settle —
    // ok:false (never a rejection) when a storage write fails, so the
    // "mark all paid" toast can count real outcomes.
  }) => Promise<{ ok: boolean; error?: unknown }>;
  markCyclePaymentNotYet: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    bundleSize?: number;
    cycleLength?: number;
  }) => void;
  recordAdvancePayment: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    numberOfLessons: number;
    amount: number;
    accountId?: string;
    notes?: string;
  }) => void;
  exemptCyclePayment: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
  }) => void;
  exemptSingleLesson: (lessonId: string, notes?: string) => void;
  toggleQuickPaymentStatus: (paymentId: string) => void;
  toggleStudentPaymentStatus: (studentId: string) => void;
  updateStudentPaymentPlan: (
    studentId: string, 
    paymentPlan: 'per_lesson' | '4_lessons' | '8_lessons' | '12_lessons' | 'custom_bundle',
    pricePerLesson?: number,
    bundleSize?: number,
    customBundlePrice?: number
  ) => void;
  updateLessonPaymentStatus: (lessonId: string, status: PaymentStatus, customAmountPaid?: number, accountId?: string, targetStudentId?: string, lessonSnapshot?: Lesson) => void;

  // Notifications
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearAllNotifications: () => void;
  triggerToast: (msg: string) => void;

  // Notification Settings & System Scheduling Engine
  notificationSettings: NotificationSettings;
  updateNotificationSettings: (updates: Partial<NotificationSettings>) => Promise<void>;
  pendingScheduledNotifications: ScheduledNotificationItem[];
  refreshPendingScheduledNotifications: () => Promise<void>;
  cancelSingleScheduledNotification: (id: number) => Promise<void>;
  cancelAllPendingScheduledNotifications: () => Promise<void>;
  rebuildNotificationSchedules: () => Promise<{ count: number; nextScheduledTime: string | null }>;

  // Pre-Lesson Alarm Controls
  activeAlarmLesson: Lesson | null;
  triggerLessonAlarm: (lesson: Lesson) => void;
  dismissLessonAlarm: (lessonId?: string) => void;
  snoozeLessonAlarm: (minutes?: number, lessonId?: string) => void;
  snoozedLessonAlarmMap: Record<string, number>;

  // Active Lesson Control Modal & Central Timer Engine
  selectedLesson: Lesson | null;
  setSelectedLesson: (lesson: Lesson | null) => void;
  isControlModalOpen: boolean;
  openLessonControl: (lesson: Lesson) => void;
  closeLessonControl: () => void;
  activeLessonSession: ActiveLessonSession | null;
  // F7: the Backup Center's Undo needs to restore the active session too.
  setActiveLessonSession: React.Dispatch<React.SetStateAction<ActiveLessonSession | null>>;
  // G8: returns false when another lesson's timer session is already running
  // (the existing session is kept, nothing is replaced); true when a session
  // was (re)started for this lesson.
  startActiveLessonTimer: (lesson: Lesson) => boolean;
  pauseActiveLessonTimer: () => void;
  resumeActiveLessonTimer: () => void;
  endActiveLessonTimer: () => void;
  cancelActiveLessonTimer: () => void;

  // Dashboard Dismissed Lessons
  dismissedDashboardLessonIds: string[];
  // F7: the Backup Center's Undo needs to restore dismissed lessons too.
  setDismissedDashboardLessonIds: React.Dispatch<React.SetStateAction<string[]>>;
  dismissLessonFromDashboard: (lessonId: string) => void;

  // Inspiration & Gratitude Reminders
  inspirationSettings: InspirationSettings;
  inspirationMessages: InspirationMessage[];
  activeInspirationCard: InspirationMessage | null;
  updateInspirationSettings: (updates: Partial<InspirationSettings>) => void;
  addInspirationMessage: (text: string) => InspirationMessage;
  updateInspirationMessage: (id: string, text: string) => void;
  deleteInspirationMessage: (id: string) => void;
  toggleFavoriteInspirationMessage: (id: string) => void;
  restoreDefaultInspirationMessages: () => void;
  dismissInspirationCard: () => void;
  checkAndTriggerInspirationReminder: (triggerType?: 'manual' | 'app_load' | 'before_lesson') => void;

  // Quick Action Modals
  isAddLessonModalOpen: boolean;
  setIsAddLessonModalOpen: (open: boolean) => void;
  isAddQuickLessonModalOpen: boolean;
  setIsAddQuickLessonModalOpen: (open: boolean) => void;
  isStartLessonNowModalOpen: boolean;
  setIsStartLessonNowModalOpen: (open: boolean) => void;
  isAddStudentModalOpen: boolean;
  setIsAddStudentModalOpen: (open: boolean) => void;
  isAddGroupModalOpen: boolean;
  setIsAddGroupModalOpen: (open: boolean) => void;
  isBackupModalOpen: boolean;
  setIsBackupModalOpen: (open: boolean) => void;
  isReorderBottomNavOpen: boolean;
  setIsReorderBottomNavOpen: (open: boolean) => void;
  bottomNavOrder: string[];
  setBottomNavOrder: (order: string[]) => void;
  // Optional dock tab count (2026-12-12): how many of the ordered pages
  // sit in the bottom dock (4-8, default 8); the rest stay in the drawer.
  bottomNavTabCount: number;
  setBottomNavTabCount: (count: number) => void;
  // F7: the Backup Center's Undo needs to restore the sidebar order too.
  sidebarNavOrder: string[];
  setSidebarNavOrder: (order: string[]) => void;
  resetBottomNavOrder: () => void;
  clearAllData: () => Promise<void>;

  // Added setters for Backup & Restore Center
  setStudents: React.Dispatch<React.SetStateAction<Student[]>>;
  setGroups: React.Dispatch<React.SetStateAction<Group[]>>;
  setLessons: React.Dispatch<React.SetStateAction<Lesson[]>>;
  setPayments: React.Dispatch<React.SetStateAction<PaymentRecord[]>>;
  setNotifications: React.Dispatch<React.SetStateAction<NotificationItem[]>>;
  setProfile: React.Dispatch<React.SetStateAction<TeacherProfile>>;
  // F7: the Backup Center's Undo needs to restore custom AI backgrounds too.
  customAiBackgrounds: AICertificateBackground[];
  setCustomAiBackgrounds: React.Dispatch<React.SetStateAction<AICertificateBackground[]>>;
  setNotificationSettings: React.Dispatch<React.SetStateAction<NotificationSettings>>;
  setInspirationSettings: React.Dispatch<React.SetStateAction<InspirationSettings>>;
  setInspirationMessages: React.Dispatch<React.SetStateAction<InspirationMessage[]>>;
  hodStudents: HodGermanStudent[];
  setHodStudents: React.Dispatch<React.SetStateAction<HodGermanStudent[]>>;
  hodComplaints: Complaint[];
  setHodComplaints: React.Dispatch<React.SetStateAction<Complaint[]>>;
  hodActionPlans: StudentActionPlan[];
  setHodActionPlans: React.Dispatch<React.SetStateAction<StudentActionPlan[]>>;
  hodVisits: VisitRecord[];
  setHodVisits: React.Dispatch<React.SetStateAction<VisitRecord[]>>;

  // School & Lesson Notes
  schoolNotes: SchoolNote[];
  setSchoolNotes: React.Dispatch<React.SetStateAction<SchoolNote[]>>;
  addSchoolNote: (note: Omit<SchoolNote, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted'>) => SchoolNote;
  updateSchoolNote: (id: string, updates: Partial<SchoolNote>) => void;
  deleteSchoolNote: (id: string) => void;
  getNotesForClass: (className?: string, classId?: string) => SchoolNote[];
  getNotesForStudent: (studentId: string) => SchoolNote[];
  getNotesForLesson: (params: { date?: string; periodNumber?: number; className?: string; lessonId?: string }) => SchoolNote[];

  // Finance Methods
  financeAccounts: FinanceAccount[];
  setFinanceAccounts: React.Dispatch<React.SetStateAction<FinanceAccount[]>>;
  addFinanceAccount: (account: Omit<FinanceAccount, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceAccount;
  updateFinanceAccount: (id: string, updates: Partial<FinanceAccount>) => void;
  deleteFinanceAccount: (id: string) => void;

  financeCategories: FinanceCategory[];
  setFinanceCategories: React.Dispatch<React.SetStateAction<FinanceCategory[]>>;
  addFinanceCategory: (category: Omit<FinanceCategory, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceCategory;
  updateFinanceCategory: (id: string, updates: Partial<FinanceCategory>) => void;
  deleteFinanceCategory: (id: string) => void;

  financeTransactions: FinanceTransaction[];
  setFinanceTransactions: React.Dispatch<React.SetStateAction<FinanceTransaction[]>>;
  addFinanceTransaction: (transaction: Omit<FinanceTransaction, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'> & { id?: string }) => FinanceTransaction;
  updateFinanceTransaction: (id: string, updates: Partial<FinanceTransaction>) => void;
  deleteFinanceTransaction: (id: string) => void;

  financeRecurring: FinanceRecurring[];
  setFinanceRecurring: React.Dispatch<React.SetStateAction<FinanceRecurring[]>>;
  addFinanceRecurring: (recurring: Omit<FinanceRecurring, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceRecurring;
  updateFinanceRecurring: (id: string, updates: Partial<FinanceRecurring>) => void;
  deleteFinanceRecurring: (id: string) => void;

  financeInstallments: FinanceInstallment[];
  setFinanceInstallments: React.Dispatch<React.SetStateAction<FinanceInstallment[]>>;
  addFinanceInstallment: (installment: Omit<FinanceInstallment, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceInstallment;
  updateFinanceInstallment: (id: string, updates: Partial<FinanceInstallment>) => void;
  deleteFinanceInstallment: (id: string) => void;

  financeNotifications: FinanceNotification[];
  // F7: the Backup Center's restore/Undo needs to set the whole list.
  setFinanceNotifications: React.Dispatch<React.SetStateAction<FinanceNotification[]>>;
  addFinanceNotification: (notification: Omit<FinanceNotification, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceNotification;
  updateFinanceNotification: (id: string, updates: Partial<FinanceNotification>) => void;
  markFinanceNotificationAsRead: (id: string) => void;
  markAllFinanceNotificationsAsRead: () => void;
  deleteFinanceNotification: (id: string) => void;

  addAppNotification: (title: string, message: string, type: 'system' | 'reminder' | 'payment', extraFields?: any) => void;
  getFullLessonsSnapshot: () => Lesson[];
  setLessonSessionNumberAnchor: (lesson: Partial<Lesson>, desiredSessionNumber: number, targetGroupOverride?: Partial<Group> | null) => void;
  getHistoricalLessons: () => Promise<Lesson[]>;
  getHistoricalPayments: () => Promise<PaymentRecord[]>;
  updateFullLessonsStorage: (updater: (allLessons: Lesson[]) => Lesson[], debugLabel?: string, opts?: { fromBoot?: boolean }) => Promise<Lesson[]>;
  updateFullPaymentsStorage: (updater: (allPayments: PaymentRecord[]) => PaymentRecord[], opts?: { skipPortalRepublish?: boolean; fromBoot?: boolean }) => Promise<PaymentRecord[]>;
  updateFullStudentsStorage: (updater: (allStudents: Student[]) => Student[], opts?: { fromBoot?: boolean }) => Promise<Student[]>;
  purgeOrphanedRecords: (params: {
    studentIds?: string[];
    sessionIds?: string[];
    calendarSessionIds?: string[];
    paymentIds?: string[];
    purgeAttendanceOrphans?: boolean;
    purgeHomeworkOrphans?: boolean;
    purgeExamOrphans?: boolean;
  }) => Promise<{
    deletedStudents: number;
    deletedLessons: number;
    deletedPayments: number;
  }>;
  syncState: SyncStateMetadata | null;
  isSyncReady: boolean;
  connectionState: SyncConnectionState;
  devicePresences: Map<string, DevicePresenceState>;
  autoSyncEnabled: boolean;
  setAutoSyncEnabled: (enabled: boolean) => void;
  triggerSync: (peerId: string) => Promise<boolean>;
  syncAllPeers: () => Promise<{ success: boolean; syncedCount: number }>;
  forceSyncPeer: (peerId: string) => Promise<{ success: boolean; report: SyncCycleReport }>;
  getPendingOutbox: (summaryOnly?: boolean) => PendingOutboxSummary;
  getSyncHistory: () => Promise<SyncHistoryEntry[]>;
  clearSyncHistory: () => Promise<void>;
  updateSyncState: (newState: SyncStateMetadata) => Promise<void>;
  unpairPeer: (peerId: string) => Promise<void>;
  addPairedPeer: (peer: PairedPeer) => Promise<void>;
  startHosting: () => Promise<P2pHostStartResult>;
  regeneratePin: () => Promise<P2pHostStartResult>;
  rediscoverPeers: () => Promise<{ onlinePeerIds: string[]; checkedCount: number }>;
  roomState: PresenceRoomState;
  externalDataVersion: number;
  bumpExternalDataVersion: () => void;

  // Standardized Weekly Zoom Sessions & Grain V2.0 Mapping State
  groupWeeklySessions: GroupWeeklySession[];
  setGroupWeeklySessions: React.Dispatch<React.SetStateAction<GroupWeeklySession[]>>;
  zoomMeetingRecords: ZoomMeetingRecord[];
  setZoomMeetingRecords: React.Dispatch<React.SetStateAction<ZoomMeetingRecord[]>>;
  zoomMeetingHistory: ZoomMeetingHistory[];
  setZoomMeetingHistory: React.Dispatch<React.SetStateAction<ZoomMeetingHistory[]>>;
  grainRecordingMatches: GrainRecordingMatch[];
  setGrainRecordingMatches: React.Dispatch<React.SetStateAction<GrainRecordingMatch[]>>;
  applyZoomWorkspaceSnapshot: (snapshot: {
    sessions?: GroupWeeklySession[];
    records?: ZoomMeetingRecord[];
    history?: ZoomMeetingHistory[];
    matches?: GrainRecordingMatch[];
  }) => Promise<ZoomPersistenceVerificationResult>;
  reconcileGroupSessionsState: (group: Group, options?: { includeOffline?: boolean; deferredSlots?: Array<{ weekday: number; startTime: string }> }) => {
    sessions: GroupWeeklySession[];
    historyEntries: ZoomMeetingHistory[];
    needsResyncCount: number;
  };
}

const AppContext = createContext<AppContextType | undefined>(undefined);

// Perf 2026-12-22 (render-loop team): presence heartbeats fire every
// 12s (presenceService) / 20-30s (presenceRoom) and always delivered a
// FRESH Map/object, so providerValue changed identity and every
// useApp() consumer (~127 call sites, no React.memo anywhere else)
// re-rendered the whole mounted tree on each heartbeat — even though
// only lastHeartbeat/lastSeen/latencyMs moved. Compare the fields the
// UI actually shows (online, name, platform, status, device list);
// heartbeat-only updates keep the previous state identity, so React
// bails out and nothing re-renders. Online/offline flips, renames and
// device add/remove still propagate instantly. Trade-off: the sync
// modal's latency/last-seen numbers refresh on the next meaningful
// change instead of every heartbeat.
export function presenceMapsUiEqual(
  a: Map<string, DevicePresenceState>,
  b: Map<string, DevicePresenceState>,
): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [id, next] of b) {
    const prev = a.get(id);
    if (!prev) return false;
    if (
      prev.isOnline !== next.isOnline ||
      prev.deviceName !== next.deviceName ||
      prev.protocolVersion !== next.protocolVersion ||
      (prev.supportedFeatures?.join(',') || '') !== (next.supportedFeatures?.join(',') || '')
    ) return false;
  }
  return true;
}

export function roomStatesUiEqual(a: PresenceRoomState, b: PresenceRoomState): boolean {
  if (a === b) return true;
  if (a.status !== b.status || a.roomId !== b.roomId) return false;
  if ((a.errorCode || '') !== (b.errorCode || '') || (a.errorMessage || '') !== (b.errorMessage || '')) return false;
  const ad = a.devices || [];
  const bd = b.devices || [];
  if (ad.length !== bd.length) return false;
  const byId = new Map(ad.map((d) => [d.deviceId, d]));
  for (const next of bd) {
    const prev = byId.get(next.deviceId);
    if (!prev) return false;
    if (
      prev.deviceName !== next.deviceName ||
      prev.permanentPeerId !== next.permanentPeerId ||
      prev.platform !== next.platform
    ) return false;
  }
  return true;
}

// Module-level serialized storage sync queues to eliminate concurrent read-modify-write race conditions
let lessonSyncQueue: Promise<void> = Promise.resolve();
let paymentSyncQueue: Promise<void> = Promise.resolve();
let studentSyncQueue: Promise<void> = Promise.resolve();

// S11 (sixth pass): auto-backup schedule prefs live in four localStorage
// keys (the mirror useAutomatedDailyBackup reads). Pure helpers so the
// AppContext state initializer, the setter, and the inbound-settings
// apply path all read/write the same keys the same way.
export function readAutoBackupPrefsFromStorage(): AutoBackupPrefs {
  try {
    if (typeof window === 'undefined') return { ...DEFAULT_AUTO_BACKUP_PREFS };
    return {
      daily: localStorage.getItem('dl_auto_backup_daily') !== 'false',
      weekly: localStorage.getItem('dl_auto_backup_weekly') !== 'false',
      monthly: localStorage.getItem('dl_auto_backup_monthly') === 'true',
      retention: Number(localStorage.getItem('dl_backup_retention')) || DEFAULT_AUTO_BACKUP_PREFS.retention
    };
  } catch {
    return { ...DEFAULT_AUTO_BACKUP_PREFS };
  }
}

export function writeAutoBackupPrefsToStorage(prefs: AutoBackupPrefs): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem('dl_auto_backup_daily', String(prefs.daily));
    localStorage.setItem('dl_auto_backup_weekly', String(prefs.weekly));
    localStorage.setItem('dl_auto_backup_monthly', String(prefs.monthly));
    localStorage.setItem('dl_backup_retention', String(prefs.retention));
  } catch {}
}

export const AppProvider: React.FC<{ children: React.ReactNode, initialData: any }> = ({ children, initialData }) => {
  // Ensure a clean fresh start on app initialization


  // Persistence state
  const settingsUpdatedAtRef = useRef<number>((() => {
    const rawTs = initialData['dl_settings_updated_at'];
    if (typeof rawTs === 'number' && Number.isFinite(rawTs)) return rawTs;
    const profUpdated = initialData['dl_profile']?.updatedAt;
    return typeof profUpdated === 'number' && Number.isFinite(profUpdated) ? profUpdated : 0;
  })());

  const bumpSettingsTimestamp = useCallback((explicitTs?: number): number => {
    const nextTs = typeof explicitTs === 'number' && Number.isFinite(explicitTs) ? explicitTs : Date.now();
    settingsUpdatedAtRef.current = nextTs;
    storage.setItem('dl_settings_updated_at', nextTs);
    return nextTs;
  }, []);

  const [theme, setThemeState] = useState<'light' | 'dark' | 'amoled' | 'tinted'>(() => {
    const saved = initialData['dl_theme'];
    return (saved === 'dark' || saved === 'amoled' || saved === 'light' || saved === 'tinted') ? saved : 'light';
  });

  const setTheme = useCallback((t: 'light' | 'dark' | 'amoled' | 'tinted') => {
    setThemeState(t);
    storage.setItem('dl_theme', t);
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp]);

  const toggleTheme = useCallback(() => {
    setThemeState(prev => {
      const next = prev === 'light' ? 'dark' : (prev === 'dark' ? 'amoled' : (prev === 'amoled' ? 'tinted' : 'light'));
      storage.setItem('dl_theme', next);
      return next;
    });
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp]);

  const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    const saved = initialData['dl_accent_color'];
    return typeof saved === 'string' && saved.trim() ? saved : 'blue';
  });

  const setAccentColor = useCallback((color: AccentColor) => {
    setAccentColorState(color);
    storage.setItem('dl_accent_color', color);
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp]);

  const [sidebarNavOrder, setSidebarNavOrderState] = useState<string[]>(() => {
    try {
      const rawLs = typeof window !== 'undefined' ? localStorage.getItem('dl_sidebar_nav_order') : null;
      if (rawLs) {
        const parsed = JSON.parse(rawLs);
        if (Array.isArray(parsed)) return parsed.filter((id: any) => typeof id === 'string');
      }
      if (Array.isArray(initialData['dl_sidebar_nav_order'])) {
        return initialData['dl_sidebar_nav_order'].filter((id: any) => typeof id === 'string');
      }
    } catch {}
    return [];
  });

  const [customAiBackgrounds, setCustomAiBackgrounds] = useState<AICertificateBackground[]>(() => {
    const fromInit = initialData['dl_custom_ai_backgrounds'];
    return Array.isArray(fromInit) ? fromInit.filter((b: any) => b && typeof b === 'object') : [];
  });

  const [pickerNamesVersion, setPickerNamesVersion] = useState<number>(0);

  // Sixth-pass S1/S2/S4/S5/S6 (2026-12-07): version counters for the
  // settings-record fields that live in localStorage, not React state.
  // Each is bumped by the window-event listener below when its store
  // changes, so the teacherSettingsRecord memo recomputes and the new
  // record is re-sent in the next P2P delta (same pattern as
  // pickerNamesVersion). mirrorProvider is state itself (initialised
  // from the local cache, which the P2P receive path also writes).
  const [prunedLessonIdsVersion, setPrunedLessonIdsVersion] = useState<number>(0);
  const [homeworkDeletedVersion, setHomeworkDeletedVersion] = useState<number>(0);
  const [dispatchedSentVersion, setDispatchedSentVersion] = useState<number>(0);
  const [grainLibraryVersion, setGrainLibraryVersion] = useState<number>(0);
  const [integrationSyncVersion, setIntegrationSyncVersion] = useState<number>(0);
  const [mirrorProvider, setMirrorProviderState] = useState<MirrorProvider | null>(() =>
    getCachedMirrorProviderLocally()
  );

  useEffect(() => {
    applyAccentToDocument(accentColor);
  }, [accentColor, theme]);

  const [todos, setTodos] = useState<TodoItem[]>(() => {
    const saved = initialData['dl_quick_todos'];
    const raw: any[] = (Array.isArray(saved) ? saved : (Array.isArray(INITIAL_TODOS) ? INITIAL_TODOS : []))
      .filter((item: any) => item && typeof item === 'object');
    const seen = new Set<string>();
    return raw.map((item, idx) => {
      const id = item.id || `todo_${Date.now()}_${idx}`;
      const migratedItem: TodoItem = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        text: item.text || item.title || '',
        completed: !!item.completed,
        dueDate: item.dueDate || undefined,
        category: item.category || undefined,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted,
        version: item.version || 1
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  // P0-3: starts FALSE — persistence effects must not run until the initial
  // state has settled (it used to start true, so the guard below guarded
  // nothing and a mount on empty boot data wrote [] over real storage).
  // Raised by the 150ms settle timer below; bootSettled re-runs the mount-once
  // boot effects that legitimately need to run once after settling.
  const isInitializedRef = React.useRef(false);
  const [bootSettled, setBootSettled] = useState(false);
  // Bundle team E: flips once the idle-preloaded lazy chunks land,
  // so memos that read them synchronously (teacherSettingsRecord)
  // recompute with the real values.
  const [lazyModulesReady, setLazyModulesReady] = useState(false);
  // R20-sync1: keys whose stored value was present-but-corrupt at boot.
  // The sanitizer quarantined them, but boot persistence effects then
  // wrote the sanitized empty/default state over the raw bytes after
  // 150ms. Every boot-effect write goes through this guard; explicit
  // restore/import writes (recovery paths) bypass it deliberately.
  const corruptBootKeysRef = React.useRef<Set<string>>(new Set(getSanitizeCorruptKeys()));
  // R20P2-1: the guard used to (a) be bypassed by boot reconciliation
  // / updateFull*Storage / saveMergedData writing straight over the
  // raw corrupt bytes, and (b) never lift, silently swallowing every
  // legitimate edit for the whole session. Now: raw bytes are copied
  // to a quarantine key first; boot writes stay blocked; the first
  // EXPLICIT write (changed value vs the boot snapshot, an
  // updateFull*Storage call that is not boot reconciliation, or an
  // inbound sync save) releases the guard for that key and persists.
  const corruptQuarantineRef = React.useRef<Map<string, Promise<boolean>>>(new Map());
  const corruptBootSnapshotRef = React.useRef<Map<string, string>>(new Map());
  const quarantineCorruptKey = React.useCallback((key: string): Promise<boolean> => {
    const existing = corruptQuarantineRef.current.get(key);
    if (existing) return existing;
    const job = (async (): Promise<boolean> => {
      try {
        let lsRaw: string | null = null;
        try { lsRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch {}
        const primaryRaw = await storage.getItem(key).catch(() => null);
        if (lsRaw === null && (primaryRaw === null || primaryRaw === undefined)) return true;
        const quarantineKey = `${key}_corrupt_${Date.now()}`;
        await storage.setItem(quarantineKey, { localStorageRaw: lsRaw, primaryValue: primaryRaw ?? null, quarantinedAt: new Date().toISOString() } as any);
        await storage.setItem(`${key}_corrupt_detected`, { key: quarantineKey, at: new Date().toISOString() } as any).catch(() => {});
        return true;
      } catch (err) {
        console.warn(`[AppContext] Could not quarantine corrupt value for ${key}:`, err);
        corruptQuarantineRef.current.delete(key);
        return false;
      }
    })();
    corruptQuarantineRef.current.set(key, job);
    return job;
  }, []);
  const releaseCorruptGuard = React.useCallback(async (key: string): Promise<boolean> => {
    if (!corruptBootKeysRef.current.has(key)) return true;
    const quarantined = await quarantineCorruptKey(key);
    if (!quarantined) return false;
    corruptBootKeysRef.current.delete(key);
    corruptBootSnapshotRef.current.delete(key);
    console.warn(`[AppContext] Corrupt stored value for ${key} quarantined; explicit write released the guard.`);
    return true;
  }, [quarantineCorruptKey]);
  // Review22 P2: durable-write failures were console-only (lessons/
  // payments sync catches, fire-and-forget persist effects) — with a
  // full localStorage the teacher kept working on data that never
  // landed. Central catch: a PERSISTENT Arabic banner (not the 12s
  // toast) stays until a write succeeds, and the failed write is
  // retried on the next change (any persist call / lesson / payment
  // sync), so freeing space + one edit heals it without a restart.
  const [persistFailureKey, setPersistFailureKey] = useState<string | null>(null);
  const pendingPersistRetryRef = React.useRef<Map<string, () => Promise<void>>>(new Map());
  const clearPersistFailure = React.useCallback((key: string) => {
    if (pendingPersistRetryRef.current.delete(key) && pendingPersistRetryRef.current.size === 0) {
      setPersistFailureKey(null);
    }
  }, []);
  const reportPersistFailure = React.useCallback((key: string, err: unknown, retry?: () => Promise<void>) => {
    console.error(`[AppContext] Durable write failed for ${key}:`, err);
    if (retry) pendingPersistRetryRef.current.set(key, retry);
    setPersistFailureKey(key);
  }, []);
  const retryPendingPersists = React.useCallback((exceptKey?: string) => {
    for (const [key, retry] of [...pendingPersistRetryRef.current.entries()]) {
      if (key === exceptKey) continue;
      // Identity guard: a retry that re-reports its own failure
      // (audit chain) replaces the pending entry — resolving must
      // not then clear the fresh failure/banner.
      void retry().then(() => {
        if (pendingPersistRetryRef.current.get(key) === retry) clearPersistFailure(key);
      }).catch(err => {
        console.error(`[AppContext] Persist retry still failing for ${key}:`, err);
        setPersistFailureKey(key);
      });
    }
  }, [clearPersistFailure]);
  // Write + surface: resolves on success (and clears any banner for
  // the key); on failure records the retry + banner and REJECTS so
  // callers that await (updateFull*Storage) still see the failure.
  const persistDurably = React.useCallback(async (key: string, value: any): Promise<void> => {
    try {
      await storage.setItem(key, value);
      clearPersistFailure(key);
    } catch (err) {
      reportPersistFailure(key, err, () => storage.setItem(key, value));
      throw err;
    }
  }, [clearPersistFailure, reportPersistFailure]);
  const persistUnlessCorrupt = React.useCallback((key: string, value: any) => {
    // Any new change retries earlier failed writes first.
    retryPendingPersists(key);
    if (!corruptBootKeysRef.current.has(key)) {
      // Fire-and-forget callers: banner + retry carry the failure,
      // no unhandled rejection.
      return persistDurably(key, value).catch(() => {});
    }
    let serialized = '';
    try { serialized = JSON.stringify(value) ?? ''; } catch { serialized = ''; }
    const bootSnapshot = corruptBootSnapshotRef.current.get(key);
    if (bootSnapshot === undefined) {
      // First (boot) write attempt: remember the sanitized boot value
      // and stay blocked — the raw bytes remain untouched.
      corruptBootSnapshotRef.current.set(key, serialized);
      void quarantineCorruptKey(key);
      console.warn(`[AppContext] NOT overwriting corrupt stored value for ${key}; left untouched for recovery.`);
      return Promise.resolve();
    }
    if (serialized === bootSnapshot) return Promise.resolve();
    // Value changed since boot = explicit edit / inbound data: copy
    // the raw bytes aside, lift the guard, and actually persist.
    return releaseCorruptGuard(key).then(ok => (ok ? persistDurably(key, value).catch(() => {}) : Promise.resolve()));
  }, [persistDurably, quarantineCorruptKey, releaseCorruptGuard, retryPendingPersists]);
  // Finance snapshot auth trigger (N15 fix, 2026-12-07): Firebase Auth
  // restores the session AFTER boot settles, so reading
  // getCurrentHomeworkOwnerUid() once inside the snapshot effect below
  // sees null and the effect never re-runs. Keep the owner uid in
  // state — updated by the existing subscribeTeacherAuth subscription
  // in initSync below — so the snapshot effect (which depends on this
  // state) re-runs on the null -> uid transition and schedules the
  // publish. Initialised from the current value so an already-restored
  // session publishes without waiting for an auth event.
  const [homeworkOwnerUid, setHomeworkOwnerUid] = useState<string | null>(() =>
    getCurrentHomeworkOwnerUid()
  );
  const [syncState, setSyncState] = useState<SyncStateMetadata | null>(null);
  const syncStateRef = React.useRef<SyncStateMetadata | null>(null);
  useEffect(() => {
    syncStateRef.current = syncState;
  }, [syncState]);
  const [isSyncReady, setIsSyncReady] = useState(false);
  const syncRevisionRef = React.useRef<number>(1);

  // Connectivity and Presence States
  const [connectionState, setConnectionState] = useState<SyncConnectionState>(() => connectivityEngine.getState());
  const [devicePresences, setDevicePresences] = useState<Map<string, DevicePresenceState>>(() => presenceService.getPresences());
  const [roomState, setRoomState] = useState<PresenceRoomState>(() => presenceRoom.getState());
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(true);

  const setAutoSyncEnabled = useCallback((enabled: boolean) => {
    setAutoSyncEnabledState(enabled);
    autoSyncEngine.setEnabled(enabled);
  }, []);

  useEffect(() => {
    let cleanupFns: Array<() => void> = [];
    async function initSync() {
      // P3 (fifth-pass 2026-12-07): only report sync ready when init
      // actually succeeded — the old `finally` set it even after a
      // throw, so the app claimed sync ready while sync never started.
      let initSucceeded = false;
      try {
        // P3: the migration runs in its own try/catch. A storage throw
        // inside runSyncMigration() used to abort the whole init — the
        // subscribeTeacherAuth registration below (which feeds the N15
        // finance-snapshot trigger via homeworkOwnerUid) never ran, so
        // no snapshot was ever published for the session, with no
        // signal anywhere. Migration failure now logs and continues.
        try {
          await runSyncMigration();
        } catch (migrationErr) {
          console.error('[AppContext] Sync migration failed — continuing sync init without it:', migrationErr);
        }
        const state = await storage.getItem<SyncStateMetadata>('dl_sync_state');
        if (state) {
          setSyncState(state);
          syncRevisionRef.current = state.localRevisionCounter;
          startLocalServer(state.localDeviceName, state.localDeviceId, state, syncDataSource).catch(err => {
            console.warn('[AppContext] Initial P2P host start notice:', err);
          });
        }

        connectivityEngine.init();
        const unsubscribeConn = connectivityEngine.subscribe((newConnState) => {
          setConnectionState(newConnState);
        });
        cleanupFns.push(unsubscribeConn);

        presenceService.start(() => syncStateRef.current?.pairedPeers || []);
        const unsubscribePresence = presenceService.subscribe((newPresences) => {
          // Perf: heartbeat-only updates keep the old Map identity
          // (see presenceMapsUiEqual) — no whole-tree re-render.
          setDevicePresences((prev) => (presenceMapsUiEqual(prev, newPresences) ? prev : newPresences));
          const anyOnline = Array.from(newPresences.values()).some(p => p.isOnline);
          connectivityEngine.setPeersReady(anyOnline);
        });
        cleanupFns.push(unsubscribePresence);

        const unsubscribeRoom = presenceRoom.subscribe((nextRoomState) => {
          // Perf: members broadcasts that only moved lastSeen keep
          // the old state identity (see roomStatesUiEqual).
          setRoomState((prev) => (roomStatesUiEqual(prev, nextRoomState) ? prev : nextRoomState));
        });
        cleanupFns.push(unsubscribeRoom);

        const syncRoomForUser = (user: { uid?: string | null } | null) => {
          // Device-bug fix (discovery invisible): syncStateRef is
          // only filled by an effect after setSyncState renders,
          // but the first calls below (and subscribeTeacherAuth's
          // immediate callback) run before that — they saw a null
          // ref, returned early, and the presence room never
          // started, so same-account devices never appeared in
          // discovery. Fall back to the state loaded above.
          const st = syncStateRef.current || state;
          if (!st?.localDeviceId) return;
          const platform = Capacitor.isNativePlatform() ? 'android' : 'web';
          void presenceRoom.start({
            uid: user?.uid || null,
            deviceId: st.localDeviceId,
            deviceName: st.localDeviceName,
            platform
          });
        };

        // Bundle E: firebase/homework chunks load on demand here;
        // a load failure is caught by initSync's outer handler and
        // sync simply does not report ready (fail closed).
        await Promise.all([firebaseCloudSyncLazy.load(), homeworkStorageSyncLazy.load()]);
        syncRoomForUser(getActiveCloudUser());
        const unsubAuth = subscribeTeacherAuth((u) => {
          syncRoomForUser(u);
          // Finance snapshot trigger (N15 fix): mirror the auth uid
          // into state; the snapshot effect below depends on it, so
          // the publish is scheduled once the session restores — and
          // skipped on sign-out (uid -> null).
          setHomeworkOwnerUid(u?.uid ?? null);
        });
        cleanupFns.push(unsubAuth);

        const stopRediscovery = startRediscoveryLoop(() => syncStateRef.current?.pairedPeers || []);
        cleanupFns.push(stopRediscovery);
        initSucceeded = true;
      } catch (err) {
        console.error('Failed to initialize sync:', err);
      } finally {
        if (initSucceeded) setIsSyncReady(true);
      }
    }
    void initSync();
    return () => {
      cleanupFns.forEach((fn) => {
        try {
          fn();
        } catch {}
      });
    };
  }, []);

  const [externalDataVersion, setExternalDataVersion] = useState<number>(0);
  const bumpExternalDataVersion = useCallback(() => {
    setExternalDataVersion(v => v + 1);
  }, []);

  // Hang fix (2026-12-22): publishing the revision counter used to
  // setSyncState + write dl_sync_state PER RECORD — a new syncState
  // identity re-renders every useApp consumer and re-runs the header
  // badge's full-record outbox scan, once per record in any bulk
  // operation with an await between records. The counter is not
  // displayed; syncRevisionRef is authoritative in-memory. Publish
  // (React state + storage) is coalesced into one trailing flush
  // per burst, reading the freshest state/counter at flush time so
  // it can never regress a pairing/watermark write made meanwhile.
  // The ref is updated synchronously on every bump so any writer
  // spreading syncStateRef.current already carries the new counter.
  const revisionPublishCoalescerRef = React.useRef<ReturnType<typeof createRevisionCounterCoalescer> | null>(null);
  if (!revisionPublishCoalescerRef.current) {
    // Hang hunt 2026-12-24: 250ms fixed window still published once
    // per record in bulk ops whose per-record await (persist debounce)
    // exceeds the window — each publish re-renders all useApp
    // consumers + re-runs the badge full-record scan. Trailing 1s
    // window, hard cap 3s from the first bump; flush on hide (below)
    // still closes the durability window on backgrounding. The event
    // lets useDlSyncState update without its 3s IndexedDB poll.
    revisionPublishCoalescerRef.current = createRevisionCounterCoalescer(() => {
      const current = syncStateRef.current;
      if (!current) return;
      const published = { ...current, localRevisionCounter: syncRevisionRef.current };
      syncStateRef.current = published;
      setSyncState(published);
      storage.setItem('dl_sync_state', published);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dl_sync_state_changed', { detail: published }));
      }
    }, 1000, undefined, 3000);
  }
  useEffect(() => {
    // Close the coalescing window when the app backgrounds.
    const flushOnHide = () => revisionPublishCoalescerRef.current?.flush();
    const onVisibility = () => { if (document.hidden) flushOnHide(); };
    window.addEventListener('pagehide', flushOnHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushOnHide);
      document.removeEventListener('visibilitychange', onVisibility);
      revisionPublishCoalescerRef.current?.flush();
    };
  }, []);
  const advanceSyncRevision = useCallback((): number => {
    const nextRev = syncRevisionRef.current + 1;
    syncRevisionRef.current = nextRev;
    if (syncStateRef.current) {
      syncStateRef.current = { ...syncStateRef.current, localRevisionCounter: nextRev };
      revisionPublishCoalescerRef.current?.bump();
    }
    return nextRev;
  }, []);

  const wrapMutation = useCallback(<T extends any>(item: T): T => {
    const deviceId = syncStateRef.current?.localDeviceId || 'local';
    const nextRev = advanceSyncRevision();
    const tracked = trackLocalMutation(item as any, deviceId, nextRev) as T;
    autoSyncEngine.notifyLocalMutation();
    return tracked;
  }, [advanceSyncRevision]);

  const wrapDeletion = useCallback(<T extends any>(item: T): T => {
    const deviceId = syncStateRef.current?.localDeviceId || 'local';
    const nextRev = advanceSyncRevision();
    const tracked = trackLocalDeletion(item as any, deviceId, nextRev) as T;
    autoSyncEngine.notifyLocalMutation();
    return tracked;
  }, [advanceSyncRevision]);

  // Judy 2026-12-18: record every automatic lesson removal with its
  // reason so a disappearance is never again untraceable.
  // Review22 P2: appends were unserialized async read-modify-writes —
  // a multi-reason sweep (one call per reason) raced itself and lost
  // entries, silently (empty catch). Serialize on one promise chain;
  // a failed write surfaces via the persistent save-failure banner
  // and retries (through the same chain, so order is preserved) on
  // the next change. The heal awaits this chain before reading the
  // audit, so deleteLesson's teacher-delete entry always lands
  // before the refresh heal classifies the slot.
  const lessonDeletionAuditChainRef = React.useRef<Promise<void>>(Promise.resolve());
  // 2026-12-22: healed lesson ids already announced this session —
  // the heal toast must not repeat for the same lessons.
  const healedToastShownIdsRef = React.useRef<Set<string>>(new Set());
  const auditAutomaticLessonRemoval = useCallback((lessons: any[], reason: string): Promise<void> => {
    if (!lessons || lessons.length === 0) return lessonDeletionAuditChainRef.current;
    const job = lessonDeletionAuditChainRef.current.then(async () => {
      const existing = await storage.getItem(LESSON_DELETION_AUDIT_KEY).catch(() => null);
      await storage.setItem(LESSON_DELETION_AUDIT_KEY, appendLessonDeletionAudit(existing, lessons, reason));
      clearPersistFailure(LESSON_DELETION_AUDIT_KEY);
    });
    lessonDeletionAuditChainRef.current = job.catch(err => {
      reportPersistFailure(LESSON_DELETION_AUDIT_KEY, err, () => auditAutomaticLessonRemoval(lessons, reason));
    });
    return lessonDeletionAuditChainRef.current;
  }, [clearPersistFailure, reportPersistFailure]);

  const bumpSyncRevision = useCallback(() => {
    if (syncStateRef.current) {
      advanceSyncRevision();
      autoSyncEngine.notifyLocalMutation();
    }
  }, [advanceSyncRevision]);

  // P0-3: boot settle gate — persistence effects (guarded by
  // isInitializedRef) must not fire on mount with not-yet-loaded state.
  // Mounting on empty data (boot failure / repair) can therefore no longer
  // write [] over real storage; the first real user change persists normally.
  useEffect(() => {
    const timer = setTimeout(() => {
      isInitializedRef.current = true;
      setBootSettled(true);
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // Reconcile pickerNames storage keys safely on boot & listen for UI pref / AI background mutations
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const { names, needsMirrorSync } = readMergedPickerNames();
    if (names !== null && needsMirrorSync) {
      writeSyncedPickerNames(names, false);
    }

    getAllAIBackgroundsIncludingDeleted()
      .then((bgs) => {
        if (Array.isArray(bgs) && bgs.length > 0) {
          setCustomAiBackgrounds((prev) => (prev.length > 0 ? prev : bgs));
        }
      })
      .catch(() => {});

    const handleSidebarUpdated = (evt: Event) => {
      const order = (evt as CustomEvent)?.detail?.order;
      if (Array.isArray(order)) {
        setSidebarNavOrderState(order.filter((id: any) => typeof id === 'string'));
        bumpSettingsTimestamp();
        bumpSyncRevision();
      }
    };

    const handleAiBgMutated = () => {
      getAllAIBackgroundsIncludingDeleted()
        .then((latest) => {
          setCustomAiBackgrounds(latest);
          storage.setItem('dl_custom_ai_backgrounds', latest);
          bumpSyncRevision();
        })
        .catch(() => {});
    };

    const handleLocalDataMutated = (evt: Event) => {
      const source = (evt as CustomEvent)?.detail?.source;
      if (source === 'pickerNames') {
        setPickerNamesVersion(v => v + 1);
        bumpSettingsTimestamp();
        bumpSyncRevision();
      }
    };

    // Sixth-pass S1/S2/S4/S5/S6 (2026-12-07): the settings-record fields
    // below live in localStorage, not React state — each writer
    // dispatches a change event ONLY when its store actually changed
    // (change-gated, so applying an already-known set received over P2P
    // does not re-bump the revision and ping-pong the record back).
    // The bump makes the settings memo recompute and the new record
    // re-send in the next delta.
    const bumpSettingsRecordForLocalChange = (bumpVersion: () => void) => {
      bumpVersion();
      bumpSettingsTimestamp();
      bumpSyncRevision();
    };
    const handlePrunedLessonsChanged = () => {
      bumpSettingsRecordForLocalChange(() => setPrunedLessonIdsVersion(v => v + 1));
    };
    const handleDispatchedSentChanged = () => {
      bumpSettingsRecordForLocalChange(() => setDispatchedSentVersion(v => v + 1));
    };
    const handleGrainLibraryChanged = () => {
      bumpSettingsRecordForLocalChange(() => setGrainLibraryVersion(v => v + 1));
    };
    const handleIntegrationSyncChanged = () => {
      bumpSettingsRecordForLocalChange(() => setIntegrationSyncVersion(v => v + 1));
    };
    const handleMirrorProviderChanged = (evt: Event) => {
      const next = (evt as CustomEvent)?.detail?.provider;
      if (next === 'youtube' || next === 'dailymotion' || next === 'both') {
        setMirrorProviderState(next as MirrorProvider);
        bumpSettingsTimestamp();
        bumpSyncRevision();
      }
    };

    const handleRecordPurged = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (!detail || !detail.id || !detail.type) return;
      applyCascadePurgeTombstonesToAppState([
        {
          id: String(detail.id),
          type: detail.type,
          purgedAt: new Date().toISOString(),
          updatedAt: Date.now(),
          originRevision: (syncRevisionRef.current || 1) + 1
        }
      ]);
    };

    window.addEventListener('gluck-sidebar-nav-updated', handleSidebarUpdated);
    window.addEventListener('gluck-ai-backgrounds-mutated', handleAiBgMutated);
    window.addEventListener('gluck-local-data-mutated', handleLocalDataMutated);
    window.addEventListener('gluck-record-purged', handleRecordPurged);
    window.addEventListener(PRUNED_LESSON_IDS_CHANGED_EVENT, handlePrunedLessonsChanged);
    window.addEventListener('gluck_whatsapp_dispatched', handleDispatchedSentChanged);
    window.addEventListener('gluck_morning_reminder_sent', handleDispatchedSentChanged);
    window.addEventListener('gluck_payment_reminder_sent', handleDispatchedSentChanged);
    window.addEventListener(GRAIN_LIBRARY_CHANGED_EVENT, handleGrainLibraryChanged);
    window.addEventListener(INTEGRATION_SYNC_CHANGED_EVENT, handleIntegrationSyncChanged);
    window.addEventListener(MIRROR_PROVIDER_CHANGED_EVENT, handleMirrorProviderChanged);
    return () => {
      window.removeEventListener('gluck-sidebar-nav-updated', handleSidebarUpdated);
      window.removeEventListener('gluck-ai-backgrounds-mutated', handleAiBgMutated);
      window.removeEventListener('gluck-local-data-mutated', handleLocalDataMutated);
      window.removeEventListener('gluck-record-purged', handleRecordPurged);
      window.removeEventListener(PRUNED_LESSON_IDS_CHANGED_EVENT, handlePrunedLessonsChanged);
      window.removeEventListener('gluck_whatsapp_dispatched', handleDispatchedSentChanged);
      window.removeEventListener('gluck_morning_reminder_sent', handleDispatchedSentChanged);
      window.removeEventListener('gluck_payment_reminder_sent', handleDispatchedSentChanged);
      window.removeEventListener(GRAIN_LIBRARY_CHANGED_EVENT, handleGrainLibraryChanged);
      window.removeEventListener(INTEGRATION_SYNC_CHANGED_EVENT, handleIntegrationSyncChanged);
      window.removeEventListener(MIRROR_PROVIDER_CHANGED_EVENT, handleMirrorProviderChanged);
    };
  }, []);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_quick_todos', todos);
  }, [todos, bootSettled]);

  const [activeTab, setActiveTabState] = useState<'home' | 'assistant' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings' | 'worship'>('home');

  const setActiveTab = useCallback((tab: 'home' | 'assistant' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings' | 'worship') => {
    const validTabs = ['home', 'assistant', 'schedule', 'students', 'parentPortal', 'history', 'payments', 'finance', 'reports', 'settings', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'worship'];
    if (validTabs.includes(tab)) {
      setActiveTabState(tab);
    } else {
      setActiveTabState('home');
    }
  }, []);

  const [profile, setProfile] = useState<TeacherProfile>(() => {
    const saved = initialData['dl_profile'];
    const hasSavedValidProfile = Boolean(
      saved &&
      typeof saved.displayName === 'string' &&
      saved.displayName.trim() !== '' &&
      saved.displayName.trim() !== 'Teacher' &&
      saved.displayName.trim() !== 'أ. أحمد محمود'
    );
    let setupCompletedFlag = false;
    try {
      setupCompletedFlag = typeof window !== 'undefined' && localStorage.getItem('dl_setup_completed') === 'true';
    } catch { /* restricted storage: fall back to the saved profile */ }
    const isCompleted = setupCompletedFlag || hasSavedValidProfile;
    if (hasSavedValidProfile && typeof window !== 'undefined') {
      try {
        if (localStorage.getItem('dl_setup_completed') !== 'true') {
          localStorage.setItem('dl_setup_completed', 'true');
        }
      } catch {
        // Ignore restricted localStorage
      }
    }
    if (!isCompleted) {
      return {
        id: 't1',
        displayName: '',
        displayNameAr: '',
        displayNameEn: '',
        email: '',
        avatarUrl: '',
        currency: 'EGP', // Live Team A 2026-12-22: EGP like finance/accounts, never USD
        language: 'ar',
        phone: '',
        workingHours: {
          workingDays: [],
          startTime: '08:00',
          endTime: '16:00',
        },
        weeklyWorkingHours: {}
      };
    }
    return saved !== null && saved !== undefined ? saved : INITIAL_TEACHER_PROFILE;
  });

  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const saved = initialData['dl_language'] as AppLanguage;
    if (saved && ['ar', 'en', 'de'].includes(saved)) return saved;
    const profileSaved = initialData['dl_profile'];
    if (profileSaved) {
      if (profileSaved.language && ['ar', 'en', 'de'].includes(profileSaved.language)) return profileSaved.language;
    }
    return INITIAL_TEACHER_PROFILE.language || 'ar';
  });

  // Bundle team E: en/de translation packs are lazy chunks; ar is the
  // only pack in the entry. t() falls back de -> en -> ar exactly as
  // before once the packs land; until then ar shows (never blank).
  const [loadedTranslationPacks, setLoadedTranslationPacks] = useState<{
    en?: Record<TranslationKey, string>;
    de?: Record<TranslationKey, string>;
  }>({});
  const loadTranslationPacks = useCallback(async (): Promise<boolean> => {
    try {
      const [enMod, deMod] = await Promise.all([
        import('../i18n/translationsEn'),
        import('../i18n/translationsDe'),
      ]);
      setLoadedTranslationPacks({ en: enMod.enTranslations, de: deMod.deTranslations });
      return true;
    } catch {
      return false;
    }
  }, []);
  useEffect(() => {
    if (language !== 'ar' && (!loadedTranslationPacks.en || !loadedTranslationPacks.de)) {
      void loadTranslationPacks();
    }
  }, [language, loadedTranslationPacks.en, loadedTranslationPacks.de, loadTranslationPacks]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    const applyLanguage = () => {
      setLanguageState(lang);
      storage.setItem('dl_language', lang);
      setProfile(prev => {
        const updated = { ...prev, language: lang };
        storage.setItem('dl_profile', updated);
        return updated;
      });
      bumpSettingsTimestamp();
      bumpSyncRevision();
    };
    if (lang === 'ar' || (loadedTranslationPacks.en && loadedTranslationPacks.de)) {
      applyLanguage();
      return;
    }
    // Fail closed: switch only after the en/de packs actually load;
    // on failure the current language stays exactly as it was.
    void loadTranslationPacks().then((ok) => { if (ok) applyLanguage(); });
  }, [bumpSettingsTimestamp, bumpSyncRevision, loadedTranslationPacks.en, loadedTranslationPacks.de, loadTranslationPacks]);

  useEffect(() => {
    document.documentElement.setAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', language);
    // Army31 #12 / army-ui P3-13: browser tab / SR page title follows
    // the UI language instead of staying English forever.
    document.title = language === 'ar'
      ? 'Glück — مدير مدرس الألماني'
      : language === 'de'
        ? 'Glück — Deutschlehrer Manager'
        : 'Gluck — German Teacher Manager';
  }, [language]);

  const t = useCallback((key: TranslationKey, params?: TranslationParams): string => {
    const packs: Partial<Record<AppLanguage, Record<TranslationKey, string>>> = {
      ar: arTranslations,
      en: loadedTranslationPacks.en,
      de: loadedTranslationPacks.de,
    };
    const val = packs[language]?.[key] || packs['de']?.[key] || packs['en']?.[key] || packs['ar']?.[key];
    if (val !== undefined && val !== null && val !== '') return interpolateTranslation(val, params);
    return '';
  }, [language, loadedTranslationPacks]);

  const _t = useCallback((ar: string, en: string, de?: string): string => {
    return language === 'ar' ? ar : language === 'de' ? (de || en) : en;
  }, [language]);

  // Unified Report Language State (Shared across all reports & reminder messages)
  const [reportLanguage, setReportLanguageState] = useState<AppLanguage>(() => {
    let localFallback: string | null = null;
    try {
      localFallback = typeof window !== 'undefined' ? localStorage.getItem('dl_report_language') : null;
    } catch { /* restricted storage: initialData/default decides */ }
    const saved = (initialData['dl_report_language'] || localFallback) as AppLanguage;
    if (saved && ['ar', 'en', 'de'].includes(saved)) return saved;
    return 'ar'; // Default report language is Arabic
  });

  const setReportLanguage = useCallback((lang: AppLanguage) => {
    setReportLanguageState(lang);
    storage.setItem('dl_report_language', lang);
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  const reportT = useCallback((ar: string, en: string, de?: string): string => {
    return reportLanguage === 'ar' ? ar : reportLanguage === 'de' ? (de || en) : en;
  }, [reportLanguage]);

  // S7 (sixth pass): Lernstudio game results, synced P2P as their own
  // collection (append-only by id, cap 200). Initialised from boot data,
  // refreshed from storage on mount, and kept live by the event
  // recordLernstudioGameResult dispatches after every recorded game.
  const [lernstudioGameResults, setLernstudioGameResults] = useState<LernstudioGameResult[]>(() => {
    const saved = initialData[LERNSTUDIO_GAME_RESULTS_STORAGE_KEY];
    // Team33 #2: boot entries obey the same invariants as recorded ones.
    return Array.isArray(saved)
      ? saved
          .map((r: any) => sanitizeLernstudioGameResult(r))
          .filter((r: any) => r !== null)
      : [];
  });
  const lernstudioGameResultsRef = useRef<LernstudioGameResult[]>(lernstudioGameResults);
  useEffect(() => {
    lernstudioGameResultsRef.current = lernstudioGameResults;
  }, [lernstudioGameResults]);
  useEffect(() => {
    let cancelled = false;
    loadLernstudioGameResults()
      .then((res) => { if (!cancelled) setLernstudioGameResults(res); })
      .catch(() => {});
    const handler = (evt: Event) => {
      const next = (evt as CustomEvent)?.detail?.results;
      if (Array.isArray(next)) {
        setLernstudioGameResults(next);
        autoSyncEngine.notifyMutation('lernstudioGameResults', 'local_game_result');
      }
    };
    window.addEventListener('gluck-lernstudio-game-results-updated', handler);
    return () => {
      cancelled = true;
      window.removeEventListener('gluck-lernstudio-game-results-updated', handler);
    };
  }, []);

  // S12 (sixth pass): the absent-names flag is report CONTENT, so it is
  // owned here and synced in the settings record. The old per-device
  // localStorage key stays as the local mirror (and the migration source
  // for devices that set it before this change). The setter is the only
  // writer; inbound settings apply through saveMergedData, not this.
  const [showAbsentNamesInGroupReport, setShowAbsentNamesInGroupReportState] = useState<boolean>(() => {
    try {
      const saved = typeof window !== 'undefined'
        ? localStorage.getItem('dl_show_absent_names_in_group_report')
        : null;
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const setShowAbsentNamesInGroupReport = useCallback((show: boolean) => {
    setShowAbsentNamesInGroupReportState(show);
    try {
      localStorage.setItem('dl_show_absent_names_in_group_report', String(show));
    } catch {}
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  // S11 (sixth pass): auto-backup schedule prefs, owned here and synced in
  // the settings record. The backup BLOBS stay per-device by design — only
  // these four values travel. The localStorage keys stay as the local
  // mirror (useAutomatedDailyBackup still reads them directly).
  const [autoBackupPrefs, setAutoBackupPrefsState] = useState<AutoBackupPrefs>(() => {
    return readAutoBackupPrefsFromStorage();
  });
  const setAutoBackupPrefs = useCallback((prefs: AutoBackupPrefs) => {
    const next: AutoBackupPrefs = {
      ...DEFAULT_AUTO_BACKUP_PREFS,
      ...prefs,
      retention: Math.max(1, Math.floor(Number(prefs?.retention) || DEFAULT_AUTO_BACKUP_PREFS.retention))
    };
    setAutoBackupPrefsState(next);
    writeAutoBackupPrefsToStorage(next);
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  
  // Initial state for fresh start with duplicate ID sanitization.
  // Standing rule: group names are English — englishize the loaded
  // groups against the loaded students (dl_students, the students
  // state does not exist yet) before they ever render. Ids, lessons
  // and portal links are untouched; converted groups keep
  // originalArabicName and are wrapMutation-stamped by the one-time
  // effect after boot healing below, so the English name is a real
  // local mutation that syncs instead of reverting from a peer.
  const [initialGroupsState] = useState(() => {
    const saved = initialData['dl_groups'];
    const raw: Group[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    const deduped = raw
      .filter((item): item is Group => !!item && typeof item === 'object')
      .map((item, idx) => {
        const id = String(item.id || `grp_${idx}`);
        if (seen.has(id)) {
          const newId = `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}`;
          return { ...item, id: newId };
        }
        seen.add(id);
        return { ...item, id };
      });
    const initialStudents: Student[] = Array.isArray(initialData['dl_students']) ? initialData['dl_students'] : [];
    return englishizeGroupsPreservingOriginal(deduped, initialStudents);
  });
  const [groups, setGroups] = useState<Group[]>(initialGroupsState.groups);
  // Review20 pass8 core #3: synchronous mirror of `groups` for
  // create-then-enrol flows (AddGroupModal create-student-with-group,
  // AiImportModal): addGroup + addStudent run in the SAME handler, so
  // addStudent's render closure cannot see the just-created group —
  // the student landed groupless with a weekly label even in a new
  // biweekly group. addGroup/updateGroup write the ref synchronously;
  // this effect re-syncs it after every other groups mutation.
  const groupsRef = useRef<Group[]>(groups);
  useEffect(() => { groupsRef.current = groups; }, [groups]);

  const [students, setStudents] = useState<Student[]>(() => {
    const saved = initialData['dl_students'];
    const raw: Student[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw
      .filter((item): item is Student => !!item && typeof item === 'object')
      .map((item, idx) => {
        const id = String(item.id || `st_${idx}`);
        let st: Student = { ...item, id };
        if (seen.has(id)) {
          const newId = `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}`;
          st = { ...st, id: newId };
        }
        seen.add(st.id);

        // R20-data9: inline avatars are NOT stripped at boot — the
        // persistence effect wrote the stripped state back, deleting
        // the photo permanently.
        return st;
      });
  });

  // Memory Optimization: Filter active lessons for global RAM state (current month / last 60 days + future / pending + unpaid completed for paying students up to 365 days)
  const filterActiveLessons = useCallback((raw: Lesson[]): Lesson[] => {
    return filterActiveLessonsList(raw, students, groups);
  }, [groups, students]);

  // One-time startup deduplication across all existing lessons & payments (students is already initialized above)
  const initialLessonDeduplication = useMemo(() => {
    const saved = initialData['dl_lessons'];
    const raw: Lesson[] = Array.isArray(saved) ? saved : [];
    const savedRecentlyDeleted = initialData['dl_recently_deleted'];
    const savedArchive = initialData[PRUNED_LESSONS_BACKUP_KEY];
    const savedDismissed = initialData['dl_dismissed_dashboard_lessons'];
    // Only run synchronous startup tombstone repair if the authoritative pruned archive is already preloaded;
    // otherwise the async mount effect loads all authoritative stores from storage first.
    if (Array.isArray(savedArchive)) {
      repairFutureAutoLessonTombstones({
        storedLessons: raw,
        recentlyDeletedLessons: Array.isArray(savedRecentlyDeleted?.lessons) ? savedRecentlyDeleted.lessons : [],
        purgedRecords: Array.isArray(savedRecentlyDeleted?.purgedRecords) ? savedRecentlyDeleted.purgedRecords : [],
        prunedArchiveLessons: savedArchive,
        dismissedLessonIds: Array.isArray(savedDismissed) ? savedDismissed : []
      });
    }
    const prunedIds = getPrunedLessonIds();
    // M-G2 (2026-12-08, lesson flip-back): a tombstoned id is dropped at
    // load ONLY while the stored record is still prunable (future bloat or
    // settled history). A tombstoned-but-live lesson (terminal status,
    // report, or a date inside the live window) must LOAD — dropping it
    // here is what made a save come back empty after reopen.
    const filteredRaw = raw.filter(
      (l) => l && l.id && !(prunedIds.has(l.id) && isTombstonedLessonStillPrunable(l))
    );
    return deduplicateLessonList(filteredRaw, students);
  }, []);

  const initialPaymentDeduplication = useMemo(() => {
    const saved = initialData['dl_payments'];
    const raw: PaymentRecord[] = Array.isArray(saved) ? saved : [];
    // Army31 #1: notes saved before t() interpolation contain literal
    // "${prorateModalItem...}" code — strip it once at load so the
    // cleaned text is what gets persisted back / synced / exported.
    return deduplicatePaymentsList(raw.map(cleanLegacyPlaceholderNote), initialLessonDeduplication.idMap);
  }, [initialLessonDeduplication]);

  const [lessons, setLessons] = useState<Lesson[]>(() => {
    return filterActiveLessons(initialLessonDeduplication.deduplicated);
  });

  const fullLessonsRef = useRef<Lesson[]>(initialLessonDeduplication.deduplicated);

  // Authoritative async startup repair for future l_auto_ tombstones across full storage (dl_lessons, dl_recently_deleted, pruned archive)
  useEffect(() => {
    repairFutureAutoLessonTombstonesFromStorage({
      storedLessons: fullLessonsRef.current || [],
      recentlyDeletedLessons: recentlyDeletedRef.current?.lessons || [],
      purgedRecords: recentlyDeletedRef.current?.purgedRecords || []
    }).catch(() => {});
  }, []);

  // Memory Optimization: Sanitize and keep active non-deleted payments for global RAM state
  const filterActivePayments = useCallback((raw: PaymentRecord[]): PaymentRecord[] => {
    const seenIds = new Set<string>();
    return (Array.isArray(raw) ? raw : [])
      .map(p => {
        if (!p) return p;
        // Same legacy-note cleanup for records arriving via sync/restore.
        p = cleanLegacyPlaceholderNote(p);
        if (p.lessonDates && p.lessonDates.some((d: string) => !/\d{2}\/\d{2}\/\d{4}/.test(d))) {
          const fallbackBaseDate = p.dueDate || p.paidDate || formatLocalDate(new Date());
          return {
            ...p,
            lessonDates: sanitizePaymentLessonDates(p.lessonDates, fallbackBaseDate, p.bundleSize || 8)
          };
        }
        return p;
      })
      .filter(p => {
        if (!p || !p.id || seenIds.has(p.id)) return false;
        if (p.deleted) return false;
        seenIds.add(p.id);
        return true;
      });
  }, []);

  const [payments, setPayments] = useState<PaymentRecord[]>(() => {
    return filterActivePayments(initialPaymentDeduplication.deduplicated);
  });

  const fullPaymentsRef = useRef<PaymentRecord[]>(initialPaymentDeduplication.deduplicated);

  // Lernstudio Sets State & Persistence (Strictly Deduplicated)
  // C3: set by the initializer below when the stored sets value is corrupt
  // (not an array) so a mount effect can quarantine it and warn the teacher.
  const corruptLernstudioSetsRef = useRef<{ raw: unknown } | null>(null);
  const [lernstudioSets, setLernstudioSets] = useState<LernstudioSet[]>(() => {
    const saved = initialData['dl_lernstudio_sets'];
    let rawSets: LernstudioSet[] = [];

    if (Array.isArray(saved) && saved.length > 0) {
      // Filter out old legacy sets ('set_def_') in favor of new massive 300-set children curriculum
      const nonLegacySaved = saved.filter((s: any) => s && s.id && !String(s.id).startsWith('set_def_'));
      const existingIds = new Set(nonLegacySaved.map((s: any) => s.id));
      // R20-sync6/data5: a permanently deleted built-in (purge
      // tombstone) must not be re-seeded pristine at boot.
      const purgedSetIds = new Set(
        ((initialData['dl_recently_deleted']?.purgedRecords || []) as any[])
          .filter((p: any) => p && (p.type === 'lernstudioSet' || p.type === 'lernstudioSets'))
          .map((p: any) => p.id)
      );
      const missingDefaults = DEFAULT_LERNSTUDIO_SETS.filter((ds) => !existingIds.has(ds.id) && !purgedSetIds.has(ds.id));

      const enrichedSaved = nonLegacySaved.map((s: LernstudioSet) => {
        const defaultMatch = DEFAULT_LERNSTUDIO_SETS.find((ds) => ds.id === s.id);
        if (defaultMatch) {
          return normalizeLernstudioSet({
            ...defaultMatch,
            ...s,
            grade: s.grade || defaultMatch.grade,
            setKind: s.setKind || defaultMatch.setKind,
            contentOrigin: s.contentOrigin || defaultMatch.contentOrigin,
            grammarContent: s.grammarContent || defaultMatch.grammarContent,
            titleTranslations: s.titleTranslations || defaultMatch.titleTranslations,
            topicTranslations: s.topicTranslations || defaultMatch.topicTranslations,
            descriptionTranslations: s.descriptionTranslations || defaultMatch.descriptionTranslations
          });
        }
        return normalizeLernstudioSet(s);
      });

      rawSets = [...enrichedSaved, ...missingDefaults.map((ds) => normalizeLernstudioSet(ds))];
    } else if (saved !== null && saved !== undefined && !Array.isArray(saved)) {
      // C3: CORRUPT storage, not empty storage. An empty array is a
      // legitimate stored value (all sets deleted), never corruption. storage.getItem returns the
      // raw unparseable string when JSON.parse fails, so a non-array saved
      // value means the teacher's sets are damaged — fall back to the
      // defaults for this session WITHOUT overwriting the stored key, and
      // let the mount effect below quarantine the corrupt value + warn.
      corruptLernstudioSetsRef.current = { raw: saved };
      rawSets = DEFAULT_LERNSTUDIO_SETS.map((ds) => normalizeLernstudioSet(ds));
    } else {
      const purgedSetIds = new Set(
        ((initialData['dl_recently_deleted']?.purgedRecords || []) as any[])
          .filter((p: any) => p && (p.type === 'lernstudioSet' || p.type === 'lernstudioSets'))
          .map((p: any) => p.id)
      );
      rawSets = DEFAULT_LERNSTUDIO_SETS.filter((ds) => !purgedSetIds.has(ds.id)).map((ds) => normalizeLernstudioSet(ds));
    }

    // Deduplicate by stable ID only. Different teachers may intentionally create
    // distinct shared sets with the same title, so title-based filtering loses valid sets.
    const seenIds = new Set<string>();
    const deduped: LernstudioSet[] = [];

    for (const set of rawSets) {
      if (!set || !set.id || seenIds.has(set.id)) continue;
      seenIds.add(set.id);
      deduped.push(set);
    }

    // C3: never write the defaults over a corrupt stored value — the
    // original key stays untouched so the data can still be recovered.
    // P0-3: also never write when nothing was stored at all (saved == null):
    // that is either a genuine first run (defaults live in state and are
    // persisted on the first real set edit) or a failed storage read — and
    // in the latter case writing defaults would wipe the teacher's real sets.
    if (!corruptLernstudioSetsRef.current && saved !== null && saved !== undefined) {
      persistUnlessCorrupt('dl_lernstudio_sets', deduped); // R20-sync1
    }
    return deduped;
  });

  const saveLernstudioSet = useCallback((newSet: LernstudioSet, opts?: { silent?: boolean }) => {
    const profileTeacherName = (
      profile?.displayNameAr?.trim() ||
      profile?.nameAr?.trim() ||
      profile?.displayName?.trim() ||
      profile?.displayNameEn?.trim() ||
      profile?.nameEn?.trim() ||
      ''
    );
    const isBuiltin =
      Boolean(newSet?.id) &&
      (newSet.id.startsWith('curric_') ||
        newSet.id.startsWith('set_def_') ||
        DEFAULT_LERNSTUDIO_SETS.some((ds) => ds.id === newSet.id));

    setLernstudioSets(prev => {
      const existing = prev.find(s => s.id === newSet.id);
      const resolvedCreatorName = isBuiltin
        ? undefined
        : (newSet.createdByTeacherName?.trim() ||
           existing?.createdByTeacherName?.trim() ||
           profileTeacherName ||
           undefined);
      const resolvedCreatorUid = isBuiltin
        ? undefined
        : (newSet.createdByUid?.trim() ||
           existing?.createdByUid?.trim() ||
           getCurrentHomeworkOwnerUid() ||
           undefined);

      const cleanedNewSet = normalizeLernstudioSet(
        stripHeavyGrammarMediaForSync({
          ...newSet,
          contentOrigin: isBuiltin ? 'builtin' : newSet.contentOrigin || existing?.contentOrigin || 'teacher_created',
          version: ((existing?.version || (newSet as any).version || 0) + 1),
          ...(resolvedCreatorName ? { createdByTeacherName: resolvedCreatorName } : {}),
          ...(resolvedCreatorUid ? { createdByUid: resolvedCreatorUid, lastModifiedBy: resolvedCreatorUid } : {})
        })
      );

      // If this set ID was previously marked as purged, clear the tombstone on intentional user save
      if (recentlyDeletedRef.current?.purgedRecords?.some(p => p.id === newSet.id)) {
        const nextPurged = (recentlyDeletedRef.current.purgedRecords || []).filter(p => p.id !== newSet.id);
        const nextRec = { ...recentlyDeletedRef.current, purgedRecords: nextPurged };
        recentlyDeletedRef.current = nextRec;
        setRecentlyDeleted(nextRec);
        storage.setItem('dl_recently_deleted', nextRec);
      }

      // C2: stamp per-field modification times (mergeEngine) so a set edited
      // on two devices can merge field-by-field instead of last-write-wins
      // for the whole set.
      const fieldStampedSet = stampFieldTimestamps(existing, cleanedNewSet);
      const mutated = wrapMutation(fieldStampedSet);

      let updated: LernstudioSet[];
      if (existing) {
        updated = prev.map(s => s.id === newSet.id ? mutated : s);
      } else {
        updated = [mutated, ...prev];
      }
      storage.setItem('dl_lernstudio_sets', updated);
      return updated;
    });
    autoSyncEngine.notifyMutation('lernstudioSets', newSet.id);
    if (!opts?.silent) {
      triggerToast(_t(`تم حفظ السيت "${newSet.title || ''}" ✓ — هتلاقيه في Lernstudio`, `Saved set "${newSet.title || ''}" ✓ — find it in Lernstudio`));
    }
  }, [_t, profile, wrapMutation]);

  // OLD-17: deleteLernstudioSet lives below applyCascadePurgeTombstonesToAppState
  // (after its definition) so it can list it in useCallback deps.

  // Persist cleaned deduplicated records on startup if duplicates were found
  useEffect(() => {
    // DIAG-FLIP (temporary): one-time scan of the RAW stored list, before
    // any dedup — settles the duplicate question on the live device.
    diagFlipScanDuplicates(initialData['dl_lessons']);
    if (initialLessonDeduplication.hasChanges) {
      persistUnlessCorrupt('dl_lessons', initialLessonDeduplication.deduplicated); // R20-sync1
    }
    if (initialPaymentDeduplication.hasChanges) {
      persistUnlessCorrupt('dl_payments', initialPaymentDeduplication.deduplicated); // R20-sync1
    }
  }, [initialLessonDeduplication, initialPaymentDeduplication]);

  // One-time startup healing: reconcile group billing cycles and synchronize session numbers
  useEffect(() => {
    let groupChanges = false;
    const healedGroups = groups.map(g => {
      // If group is set to per_lesson / per_session or identified as per-lesson, strictly preserve per_lesson and normalize sessionCount = 1
      if (isGroupPerLesson(g)) {
        if (g.sessionCount !== 1 || g.paymentCycle !== 'per_lesson' || g.paymentModel !== 'per_session' || g.startingSessionNumber !== 1) {
          groupChanges = true;
          return wrapMutation({
            ...g,
            paymentCycle: 'per_lesson',
            paymentModel: 'per_session',
            sessionCount: 1,
            startingSessionNumber: 1
          } as Group);
        }
        return g;
      }
      return g;
    });

    if (groupChanges) {
      setGroups(healedGroups);
      persistUnlessCorrupt('dl_groups', healedGroups); // R20-sync1
    }

    // Synchronize all lessons for cycle groups so totalSessionsInPackage and sessionNumber are strictly consistent
    updateFullLessonsStorage(allLessons => {
      let lessonChanges = false;
      const bootHealTodayStr = formatLocalDate();
      const updated = allLessons.map(l => {
        if (!l.groupId || l.deleted) return l;
        // Pass12 core #2: this map ran before resequence with no
        // manual/status/date guard, undoing Fix11 #3 on every
        // startup (a 3-of-1 makeup in an 8-cycle reset to 3-of-8,
        // a per-lesson manual lesson to 1-of-1) and rewriting all
        // history after a cycle-size change. Same exemption shape
        // as updateGroup's sync map (S8-11): explicit manual,
        // completed/cancelled and past lessons keep the data they
        // were taught under; resequence below preserves them too.
        if (l.isAutoGenerated === false) return l;
        if (l.status === 'completed' || l.status === 'cancelled') return l;
        if ((normalizeDateToISO(l.date) || l.date || '') < bootHealTodayStr) return l;
        const grp = healedGroups.find(g => g.id === l.groupId || (g.name && l.groupId && g.name.trim().toLowerCase() === l.groupId.trim().toLowerCase()));
        if (!grp) return l;

        const isPerLessonGrp = isGroupPerLesson(grp);
        if (isPerLessonGrp) {
          if (l.totalSessionsInPackage !== 1 || l.sessionNumber !== 1) {
            lessonChanges = true;
            return {
              ...l,
              totalSessionsInPackage: 1,
              sessionNumber: 1,
              isQuickLesson: false
            };
          }
          return l;
        }

        const isCycleGroup = !isPerLessonGrp && Boolean((grp.sessionCount && grp.sessionCount > 1) || (grp.paymentCycle === 'monthly' && grp.paymentModel !== 'per_session'));
        if (isCycleGroup) {
          const targetSessionCount = grp.sessionCount || 4;
          if (l.totalSessionsInPackage !== targetSessionCount || l.isQuickLesson) {
            lessonChanges = true;
            return {
              ...l,
              totalSessionsInPackage: targetSessionCount,
              isQuickLesson: false
            };
          }
        }
        return l;
      });

      // Recalculate sequential session numbers for all affected cycle groups using the authoritative engine (respects cycleAnchor)
      let resequenced = updated;
      healedGroups.forEach(grp => {
        if (isGroupPerLesson(grp)) return;
        const isCycleGroup = Boolean((grp.sessionCount && grp.sessionCount > 1) || (grp.paymentCycle === 'monthly' && grp.paymentModel !== 'per_session'));
        if (!isCycleGroup) return;

        const targetCount = grp.sessionCount || 4;
        const nextList = resequenceScheduledLessonsAfterChange(resequenced, { groupId: grp.id, groupName: grp.name }, {
          group: { ...grp, sessionCount: targetCount },
          students,
          // Pass12 core #2: past lessons keep their taught-under total.
          todayStr: bootHealTodayStr
        });
        if (nextList !== resequenced) {
          // Check if any item actually changed
          for (let i = 0; i < nextList.length; i++) {
            if (nextList[i] !== resequenced[i]) {
              lessonChanges = true;
              break;
            }
          }
          resequenced = nextList;
        }
      });

      // P2-5 (re-review 2026-12-01): one-time stored-data cleanup — zero
      // uncorroborated unpaid 200 EGP fees stamped by the old `|| 200`
      // fallbacks (see cleanInvented200FeesForLesson). Idempotent: a
      // cleaned lesson no longer matches the rule, so re-running on later
      // startups is a no-op. Paid entries, corroborated 200s and non-200
      // amounts are never touched.
      const cleaned = resequenced.map((l) => {
        if (!l || l.deleted) return l;
        const { lesson: next, cleanedEntries } = cleanInvented200FeesForLesson(l, students, healedGroups);
        if (cleanedEntries > 0) lessonChanges = true;
        return next;
      });

      return lessonChanges ? cleaned : allLessons;
    }, 'boot-healing', { fromBoot: true }); // R20P2-1
  }, []);

  // Standing rule, boot half: groups englishized at initial load get
  // a real wrapMutation stamp + persist exactly once, after boot
  // healing (functional update, so healing's queued list is kept).
  // Without the stamp a peer still holding the Arabic name could
  // merge it back over the conversion.
  const initialGroupEnglishizeWrappedRef = useRef(false);
  useEffect(() => {
    if (initialGroupEnglishizeWrappedRef.current) return;
    initialGroupEnglishizeWrappedRef.current = true;
    if (initialGroupsState.changedIds.size === 0) return;
    setGroups(prev => {
      const next = prev.map(g => (initialGroupsState.changedIds.has(g.id) ? wrapMutation(g) : g));
      persistUnlessCorrupt('dl_groups', next);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Authoritative full-history lessons snapshot for cycle numbering (immune to 60-day RAM window pruning)
  const getFullLessonsSnapshot = useCallback((): Lesson[] => {
    return (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
  }, [lessons]);

  // Asynchronous Database Query methods for historical views (SessionHistoryView & ReportsView)
  const getHistoricalLessons = useCallback(async (): Promise<Lesson[]> => {
    const full = await storage.getItem<Lesson[]>('dl_lessons');
    const source = full && Array.isArray(full) ? full : lessons;
    return source.filter(l => !l.deleted);
  }, [lessons]);

  const getHistoricalPayments = useCallback(async (): Promise<PaymentRecord[]> => {
    const full = await storage.getItem<PaymentRecord[]>('dl_payments');
    const source = full && Array.isArray(full) ? full : payments;
    return source.filter(p => !p.deleted);
  }, [payments]);

  // Safe atomic full-storage manipulation methods to prevent synchronization race conditions or phantom resurrection
  // Hang hunt 2026-12-24: updateFull*Storage already dedupes +
  // persists the full collection, then setLessons/setPayments fired
  // the [lessons]/[payments] effect which re-merged, re-deduped
  // (measured 4.6ms lessons / 10.2ms payments on VM at 1800/1200
  // records, several x on phone), re-logged diag lines and persisted
  // the whole collection a SECOND time — per mutation. Remember the
  // exact active-array identity updateFull produced; the effect
  // skips only that identity (its merge of full+active is identity
  // there: full is already the deduped authoritative list). Any
  // other setLessons/setPayments identity runs the effect as before.
  const lastFullLessonsActiveRef = React.useRef<Lesson[] | null>(null);
  const lastFullPaymentsActiveRef = React.useRef<PaymentRecord[] | null>(null);
  // DIAG-FLIP (temporary): optional debugLabel only names the caller in the
  // log; the queue and the write are untouched.
  // Home long-task fix 2026-12-23: element-identity no-op detection.
  // refreshCalendarAndDashboard and friends map over the whole
  // collection returning the same records; the new array identity
  // alone churned every memo, re-persisted and re-dispatched.
  const isIdentityNoOp = (next: unknown[], prev: unknown[]): boolean =>
    next === prev || (next.length === prev.length && next.every((item, i) => item === prev[i]));

  const updateFullLessonsStorage = useCallback(async (updater: (allLessons: Lesson[]) => Lesson[], debugLabel?: string, opts?: { fromBoot?: boolean }): Promise<Lesson[]> => {
    return new Promise<Lesson[]>((resolve, reject) => {
      const nextOp = lessonSyncQueue.then(async () => {
        // R20P2-1: boot reconciliation must not write over corrupt raw
        // bytes; an explicit write quarantines them, then proceeds
        // from in-memory state (storage raw is unreadable).
        const wasCorrupt = corruptBootKeysRef.current.has('dl_lessons');
        if (wasCorrupt && opts?.fromBoot) { resolve(fullLessonsRef.current || lessons); return; }
        if (wasCorrupt) await releaseCorruptGuard('dl_lessons');
        const full = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
          ? fullLessonsRef.current
          : (wasCorrupt ? lessons : ((await storage.getItem<Lesson[]>('dl_lessons')) || lessons));
        const rawUpdated = updater(full || []);
        if (isIdentityNoOp(rawUpdated, full || [])) { resolve(full || []); return; }

        // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep the
        // AUTHORITATIVE copy (pickAuthoritativeLesson: completed > report >
        // paid), not the last occurrence — a stale scheduled copy appended
        // after a save must not wipe the save.
        const dedupedById = deduplicateLessonsById(rawUpdated);
        
        // Comprehensive lesson deduplication
        const { deduplicated: deduped } = deduplicateLessonList(dedupedById, students);

        // DIAG-FLIP (temporary): input->output drop check for this op.
        diagFlipStorageOp(debugLabel || 'update', full || [], deduped);
        fullLessonsRef.current = deduped;
        // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
        diagFlipRefAssign(`storage:${debugLabel || 'update'}`, deduped);
        const activeLessons = filterActiveLessons(deduped);
        lastFullLessonsActiveRef.current = activeLessons;
        setLessons(activeLessons);
        await persistDurably('dl_lessons', deduped);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
        }
        resolve(deduped);
      });
      lessonSyncQueue = nextOp.catch(err => {
        console.error('updateFullLessonsStorage error:', err);
        reject(err);
      });
    });
  }, [lessons, persistDurably, students, releaseCorruptGuard]);

  const updateFullPaymentsStorage = useCallback(async (updater: (allPayments: PaymentRecord[]) => PaymentRecord[], opts?: { skipPortalRepublish?: boolean; fromBoot?: boolean }): Promise<PaymentRecord[]> => {
    return new Promise<PaymentRecord[]>((resolve, reject) => {
      paymentSyncQueue = paymentSyncQueue.then(async () => {
        try {
          const wasCorrupt = corruptBootKeysRef.current.has('dl_payments'); // R20P2-1
          if (wasCorrupt && opts?.fromBoot) { resolve(fullPaymentsRef.current || payments); return; }
          if (wasCorrupt) await releaseCorruptGuard('dl_payments');
          const full = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0)
            ? fullPaymentsRef.current
            : (wasCorrupt ? payments : ((await storage.getItem<PaymentRecord[]>('dl_payments')) || payments));
          const rawUpdated = updater(full || []);
          if (isIdentityNoOp(rawUpdated, full || [])) { resolve(full || []); return; }

          // Deduplicate by payment.id strictly
          const seen = new Set<string>();
          const dedupedById: PaymentRecord[] = [];
          for (let i = rawUpdated.length - 1; i >= 0; i--) {
            const item = rawUpdated[i];
            if (item && item.id && !seen.has(item.id)) {
              seen.add(item.id);
              dedupedById.push(item); // reverse below; unshift was O(n^2)
            }
          }
          dedupedById.reverse();

          // Comprehensive payment deduplication
          const { deduplicated: deduped } = deduplicatePaymentsList(dedupedById);

          fullPaymentsRef.current = deduped;
          const activePayments = filterActivePayments(deduped);
          lastFullPaymentsActiveRef.current = activePayments;
          setPayments(activePayments);
          await persistDurably('dl_payments', deduped);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
          }
          // Portal auto-update (2026-12-04): EVERY payment-status change
          // republishes the affected snapshots. This setter is the single
          // central trigger for all of them — recordPayment,
          // markCyclePaymentPaid / NotYet, advance / exempt / toggles,
          // updateLessonPaymentStatus, the MCP update/delete payment
          // record executors (via ctx), group-delete / purge cleanups.
          // The publisher hook debounces ~5s and hash-dedupes, so one user
          // action = at most one write per changed student; a pass that
          // finds nothing changed writes nothing. Best-effort only: the
          // payment write above already succeeded.
          if (!opts?.skipPortalRepublish) {
            try {
              requestPortalRepublish();
            } catch {
              // Publishing must never break the payment flow.
            }
          }
          resolve(deduped);
        } catch (e) {
          reject(e);
        }
      }).catch(err => {
        console.error('updateFullPaymentsStorage error:', err);
        reject(err);
      });
    });
  }, [payments, persistDurably, releaseCorruptGuard]);

  // S8-102: serialized like lessons/payments and applied to the freshest
  // list (ref), never the render closure — two overlapping bulk updates
  // used to overwrite each other from the same stale snapshot.
  const fullStudentsRef = useRef<Student[]>(students);
  useEffect(() => {
    fullStudentsRef.current = students;
  }, [students]);
  // Standing rule: the setGroups exposed through context (Backup
  // Center snapshot/restore-point/undo restores call it with whole
  // lists) englishizes before the list reaches state, so a restored
  // Arabic group name never renders. Internal callers keep the raw
  // setter — they convert at their own ingress or derive from state
  // that is already English. Known-student mapping uses the freshest
  // students ref; a restore that also replaces students in the same
  // handler may englishize against the pre-restore roster for names
  // only the incoming roster knows (transliteration still applies).
  const setGroupsEnglishized = useCallback<React.Dispatch<React.SetStateAction<Group[]>>>((action) => {
    setGroups(prev => {
      const nextRaw = typeof action === 'function'
        ? (action as (prev: Group[]) => Group[])(prev)
        : action;
      if (!Array.isArray(nextRaw)) return nextRaw;
      const { groups: englishized } = englishizeGroupsPreservingOriginal(nextRaw, fullStudentsRef.current || []);
      groupsRef.current = englishized;
      return englishized;
    });
  }, []);
  const updateFullStudentsStorage = useCallback(async (updater: (allStudents: Student[]) => Student[], opts?: { fromBoot?: boolean }): Promise<Student[]> => {
    return new Promise<Student[]>((resolve, reject) => {
      studentSyncQueue = studentSyncQueue.then(async () => {
        try {
          const wasCorrupt = corruptBootKeysRef.current.has('dl_students'); // R20P2-1
          if (wasCorrupt && opts?.fromBoot) { resolve(fullStudentsRef.current || []); return; }
          if (wasCorrupt) await releaseCorruptGuard('dl_students');
          const updated = updater(fullStudentsRef.current || []);
          if (isIdentityNoOp(updated, fullStudentsRef.current || [])) { resolve(fullStudentsRef.current || []); return; }
          fullStudentsRef.current = updated;
          setStudents(updated);
          await persistDurably('dl_students', updated);
          resolve(updated);
        } catch (e) {
          reject(e);
        }
      }).catch(err => {
        console.error('updateFullStudentsStorage error:', err);
        reject(err);
      });
    });
  }, [persistDurably, releaseCorruptGuard]);

  // One-time startup reconciliation: ensure paid payment records and paid lessons are bidirectionally synchronized per student
  useEffect(() => {
    const allPayments = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0)
      ? fullPaymentsRef.current
      : payments;

    const allCurrentLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : lessons;
      
    // Index paid lessons and dates strictly per student to avoid cross-student interference in group lessons
    const paidLessonIdsByStudent = new Map<string, Set<string>>();

    allPayments.forEach(p => {
      // S8-1: exempted records are NOT payments — they must never settle
      // other debts or mark lessons paid at startup.
      if (!p.deleted && p.status === 'paid' && p.paymentType !== 'exemption') {
        const stId = p.studentId;
        if (!stId) return;

        if (!paidLessonIdsByStudent.has(stId)) paidLessonIdsByStudent.set(stId, new Set<string>());
        const stIds = paidLessonIdsByStudent.get(stId)!;
        if (p.lessonId) stIds.add(p.lessonId);
        if (p.lessonIds && Array.isArray(p.lessonIds)) {
          p.lessonIds.forEach(id => {
            if (!id.startsWith('virtual_')) stIds.add(id);
          });
        }

      }
    });

    // Also collect paid status from all lessons directly per student
    allCurrentLessons.forEach(l => {
      if (!l.deleted) {
        if (l.studentId && (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid')) {
          if (!paidLessonIdsByStudent.has(l.studentId)) paidLessonIdsByStudent.set(l.studentId, new Set<string>());
          paidLessonIdsByStudent.get(l.studentId)!.add(l.id);
        }
        if (l.studentPayments && typeof l.studentPayments === 'object') {
          Object.entries(l.studentPayments).forEach(([stId, sp]: [string, any]) => {
            if (sp?.paymentStatus === 'paid' || sp?.status === 'paid') {
              if (!paidLessonIdsByStudent.has(stId)) paidLessonIdsByStudent.set(stId, new Set<string>());
              paidLessonIdsByStudent.get(stId)!.add(l.id);
            }
          });
        }
        if (l.report?.studentPayments && typeof l.report.studentPayments === 'object') {
          Object.entries(l.report.studentPayments).forEach(([stId, sp]: [string, any]) => {
            if (sp?.paymentStatus === 'paid' || sp?.status === 'paid') {
              if (!paidLessonIdsByStudent.has(stId)) paidLessonIdsByStudent.set(stId, new Set<string>());
              paidLessonIdsByStudent.get(stId)!.add(l.id);
            }
          });
        }
      }
    });

    if (paidLessonIdsByStudent.size > 0) {
      updateFullLessonsStorage(allLessons => {
        let changed = false;
        const updated = allLessons.map(l => {
          if (l.deleted) return l;
          
          if (l.studentId) {
            const stPaidIds = paidLessonIdsByStudent.get(l.studentId);
            // S8-1: exact lesson-id match only — a same-date paid lesson
            // never settles a different lesson that day.
            const isPaid = Boolean(stPaidIds && stPaidIds.has(l.id));
            if (isPaid && l.paymentStatus !== 'paid') {
              changed = true;
              return wrapMutation({
                ...l,
                paymentStatus: 'paid' as const,
                // F-P2-10: never invent a 200 EGP amountPaid for a lesson
                // with no recorded price — 0 means "paid, amount unknown".
                amountPaid: l.amountPaid || l.amountDue || 0,
                report: l.report ? {
                  ...l.report,
                  paymentStatus: 'paid',
                  amountPaid: l.report.amountPaid || l.amountPaid || l.amountDue || 0
                } : undefined
              } as Lesson);
            }
          }
          return l;
        });
        return changed ? updated : allLessons;
      }, 'boot-reconciliation', { fromBoot: true }); // R20P2-1
    }

    // Settle any lingering pending payment records whose lessons or dates are already paid FOR THAT SPECIFIC STUDENT
    updateFullPaymentsStorage(allP => {
      // Paid-record coverage index: lessonId -> paid records (id
      // sets built once) covering it. Built from allP, the same list
      // the old per-candidate scan read.
      const paidCoverageByLesson = new Map<string, Array<{ id: string; studentId?: string; ids: Set<string> }>>();
      for (const paid of allP) {
        if (!paid || paid.deleted || paid.status !== 'paid') continue;
        const ids = new Set<string>([...(paid.lessonIds || []), ...(paid.lessonId ? [paid.lessonId] : [])]);
        const entry = { id: paid.id, studentId: paid.studentId, ids };
        for (const lid of ids) {
          const list = paidCoverageByLesson.get(lid);
          if (list) list.push(entry); else paidCoverageByLesson.set(lid, [entry]);
        }
      }
      let paymentsChanged = false;
      const updatedP = allP.map(p => {
        if (!p.deleted && ((p.status as string) === 'pending' || (p.status as string) === 'not_yet' || (p.status as string) === 'unpaid')) {
          const stId = p.studentId;
          const stPaidLessonIds = stId ? paidLessonIdsByStudent.get(stId) : undefined;

          const realIds = (p.lessonIds || []).filter(id => !id.startsWith('virtual_'));
          const hasCoveredPaidIds = Boolean(
            stPaidLessonIds && 
            stPaidLessonIds instanceof Set &&
            realIds.length > 0 && 
            realIds.every(id => Boolean(stPaidLessonIds?.has(id)))
          );

          // S8-1: no date-based settling and no partial-overlap settling —
          // a paid record settles this one only when it covers EVERY
          // lesson id on it. Same dueDate+amount proves nothing.
          // Hang hunt 2026-12-24: was allP.some(...) rebuilding a Set
          // per candidate inside the map — O(P^2) Set constructions
          // on every app start (measured 5.5ms VM at 1200 payments).
          // paidCoverageByLesson (built once below) only lists paid
          // records covering this record's first lesson.
          const hasMatchingPaidRecord = realIds.length > 0 && (paidCoverageByLesson.get(realIds[0]) || []).some(paid => {
            if (paid.id === p.id || paid.studentId !== p.studentId) return false;
            return realIds.every(id => paid.ids.has(id));
          });

          if ((p.amountDue || 0) > 0 && (hasCoveredPaidIds || hasMatchingPaidRecord)) {
            paymentsChanged = true;
            return wrapMutation({
              ...p,
              status: 'paid' as const,
              amountPaid: p.amountDue,
              remainingBalance: 0,
              paidDate: p.paidDate || formatLocalDate(),
              notes: `${p.notes || ''} (مسدد بالكامل)`.trim()
            } as PaymentRecord);
          }
        }
        return p;
      });
      return paymentsChanged ? updatedP : allP;
      // Startup reconciliation: opt OUT of the portal republish — this
      // effect runs on every app start, and the publisher hook's first
      // pass (empty hash map) would republish every tokened student.
      // Snapshots still publish on the next real change (or manual update).
    }, { skipPortalRepublish: true, fromBoot: true }); // R20P2-1
  }, []);

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => {
    const saved = initialData['dl_notifications'];
    const raw: NotificationItem[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw
      .filter((item): item is NotificationItem => !!item && typeof item === 'object')
      .map((item, idx) => {
        const id = String(item.id || `notif_${idx}`);
        if (seen.has(id)) {
          const newId = `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}`;
          return { ...item, id: newId };
        }
        seen.add(id);
        return { ...item, id };
      });
  });

  const [certificates, setCertificates] = useState<CertificateRecord[]>(() => {
    const saved = initialData['dl_certificates'];
    const raw: CertificateRecord[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `cert_${Date.now()}_${idx}`;
      const migratedItem: CertificateRecord = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  // Head of Department (HOD) System States with SyncableRecord schema
  const [hodStudents, setHodStudents] = useState<HodGermanStudent[]>(() => {
    const saved = initialData['hod_german_students'];
    const raw: HodGermanStudent[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `hod_st_${Date.now()}_${idx}`;
      const migratedItem: HodGermanStudent = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  const [hodComplaints, setHodComplaints] = useState<Complaint[]>(() => {
    const saved = initialData['hod_complaints'];
    const raw: Complaint[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `hod_cmp_${Date.now()}_${idx}`;
      const migratedItem: Complaint = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  const [hodActionPlans, setHodActionPlans] = useState<StudentActionPlan[]>(() => {
    const saved = initialData['hod_student_action_plans'];
    const raw: StudentActionPlan[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `hod_plan_${Date.now()}_${idx}`;
      const migratedItem: StudentActionPlan = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  const [hodVisits, setHodVisits] = useState<VisitRecord[]>(() => {
    const saved = initialData['hod_visit_records'];
    const raw: VisitRecord[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `hod_vst_${Date.now()}_${idx}`;
      const migratedItem: VisitRecord = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  // Ensure persistent saving for HOD states on mutation
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('hod_german_students', hodStudents);
  }, [hodStudents, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('hod_complaints', hodComplaints);
  }, [hodComplaints, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('hod_student_action_plans', hodActionPlans);
  }, [hodActionPlans, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('hod_visit_records', hodVisits);

    // Keep profile.schoolSettings.visitRecords synchronized with hodVisits while respecting purge tombstones
    const purgedVisitIds = new Set<string>(
      (recentlyDeletedRef.current?.purgedRecords || [])
        .filter((p) => p && p.id)
        .map((p) => p.id.trim())
    );
    setProfile(prev => {
      const existingSettings = (prev?.schoolSettings as any) || {};
      const existingVisits = (existingSettings.visitRecords || []).filter(
        (v: any) => v?.id && !purgedVisitIds.has(String(v.id).trim())
      );
      const map = new Map<string, VisitRecord>();
      existingVisits.forEach((v: any) => v?.id && map.set(v.id, v));
      (hodVisits || []).forEach(v => {
        if (!v?.id || purgedVisitIds.has(String(v.id).trim())) return;
        // S8-100: a deleted visit removes the profile copy too — skipping
        // it left the stale copy in place and resurrected the visit.
        if (v.deleted) {
          map.delete(v.id);
        } else {
          map.set(v.id, v);
        }
      });
      const merged = Array.from(map.values());

      // S8-100: compare CONTENT, not just count/order — an edit to an
      // existing visit (same ids, same order) must reach the profile copy.
      if (JSON.stringify(existingSettings.visitRecords || []) === JSON.stringify(merged)) {
        return prev;
      }

      const updated = {
        ...prev,
        schoolSettings: {
          ...existingSettings,
          visitRecords: merged
        } as any
      };
      storage.setItem('dl_profile', updated);
      return updated;
    });
    // P0-3: re-run once after boot settles — the mount run is skipped while
    // isInitializedRef is false, and this sync must still happen once.
  }, [hodVisits, bootSettled]);

  // School & Lesson Notes State with SyncableRecord schema
  const [schoolNotes, setSchoolNotes] = useState<SchoolNote[]>(() => {
    const saved = initialData['dl_school_notes'];
    const raw: SchoolNote[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.filter((item: any) => item && typeof item === 'object').map((item, idx) => {
      const id = item.id || `snote_${Date.now()}_${idx}`;
      const migratedItem: SchoolNote = {
        ...item,
        id: seen.has(id) ? `${id}_fixed_${idx}_${Math.random().toString(36).substring(2, 6)}` : id,
        updatedAt: item.updatedAt || Date.now(),
        updatedByDeviceId: item.updatedByDeviceId || 'local',
        originDeviceId: item.originDeviceId || 'local',
        originRevision: item.originRevision || 1,
        deleted: !!item.deleted,
        version: item.version || 1
      };
      seen.add(migratedItem.id);
      return migratedItem;
    });
  });

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_school_notes', schoolNotes);
  }, [schoolNotes, bootSettled]);

  // Finance Constants & Defaults
  const DEFAULT_FINANCE_ACCOUNT: FinanceAccount = {
    id: 'acc_main_cash',
    name: 'الخزينة الرئيسية (كاش)',
    type: 'cash',
    openingBalance: 0,
    currentBalance: 0,
    currency: 'EGP',
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
    version: 1
  };

  

  // Finance States
  const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>(() => {
    const raw = initialData['dl_finance_accounts'];
    // Review20 money (army12): migrate stored full account/card
    // numbers to last4 at load; the persist effect writes the
    // sanitized list back after boot.
    if (Array.isArray(raw)) return raw.filter((acc: any) => acc && typeof acc === 'object').map(acc => sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(acc))); // army12 #7: string numerics coerced at load
    return [];
  });
  const [financeCategories, setFinanceCategories] = useState<FinanceCategory[]>(() => {
    const raw = initialData['dl_finance_categories'];
    if (Array.isArray(raw)) return raw;
    return DEFAULT_FINANCE_CATEGORIES;
  });
  const [financeTransactions, setFinanceTransactions] = useState<FinanceTransaction[]>(() => {
    const raw = initialData['dl_finance_transactions'];
    return Array.isArray(raw) ? raw : [];
  });
  const [financeRecurring, setFinanceRecurring] = useState<FinanceRecurring[]>(() => {
    const raw = initialData['dl_finance_recurring'];
    return Array.isArray(raw) ? raw : [];
  });
  const [financeInstallments, setFinanceInstallments] = useState<FinanceInstallment[]>(() => {
    const raw = initialData['dl_finance_installments'];
    return Array.isArray(raw) ? raw : [];
  });

  const [financeNotifications, setFinanceNotifications] = useState<FinanceNotification[]>(() => {
    const raw = initialData['dl_finance_notifications'];
    return Array.isArray(raw) ? raw : [];
  });

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_accounts', financeAccounts);
  }, [financeAccounts, bootSettled]);
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_categories', financeCategories);
  }, [financeCategories, bootSettled]);
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_transactions', financeTransactions);
  }, [financeTransactions, bootSettled]);
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_recurring', financeRecurring);
  }, [financeRecurring, bootSettled]);
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_installments', financeInstallments);
  }, [financeInstallments, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_finance_notifications', financeNotifications);
  }, [financeNotifications, bootSettled]);

  // Finance snapshot for the MCP (N15, 2026-12-07): publish a minimal
  // per-account snapshot to Firestore whenever Finance data changes, and
  // once on app start (this effect re-runs when bootSettled flips true),
  // so the MCP can read Finance balances without asking Abdo to check
  // on-device. One effect covers every mutation path: all finance
  // add/update/delete handlers go through setFinanceAccounts /
  // setFinanceTransactions, and every one of them refreshes
  // account.currentBalance synchronously via
  // recalculateAllAccountBalances — so the displayed balance read here
  // is already the fresh value the Finance views render. Debounced (2s)
  // + content-deduped inside the scheduler; best-effort, never throws,
  // never blocks the UI. Read path only — no payment/finance logic
  // is changed by this effect.
  // Auth trigger (N15 fix, 2026-12-07): the effect depends on
  // homeworkOwnerUid (state, fed by subscribeTeacherAuth), NOT on a
  // one-shot getCurrentHomeworkOwnerUid() read — Firebase Auth restores
  // after boot settles, and the old read saw null and never re-ran, so
  // no snapshot was ever published. The null -> uid transition re-runs
  // this effect and schedules the publish; sign-out (uid -> null)
  // skips it.
  useEffect(() => {
    maybeScheduleFinanceSnapshot(
      bootSettled,
      homeworkOwnerUid,
      financeAccounts,
      financeTransactions,
      scheduleFinanceSnapshotPublish
    );
  }, [financeAccounts, financeTransactions, bootSettled, homeworkOwnerUid]);

  // Standardized Weekly Zoom Sessions, Zoom Meeting Records, History & Grain Match Records (V2.0)
  const [groupWeeklySessions, setGroupWeeklySessions] = useState<GroupWeeklySession[]>(() => {
    const raw = initialData['glueck_group_weekly_sessions_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession)) : [];
  });
  const groupWeeklySessionsRef = useRef<GroupWeeklySession[]>(groupWeeklySessions);
  useEffect(() => {
    groupWeeklySessionsRef.current = groupWeeklySessions;
    if (!isInitializedRef.current) return;
    // Bundle E: never persist unsanitized zoom records — await the
    // chunk, then write only if this snapshot is still current.
    const snapshot = groupWeeklySessions;
    void zoomServiceLazy.load()
      .then((m) => {
        if (groupWeeklySessionsRef.current !== snapshot) return undefined;
        return storage.setItem('glueck_group_weekly_sessions_v1', snapshot.map((x) => m.sanitizeZoomRecordForStorage(x)));
      })
      .catch((err) => recordStoragePersistenceFailure('glueck_group_weekly_sessions_v1', err, 'AppContext:autoSave'));
  }, [groupWeeklySessions, bootSettled]);

  const [zoomMeetingRecords, setZoomMeetingRecords] = useState<ZoomMeetingRecord[]>(() => {
    const raw = initialData['glueck_zoom_meeting_records_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord)) : [];
  });
  const zoomMeetingRecordsRef = useRef<ZoomMeetingRecord[]>(zoomMeetingRecords);
  useEffect(() => {
    zoomMeetingRecordsRef.current = zoomMeetingRecords;
    if (!isInitializedRef.current) return;
    const snapshot = zoomMeetingRecords;
    void zoomServiceLazy.load()
      .then((m) => {
        if (zoomMeetingRecordsRef.current !== snapshot) return undefined;
        return storage.setItem('glueck_zoom_meeting_records_v1', snapshot.map((x) => m.sanitizeZoomRecordForStorage(x)));
      })
      .catch((err) => recordStoragePersistenceFailure('glueck_zoom_meeting_records_v1', err, 'AppContext:autoSave'));
  }, [zoomMeetingRecords, bootSettled]);

  const [zoomMeetingHistory, setZoomMeetingHistory] = useState<ZoomMeetingHistory[]>(() => {
    const raw = initialData['glueck_zoom_meeting_history_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory)) : [];
  });
  const zoomMeetingHistoryRef = useRef<ZoomMeetingHistory[]>(zoomMeetingHistory);
  useEffect(() => {
    zoomMeetingHistoryRef.current = zoomMeetingHistory;
    if (!isInitializedRef.current) return;
    const snapshot = zoomMeetingHistory;
    void zoomServiceLazy.load()
      .then((m) => {
        if (zoomMeetingHistoryRef.current !== snapshot) return undefined;
        return storage.setItem('glueck_zoom_meeting_history_v1', snapshot.map((x) => m.sanitizeZoomRecordForStorage(x)));
      })
      .catch((err) => recordStoragePersistenceFailure('glueck_zoom_meeting_history_v1', err, 'AppContext:autoSave'));
  }, [zoomMeetingHistory, bootSettled]);

  const [grainRecordingMatches, setGrainRecordingMatches] = useState<GrainRecordingMatch[]>(() => {
    const raw = initialData['glueck_grain_recording_matches_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch)) : [];
  });
  const grainRecordingMatchesRef = useRef<GrainRecordingMatch[]>(grainRecordingMatches);
  useEffect(() => {
    grainRecordingMatchesRef.current = grainRecordingMatches;
    if (!isInitializedRef.current) return;
    const snapshot = grainRecordingMatches;
    void zoomServiceLazy.load()
      .then((m) => {
        if (grainRecordingMatchesRef.current !== snapshot) return undefined;
        return storage.setItem('glueck_grain_recording_matches_v1', snapshot.map((x) => m.sanitizeZoomRecordForStorage(x)));
      })
      .catch((err) => recordStoragePersistenceFailure('glueck_grain_recording_matches_v1', err, 'AppContext:autoSave'));
  }, [grainRecordingMatches, bootSettled]);

  // Bundle team E: idle-preload the sync-critical lazy chunks after
  // first paint (staggered, one per idle slot) so sync call sites
  // delegate exactly; calendar/parentPortal stay on-demand only.
  // After zoom/merge land, re-sanitize/re-normalize boot state that
  // was read raw before the chunks arrived.
  useEffect(() => {
    let cancelled = false;
    const loaders = [
      () => mergeEngineLazy.load(),
      () => zoomServiceLazy.load(),
      () => homeworkStorageSyncLazy.load(),
      () => firebaseCloudSyncLazy.load(),
      () => grainServiceLazy.load(),
      () => lernstudioGameResultsLazy.load(),
    ];
    const runNext = (index: number) => {
      if (cancelled || index >= loaders.length) {
        if (!cancelled) setLazyModulesReady(true);
        return;
      }
      const schedule = (cb: () => void) => {
        const ric = (window as any).requestIdleCallback as
          | ((cb: () => void, opts?: { timeout: number }) => number)
          | undefined;
        if (typeof ric === 'function') ric(cb, { timeout: 2000 });
        else setTimeout(cb, 300);
      };
      schedule(() => {
        void loaders[index]()
          .catch(() => undefined)
          .then(() => {
            if (cancelled) return;
            if (index === 0) {
              const m = mergeEngineLazy.peek();
              if (m) {
                setRecentlyDeleted((prev) => m.mergeRecentlyDeleted(prev, {
                  students: [], groups: [], lessons: [], sets: [], payments: [], purgedRecords: [],
                }));
              }
            }
            if (index === 1) {
              const m = zoomServiceLazy.peek();
              if (m) {
                const clean = <T,>(rows: T[]): T[] => rows.map((x) => m.sanitizeZoomRecordForStorage(x));
                const sessions = clean(groupWeeklySessionsRef.current);
                if (JSON.stringify(sessions) !== JSON.stringify(groupWeeklySessionsRef.current)) {
                  groupWeeklySessionsRef.current = sessions;
                  setGroupWeeklySessions(sessions);
                }
                const records = clean(zoomMeetingRecordsRef.current);
                if (JSON.stringify(records) !== JSON.stringify(zoomMeetingRecordsRef.current)) {
                  zoomMeetingRecordsRef.current = records;
                  setZoomMeetingRecords(records);
                }
                const history = clean(zoomMeetingHistoryRef.current);
                if (JSON.stringify(history) !== JSON.stringify(zoomMeetingHistoryRef.current)) {
                  zoomMeetingHistoryRef.current = history;
                  setZoomMeetingHistory(history);
                }
                const matches = clean(grainRecordingMatchesRef.current);
                if (JSON.stringify(matches) !== JSON.stringify(grainRecordingMatchesRef.current)) {
                  grainRecordingMatchesRef.current = matches;
                  setGrainRecordingMatches(matches);
                }
              }
            }
            runNext(index + 1);
          });
      });
    };
    runNext(0);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyZoomWorkspaceSnapshot = useCallback(async (snapshot: {
    sessions?: GroupWeeklySession[];
    records?: ZoomMeetingRecord[];
    history?: ZoomMeetingHistory[];
    matches?: GrainRecordingMatch[];
  }): Promise<ZoomPersistenceVerificationResult> => {
    try {
      await zoomServiceLazy.load();
    } catch (err) {
      return {
        ok: false,
        verified: false,
        error: err instanceof Error ? err.message : 'zoomService chunk failed to load',
      };
    }
    const cleanedSessions = snapshot.sessions
      ? snapshot.sessions.map((x) => sanitizeZoomRecordForStorage(x))
      : undefined;
    const cleanedRecords = snapshot.records
      ? snapshot.records.map((x) => sanitizeZoomRecordForStorage(x))
      : undefined;
    const cleanedHistory = snapshot.history
      ? snapshot.history.map((x) => sanitizeZoomRecordForStorage(x))
      : undefined;
    const cleanedMatches = snapshot.matches
      ? snapshot.matches.map((x) => sanitizeZoomRecordForStorage(x))
      : undefined;

    // Await durable storage write AND verified read-back BEFORE updating UI state to Synced.
    const persistRes = await persistZoomWorkspaceDurably({
      sessions: cleanedSessions,
      records: cleanedRecords,
      history: cleanedHistory,
      matches: cleanedMatches
    });

    if (!persistRes.ok || !persistRes.verified) {
      return persistRes;
    }

    if (cleanedSessions) {
      groupWeeklySessionsRef.current = cleanedSessions;
      setGroupWeeklySessions(cleanedSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', 'bulk_zoom_update');

      // Automatically refresh meetingLink on upcoming/in-progress online lessons so every
      // reminder, schedule card, and open-Zoom button immediately reflects canonical approved links
      // without touching completed/cancelled historical lessons.
      const refreshLessonMeetingLink = (l: Lesson): Lesson => {
        if (l.deleted || l.type !== 'online' || !l.groupId) return l;
        if (l.status !== 'scheduled' && l.status !== 'in_progress') return l;
        const resolved = resolveActiveMeetingLinkForLesson({
          group: groups.find(g => g.id === l.groupId),
          groupId: l.groupId,
          lesson: l,
          groupWeeklySessions: cleanedSessions
        });
        const nextLink = resolved || undefined;
        if ((l.meetingLink || undefined) === nextLink) return l;
        return wrapMutation({
          ...l,
          meetingLink: nextLink
        } as Lesson);
      };

      setLessons((prev) => {
        let changed = false;
        const next = prev.map((l) => {
          const updated = refreshLessonMeetingLink(l);
          if (updated !== l) changed = true;
          return updated;
        });
        return changed ? next : prev;
      });
      await updateFullLessonsStorage((all) => {
        let changed = false;
        const next = all.map((l) => {
          const updated = refreshLessonMeetingLink(l);
          if (updated !== l) changed = true;
          return updated;
        });
        return changed ? next : all;
      });
    }
    if (cleanedRecords) {
      zoomMeetingRecordsRef.current = cleanedRecords;
      setZoomMeetingRecords(cleanedRecords);
      autoSyncEngine.notifyMutation('zoomMeetingRecords', 'bulk_zoom_update');
    }
    if (cleanedHistory) {
      zoomMeetingHistoryRef.current = cleanedHistory;
      setZoomMeetingHistory(cleanedHistory);
      autoSyncEngine.notifyMutation('zoomMeetingHistory', 'bulk_zoom_update');
    }
    if (cleanedMatches) {
      setGrainRecordingMatches(cleanedMatches);
      autoSyncEngine.notifyMutation('grainRecordingMatches', 'bulk_zoom_update');
    }
    bumpSyncRevision();
    return persistRes;
  }, [updateFullLessonsStorage]);

  // Cross-fix P3-1 neighbour: toast system hoisted above the
  // auto-sync callbacks — triggerAutoCalendarSync lists
  // triggerToast in its deps array, which is evaluated during
  // render; with the definition below it that was a TDZ
  // ReferenceError on every AppProvider render.
  // Global Toast System
  const [globalToastMsg, setGlobalToastMsg] = useState<string | null>(null);
  const globalToastSeqRef = useRef(0);

  const triggerToast = useCallback((msg: string) => {
    if (!msg) return;
    // Pass8 P3-2: clear first + land next frame so a repeated
    // identical message re-announces in the persistent live
    // region; the sequence token stops an earlier timer clearing
    // a later toast (A→B→A cleared the second A early).
    const token = ++globalToastSeqRef.current;
    setGlobalToastMsg(null);
    const show = () => {
      if (globalToastSeqRef.current !== token) return;
      setGlobalToastMsg(msg);
      // Pass9 P3-3: expiry starts inside the show frame — a frame
      // delayed past 3200ms (backgrounded app) used to resurrect a
      // permanent toast after its timer had already fired.
      // Fix165-L: long multi-part warnings need reading time.
      const duration = Math.min(12000, 3200 + Math.max(0, msg.length - 60) * 60);
      setTimeout(() => {
        if (globalToastSeqRef.current === token) setGlobalToastMsg(null);
      }, duration);
    };
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(show);
    } else {
      setTimeout(show, 0);
    }
  }, []);

  // In-flight guard for background Zoom auto-sync (one bulk run at a time).
  const zoomAutoSyncInFlightRef = useRef(false);
  // FIX165-A (final review 01 P2): trailing run for Zoom, mirroring
  // Calendar's — a group edit landing while a Zoom auto-sync was in
  // flight used to be dropped entirely (no trailing queue), and the
  // in-flight run then overwrote the reconciled session with its
  // stale snapshot. Coalesce queued targets and run once more.
  const zoomAutoSyncTrailingRef = useRef<{
    targetGroups?: Group[];
    deferredSlotsByGroupId?: Record<string, Array<{ weekday: number; startTime: string }>>;
  } | null>(null);
  const zoomAutoSyncRunRef = useRef<((targetGroups?: Group[], deferredSlotsByGroupId?: Record<string, Array<{ weekday: number; startTime: string }>>) => Promise<void>) | null>(null);
  const calendarAutoSyncRunRef = useRef<((targetGroupIds?: string[]) => Promise<void>) | null>(null);

  // Fully automatic Zoom session sync: new online Zoom groups get their
  // standardized recurring meeting created (or an existing one verified and
  // linked) without the teacher tapping anything in the sessions panel.
  // Safe to call after any reconcile — it only processes pending / error /
  // needs_update sessions, skips Meet groups, manual overrides and already
  // synced sessions, and never breaks the calling flow (all failures silent;
  // ambiguous outcomes stay pending and surface in the sessions panel).
  const triggerAutoZoomSync = useCallback(async (
    targetGroups?: Group[],
    deferredSlotsByGroupId?: Record<string, Array<{ weekday: number; startTime: string }>>
  ): Promise<void> => {
    if (zoomAutoSyncInFlightRef.current) {
      const queued = zoomAutoSyncTrailingRef.current;
      if (!queued || !queued.targetGroups || !targetGroups) {
        zoomAutoSyncTrailingRef.current = { targetGroups: undefined, deferredSlotsByGroupId: undefined };
      } else {
        const byId = new Map([...queued.targetGroups, ...targetGroups].map(g => [g.id, g]));
        const deferred: Record<string, Array<{ weekday: number; startTime: string }>> = { ...(queued.deferredSlotsByGroupId || {}) };
        for (const [gid, slots] of Object.entries(deferredSlotsByGroupId || {})) {
          const seen = new Set((deferred[gid] || []).map(sl => `${sl.weekday}_${sl.startTime}`));
          deferred[gid] = [...(deferred[gid] || []), ...slots.filter(sl => !seen.has(`${sl.weekday}_${sl.startTime}`))];
        }
        zoomAutoSyncTrailingRef.current = { targetGroups: [...byId.values()], deferredSlotsByGroupId: deferred };
      }
      return;
    }
    try {
      await zoomServiceLazy.load();
    } catch {
      return;
    }
    if (!loadZoomUiMeta().connected) return;
    const groupsToSync = (targetGroups && targetGroups.length > 0 ? targetGroups : groups)
      .filter((g) => g && !g.deleted && g.type === 'online' && !isArchivedRecord(g) && !isMeetGroup(g));
    if (groupsToSync.length === 0) return;
    zoomAutoSyncInFlightRef.current = true;
    // FIX165-A: snapshot row ids at start so the merge below can
    // tell rows created/removed/edited during the sync apart from
    // the sync's own changes.
    const startSessionIds = new Set(groupWeeklySessionsRef.current.map(x => x.id));
    const startSessionUpdatedAt = new Map(groupWeeklySessionsRef.current.map(x => [x.id, Number(x.updatedAt || 0)]));
    const startRecordIds = new Set(zoomMeetingRecordsRef.current.map(x => x.id));
    const startHistoryIds = new Set(zoomMeetingHistoryRef.current.map(x => x.id));
    let racedLocalEdit = false;
    try {
      const result = await autoSyncPendingZoomSessions({
        groups: groupsToSync,
        sessions: groupWeeklySessionsRef.current,
        records: zoomMeetingRecordsRef.current,
        history: zoomMeetingHistoryRef.current,
        timezone: profile.defaultZoomTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE,
        // Pass9 #6: background sync recomputes standing conflicts
        // against ALL groups, so it never recreates a deferred
        // slot's series (init sync included).
        conflictCheckGroups: groups,
        deferredSlotsByGroupId
      });
      if (!result.attempted || result.processedSessionIds.length === 0) {
        // Nothing applied, so nothing overwritten — but an edit may
        // have landed during the run without queueing a trailing
        // sync (e.g. MCP executor); re-check for raced rows.
        racedLocalEdit = groupWeeklySessionsRef.current.some(x =>
          !startSessionIds.has(x.id) ||
          Number(x.updatedAt || 0) > (startSessionUpdatedAt.get(x.id) || 0));
        return;
      }
      // FIX165-A: never wholesale-replace with the pre-edit
      // snapshot — rows edited/created during the sync win.
      const mergedSessions = mergeAutoSyncRowsPreservingNewerLocal(result.sessions, groupWeeklySessionsRef.current, startSessionIds);
      const mergedRecords = mergeAutoSyncRowsPreservingNewerLocal(result.records, zoomMeetingRecordsRef.current, startRecordIds);
      const mergedHistory = mergeAutoSyncRowsPreservingNewerLocal(result.history, zoomMeetingHistoryRef.current, startHistoryIds);
      racedLocalEdit = mergedSessions.preservedIds.length > 0;
      const persistRes = await applyZoomWorkspaceSnapshot({
        sessions: mergedSessions.rows,
        records: mergedRecords.rows,
        history: mergedHistory.rows
      });
      if (!persistRes.ok || !persistRes.verified) {
        // Keep the pending state visible; the teacher can still sync manually
        // from the sessions panel.
        return;
      }
    } catch {
      // Background only: never break group create/update flows.
    } finally {
      zoomAutoSyncInFlightRef.current = false;
      // FIX165-A: run the coalesced trailing sync; a raced local
      // edit also re-queues both syncs so the preserved
      // needs_update session actually reaches Zoom + Google.
      const trailing = zoomAutoSyncTrailingRef.current;
      zoomAutoSyncTrailingRef.current = null;
      if (trailing) {
        void zoomAutoSyncRunRef.current?.(trailing.targetGroups, trailing.deferredSlotsByGroupId);
      } else if (racedLocalEdit) {
        void zoomAutoSyncRunRef.current?.();
      }
      if (racedLocalEdit) void calendarAutoSyncRunRef.current?.();
    }
  }, [groups, profile.defaultZoomTimezone, applyZoomWorkspaceSnapshot]);
  zoomAutoSyncRunRef.current = triggerAutoZoomSync;

  // Device bug 2026-12-18: reconcile marked the moved session
  // calendarSyncStatus='needs_update' and Zoom auto-synced, but Google
  // Calendar sync was manual-UI-only — the event never moved until a
  // panel tap. Mirror triggerAutoZoomSync for Calendar: silent token
  // only (never an unprompted OAuth prompt); when no silent token is
  // available the pending state is surfaced with the exact tap needed.
  const calendarAutoSyncInFlightRef = useRef(false);
  // Cross-fix P3-1: warn once per pending SET, not once per app
  // session — a second, different pending move later in the same
  // session used to fail silently.
  const calendarAutoSyncWarnedRef = useRef<Set<string>>(new Set());
  // Cross-fix P3-1: trailing run — a group edit landing while an
  // auto-sync is in flight used to be dropped until next init/manual
  // sync. Coalesce queued targets and run once more after.
  const calendarAutoSyncTrailingRef = useRef<{ targetGroupIds?: string[] } | null>(null);
  // calendarAutoSyncRunRef is declared above triggerAutoZoomSync
  // (FIX165-A) so a raced Zoom sync can re-queue Calendar too.
  const triggerAutoCalendarSync = useCallback(async (targetGroupIds?: string[]): Promise<void> => {
    if (calendarAutoSyncInFlightRef.current) {
      const queued = calendarAutoSyncTrailingRef.current;
      calendarAutoSyncTrailingRef.current = (!queued || !queued.targetGroupIds || !targetGroupIds)
        ? { targetGroupIds: undefined }
        : { targetGroupIds: [...new Set([...queued.targetGroupIds, ...targetGroupIds])] };
      return;
    }
    const pending = groupWeeklySessionsRef.current.filter(s =>
      s && !s.deleted
      && (!targetGroupIds || targetGroupIds.includes(s.groupId))
      && (s.calendarSyncStatus === 'needs_update'
        // Cross-fix P3-1: retry sessions a previous auto-sync left
        // in 'error' — they were never auto-retried on later inits.
        || s.calendarSyncStatus === 'error'
        || (s.calendarSyncStatus === 'not_synced' && !s.googleCalendarEventId))
    );
    // Deleted sessions still carrying an event id need remote cleanup too.
    const pendingDeleted = groupWeeklySessionsRef.current.filter(s =>
      s && s.deleted && s.googleCalendarEventId
      && (!targetGroupIds || targetGroupIds.includes(s.groupId))
    );
    if (pending.length === 0 && pendingDeleted.length === 0) return;
    try {
      await Promise.all([calendarSyncServiceLazy.load(), zoomServiceLazy.load()]);
    } catch {
      return;
    }
    // Never auto-sync a calendar the teacher never connected.
    const conn = getGoogleCalendarConnectionState();
    if (conn.status === 'disconnected' && !conn.accountEmail) return;
    calendarAutoSyncInFlightRef.current = true;
    // FIX165-A: start ids for the stale-snapshot merge below.
    const startSessionIds = new Set(groupWeeklySessionsRef.current.map(x => x.id));
    let racedLocalEdit = false;
    const pendingKey = [...pending, ...pendingDeleted].map(s => s.id).sort().join(',');
    const warnOnceForPending = (): boolean => {
      if (calendarAutoSyncWarnedRef.current.has(pendingKey)) return false;
      if (calendarAutoSyncWarnedRef.current.size > 50) calendarAutoSyncWarnedRef.current.clear();
      calendarAutoSyncWarnedRef.current.add(pendingKey);
      return true;
    };
    try {
      const auth = await verifyOrSilentlyReauthorizeGoogleCalendar({ forceSilentCheck: true });
      if (!auth.ok || !auth.accessToken) {
        if (warnOnceForPending()) {
          triggerToast(_t(
            '⚠️ تحديث Google Calendar معلّق: افتح الإعدادات ← Zoom والتقويم ثم اضغط مزامنة Google Calendar لنقل الموعد',
            '⚠️ Google Calendar update pending: open Settings → Zoom & Calendar and tap Sync Google Calendar to move the event',
            '⚠️ Google-Calendar-Update ausstehend: Einstellungen → Zoom & Kalender öffnen und „Google Calendar synchronisieren“ tippen'
          ));
        }
        return;
      }
      const targetIds = new Set([...pending, ...pendingDeleted].map(s => s.id));
      const result = await syncSessionsToGoogleCalendar({
        allSessions: groupWeeklySessionsRef.current,
        targetSessionIds: targetIds,
        accessToken: auth.accessToken,
        removeDeletedSessions: true,
      });
      if (result.createdCount + result.updatedCount + result.deletedCount > 0 || result.failedCount > 0) {
        // FIX165-A: a group edit during this sync reconciled a
        // session to its new slot; applying the pre-edit snapshot
        // wholesale would revert it to the old time/'synced' and
        // the trailing run would find nothing pending. Merge.
        const merged = mergeAutoSyncRowsPreservingNewerLocal(result.sessions, groupWeeklySessionsRef.current, startSessionIds);
        racedLocalEdit = merged.preservedIds.length > 0;
        await applyZoomWorkspaceSnapshot({ sessions: merged.rows });
      }
      if (result.failedCount > 0 && warnOnceForPending()) {
        triggerToast(_t(
          '⚠️ لم يكتمل تحديث Google Calendar: افتح الإعدادات ← Zoom والتقويم ثم اضغط مزامنة Google Calendar',
          '⚠️ Google Calendar update did not complete: open Settings → Zoom & Calendar and tap Sync Google Calendar',
          '⚠️ Google-Calendar-Update nicht abgeschlossen: Einstellungen → Zoom & Kalender öffnen und synchronisieren'
        ));
      }
    } catch {
      // Background only: needs_update stays visible in the panel.
    } finally {
      calendarAutoSyncInFlightRef.current = false;
      // Cross-fix P3-1: run the coalesced trailing sync, if any
      // edit landed while this one was in flight.
      const trailing = calendarAutoSyncTrailingRef.current;
      calendarAutoSyncTrailingRef.current = null;
      if (trailing) {
        void calendarAutoSyncRunRef.current?.(trailing.targetGroupIds);
      } else if (racedLocalEdit) {
        // FIX165-A: preserved needs_update session must still reach
        // Google (and Zoom) — re-run both once.
        void calendarAutoSyncRunRef.current?.();
      }
      if (racedLocalEdit) void zoomAutoSyncRunRef.current?.();
    }
  }, [_t, applyZoomWorkspaceSnapshot, triggerToast]);
  calendarAutoSyncRunRef.current = triggerAutoCalendarSync;

  // Once on app init: auto-sync pending Zoom sessions and fetch any Grain
  // recordings for recent unlinked lessons, so new groups and recent lessons
  // are handled without the teacher opening any panel.
  const hasRunBackgroundSyncOnInitRef = useRef(false);
  useEffect(() => {
    if (hasRunBackgroundSyncOnInitRef.current) return;
    if (!groups || groups.length === 0) return;
    // S8-101: mark as run only when the timer actually fires — a groups
    // change inside the 1.5s window used to clear the timer while the
    // flag stayed set, cancelling the initial Zoom/Grain sync forever.
    const timer = setTimeout(() => {
      hasRunBackgroundSyncOnInitRef.current = true;
      void triggerAutoZoomSync();
      void triggerAutoCalendarSync();
      void triggerBackgroundGrainFetch({ onlyIfRecentUnlinked: true });
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]);

  // Review20 pass9 core #6: per-slot external-sync deferral set for
  // a group — standing slot-vs-slot collisions (recomputed on every
  // create/edit/auto-sync, so a retry edit while still conflicted
  // defers again instead of recreating the series, and moving the
  // occupant frees the slot on the next edit) PLUS materialized
  // occupant lessons colliding on 2+ dates in the next 4 weeks (a
  // standing collision whose slot moved away; a single one-off
  // makeup collision never defers a biweekly/weekly series).
  const computeDeferredExternalSlots = useCallback((group: Group, allGroups: Group[]) => {
    const deferred = findStandingConflictedSlots(group, allGroups);
    const deferredKeys = new Set(deferred.map(s => `${s.weekday}_${s.time}`));
    const probeLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : lessons;
    const todayForProbe = new Date();
    const ownSlotsForProbe = getGroupScheduleSlots(group);
    for (const slot of ownSlotsForProbe) {
      const weekday = getDayNumber(slot.day);
      const slotTime = normalizeTime(slot.time) || slot.time || '17:00';
      if (weekday < 0 || deferredKeys.has(`${weekday}_${slotTime}`)) continue;
      const collisionDates = new Set<string>();
      let occupantName = '';
      let occupantTime = '';
      let occupantGroupId = '';
      for (let offset = 0; offset < 28; offset++) {
        const d = new Date(todayForProbe.getFullYear(), todayForProbe.getMonth(), todayForProbe.getDate() + offset);
        if (d.getDay() !== weekday) continue;
        if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
        const dateStr = formatLocalDate(d);
        const probe = {
          id: 'deferred_slot_probe',
          groupId: group.id,
          date: dateStr,
          time: slotTime,
          durationMinutes: group.lessonDurationMinutes || 60,
          status: 'scheduled' as const,
        };
        // Pass12 core #5: own-group SURVIVING occupants count too,
        // mirroring generation's probe (checkOverlapIncludingSameGroup
        // + isSurvivingSameGroupLesson). A recurring manual series
        // (Sat 17:30 makeups) plus a new Sat 18:00 standing slot
        // skipped the 18:00 lessons on colliding dates while this
        // set stayed empty, so reconcile created its series anyway.
        // The 2+-dates threshold below still protects a one-off
        // makeup from deferring a series; stale auto lessons the
        // sweep would remove do not count (not surviving).
        const occupant = probeLessons.find(l => l
          && l.status !== 'cancelled' && l.status !== 'completed'
          && (l.groupId !== group.id || isSurvivingSameGroupLesson(l, formatLocalDate(todayForProbe),
            ownSlotsForProbe.some(sl => getDayNumber(sl.day) === weekday && normalizeTime(sl.time) === normalizeTime(l.time))))
          && checkOverlapIncludingSameGroup(probe, l));
        if (occupant) {
          collisionDates.add(dateStr);
          occupantName = occupant.groupName || occupant.title || 'حصة أخرى';
          occupantTime = occupant.time;
          occupantGroupId = occupant.groupId || '';
        }
      }
      if (collisionDates.size >= 2) {
        deferred.push({
          day: slot.day,
          time: slotTime,
          weekday,
          occupantGroupId,
          occupantName,
          occupantTime,
        });
      }
    }
    return deferred;
  }, [lessons]);

  const reconcileGroupSessionsState = useCallback((group: Group, options?: { includeOffline?: boolean; deferredSlots?: Array<{ weekday: number; startTime: string }> }) => {
    const tz = profile.defaultZoomTimezone || loadZoomUiMeta().defaultTimezone || DEFAULT_ZOOM_TIMEZONE;
    const hasExistingOfflineForGroup = groupWeeklySessionsRef.current.some(
      (s) => s && !s.deleted && s.groupId === group.id && s.sessionMode === 'offline'
    );
    const shouldIncludeOffline =
      typeof options?.includeOffline === 'boolean'
        ? options.includeOffline
        : group.type !== 'online' && (Boolean(profile.includeOfflineInGoogleCalendar) || hasExistingOfflineForGroup);

    const rec = reconcileGroupWeeklySessions({
      group,
      existingSessions: groupWeeklySessionsRef.current,
      timezone: tz,
      includeOffline: shouldIncludeOffline,
      deferredSlots: options?.deferredSlots
    });
    const cleanedSessions = rec.sessions.map((x) => sanitizeZoomRecordForStorage(x));
    groupWeeklySessionsRef.current = cleanedSessions;
    setGroupWeeklySessions(cleanedSessions);
    storage.setItem('glueck_group_weekly_sessions_v1', cleanedSessions);
    autoSyncEngine.notifyMutation('groupWeeklySessions', group.id);

    if (rec.historyEntries.length > 0) {
      const cleanedHistory = [...rec.historyEntries, ...zoomMeetingHistoryRef.current]
        .slice(0, 2000)
        .map((x) => sanitizeZoomRecordForStorage(x));
      zoomMeetingHistoryRef.current = cleanedHistory;
      setZoomMeetingHistory(cleanedHistory);
      storage.setItem('glueck_zoom_meeting_history_v1', cleanedHistory);
      autoSyncEngine.notifyMutation('zoomMeetingHistory', group.id);
    }

    const needsResyncCount = cleanedSessions.filter(
      (s) => s.groupId === group.id && !s.deleted && s.sessionMode !== 'offline' && s.syncState === 'needs_update'
    ).length;

    return {
      sessions: cleanedSessions,
      historyEntries: rec.historyEntries,
      needsResyncCount
    };
  }, [profile.defaultZoomTimezone, profile.includeOfflineInGoogleCalendar]);

  // Reconciliation: Ensure paid payments have transactions and default account exists
  const hasReconciledRef = useRef(false);
  useEffect(() => {
    if (hasReconciledRef.current || !isInitializedRef.current) return;
    hasReconciledRef.current = true;

    // Check if default account needs to be added. S8-20: only when there
    // is NO account record at all — tombstones are evidence the teacher
    // deleted the defaults; resurrecting them undoes that deletion.
    if (financeAccounts.length === 0) {
      setFinanceAccounts([DEFAULT_FINANCE_ACCOUNT]);
    }
    
    // Merge new default categories if they are missing
    const hasNewCategories = financeCategories.some(c => c.id === 'exp_housing');
    if (!hasNewCategories) {
      setFinanceCategories(prev => {
        // Keep old ones, but maybe mark old default ones as isActive: false so they don't clutter the UI
        // We'll just append the new ones.
        const existingIds = new Set(prev.map(c => c.id));
        const toAdd = DEFAULT_FINANCE_CATEGORIES.filter(c => !existingIds.has(c.id));
        return [...prev, ...toAdd];
      });
    } else if (financeCategories.length === 0) {
      // S8-20: same tombstone rule as accounts — never resurrect deleted
      // default categories.
      setFinanceCategories(DEFAULT_FINANCE_CATEGORIES);
    }


    const defaultAccId = resolveFinanceAccountId(undefined, financeAccounts, DEFAULT_FINANCE_ACCOUNT.id);

    // S8-20: income is minted only from money actually collected
    // (amountPaid > 0) — amountDue is a price, not income; using it
    // invented Finance income for paid records with nothing collected.
    // Also skip when every account is a tombstone: the tx would point at
    // a deleted default account.
    // Review 2026-12-16 (13th) P1: one cash transaction can settle
    // several records (FIFO advance over two cycles, overpay-to-
    // advance) and a closed duplicate's amountPaid has no cash behind
    // it — the old per-record check minted duplicate income on open.
    // planStartupIncomeReconcile compares collected vs booked per
    // student and mints only a real shortfall.
    const hasLiveFinanceAccount = financeAccounts.some(a => !a.deleted) || financeAccounts.length === 0;
    const reconcilePlan = !hasLiveFinanceAccount
      ? []
      : planStartupIncomeReconcile(payments, financeTransactions);

    if (reconcilePlan.length > 0) {
      const newTransactions: FinanceTransaction[] = reconcilePlan.map(({ payment: p, amount }) => {
        return wrapMutation({
          id: `ftx_reconcile_${p.id}`,
          type: 'income' as const,
          amount,
          accountId: p.financeAccountId || defaultAccId,
          categoryId: 'cat_student_fees',
          date: (p.paidDate || p.dueDate || formatLocalDate()).split('T')[0],
          note: `سداد اشتراك: ${p.studentName} (${p.groupName || 'مجموعة'})`,
          relatedStudentId: p.studentId,
          relatedPaymentId: p.id,
          createdAt: p.createdAt || new Date().toISOString(),
          updatedAt: Date.now(),
          version: 1
        });
      });

      setFinanceTransactions(prev => {
        const nextTxs = [...newTransactions, ...(prev || [])];
        setFinanceAccounts(accs => {
          const accounts = accs && accs.length > 0 ? accs : [DEFAULT_FINANCE_ACCOUNT];
          return recalculateAllAccountBalances(accounts, nextTxs);
        });
        return nextTxs;
      });
    }
    // P0-3: re-run once after boot settles — the mount run is skipped while
    // isInitializedRef is false, and first-run finance defaults depend on it.
  }, [payments, financeTransactions, financeAccounts, financeCategories, bootSettled]);

  // Auto-heal / synchronize group pricing models with assigned students, lessons & pending payments
  useEffect(() => {
    if (!isInitializedRef.current) return;

    groups.filter(g => !g.deleted).forEach(grp => {
      const isPerLesson = isGroupPerLesson(grp);
      const targetSessionCount = isPerLesson ? 1 : Math.max(2, grp.sessionCount || 4);
      const targetPrice = isPerLesson
        ? (grp.pricePerSession || grp.monthlyPackagePrice || 0)
        : (grp.monthlyPackagePrice || (grp.pricePerSession ? grp.pricePerSession * targetSessionCount : 0));

      const targetPaymentPlan: PaymentPlanType = isPerLesson
        ? 'per_lesson'
        : (targetSessionCount === 4 ? '4_lessons' : targetSessionCount === 8 ? '8_lessons' : targetSessionCount === 12 ? '12_lessons' : 'custom_bundle');

      // Check students in this group. Review 2026-12-16 (13th) P5: a
      // plan/bundle that differs from the group target is the
      // teacher's custom pricing for that student (custom 8/2400,
      // per-lesson inside a bundle group) — never convert it to the
      // group plan at startup. Only missing plan/bundle fields heal;
      // group edits sync non-custom students explicitly.
      const mismatchedStudents = students.filter(s =>
        !s.deleted &&
        (s.groupId === grp.id || (grp.name && s.groupId && grp.name.trim().toLowerCase() === s.groupId.trim().toLowerCase())) &&
        (s.paymentPlan !== targetPaymentPlan || s.bundleSize !== targetSessionCount) &&
        !hasExplicitCustomStudentPlan(s, targetPaymentPlan, targetSessionCount)
      );

      if (mismatchedStudents.length > 0) {
        // S8-2: repair ONLY the mismatched students (one mismatch used to
        // reprice every student in the group), and never overwrite a
        // custom price — a fee that differs from the group target, or an
        // explicit custom bundle price, is the teacher's own pricing.
        const mismatchedIds = new Set(mismatchedStudents.map(s => s.id));
        setStudents(prev => {
          const next = prev.map(s => {
            if (!mismatchedIds.has(s.id) || s.deleted) return s;
            const hasCustomPrice =
              (s.customBundlePrice !== undefined && s.customBundlePrice > 0) ||
              (s.monthlyFee !== undefined && s.monthlyFee !== targetPrice);
            return wrapMutation({
              ...s,
              paymentPlan: targetPaymentPlan,
              bundleSize: targetSessionCount,
              ...(hasCustomPrice ? {} : {
                monthlyFee: targetPrice,
                pricePerLesson: isPerLesson ? targetPrice : Math.round(targetPrice / targetSessionCount)
              })
            } as Student);
          });
          storage.setItem('dl_students', next);
          return next;
        });
      }

      // Check pending payments for this group. Review 2026-12-16
      // (13th) P6: never inflate a record's bundleSize to the group
      // cycle — a single-lesson 400 record reshaped to bundleSize 4
      // exempted the whole cycle once paid, and half-cycle/custom
      // records were rewritten the same way. Only a missing bundle
      // size with full-bundle evidence (or a true one-lesson label in
      // a per-lesson group) repairs; a custom-plan student's records
      // are never reshaped.
      const mismatchedPayments = payments.filter(p => {
        if (p.deleted) return false;
        if ((p.status as string) !== 'pending' && (p.status as string) !== 'not_yet') return false;
        const owner = students.find(st => st.id === p.studentId);
        const inGroup = p.groupId === grp.id
          || Boolean(owner && (owner.groupId === grp.id || (grp.name && owner.groupId && grp.name.trim().toLowerCase() === owner.groupId.trim().toLowerCase())));
        if (!inGroup) return false;
        return shouldRepairPendingRecordBundle(p, {
          sessionCount: targetSessionCount,
          price: targetPrice,
          isPerLesson,
          studentHasCustomPlan: owner
            ? hasExplicitCustomStudentPlan(owner, targetPaymentPlan, targetSessionCount)
            : false
        });
      });

      if (mismatchedPayments.length > 0) {
        // S8-2: repair ONLY the mismatched records — one mismatch used to
        // rewrite every pending record in the group at the group price,
        // wiping custom prices, discounts and partial collections.
        const mismatchedPaymentIds = new Set(mismatchedPayments.map(p => p.id));
        setPayments(prev => {
          const next = prev.map(p => {
            if (!mismatchedPaymentIds.has(p.id)) return p;
            if (p.deleted || ((p.status as string) !== 'pending' && (p.status as string) !== 'not_yet')) return p;

            const updatedDates = (p.lessonDates || []).map(d => {
              if (targetSessionCount === 1) {
                return d.replace(/Session (\d+)\/(\d+)/g, 'Session 1/1');
              }
              return d.replace(/Session (\d+)\/(\d+)/g, `Session $1/${targetSessionCount}`);
            });

            // S8-2: bundle shape only — amountDue / discountAmount /
            // amountPaid are this record's own money and stay untouched.
            return wrapMutation({
              ...p,
              bundleSize: targetSessionCount,
              lessonDates: updatedDates
            } as PaymentRecord);
          });
          storage.setItem('dl_payments', next);
          return next;
        });
      }
    });
    // P0-3: re-run once after boot settles — the mount run is skipped while
    // isInitializedRef is false, and group pricing auto-heal must still run.
  }, [groups, students.length, bootSettled]);


  // C3: if the stored Lernstudio sets were corrupt at boot, quarantine the
  // raw value under a dated key (the original key is left untouched) and
  // tell the teacher — the custom sets are not silently replaced.
  useEffect(() => {
    const corrupt = corruptLernstudioSetsRef.current;
    if (!corrupt) return;
    corruptLernstudioSetsRef.current = null;
    const quarantineKey = `dl_lernstudio_sets_corrupt_${Date.now()}`;
    storage.setItem(quarantineKey, corrupt.raw as any).catch(() => {});
    storage
      .setItem('dl_lernstudio_sets_corrupt_detected', {
        key: quarantineKey,
        at: new Date().toISOString()
      })
      .catch(() => {});
    triggerToast(
      _t(
        '⚠ بيانات مجموعات Lernstudio كانت تالفة — رجّعنا المجموعات الافتراضية مؤقتاً وحفظنا نسخة من البيانات التالفة للمراجعة، ولم نمسحها.',
        '⚠ Your Lernstudio sets data was corrupted — defaults were restored for now and a copy of the damaged data was kept for review, not deleted.'
      )
    );
  }, []);

  // R20P2-1: warn once about corrupt boot keys and quarantine copies
  // up front, so the teacher knows edits will release the guard only
  // after the raw bytes are preserved.
  useEffect(() => {
    const corruptKeys = Array.from(corruptBootKeysRef.current);
    if (corruptKeys.length === 0) return;
    corruptKeys.forEach(k => { void quarantineCorruptKey(k); });
    triggerToast(_t(
      `⚠ بيانات تالفة في التخزين (${corruptKeys.join('، ')}) — حفظنا نسخة منها للمراجعة، وأول تعديل هيتحفظ عادي بعد كدة.`,
      `⚠ Corrupt stored data (${corruptKeys.join(', ')}) — a copy was kept for review; your next edit will save normally.`
    ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // System Notification Settings & Scheduled Notifications Engine
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    const saved = initialData['dl_notification_settings'];
    if (saved) {
      return { ...DEFAULT_NOTIFICATION_SETTINGS, ...saved };
    }
    return DEFAULT_NOTIFICATION_SETTINGS;
  });

  const [pendingScheduledNotifications, setPendingScheduledNotifications] = useState<ScheduledNotificationItem[]>([]);

  const refreshPendingScheduledNotifications = useCallback(async () => {
    const items = await getPendingScheduledNotifications();
    setPendingScheduledNotifications(items);
  }, []);

  const updateNotificationSettings = useCallback(async (updates: Partial<NotificationSettings>) => {
    const newSettings = { ...notificationSettings, ...updates };
    setNotificationSettings(newSettings);
    storage.setItem('dl_notification_settings', newSettings);

    // Rebuild schedule with updated settings
    await rebuildAllNotificationSchedules(newSettings, lessons, groups, students, payments, profile, language);
    await refreshPendingScheduledNotifications();
  }, [
    groups,
    language,
    lessons,
    notificationSettings,
    payments,
    profile,
    refreshPendingScheduledNotifications,
    students
  ]);

  const cancelSingleScheduledNotification = useCallback(async (id: number) => {
    await cancelScheduledNotification(id);
    await refreshPendingScheduledNotifications();
  }, [refreshPendingScheduledNotifications]);

  const cancelAllPendingScheduledNotifications = useCallback(async () => {
    // Pass3 P3-5: the queue list shows lesson/general alerts only
    // (worship + reserved are filtered out), so clear-all clears
    // exactly that scope — it used to also wipe worship, which the
    // next rebuild resurrected, looking like delete "didn't work".
    // Full wipe keeps includeReserved at its own call site.
    await cancelAllScheduledNotifications({ includeSnoozed: true });
    await refreshPendingScheduledNotifications();
  }, [refreshPendingScheduledNotifications]);

  const rebuildNotificationSchedules = useCallback(async () => {
    const res = await rebuildAllNotificationSchedules(notificationSettings, lessons, groups, students, payments, profile, language);
    await refreshPendingScheduledNotifications();
    return res;
  }, [
    groups,
    language,
    lessons,
    notificationSettings,
    payments,
    profile,
    refreshPendingScheduledNotifications,
    students
  ]);

  // Pre-Lesson Alarm State & Controls
  const [activeAlarmLesson, setActiveAlarmLesson] = useState<Lesson | null>(null);
  const [snoozedLessonAlarmMap, setSnoozedLessonAlarmMap] = useState<Record<string, number>>({});

  const triggerLessonAlarm = useCallback((_lesson: Lesson) => {
    // In-app modal alarm disabled per user request; reminders are delivered via device notifications only
  }, []);

  const dismissLessonAlarm = useCallback((lessonId?: string) => {
    alarmAudioService.stopAlarm();
    setActiveAlarmLesson(null);
    // S8-28: clear the delivered notification too, not just in-app state.
    void cancelDeliveredLessonNotifications(lessonId);
  }, []);

  const snoozeLessonAlarm = useCallback((minutes: number = 5, lessonId?: string) => {
    alarmAudioService.stopAlarm();
    // S8-28: the notification action carries the lessonId, but
    // activeAlarmLesson is never set by the (disabled) in-app alarm —
    // snooze used to do nothing. Use the passed id, and actually
    // reschedule the alarm instead of only writing an unread map.
    const targetId = lessonId || activeAlarmLesson?.id;
    if (targetId) {
      const snoozeUntil = Date.now() + minutes * 60 * 1000;
      setSnoozedLessonAlarmMap(prev => ({ ...prev, [targetId]: snoozeUntil }));
      const lesson = lessons.find(l => l.id === targetId) || activeAlarmLesson;
      const displayName =
        lesson?.groupName || lesson?.studentName || lesson?.title ||
        (language === 'ar' ? 'الحصة' : language === 'de' ? 'Lektion' : 'Lesson');
      void cancelDeliveredLessonNotifications(targetId);
      void scheduleSnoozedLessonAlarm({
        lessonId: targetId,
        title: language === 'ar'
          ? `⏰ منبه موعد الحصّة: ${displayName}`
          : language === 'de'
            ? `⏰ Alarm für Lektion: ${displayName}`
            : `⏰ Lesson Alarm: ${displayName}`,
        body: language === 'ar'
          ? `حصّة ${displayName} ${lesson?.time ? `الساعة ${lesson.time}` : 'قريباً'}`
          : language === 'de'
            ? `Lektion ${displayName}${lesson?.time ? ` um ${lesson.time} Uhr` : ''}`
            : `Lesson ${displayName}${lesson?.time ? ` at ${lesson.time}` : ''}`,
        minutes
      });
    }
    setActiveAlarmLesson(null);
  }, [activeAlarmLesson, lessons, language]);

  // Rebuild notification schedules immediately on app open & foreground resume (Follow-up #2),
  // and debounce rebuilds when lessons/students/groups/profile change.
  const hasRebuiltOnOpenRef = useRef(false);
  useEffect(() => {
    const runRebuild = () => {
      rebuildAllNotificationSchedules(notificationSettings, lessons, groups, students, payments, profile, language)
        .then(() => getPendingScheduledNotifications().then(setPendingScheduledNotifications))
        .catch(err => console.warn('Auto notification schedule rebuild error:', err));
    };

    if (!hasRebuiltOnOpenRef.current) {
      hasRebuiltOnOpenRef.current = true;
      runRebuild();
      return;
    }

    const timer = setTimeout(runRebuild, 5000);
    return () => clearTimeout(timer);
    // R17-15: full collections + settings/payments, not just lengths —
    // a synced edit that kept list lengths (group time moved, payment
    // status flipped, notifications switched off) never rebuilt the
    // schedules, leaving stale reminders until the app reopened.
  }, [lessons, students, groups, payments, notificationSettings, profile, language]);

  // Pass3 P2-6: one throttled foreground rebuild shared by
  // visibilitychange + appStateChange (they fire together on resume
  // and each used to trigger a full cancel+reschedule of lesson +
  // worship plans, every app switch / shade close / permission
  // return). Data-change rebuilds above stay unthrottled.
  const lastForegroundRebuildRef = useRef(0);
  useEffect(() => {
    const foregroundRebuild = () => {
      const now = Date.now();
      if (now - lastForegroundRebuildRef.current < 60000) return;
      lastForegroundRebuildRef.current = now;
      rebuildAllNotificationSchedules(notificationSettings, lessons, groups, students, payments, profile, language)
        .then(() => getPendingScheduledNotifications().then(setPendingScheduledNotifications))
        .catch(() => {});
    };
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        foregroundRebuild();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    let appListenerPromise: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      appListenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) foregroundRebuild();
      });
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (appListenerPromise) {
        appListenerPromise.then(h => h.remove()).catch(() => {});
      }
    };
  }, [notificationSettings, lessons, groups, students, payments, profile, language]);

  // Inspiration & Gratitude Reminders State
  const [inspirationSettings, setInspirationSettings] = useState<InspirationSettings>(() => {
    const saved = initialData['dl_inspiration_settings'];
    return saved !== null && saved !== undefined ? saved : INITIAL_INSPIRATION_SETTINGS;
  });

  const [inspirationMessages, setInspirationMessages] = useState<InspirationMessage[]>(() => {
    const saved = initialData['dl_inspiration_messages'];
    return saved !== null && saved !== undefined ? saved : INITIAL_INSPIRATION_MESSAGES;
  });

  const [activeInspirationCard, setActiveInspirationCard] = useState<InspirationMessage | null>(null);
  const [isInspirationDismissedToday, setIsInspirationDismissedToday] = useState(false);

  // Backup & Sync States
  const [lastBackupTime, setLastBackupTime] = useState<string>(() => {
    const saved = initialData['dl_last_backup_time'];
    return saved !== null && saved !== undefined ? saved : new Date().toISOString();
  });
  

  // Lesson Control Modal state
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const selectedLessonRef = useRef<Lesson | null>(null);
  useEffect(() => {
    selectedLessonRef.current = selectedLesson;
  }, [selectedLesson]);
  const [isControlModalOpen, setIsControlModalOpen] = useState(false);

  // Dashboard Dismissed Lessons state
  const [dismissedDashboardLessonIds, setDismissedDashboardLessonIds] = useState<string[]>(() => {
    const saved = initialData['dl_dismissed_dashboard_lessons'];
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
  });

  const dismissLessonFromDashboard = useCallback((lessonId: string) => {
    setDismissedDashboardLessonIds(prev => {
      if (prev.includes(lessonId)) return prev;
      const updated = [...prev, lessonId];
      storage.setItem('dl_dismissed_dashboard_lessons', updated);
      return updated;
    });
    bumpSyncRevision();
  }, [bumpSyncRevision]);

  // Global Search & Recently Deleted modals
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [globalSearchTarget, setGlobalSearchTarget] = useState<{
    kind: 'student' | 'group' | 'payment';
    id: string;
    nonce: number;
  } | null>(null);
  const [isRecentlyDeletedModalOpen, setIsRecentlyDeletedModalOpen] = useState(false);

  // Recently Deleted State (including persistent PurgedRecordTombstones)
  const [recentlyDeleted, setRecentlyDeleted] = useState<RecentlyDeletedData>(() => {
    const saved = initialData['dl_recently_deleted'];
    const rawPurged = (saved && Array.isArray(saved.purgedRecords)) ? saved.purgedRecords : [];
    return mergeRecentlyDeleted(
      { students: [], groups: [], lessons: [], sets: [], payments: [], purgedRecords: [] },
      {
        students: (saved && Array.isArray(saved.students)) ? saved.students : [],
        groups: (saved && Array.isArray(saved.groups)) ? saved.groups : [],
        lessons: (saved && Array.isArray(saved.lessons)) ? saved.lessons : [],
        sets: (saved && Array.isArray(saved.sets)) ? saved.sets : [],
        // R20-data1: cascade-trashed payments were dropped at boot.
        payments: (saved && Array.isArray(saved.payments)) ? saved.payments : [],
        purgedRecords: mergePurgedTombstones([], rawPurged)
      }
    );
  });
  const recentlyDeletedRef = useRef<RecentlyDeletedData>(recentlyDeleted);

  useEffect(() => {
    recentlyDeletedRef.current = recentlyDeleted;
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_recently_deleted', recentlyDeleted);
  }, [recentlyDeleted, bootSettled]);

  // Exposed via useApp so a backup restore can adopt merged purge tombstones
  // into local state (otherwise a record purged during the restore could be
  // re-introduced by a later P2P sync from the peer).
  const setRecentlyDeletedState = useCallback((next: React.SetStateAction<RecentlyDeletedData>) => {
    setRecentlyDeleted(next);
  }, []);

  // Enforce persisted purge tombstones across active collections on startup
  const hasEnforcedStartupTombstonesRef = useRef(false);
  useEffect(() => {
    // Bundle E: mergeEngine chunk on demand; tombstone enforcement
    // runs verbatim once it lands (fail closed: nothing touched).
    void mergeEngineLazy.load().then(() => {
      if (hasEnforcedStartupTombstonesRef.current) return;
      hasEnforcedStartupTombstonesRef.current = true;
      const initialPurged = recentlyDeletedRef.current?.purgedRecords || [];
      if (initialPurged.length === 0) return;

      const snap: any = {
        groups,
        students,
        lessons: (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons,
        schoolNotes,
        notifications,
        groupWeeklySessions,
        zoomMeetingRecords,
        zoomMeetingHistory,
        grainRecordingMatches,
        recentlyDeleted: recentlyDeletedRef.current
      };
      enforcePurgedTombstonesOnWorkspace(snap, initialPurged);

      if (snap.groups.length !== groups.length) {
        setGroups(snap.groups);
        storage.setItem('dl_groups', snap.groups);
      }
      if (snap.students.length !== students.length) {
        setStudents(snap.students);
        storage.setItem('dl_students', snap.students);
      }
      const baseLessonsLen = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current.length : lessons.length;
      if (snap.lessons.length !== baseLessonsLen) {
        fullLessonsRef.current = snap.lessons;
        // DIAG-FLIP (temporary): startup tombstone ref assignment.
        diagFlipRefAssign('tombstone', snap.lessons);
        storage.setItem('dl_lessons', snap.lessons);
        setLessons(filterActiveLessons(snap.lessons));
      }
      if (snap.schoolNotes.length !== schoolNotes.length) {
        setSchoolNotes(snap.schoolNotes);
        storage.setItem('dl_school_notes', snap.schoolNotes);
      }
      if (snap.notifications.length !== notifications.length) {
        setNotifications(snap.notifications);
        storage.setItem('dl_notifications', snap.notifications);
      }
      if (snap.groupWeeklySessions.length !== groupWeeklySessions.length) {
        groupWeeklySessionsRef.current = snap.groupWeeklySessions;
        setGroupWeeklySessions(snap.groupWeeklySessions);
        storage.setItem('glueck_group_weekly_sessions_v1', snap.groupWeeklySessions);
      }
      if (snap.zoomMeetingRecords.length !== zoomMeetingRecords.length) {
        zoomMeetingRecordsRef.current = snap.zoomMeetingRecords;
        setZoomMeetingRecords(snap.zoomMeetingRecords);
        storage.setItem('glueck_zoom_meeting_records_v1', snap.zoomMeetingRecords);
      }
      if (snap.zoomMeetingHistory.length !== zoomMeetingHistory.length) {
        zoomMeetingHistoryRef.current = snap.zoomMeetingHistory;
        setZoomMeetingHistory(snap.zoomMeetingHistory);
        storage.setItem('glueck_zoom_meeting_history_v1', snap.zoomMeetingHistory);
      }
      if (snap.grainRecordingMatches.length !== grainRecordingMatches.length) {
        setGrainRecordingMatches(snap.grainRecordingMatches);
        storage.setItem('glueck_grain_recording_matches_v1', snap.grainRecordingMatches);
      }
    }).catch(() => undefined);
  }, []);

  // Quick action modals
  const [isAddLessonModalOpen, setIsAddLessonModalOpen] = useState(false);
  const [isAddQuickLessonModalOpen, setIsAddQuickLessonModalOpen] = useState(false);
  const [isStartLessonNowModalOpen, setIsStartLessonNowModalOpen] = useState(false);
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [isAddGroupModalOpen, setIsAddGroupModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isReorderBottomNavOpen, setIsReorderBottomNavOpen] = useState(false);

  const [bottomNavOrder, setBottomNavOrderState] = useState<string[]>(() => {
    try {
      const saved =
        (typeof window !== 'undefined' ? localStorage.getItem('dl_mobile_bottom_nav_order') : null) ??
        (Array.isArray(initialData['dl_mobile_bottom_nav_order'])
          ? JSON.stringify(initialData['dl_mobile_bottom_nav_order'])
          : null);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !parsed.includes(id));
          return [...new Set(parsed.filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id))), ...missing]; // Fix165-L dedupe
        }
      }
    } catch {}
    return DEFAULT_BOTTOM_NAV_ORDER;
  });

  const setBottomNavOrder = useCallback((newOrder: string[]) => {
    const filtered = [...new Set((newOrder || []).filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id)))]; // Fix165-L dedupe
    const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
    const sanitizedOrder = [...filtered, ...missing];
    setBottomNavOrderState(sanitizedOrder);
    try {
      localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(sanitizedOrder));
    } catch {}
    // Dock-order reset (2026-12-11): the order used to live in localStorage
    // ONLY, so any loss of that mirror (sanitizer purge, quota eviction)
    // reset the dock on the next cold boot / app update. Dual-write to
    // storage (IndexedDB) — the boot loader reads it into initialData, so
    // the custom order now survives even if the localStorage copy is gone.
    try {
      void storage.setItem('dl_mobile_bottom_nav_order', sanitizedOrder);
    } catch {}
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  const [bottomNavTabCount, setBottomNavTabCountState] = useState<number>(() => {
    try {
      const saved =
        (typeof window !== 'undefined' ? localStorage.getItem(BOTTOM_NAV_TAB_COUNT_KEY) : null) ??
        initialData[BOTTOM_NAV_TAB_COUNT_KEY];
      if (saved !== null && saved !== undefined) return clampBottomNavTabCount(saved);
    } catch {}
    return BOTTOM_NAV_TAB_COUNT_DEFAULT;
  });

  const setBottomNavTabCount = useCallback((count: number) => {
    const clamped = clampBottomNavTabCount(count);
    setBottomNavTabCountState(clamped);
    // Same dual-write as the dock order: localStorage mirror + IndexedDB,
    // so the chosen count survives a lost localStorage copy.
    try {
      localStorage.setItem(BOTTOM_NAV_TAB_COUNT_KEY, String(clamped));
    } catch {}
    try {
      void storage.setItem(BOTTOM_NAV_TAB_COUNT_KEY, clamped);
    } catch {}
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  const resetBottomNavOrder = useCallback(() => {
    setBottomNavOrder(DEFAULT_BOTTOM_NAV_ORDER);
    setBottomNavTabCount(BOTTOM_NAV_TAB_COUNT_DEFAULT);
  }, [setBottomNavOrder, setBottomNavTabCount]);

  // F7 (fourth-pass review 2026-12-07): the Backup Center's restore/Undo
  // needs to set the sidebar order the same way setBottomNavOrder sets
  // the bottom nav — state + localStorage mirror + the sync event the
  // sidebar listens for (the same write importBackupFile does inline).
  const setSidebarNavOrder = useCallback((newOrder: string[]) => {
    const sanitizedOrder = [...new Set((newOrder || []).filter((id): id is string => typeof id === 'string'))]; // Fix165-L dedupe sidebar
    setSidebarNavOrderState(sanitizedOrder);
    try {
      localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(sanitizedOrder));
      window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-synced', { detail: { order: sanitizedOrder } }));
    } catch {}
    // Same dual-write as setBottomNavOrder (dock-order reset 2026-12-11):
    // the sidebar order had the same localStorage-only fragility.
    try {
      void storage.setItem('dl_sidebar_nav_order', sanitizedOrder);
    } catch {}
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  // Network online/offline listener
  useEffect(() => {
    const handleOnline = () => {
      
    };
    const handleOffline = () => {
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Apply theme to DOM immediately on mount and whenever theme changes
  useEffect(() => {
    const isDark = theme === 'dark' || theme === 'amoled';
    const isAmoled = theme === 'amoled';
    const isTinted = theme === 'tinted';
    const bgColor = isDark ? '#000000' : '#FFFFFF';

    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', isTinted ? 'tinted' : 'light');
      document.documentElement.style.colorScheme = 'light';
    }

    if (isAmoled) {
      document.documentElement.classList.add('amoled');
      document.documentElement.setAttribute('data-amoled', 'true');
    } else {
      document.documentElement.classList.remove('amoled');
      document.documentElement.removeAttribute('data-amoled');
    }

    if (isTinted) {
      document.documentElement.classList.add('tinted');
      document.documentElement.setAttribute('data-tinted', 'true');
    } else {
      document.documentElement.classList.remove('tinted');
      document.documentElement.removeAttribute('data-tinted');
    }

    // Re-apply accent variables immediately after dark/amoled class updates
    applyAccentToDocument(accentColor);

    try {
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      if (metas.length > 0) {
        metas.forEach(meta => meta.setAttribute('content', bgColor));
      } else {
        const meta = document.createElement('meta');
        meta.name = 'theme-color';
        meta.id = 'theme-color-meta';
        meta.content = bgColor;
        document.head.appendChild(meta);
      }
      const metaApple = document.getElementById('status-bar-style-meta') || document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
      if (metaApple) {
        metaApple.setAttribute('content', isDark ? 'black-translucent' : 'default');
      }
    } catch {}
  }, [theme]);

  // Sync state changes to storage
  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_theme', theme);
  }, [theme, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_profile', profile);
  }, [profile, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_groups', groups);
  }, [groups, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_students', students);
  }, [students, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    function syncLessons() {
      if (!lessons) return;
      // Already deduped + persisted by updateFullLessonsStorage.
      if (lessons === lastFullLessonsActiveRef.current) return;
      retryPendingPersists('dl_lessons');
      // R20P2-1: boot value stays blocked; a changed value releases
      // the guard (quarantine first) instead of being swallowed.
      if (corruptBootKeysRef.current.has('dl_lessons')) { void persistUnlessCorrupt('dl_lessons', fullLessonsRef.current || lessons); return; }
      const currentLessons = lessons;
      lessonSyncQueue = lessonSyncQueue.then(async () => {
        if (!isInitializedRef.current) return; // S8-4: wipe in progress
        // Always anchor against the freshest in-memory authoritative list first (falling back to storage)
        // and merge monotonically so a stale React render snapshot can NEVER revert a newer completion!
        const full = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
          ? fullLessonsRef.current
          : ((await storage.getItem<Lesson[]>('dl_lessons')) || []);
        const prunedIds = getPrunedLessonIds();
        const merged = mergeLessonListsMonotonically(full, currentLessons, prunedIds, 'react_sync');
        // DIAG-FLIP (temporary): per-lesson merge decision for every
        // completed/cancelled lesson on either side.
        diagFlipMergeDecisions(full, currentLessons, merged, 'react_sync');

        // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep the
        // AUTHORITATIVE copy, not the last occurrence — this merge runs
        // right after EVERY lessons state change, so a keep-last dedup
        // here is the ~1 s flip-after-render writer.
        const dedupedById = deduplicateLessonsById(merged);
        const { deduplicated: deduped } = deduplicateLessonList(dedupedById, students);

        fullLessonsRef.current = deduped;
        // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
        diagFlipRefAssign('lessons-effect', deduped);
        await persistDurably('dl_lessons', deduped);
      }).catch(err => console.error('Lesson sync error:', err));
    }
    syncLessons();
  }, [lessons, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    function syncPayments() {
      if (!payments) return;
      // Already deduped + persisted by updateFullPaymentsStorage
      // (also avoids its full dl_payments IndexedDB re-read).
      if (payments === lastFullPaymentsActiveRef.current) return;
      retryPendingPersists('dl_payments');
      if (corruptBootKeysRef.current.has('dl_payments')) { void persistUnlessCorrupt('dl_payments', fullPaymentsRef.current || payments); return; } // R20P2-1
      const currentPayments = payments;
      paymentSyncQueue = paymentSyncQueue.then(async () => {
        if (!isInitializedRef.current) return; // S8-4: wipe in progress
        const full = (await storage.getItem<PaymentRecord[]>('dl_payments')) || fullPaymentsRef.current || [];
        const activeMap = new Map(currentPayments.map(p => [p.id, p]));
        const fullIds = new Set(full.map(p => p.id));

        const merged = full.map(p => activeMap.get(p.id) || p);
        currentPayments.forEach(p => {
          if (!fullIds.has(p.id)) {
            merged.push(p);
          }
        });

        // Strict deduplication by payment ID (keeping latest occurrence)
        const seen = new Set<string>();
        const deduped: PaymentRecord[] = [];
        for (let i = merged.length - 1; i >= 0; i--) {
          const item = merged[i];
          if (item && item.id && !seen.has(item.id)) {
            seen.add(item.id);
            deduped.push(item); // reverse below; unshift was O(n^2)
          }
        }
        deduped.reverse();

        fullPaymentsRef.current = deduped;
        await persistDurably('dl_payments', deduped);
      }).catch(err => console.error('Payment sync error:', err));
    }
    syncPayments();
  }, [payments, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_notifications', notifications);
  }, [notifications, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_inspiration_settings', inspirationSettings);
  }, [inspirationSettings, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_inspiration_messages', inspirationMessages);
  }, [inspirationMessages, bootSettled]);

  useEffect(() => {
    if (!isInitializedRef.current) return;
    persistUnlessCorrupt('dl_certificates', certificates);
  }, [certificates, bootSettled]);

  // Inspiration Handlers
  const updateInspirationSettings = useCallback((updates: Partial<InspirationSettings>) => {
    setInspirationSettings(prev => {
      const updated = { ...prev, ...updates };
      storage.setItem('dl_inspiration_settings', updated);
      return updated;
    });
  }, []);

  const addInspirationMessage = useCallback((text: string): InspirationMessage => {
    const newMessage: InspirationMessage = {
      id: `custom_insp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text: text.trim(),
      isFavorite: false,
      isCustom: true,
      createdAt: new Date().toISOString()
    };
    setInspirationMessages(prev => [newMessage, ...prev]);
    return newMessage;
  }, []);

  const updateInspirationMessage = useCallback((id: string, text: string) => {
    setInspirationMessages(prev => prev.map(m => m.id === id ? { ...m, text: text.trim() } : m));
  }, []);

  const deleteInspirationMessage = useCallback((id: string) => {
    setInspirationMessages(prev => prev.filter(m => m.id !== id));
    if (activeInspirationCard?.id === id) {
      setActiveInspirationCard(null);
    }
  }, [activeInspirationCard]);

  const toggleFavoriteInspirationMessage = useCallback((id: string) => {
    setInspirationMessages(prev => prev.map(m => m.id === id ? { ...m, isFavorite: !m.isFavorite } : m));
  }, []);

  const restoreDefaultInspirationMessages = useCallback(() => {
    setInspirationMessages(prev => {
      const customMessages = prev.filter(m => m.isCustom);
      const restoredDefaults = INITIAL_INSPIRATION_MESSAGES.map(def => {
        const existing = prev.find(p => p.id === def.id || p.text === def.text);
        return existing || def;
      });
      return [...restoredDefaults, ...customMessages];
    });
    setInspirationSettings(prev => ({
      ...prev,
      frequency: prev.frequency || 'daily',
      displayMethod: prev.displayMethod || 'both',
      source: prev.source || 'all'
    }));
    /* confetti removed */
  }, []);

  const dismissInspirationCard = useCallback(() => {
    setActiveInspirationCard(null);
    setIsInspirationDismissedToday(true);
  }, []);

  const checkAndTriggerInspirationReminder = useCallback((triggerType: 'manual' | 'app_load' | 'before_lesson' = 'app_load') => {
    if (inspirationSettings.frequency === 'disabled' && triggerType !== 'manual') {
      return;
    }

    // R2-F (Team37 partial): Cairo day, not device day; automatic
    // inspiration is proactive — never in quiet hours 21:30-06:30
    // Cairo, and 'before_first_lesson' only before today's first
    // scheduled lesson actually starts (it fired at any app load,
    // including after the lessons / at night). No lastShown mark is
    // written when suppressed, so it can still show in the morning.
    const cairoNow = getCairoNowParts();
    const todayStr = cairoNow.dateStr;

    if (triggerType !== 'manual') {
      if (cairoNow.minutes < 390 || cairoNow.minutes >= 1290) return;
      // Check if already shown today
      if (inspirationSettings.lastShownDate === todayStr) {
        // If already shown today and displayMethod includes in_app card, load the active card if not dismissed
        if (!isInspirationDismissedToday && inspirationSettings.lastShownMessageId && (inspirationSettings.displayMethod === 'in_app' || inspirationSettings.displayMethod === 'both')) {
          const shownMsg = inspirationMessages.find(m => m.id === inspirationSettings.lastShownMessageId);
          if (shownMsg && !activeInspirationCard) {
            setActiveInspirationCard(shownMsg);
          }
        }
        return;
      }

      // Check specific frequency rules
      if (inspirationSettings.frequency === 'before_first_lesson' && triggerType !== 'before_lesson') {
        const firstStart = lessons
          .filter(l => l && !l.deleted && l.date === todayStr && l.status === 'scheduled' && isValidTimeString(String(l.time || '').trim()))
          .reduce((min, l) => Math.min(min, parseTime(l.time)), Infinity);
        if (!Number.isFinite(firstStart) || cairoNow.minutes >= firstStart) {
          return; // No lesson today, or the first one already started
        }
      }
    }

    // Candidate pool selection
    let candidates = inspirationMessages;
    if (inspirationSettings.source === 'favorites_only') {
      const favs = inspirationMessages.filter(m => m.isFavorite);
      if (favs.length > 0) {
        candidates = favs;
      }
    }

    if (candidates.length === 0) return;

    // Pick a message
    const randomIndex = Math.floor(Math.random() * candidates.length);
    const selectedMsg = candidates[randomIndex];

    // Update settings with lastShownDate & lastShownMessageId
    setInspirationSettings(prev => ({
      ...prev,
      lastShownDate: todayStr,
      lastShownMessageId: selectedMsg.id
    }));

    // Trigger display
    const method = inspirationSettings.displayMethod;
    if (method === 'in_app' || method === 'both') {
      setActiveInspirationCard(selectedMsg);
    }

    if (method === 'notification' || method === 'both') {
      const appNotifTitle = _t('💡 إلهام وامتنان اليوم', '💡 Today\'s Inspiration', '💡 Heutige Inspiration');
      addAppNotification(appNotifTitle, selectedMsg.text, 'system', { tag: `inspiration_${todayStr}` });
    }
  }, [inspirationSettings, inspirationMessages, isInspirationDismissedToday, activeInspirationCard, lessons, _t]);

  // Auto Trigger Effect for Inspiration Reminders (Guarded for single app-load trigger)
  const hasTriggeredInspirationLoadRef = useRef(false);
  useEffect(() => {
    if (hasTriggeredInspirationLoadRef.current) return;
    hasTriggeredInspirationLoadRef.current = true;
    checkAndTriggerInspirationReminder('app_load');
  }, [checkAndTriggerInspirationReminder]);

  // 30-Minute Upcoming Lesson Alert Check Worker
  const [notifiedLessonAlerts, setNotifiedLessonAlerts] = useState<Record<string, boolean>>(() => {
    const saved = initialData['dl_notified_lesson_alerts'];
    return saved !== null && saved !== undefined && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  });
  const notifiedLessonAlertsRef = useRef<Record<string, boolean>>(notifiedLessonAlerts);

  useEffect(() => {
    notifiedLessonAlertsRef.current = notifiedLessonAlerts;
    storage.setItem('dl_notified_lesson_alerts', notifiedLessonAlerts);
  }, [notifiedLessonAlerts]);

  useEffect(() => {
    if (profile.enableLessonAlerts === false && profile.enableBrowserPush === false) return;

    const checkUpcomingLessonsAlerts = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      // R2-F (Team37 partial): lesson wall times are Cairo; the device
      // zone + raw split(':') parse rang hours off abroad and read
      // "5:00 PM" as 05:00. Master/category off must also write no
      // claim and no in-app notification (OS ring was already gated).
      if (notificationSettings.masterEnabled === false
        || notificationSettings.lessonReminder?.enabled === false) return;
      const { dateStr: todayStr, minutes: nowMins } = getCairoNowParts();

      lessons.forEach((lesson) => {
        if (lesson.deleted || lesson.date !== todayStr || lesson.status !== 'scheduled') return;
        if (!isValidTimeString(String(lesson.time || '').trim())) return;

        const lessonMins = parseTime(lesson.time);
        const diffMins = lessonMins - nowMins;

        const slotKey = lesson.groupId || lesson.studentId || lesson.id;
        const alertKey = `${slotKey}_${lesson.date}_${lesson.time}_30m`;
        if (diffMins >= 0 && diffMins <= 30 && !notifiedLessonAlertsRef.current[alertKey] && !notifiedLessonAlertsRef.current[`${lesson.id}_${lesson.date}_30m`]) {
          notifiedLessonAlertsRef.current = {
            ...notifiedLessonAlertsRef.current,
            [alertKey]: true,
            [`${lesson.id}_${lesson.date}_30m`]: true
          };
          setNotifiedLessonAlerts(prev => ({
            ...prev,
            [alertKey]: true,
            [`${lesson.id}_${lesson.date}_30m`]: true
          }));
          // S8 (sixth pass): the alerts map is in the synced settings
          // record — a newly fired alert must re-stamp it, or the peer
          // never learns this lesson was already alerted and fires too.
          bumpSettingsTimestamp();
          bumpSyncRevision();

          const studentOrGroupName = lesson.studentName || (lesson.groupName && lesson.groupName !== 'Quick Lesson' ? lesson.groupName : '') || lesson.title || _t('الحصّة', 'Lesson', 'Lektion');
          const titleText = language === 'ar'
            ? `⏰ تذكير: حصّة قادمة (${diffMins === 0 ? 'الآن' : `بعد ${diffMins} دقيقة`})`
            : language === 'de'
            ? `⏰ Lektion in Kürze (${diffMins === 0 ? 'Jetzt' : `${diffMins} Min`})`
            : `⏰ Upcoming Lesson (${diffMins === 0 ? 'Now' : `in ${diffMins} mins`})`;
          const bodyText = language === 'ar'
            ? `حصّة "${studentOrGroupName}" تبدأ ${diffMins === 0 ? 'الآن' : `بعد ${diffMins} دقيقة`} في تمام الساعة ${lesson.time}!`
            : language === 'de'
            ? `Die Lektion "${studentOrGroupName}" beginnt ${diffMins === 0 ? 'jetzt' : `in ${diffMins} Minuten`} um ${lesson.time} Uhr!`
            : `Lesson "${studentOrGroupName}" starts ${diffMins === 0 ? 'now' : `in ${diffMins} mins`} at ${lesson.time}!`;

          // Avoid duplicate OS notification on native when scheduled LocalNotifications are already active (#10)
          const nativeScheduledActive = Capacitor.isNativePlatform() && notificationSettings.masterEnabled && notificationSettings.lessonReminder?.enabled;

          if (profile.enableLessonAlerts !== false) {
            addAppNotification(titleText, bodyText, 'reminder', {
              lessonId: lesson.id,
              tag: `upcoming-${alertKey}`,
              skipSystemNotification: nativeScheduledActive || profile.enableBrowserPush === false
            });
          } else if (profile.enableBrowserPush && !nativeScheduledActive) {
            sendSystemNotification(titleText, bodyText, `upcoming-${alertKey}`, { lessonId: lesson.id }).catch(err => {
              console.error('Error firing push notification:', err);
            });
          }
        }
      });
    };

    checkUpcomingLessonsAlerts();
    const interval = setInterval(checkUpcomingLessonsAlerts, 20000);
    return () => clearInterval(interval);
  }, [lessons, profile.enableLessonAlerts, profile.enableBrowserPush, notifiedLessonAlerts, notificationSettings.masterEnabled, notificationSettings.lessonReminder?.enabled, language, bumpSettingsTimestamp, bumpSyncRevision]);

  // Review20 pass7 core #1: conflict-skip surfacing dedupe — the
  // rolling generator re-runs on every groups change, so the same
  // skipped slot must toast once per session, not on every edit.
  const surfacedAutoGenConflictsRef = useRef<Set<string>>(new Set());
  // Review20 pass7 core #4: a duration extension updateGroup refused
  // (overlap) must not sneak back in via generateGroupScheduleLessons
  // called right after with the un-reverted override (GroupProfileModal).
  const blockedDurationExtensionsRef = useRef<Map<string, { blockedMinutes: number; keptMinutes: number }>>(new Map());

  // Auto-sync recurring group schedules directly into calendar (#27 Set optimization)
  useEffect(() => {
    if (!groups || groups.length === 0) return;

    const sourceLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : lessons;
    const newAutoLessons: Lesson[] = [];
    const skippedConflicts: Array<{ groupName: string; date: string; time: string; occupantName: string }> = [];
    const projectedCache = new Map<string, Lesson[]>();
    const projectedFor = (excludeGroupId: string, dateStr: string): Lesson[] => {
      const key = `${excludeGroupId}_${dateStr}`;
      let rows = projectedCache.get(key);
      if (!rows) {
        rows = projectStandingGroupSlotsForDate(groups, dateStr, {
          excludeGroupId,
          explicitLessons: sourceLessons,
        });
        projectedCache.set(key, rows);
      }
      return rows;
    };
    const today = new Date();
    const recDeletedLessons = recentlyDeletedRef.current?.lessons || [];
    const purgedLessonIds = new Set<string>(
      (recentlyDeletedRef.current?.purgedRecords || [])
        .filter(p => p && p.id && p.type === 'lesson')
        .map(p => p.id)
    );
    // Device bug 2026-12-18 (Yomna 16:00 -> 13:00, today lesson vanished):
    // a deleted/cancelled auto row on the group's CURRENT slot whose
    // deletion predates the group's last SCHEDULE change is stale
    // residue of an earlier move away / paired-device sweep, not a
    // deliberate deletion under the current schedule — it must not
    // block regeneration (boot/sync-arrival self-heal for an
    // already-moved group). Cross-fix P2-1: compare against the
    // schedule-field stamp, NOT group.updatedAt — a price/name edit
    // after a deliberate deletion must not resurrect the occurrence.
    const groupScheduleChangedAtById = new Map(groups.map(g => [g.id, groupScheduleChangedAt(g)]));
    const isStaleTombstoneRow = (l: Lesson) =>
      Boolean(l?.groupId) && isReplaceableStaleAutoLesson(l, groupScheduleChangedAtById.get(l.groupId || ''));
    const existingSlotSet = buildBlockedLessonSlotSet(
      sourceLessons.filter(l => !isStaleTombstoneRow(l)),
      recDeletedLessons.filter((entry: any) => {
        const item = entry?.item && typeof entry.item === 'object' ? entry.item : entry;
        if (!item?.groupId) return true;
        const deletedAtMs = entry?.deletedAt ? Date.parse(entry.deletedAt) : Number(item.updatedAt || 0);
        return !(groupScheduleChangedAtById.get(item.groupId) && groupScheduleChangedAtById.get(item.groupId)! > deletedAtMs
          && isReplaceableStaleAutoLesson({ ...item, deleted: true }, groupScheduleChangedAtById.get(item.groupId)));
      })
    );

    groups.forEach(group => {
      if (group.deleted || isArchivedRecord(group)) return;
      const slots = getGroupScheduleSlots(group);
      if (slots.length === 0) return;

      const isPerLesson = isGroupPerLesson(group);
      const perSessionPrice = isPerLesson && group.pricePerSession
        ? group.pricePerSession
        : Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4));

      // Maintain a rolling window of exactly 14 days of auto-generated future lessons
      const ROLLING_FUTURE_WINDOW_DAYS = 14;

      for (let dayOffset = 0; dayOffset <= ROLLING_FUTURE_WINDOW_DAYS; dayOffset++) {
        const d = new Date();
        d.setDate(today.getDate() + dayOffset);
        if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
        const dayNum = d.getDay();

        const matchingSlots = slots.filter(s => getDayNumber(s.day) === dayNum)
        .sort((a, b) => (normalizeTime(a.time) || '').localeCompare(normalizeTime(b.time) || ''));
        for (const matchingSlot of matchingSlots) {
          const dateStr = formatLocalDate(d);
          const sessionTime = normalizeTime(matchingSlot.time) || matchingSlot.time || '17:00'; // Review21: canonical time/id
          // Team09: a corrupt slot time materialized rolling lessons
          // at '25:00'/'abc' (projector already skips these).
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sessionTime)) continue;
          const slotKey = makeLessonSlotKey(group.id, dateStr, sessionTime);
          const autoLessonId = `l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`;

          // Purged (teacher permanently deleted) never regenerates.
          // Pruned cleanup ids do NOT block here: pruning removes
          // far-future bloat, and an id inside the rolling window is
          // exactly what this generator exists to (re)materialize —
          // blocking on it made a moved-to slot vanish for today.
          if (purgedLessonIds.has(autoLessonId)) continue;
          // An existing row with this id blocks only when it is live or
          // a deliberate deletion under the current schedule; a stale
          // tombstone (deleted before the group's last edit) is replaced.
          if (sourceLessons.some(l => l && l.id === autoLessonId && !isStaleTombstoneRow(l))) continue;

          // Handled suppression is per-slot: a completed/cancelled lesson
          // at the OLD time (or a makeup at another time) must not
          // suppress generating this standing slot today.
          const slotTimes = new Set(matchingSlots.map(s => normalizeTime(s.time || '17:00') || s.time));
          const existingForGroupOnDate = sourceLessons.filter(l => l.groupId === group.id && normalizeDateToISO(l.date) === dateStr && !l.deleted);
          const handledOnSlotCount = existingForGroupOnDate.filter(
            l => isHandledLessonForSlotTimes(l, slotTimes, group.id, dateStr)
          ).length;
          const daySlotsCount = matchingSlots.length || 1;
          if (handledOnSlotCount >= daySlotsCount) {
            continue;
          }

          if (!existingSlotSet.has(slotKey)) {
            // Review20 pass7 core #1: cross-group overlap guard, same
            // checkOverlap seam as generateGroupScheduleLessons (real
            // durations; cancelled/completed/deleted never block),
            // plus other groups' projected standing slots (#3). This
            // rolling generator used to materialize a same-slot
            // group's lessons directly on top of the occupant's at
            // boot / on any groups change, silently undoing the
            // explicit generator's conflict skip. Skip + surface.
            const overlapProbe = {
              id: autoLessonId,
              groupId: group.id,
              date: dateStr,
              time: sessionTime,
              durationMinutes: group.lessonDurationMinutes || 60,
              status: 'scheduled' as const,
            };
            // Pass8 #1: same-group surviving (locked/makeup) lessons
            // count too — only the exact same slot is exempt.
            const occupant =
              sourceLessons.find(l => l && l.status !== 'cancelled' && l.status !== 'completed'
                && (l.groupId !== group.id || isSurvivingSameGroupLesson(l, formatLocalDate(today),
                  slots.some(sl => getDayNumber(sl.day) === d.getDay() && normalizeTime(sl.time) === normalizeTime(l.time))))
                && checkOverlapIncludingSameGroup(overlapProbe, l)) ||
              projectedFor(group.id, dateStr).find(l => checkOverlap(overlapProbe, l)) ||
              newAutoLessons.find(l => checkOverlapIncludingSameGroup(overlapProbe, l));
            if (occupant) {
              skippedConflicts.push({
                groupName: group.name,
                date: dateStr,
                time: sessionTime,
                occupantName: `${occupant.groupName || occupant.title || 'حصة أخرى'} ${occupant.time}`,
              });
              continue;
            }
            existingSlotSet.add(slotKey);
            // UNIFIED numbering (2026-12-11): a new auto lesson continues
            // from the previous lesson's STORED number (anchor-aware) instead
            // of the old count formula, which ignored manual anchors and
            // shifted whenever a lesson was cancelled/restored.
            const newLessonProbe = {
              id: autoLessonId,
              groupId: group.id,
              groupName: group.name,
              date: dateStr,
              time: sessionTime,
              status: 'scheduled' as const
            };
            const sessionNumber = isPerLesson
              ? 1
              : assignSessionNumberForNewLesson(newLessonProbe, [...sourceLessons, ...newAutoLessons], {
                group,
                students
              });

            newAutoLessons.push(wrapMutation({
              id: autoLessonId,
              groupId: group.id,
              groupName: group.name,
              title: `${group.name} Lektion`,
              date: dateStr,
              time: sessionTime,
              durationMinutes: group.lessonDurationMinutes || 60,
              type: group.type,
              grade: group.grade,
              sessionNumber,
              totalSessionsInPackage: isPerLesson ? 1 : (group.sessionCount || 4),
              status: 'scheduled',
              paymentStatus: group.type === 'offline' ? undefined : 'pending',
              amountDue: perSessionPrice,
              amountPaid: 0,
              meetingLink: group.type === 'online'
                ? resolveActiveMeetingLinkForLesson({
                    group,
                    lesson: { groupId: group.id, date: dateStr, time: sessionTime },
                    groupWeeklySessions: groupWeeklySessionsRef.current,
                    defaultZoomLink: profile.defaultZoomLink
                  })
                : undefined,
              locationAddress: group.type === 'offline' ? (group.address || 'Cairo Center') : undefined,
              scheduleRecurrence: group.scheduleRecurrence || 'weekly',
              biweeklyWeek: getAlternatingWeek(d),
              isAutoGenerated: true
            } as Lesson));
          }
        }
      }
    });

    // Sync-arrival twin of the device bug: when a group time change
    // arrives from a paired device (or the app boots after one), no
    // updateGroup sweep runs on this device — today's old-time auto
    // lesson stayed visible/countable next to the new one. Sweep stale
    // non-slot auto lessons (today included) whenever groups change;
    // manual makeups and locked/held/paid lessons are never swept.
    const todayStrForSweep = formatLocalDate(today);
    // Judy Fri 10:00 (2026-12-18 evening): non-slot alone deleted a
    // real makeup lesson. isSweepableStaleAutoLesson requires
    // positive schedule-move evidence + unmoved deterministic id.
    const hasStaleNonSlotAuto = sourceLessons.some(l => {
      const grp = l?.groupId ? groups.find(g => g.id === l.groupId) : undefined;
      return isSweepableStaleAutoLesson(l, grp, todayStrForSweep);
    });

    if (newAutoLessons.length > 0 || hasStaleNonSlotAuto) {
      updateFullLessonsStorage(prev => {
        const prevSlotSet = buildBlockedLessonSlotSet(
          prev.filter(l => !isStaleTombstoneRow(l)),
          recentlyDeletedRef.current?.lessons
        );
        const prevById = new Map(prev.map(l => [l?.id, l]));
        const deduplicated = newAutoLessons.filter(
          nl => {
            const sameId = prevById.get(nl.id);
            // Replace a stale tombstone in place (same deterministic id,
            // newer stamp wins sync) instead of adding a duplicate-id row.
            if (sameId && !isStaleTombstoneRow(sameId)) return false;
            if (!sameId && prevSlotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time))) return false;
            // Re-check overlap against the authoritative prev: a
            // conflicting lesson may have landed after this effect ran.
            return !prev.some(l => {
              if (!l || l.status === 'cancelled' || l.status === 'completed') return false;
              if (l.groupId === nl.groupId) {
                const grp = groups.find(g => g.id === nl.groupId);
                const nlWeekday = parseLocalDate(normalizeDateToISO(nl.date) || nl.date).getDay();
                const matchesSlot = Boolean(grp && getGroupScheduleSlots(grp).some(
                  sl => getDayNumber(sl.day) === nlWeekday && normalizeTime(sl.time) === normalizeTime(l.time)
                ));
                if (!isSurvivingSameGroupLesson(l, formatLocalDate(), matchesSlot)) return false;
              }
              return checkOverlapIncludingSameGroup(nl, l);
            });
          }
        );
        const replacementById = new Map(deduplicated.map(nl => [nl.id, nl]));
        let sweptAny = false;
        const sweptLessons: Lesson[] = [];
        let combined = prev.map(l => {
          const replacement = replacementById.get(l?.id);
          if (replacement) {
            replacementById.delete(l.id);
            return replacement;
          }
          // Stale non-slot sweep (see hasStaleNonSlotAuto above), re-checked
          // against authoritative prev rows.
          if (l && isSweepableStaleAutoLesson(l, groups.find(g => g.id === l.groupId), todayStrForSweep)) {
            sweptAny = true;
            sweptLessons.push(l);
            return wrapDeletion(l);
          }
          return l;
        });
        combined = [...combined, ...replacementById.values()];
        if (sweptLessons.length > 0) {
          const sweptSnapshot = [...sweptLessons];
          setTimeout(() => {
            setRecentlyDeleted(prevTrash => {
              const known = new Set(prevTrash.lessons.map(d => d.item.id));
              const fresh = sweptSnapshot.filter(item => !known.has(item.id));
              if (fresh.length === 0) return prevTrash;
              const nextTrash = { ...prevTrash, lessons: [...fresh.map(item => ({ item, deletedAt: new Date().toISOString() })), ...prevTrash.lessons] };
              recentlyDeletedRef.current = nextTrash;
              storage.setItem('dl_recently_deleted', nextTrash);
              return nextTrash;
            });
            auditAutomaticLessonRemoval(sweptSnapshot, 'stale-non-slot-sweep');
            triggerToast(_t(`تم نقل ${sweptSnapshot.length} حصة قديمة لسلة المحذوفات بعد تغيير الميعاد.`, `Moved ${sweptSnapshot.length} stale lesson(s) to trash after the schedule change.`, `${sweptSnapshot.length} veraltete Lektion(en) nach Terminänderung in den Papierkorb verschoben.`));
          }, 0);
        }
        if (deduplicated.length === 0 && !sweptAny) return prev;
        const affectedGroupIds = new Set(deduplicated.map(l => l.groupId).filter(Boolean) as string[]);
        affectedGroupIds.forEach(gid => {
          const grp = groups.find(g => g.id === gid);
          if (grp) {
            combined = resequenceScheduledLessonsAfterChange(combined, { groupId: grp.id, groupName: grp.name }, {
              group: grp,
              students
            });
          }
        });
        return combined;
      });
    }

    // Honest surfacing: a skipped slot is a standing double-booking
    // the teacher must resolve (move one group) — name it once per
    // session instead of silently not generating the lessons.
    const freshSkips = skippedConflicts.filter(c => {
      const key = `${c.groupName}_${c.date}_${c.time}_${c.occupantName}`;
      if (surfacedAutoGenConflictsRef.current.has(key)) return false;
      surfacedAutoGenConflictsRef.current.add(key);
      return true;
    });
    if (freshSkips.length > 0) {
      const first = freshSkips[0];
      triggerToast(_t(
        `⚠️ لم تُنشأ حصة ${first.groupName} يوم ${first.date} الساعة ${first.time} لأنها تتعارض مع ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} حصص أخرى متعارضة)` : ''} — غيّر ميعاد إحدى المجموعتين`,
        `⚠️ ${first.groupName} lesson on ${first.date} at ${first.time} was not created — it conflicts with ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} more conflicting lessons)` : ''}. Move one of the groups.`,
        `⚠️ Lektion von ${first.groupName} am ${first.date} um ${first.time} wurde nicht erstellt — Überschneidung mit ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} weitere)` : ''}. Bitte eine Gruppe verlegen.`
      ));
    }
  }, [groups, _t, triggerToast, wrapDeletion]);

  const updateProfile = useCallback((updates: Partial<TeacherProfile>) => {
    if (updates.schoolSettings?.visitRecords && Array.isArray(updates.schoolSettings.visitRecords)) {
      setHodVisits(updates.schoolSettings.visitRecords);
    }
    setProfile(prev => {
      const updated = { ...prev, ...updates };
      storage.setItem('dl_profile', updated);
      return updated;
    });
    bumpSettingsTimestamp();
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  const registerFinanceActivity = useCallback(() => {
    setProfile(prev => {
      const today = formatLocalDate();
      if (prev.financeLastActivityDate === today) return prev; // Already registered today
      
      let newStreak = (prev.financeStreak || 0) + 1;
      if (prev.financeLastActivityDate) {
        const lastActivity = parseLocalDate(prev.financeLastActivityDate);
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        
        const lastActivityStr = formatLocalDate(lastActivity);
        const yesterdayStr = formatLocalDate(yesterday);
        
        if (lastActivityStr !== yesterdayStr && lastActivityStr !== today) {
          newStreak = 1; // Streak broken
        }
      }
      
      const updated = { ...prev, financeStreak: newStreak, financeLastActivityDate: today };
      storage.setItem('dl_profile', updated);
      return updated;
    });
  }, []);

  // Sync simulation with Google Cloud
  // Explicit Refresh Calendar & Dashboard function
  const refreshCalendarAndDashboard = useCallback(() => {
    // Get current valid group and student IDs & maps
    const currentGroupsMap = new Map<string, Group>(groups.filter(g => !g.deleted).map(g => [g.id, g]));
    const currentGroupIds = new Set(currentGroupsMap.keys());
    const currentStudentIds = new Set(students.filter(s => !s.deleted).map(s => s.id));
    const currentStudentsMap = new Map<string, Student>(students.filter(s => !s.deleted).map(s => [s.id, s]));
    const currentStudentNames = new Set(students.filter(s => !s.deleted && Boolean(s.name)).map(s => s.name.toLowerCase()));
    // 2026-12-22: groups known DELETED (not merely absent, not
    // archived) — from the latest ref, stamped synchronously by
    // deleteGroup/cascadeDeleteGroup. A live upcoming lesson of
    // such a group is a resurrection (deleteGroup sweeps them all);
    // the restoredAt orphan protection below kept it forever.
    const latestGroupRows = groupsRef.current.length > 0 ? groupsRef.current : groups;
    const deletedGroupIds = new Set(latestGroupRows
      .filter(g => g.deleted || String((g as any).status || '').trim().toLowerCase() === 'deleted')
      .map(g => g.id));
    const todayStr = formatLocalDate();
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = formatLocalDate(tomorrowDate);

    const staleLessonIds = new Set<string>();
    const staleLessons: Lesson[] = [];
    // 2026-12-19: per-branch audit reason (was one generic
    // 'refresh-stale-cleanup' — the teacher could not tell WHY).
    const staleReasonById = new Map<string, string>();
    const markStale = (lesson: Lesson, reason: string) => {
      staleLessonIds.add(lesson.id);
      staleLessons.push(lesson);
      staleReasonById.set(lesson.id, reason);
    };

    // Clean up orphaned, duplicate, and stale lessons, and synchronize denormalized names
    setLessons(prev => {
      const filteredAndDeduplicated = filterActiveLessons(prev);

      const nextLessons = filteredAndDeduplicated
        .filter(lesson => {
          // 2026-12-19 (5 standing lessons restored by pull-refresh):
          // a future scheduled lesson ON its live group's standing
          // slot is never refresh-purged — the student-orphan branch
          // below deleted such lessons when the student record was
          // missing/recreated (new id) although group+slot were
          // alive, and the deleted row/trash entry then blocked the
          // generator until pull-refresh healed it.
          const lessonGroup = lesson.groupId ? currentGroupsMap.get(lesson.groupId) : undefined;
          if (lesson.status === 'scheduled' && !lesson.deleted
            && (normalizeDateToISO(lesson.date) || '') >= todayStr
            && isStandingSlotLesson(lesson, lessonGroup)) {
            return true;
          }
          // 2026-12-22: a live upcoming lesson whose group is known
          // DELETED stays deleted — purge it (trash + audit) even
          // though restoredAt/manual would orphan-protect it. This
          // cleans lessons the old heal already resurrected. Only
          // the deleteGroup sweep shape (future/scheduled, never
          // completed/history); archived groups are untouched
          // (their manual/locked lessons survive by design), and a
          // merely ABSENT group id keeps the Judy protection below.
          if (!lesson.deleted && lesson.groupId && deletedGroupIds.has(lesson.groupId)
            && lesson.status !== 'completed'
            && ((normalizeDateToISO(lesson.date) || '') >= todayStr
              || lesson.status === 'scheduled' || lesson.status === 'in_progress' || lesson.status === 'pending_action')) {
            markStale(lesson, 'refresh-deleted-group');
            return false;
          }
          // Judy: refresh must never orphan-purge a manual/restored/
          // one-off lesson (group renamed/recreated => new id).
          const refreshProtected = !lesson.isAutoGenerated || (lesson as any).restoredAt || Number(lesson.totalSessionsInPackage) === 1;
          if (!refreshProtected && lesson.groupId && lesson.groupId !== 'quick_group' && !currentGroupIds.has(lesson.groupId)) {
            markStale(lesson, 'refresh-orphan-group');
            return false;
          }
          // If student lesson and student no longer exists
          if (!refreshProtected && lesson.studentId && !currentStudentIds.has(lesson.studentId)) {
            markStale(lesson, 'refresh-orphan-student');
            return false;
          }
          // H13 (2026-12-06): the name-mismatch purge fires ONLY when the
          // lesson has no resolvable studentId. If studentId resolves to a
          // live student, the lesson is kept and the stale name is synced
          // in the map step below instead of deleting the lesson.
          if (lesson.studentName && !lesson.isQuickLesson && !currentStudentNames.has(lesson.studentName.toLowerCase()) && !lesson.groupId && !(lesson.studentId && currentStudentIds.has(lesson.studentId))) {
            markStale(lesson, 'refresh-name-mismatch');
            return false;
          }

          const normalizedLessonDate = normalizeDateToISO(lesson.date);

          // Clean up stale future scheduled lessons (strictly after tomorrow; never purge today's or tomorrow's lessons here)
          // Pass9 #3: the shared locked definition — the old inline
          // copy missed studentAttendance-only, report.studentPayments
          // and paymentStatus:'paid'/'exempted' locks, so a settled
          // future auto lesson at a non-slot time was purged on a
          // plain refresh although both sweeps preserve it.
          if (
            lesson.groupId &&
            lesson.groupId !== 'quick_group' &&
            !lesson.deleted &&
            lesson.isAutoGenerated &&
            lesson.status === 'scheduled' &&
            normalizedLessonDate > tomorrowStr &&
            !isHistoricalOrLockedLesson(lesson, todayStr)
          ) {
            const targetGroup = currentGroupsMap.get(lesson.groupId);
            if (targetGroup) {
              const activeSlots = getGroupScheduleSlots(targetGroup);
              if (activeSlots.length > 0) {
                const lDate = parseLocalDate(normalizedLessonDate);
                const lDayNum = lDate.getDay();
                const normLessonTime = normalizeTime(lesson.time);
                const matchesAnySlot = activeSlots.some(
                  s => getDayNumber(s.day) === lDayNum && normalizeTime(s.time) === normLessonTime
                );
                if (!matchesAnySlot && isSweepableStaleAutoLesson(lesson, targetGroup, todayStr)) {
                  markStale(lesson, 'refresh-stale-non-slot');
                  return false; // Safely purge stale future session from older schedule
                }

                // Also purge unstarted scheduled session if group ALREADY completed its session(s) on this date.
                // Pass11-restored: completed lessons count ONLY on a
                // standing slot that weekday (a completed makeup at
                // another time must not purge the standing lesson —
                // same rule as the projector / Army09 #2; a moved
                // standing lesson still counts via its auto id), and
                // a scheduled lesson ON a standing slot or explicitly
                // restored is never purged by this count.
                const daySlots = activeSlots.filter(s => getDayNumber(s.day) === lDayNum);
                const daySlotsCount = daySlots.length || 1;
                const daySlotTimes = new Set(daySlots.map(s => normalizeTime(s.time)));
                const completedCountOnDate = filteredAndDeduplicated.filter(
                  l => l.groupId === lesson.groupId &&
                       normalizeDateToISO(l.date) === normalizedLessonDate &&
                       !l.deleted &&
                       (l.status === 'completed' || (l.report && l.report.attendanceStatus)) &&
                       isHandledLessonForSlotTimes(l, daySlotTimes, lesson.groupId, normalizedLessonDate)
                ).length;

                if (!matchesAnySlot && !(lesson as any).restoredAt && completedCountOnDate >= daySlotsCount) {
                  markStale(lesson, 'refresh-completed-duplicate');
                  return false; // Safely purge redundant unstarted scheduled session since group already completed session today
                }
              }
            }
          }

          return true;
        })
        .map(lesson => {
          let updated = lesson;
          // H13: sync a stale student name from the live student record
          // (the name-mismatch purge above only fires when the lesson has
          // no resolvable studentId).
          if (updated.studentId && currentStudentsMap.has(updated.studentId)) {
            const st = currentStudentsMap.get(updated.studentId)!;
            if (updated.studentName !== st.name) {
              updated = wrapMutation({ ...updated, studentName: st.name } as Lesson);
            }
          }
          // Synchronize group metadata to fix any stale group names on lessons
          if (updated.groupId && currentGroupsMap.has(updated.groupId)) {
            const grp = currentGroupsMap.get(updated.groupId)!;
            const isNameStale = updated.groupName !== grp.name;
            const isDefaultTitle = !updated.title || updated.title.includes('Lektion') || updated.title.includes('Lesson') || updated.title === updated.groupName;

            if (isNameStale || (isDefaultTitle && !updated.title.startsWith(grp.name))) {
              return wrapMutation({
                ...updated,
                groupName: grp.name,
                title: isDefaultTitle ? `${grp.name} Lektion` : updated.title,
                grade: grp.grade || updated.grade,
                type: grp.type || updated.type
              } as Lesson);
            }
          }
          return updated;
        });
      // Identity bailout: a refresh that changed nothing must not
      // churn lessons identity (every Home memo recomputed).
      return isIdentityNoOp(nextLessons, prev) ? prev : nextLessons;
    });

    // Clean up orphaned payments — persisted in STORAGE (H13, 2026-12-06):
    // the old RAM-only setPayments(...) never persisted, so the orphans
    // came back on every reload. "Orphaned" now means a TRUE orphan: the
    // student/group id is absent from the FULL arrays (including
    // soft-deleted records), so paid history of deleted/archived students
    // is not wiped. The temp_ exemption keeps its carve-out.
    const fullGroupIds = new Set(groups.map(g => g.id));
    const fullStudentIds = new Set(students.map(s => s.id));
    updateFullPaymentsStorage(all => all.map(payment => {
      const isOrphanedGroup = payment.groupId && payment.groupId !== 'quick_group' && !fullGroupIds.has(payment.groupId);
      const isOrphanedStudent = payment.studentId && !payment.studentId.startsWith('temp_') && !fullStudentIds.has(payment.studentId);
      if (isOrphanedGroup || isOrphanedStudent) {
        return wrapDeletion(payment);
      }
      return payment;
    }));

    if (staleLessonIds.size > 0) {
      updateFullLessonsStorage(all => all.map(l => staleLessonIds.has(l.id) ? wrapDeletion(l) : l));
      // H13: purged lessons go to the trash (restorable) instead of
      // vanishing, and the teacher is told how many were removed.
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          lessons: [...staleLessons.map(item => ({ item, deletedAt: new Date().toISOString() })), ...prev.lessons]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      for (const reason of new Set(staleReasonById.values())) {
        auditAutomaticLessonRemoval(staleLessons.filter(l => staleReasonById.get(l.id) === reason), reason);
      }
      triggerToast(_t(`تم حذف ${staleLessonIds.size} حصة قديمة غير صالحة.`, `Removed ${staleLessonIds.size} stale lesson(s).`, `${staleLessonIds.size} veraltete Lektion(en) entfernt.`));
    }

    // Pull-to-refresh heal (Judy 2026-12-18): scan every active
    // group's standing slots in the rolling horizon; a scheduled
    // lesson missing from calendar/home is restored only on
    // automatic-deletion audit evidence (or pre-audit, no
    // teacher-delete evidence — Judy) and regenerated only on
    // automatic evidence. Review22 P1: teacher deletes, reschedule
    // slot tombstones and permanent purges NEVER resurrect here —
    // deleteLesson itself triggers this refresh, so the audit chain
    // is awaited first or its teacher-delete entry loses the race.
    void (async () => {
      try {
        await lessonDeletionAuditChainRef.current.catch(() => {});
        const auditRaw = await storage.getItem(LESSON_DELETION_AUDIT_KEY).catch(() => null);
        // Latest audit reason per lesson id decides (entries are
        // newest-first): a lesson auto-deleted, restored, then
        // teacher-deleted is deliberate; the reverse is automatic.
        // 'pull-refresh-restored' is not a deletion and never decides.
        // 2026-12-22: deliberate includes group-deleted/archived
        // sweeps — classifying those as automatic evidence restored
        // a just-deleted test group's lessons (repeated toasts).
        const { automaticDeletedIds, teacherDeletedIds, latestReasonById: deletionReasonById } =
          classifyLessonDeletionAudit(auditRaw);
        const purgedLessonIds = new Set<string>(
          (recentlyDeletedRef.current?.purgedRecords || [])
            .filter((x: any) => x?.id && x?.type === 'lesson').map((x: any) => String(x.id))
        );
        const healed: Lesson[] = [];
        await updateFullLessonsStorage(prev => {
          // 2026-12-22: scan the LATEST groups, not this refresh's
          // closure — deleteGroup/archiveGroup call refresh in the
          // same handler, so the closure still shows the group live
          // and the heal resurrected its just-deleted lessons. Only
          // EXISTING (live, unarchived) groups heal; groupsRef is
          // stamped synchronously by the delete/archive paths and
          // re-synced by effect after every other mutation. The
          // closure is only a boot fallback (ref still empty).
          const latestGroups = groupsRef.current.length > 0 ? groupsRef.current : groups;
          const missing = findMissingStandingLessons(latestGroups, prev, {
            today: todayStr, horizonDays: 14, purgedLessonIds, automaticDeletedIds, teacherDeletedIds,
          });
          if (!missing.length) return prev;
          let next = [...prev];
          for (const m of missing) {
            if (next.some(l => l && !l.deleted && l.groupId === m.group.id
              && (normalizeDateToISO(l.date) || l.date) === m.date && normalizeTime(l.time) === m.time)) continue;
            if (m.action === 'restore' && m.existing) {
              const restored = wrapMutation({ ...m.existing, deleted: false, isAutoGenerated: false, restoredAt: Date.now() } as Lesson);
              next = next.map(l => l.id === restored.id ? restored : l);
              healed.push(restored);
            } else {
              const grp = m.group;
              const isPerLesson = isGroupPerLesson(grp);
              const created = wrapMutation({
                id: m.lessonId, groupId: grp.id, groupName: grp.name,
                title: `${grp.name} Lektion`, date: m.date, time: m.time,
                durationMinutes: grp.lessonDurationMinutes || 60,
                type: grp.type, grade: grp.grade,
                sessionNumber: isPerLesson ? 1 : assignSessionNumberForNewLesson(
                  { id: m.lessonId, groupId: grp.id, groupName: grp.name, date: m.date, time: m.time, status: 'scheduled' } as Lesson,
                  next, { group: grp, students }),
                totalSessionsInPackage: isPerLesson ? 1 : (grp.sessionCount || 4),
                status: 'scheduled',
                paymentStatus: grp.type === 'offline' ? undefined : 'pending',
                amountDue: isPerLesson && grp.pricePerSession ? grp.pricePerSession
                  : Math.round((grp.monthlyPackagePrice || 0) / (grp.sessionCount || 4)),
                amountPaid: 0,
                meetingLink: grp.type === 'online' ? resolveActiveMeetingLinkForLesson({
                  group: grp, lesson: { groupId: grp.id, date: m.date, time: m.time },
                  groupWeeklySessions: groupWeeklySessionsRef.current,
                  defaultZoomLink: profile.defaultZoomLink }) : undefined,
                locationAddress: grp.type === 'offline' ? (grp.address || 'Cairo Center') : undefined,
                scheduleRecurrence: grp.scheduleRecurrence || 'weekly',
                biweeklyWeek: getAlternatingWeek(parseLocalDate(m.date)),
                // Pass11-restored: regenerated on the teacher's
                // explicit pull-refresh = teacher intent. Flag it
                // manual (like the restore branch above) so every
                // sweep/cleanup that exempts manual lessons keeps
                // it; restoredAt stays for the sync purge guard.
                isAutoGenerated: false, restoredAt: Date.now(),
              } as Lesson);
              next = [...next.filter(l => l.id !== created.id), created];
              healed.push(created);
            }
          }
          return healed.length ? next : prev;
        });
        if (healed.length) {
          const healedIds = new Set(healed.map(l => l.id));
          setRecentlyDeleted(prevTrash => {
            // Review22 P1: purge tombstones are NEVER cleared by the
            // heal (a purged slot is not healed in the first place).
            const nextTrash = { ...prevTrash,
              lessons: prevTrash.lessons.filter(d => !healedIds.has(d.item.id)),
              purgedRecords: prevTrash.purgedRecords || [] };
            recentlyDeletedRef.current = nextTrash;
            storage.setItem('dl_recently_deleted', nextTrash);
            return nextTrash;
          });
          await auditAutomaticLessonRemoval(healed, 'pull-refresh-restored');
          // 2026-12-22: announce each healed lesson once per
          // session — pull-to-refresh heals twice per pull and a
          // sync echo re-deleting a healed lesson made the same
          // toast repeat. The heal still runs; only the toast is
          // deduped, and it counts/names only the fresh lessons.
          const freshHealed = takeUntoastedHealedLessons(healed, healedToastShownIdsRef.current);
          if (!freshHealed.length) return;
          const names = [...new Set(freshHealed.map(l => `${l.groupName || ''} ${l.date} ${l.time}`))].slice(0, 3).join('، ');
          const knownReasons = [...new Set(freshHealed.map(l => deletionReasonById.get(l.id)).filter(Boolean) as string[])];
          const reasonAr = knownReasons.length
            ? ` — سبب الحذف المسجل: ${knownReasons.map(r => lessonDeletionReasonLabel(r, 'ar')).join('؛ ')}`
            : ' — مفيش سجل حذف على الجهاز دا (غالبًا اتحذفت قبل تفعيل السجل أو من جهاز تاني؛ من هنا ورايح كل حذف هيتسجل في صحة البيانات)';
          const reasonEn = knownReasons.length
            ? ` — recorded deletion reason: ${knownReasons.map(r => lessonDeletionReasonLabel(r, 'en')).join('; ')}`
            : ' — no deletion record on this device (deleted before the audit existed or on another device; every deletion is now recorded in Data Health)';
          const reasonDe = knownReasons.length
            ? ` — aufgezeichneter Löschgrund: ${knownReasons.map(r => lessonDeletionReasonLabel(r, 'de')).join('; ')}`
            : ' — kein Löschprotokoll auf diesem Gerät (vor dem Protokoll oder auf anderem Gerät gelöscht; ab jetzt wird jede Löschung in der Datenintegrität aufgezeichnet)';
          triggerToast(_t(
            `♻️ رجعنا ${freshHealed.length} حصة كانت مجدولة في مجموعتها ومش ظاهرة في الكالندر: ${names}${reasonAr}`,
            `♻️ Restored ${freshHealed.length} scheduled lesson(s) missing from the calendar: ${names}${reasonEn}`,
            `♻️ ${freshHealed.length} geplante Lektion(en) wiederhergestellt: ${names}${reasonDe}`));
        }
      } catch {}
    })();

    // Trigger visual sync completion feedback
    setTimeout(() => {
    }, 600);
  }, [auditAutomaticLessonRemoval, filterActiveLessons, groups, students, profile, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]);

  const purgeOrphanedRecords = useCallback(async (params: {
    studentIds?: string[];
    sessionIds?: string[];
    calendarSessionIds?: string[];
    paymentIds?: string[];
    purgeAttendanceOrphans?: boolean;
    purgeHomeworkOrphans?: boolean;
    purgeExamOrphans?: boolean;
  }) => {
    const activeGroupIds = new Set(groups.filter(g => !g.deleted).map(g => g.id));
    const isOrphanGroup = (groupId?: string) => !groupId || (groupId !== 'quick_group' && !activeGroupIds.has(groupId));

    let deletedStCount = 0;
    if (params.studentIds && params.studentIds.length > 0) {
      const toRemove = new Set(params.studentIds);
      deletedStCount = toRemove.size;
      await updateFullStudentsStorage(all => all.filter(s => !toRemove.has(s.id)));
    }

    let deletedLessonsCount = 0;
    const lessonIdsToRemove = new Set([
      ...(params.sessionIds || []),
      ...(params.calendarSessionIds || [])
    ]);

    if (
      lessonIdsToRemove.size > 0 ||
      params.purgeAttendanceOrphans ||
      params.purgeHomeworkOrphans ||
      params.purgeExamOrphans
    ) {
      await updateFullLessonsStorage(all => {
        return all
          .filter(l => {
            if (lessonIdsToRemove.has(l.id)) {
              deletedLessonsCount++;
              return false;
            }
            return true;
          })
          .map(l => {
            if (isOrphanGroup(l.groupId) && l.report) {
              const updatedReport = { ...l.report };
              let changed = false;

              if (params.purgeAttendanceOrphans) {
                delete updatedReport.attendanceStatus;
                delete updatedReport.studentAttendance;
                changed = true;
              }
              if (params.purgeHomeworkOrphans) {
                delete updatedReport.homeworkStatus;
                delete updatedReport.homeworkTitle;
                delete updatedReport.homeworkDescription;
                delete updatedReport.studentHomeworkDone;
                delete updatedReport.arabicHomeworkOption;
                delete updatedReport.arabicHomeworkRequired;
                changed = true;
              }
              if (params.purgeExamOrphans) {
                delete updatedReport.quizScore;
                delete updatedReport.examScore;
                delete updatedReport.dictationScore;
                delete updatedReport.arabicExamScore;
                delete updatedReport.studentDictationGrade;
                delete updatedReport.studentExamGrade;
                changed = true;
              }
              if (changed) {
                return { ...l, report: updatedReport };
              }
            }
            return l;
          });
      });
    }

    let deletedPayCount = 0;
    if (params.paymentIds && params.paymentIds.length > 0) {
      const toRemove = new Set(params.paymentIds);
      deletedPayCount = toRemove.size;
      await updateFullPaymentsStorage(all => all.filter(p => !toRemove.has(p.id)));
    }

    refreshCalendarAndDashboard();

    return {
      deletedStudents: deletedStCount,
      deletedLessons: deletedLessonsCount,
      deletedPayments: deletedPayCount,
    };
  }, [groups, updateFullStudentsStorage, updateFullLessonsStorage, updateFullPaymentsStorage, refreshCalendarAndDashboard]);

  // Manual preview & soft-delete cleanup of invalid biweekly l_auto_ lessons (#7)
  const previewInvalidBiweeklyAutoLessons = useCallback(async (): Promise<Lesson[]> => {
    const allLessons = await getHistoricalLessons();
    return findInvalidBiweeklyAutoLessons(allLessons, groups);
  }, [getHistoricalLessons, groups]);

  const cleanupInvalidBiweeklyAutoLessons = useCallback(async (lessonIds?: string[]): Promise<number> => {
    const allLessons = await getHistoricalLessons();
    const candidates = findInvalidBiweeklyAutoLessons(allLessons, groups);
    const targetIds = new Set(
      lessonIds && lessonIds.length > 0 ? lessonIds : candidates.map(c => c.id)
    );
    if (targetIds.size === 0) return 0;

    let deletedCount = 0;
    const deletedItemsForTrash: Array<{ item: Lesson; deletedAt: string }> = [];
    const nowIso = new Date().toISOString();

    await updateFullLessonsStorage(prev =>
      prev.map(l => {
        if (!l.deleted && targetIds.has(l.id)) {
          deletedCount += 1;
          deletedItemsForTrash.push({ item: l, deletedAt: nowIso });
          return wrapDeletion(l);
        }
        return l;
      })
    );

    if (deletedItemsForTrash.length > 0) {
      auditAutomaticLessonRemoval(deletedItemsForTrash.map(d => d.item), 'biweekly-cleanup');
      setRecentlyDeleted(prev => ({
        ...prev,
        lessons: [...deletedItemsForTrash, ...prev.lessons].slice(0, 200)
      }));
      refreshCalendarAndDashboard();
      autoSyncEngine.notifyMutation('lessons', 'biweekly_cleanup');
    }

    return deletedCount;
  }, [getHistoricalLessons, groups, updateFullLessonsStorage, refreshCalendarAndDashboard]);

  // Synchronized notification handler (app state + phone system)
  const addAppNotification = useCallback((title: string, message: string, type: 'system' | 'reminder' | 'payment', extraFields?: any) => {
    const { skipSystemNotification, tag, ...restExtra } = extraFields || {};
    const newNotif: NotificationItem = {
      id: `notif_${type}_${Date.now()}`,
      title,
      message,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type,
      read: false,
      ...restExtra
    };

    setNotifications(prev => [newNotif, ...prev.slice(0, 49)]);

    if (!skipSystemNotification) {
      // Mirror to native device main notification tray using deterministic tag (#10)
      sendSystemNotification(title, message, tag || type, restExtra).catch(err => {
        console.warn('Failed to dispatch native system notification:', err);
      });
    }
  }, []);

  // Group operations
  const addGroup = useCallback((groupData: Omit<Group, 'id'>, opts?: { silent?: boolean }): Group => {
    // Standing rule: group names are English — convert an Arabic name
    // up front (known students via the students state) and keep the
    // Arabic original on the record; the toast below names both.
    const arabicGroupName = typeof groupData.name === 'string' && hasArabicText(groupData.name) ? groupData.name : null;
    // Team11 2026-12-21: creation was the one ingress without the
    // collision guard rename/duplicate/restore already had — an
    // Arabic name converting onto a live English group created two
    // indistinguishable groups. Run the candidate through the same
    // englishize pass so it suffixes " (2)" instead. An explicitly
    // English duplicate name is left as typed (same as rename).
    const englishGroupName = arabicGroupName
      ? (englishizeGroupsPreservingOriginal(
          [...groups, { ...groupData, id: '__new_group_candidate__', name: arabicGroupName, deleted: false } as Group],
          students,
          '__new_group_candidate__'
        ).groups.find(g => g.id === '__new_group_candidate__')?.name || toEnglishGroupName(arabicGroupName, students))
      : groupData.name;
    const isPerLesson = groupData.paymentCycle === 'per_lesson' || groupData.paymentModel === 'per_session';
    const effectivePrice = isPerLesson
      ? (groupData.pricePerSession ?? groupData.monthlyPackagePrice ?? 0)
      : groupData.monthlyPackagePrice;

    const sanitizedGroupData = {
      ...groupData,
      name: englishGroupName,
      ...(arabicGroupName ? { originalArabicName: arabicGroupName } : {}),
      paymentCycle: isPerLesson ? 'per_lesson' : (groupData.paymentCycle || 'monthly'),
      paymentModel: isPerLesson ? 'per_session' : (groupData.paymentModel || 'package'),
      // DiscoveryA: choke-point integer clamps — fractional/huge
      // counts from any caller broke cycle numbering downstream.
      sessionCount: isPerLesson ? 1 : Math.min(100, Math.max(2, Math.floor(Number(groupData.sessionCount)) || 4)),
      startingSessionNumber: isPerLesson ? 1 : Math.min(
        Math.min(100, Math.max(2, Math.floor(Number(groupData.sessionCount)) || 4)),
        Math.max(1, Math.floor(Number(groupData.startingSessionNumber)) || 1)
      ),
      pricePerSession: isPerLesson ? effectivePrice : groupData.pricePerSession,
      monthlyPackagePrice: isPerLesson ? effectivePrice : (groupData.monthlyPackagePrice || 0),
      // Round11: creation writes both archived markers together.
      ...(isArchivedRecord(groupData) ? { status: 'archived' as const, archived: true } : { archived: false }),
    };

    const newGroup: Group = wrapMutation({
      ...sanitizedGroupData,
      id: `g_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    } as Group);
    // Pass8 #3: synchronous ref write so an addStudent in the same
    // handler (create-student-with-group / AI import) sees this group.
    groupsRef.current = [...groupsRef.current.filter(g => g.id !== newGroup.id), newGroup];
    setGroups(prev => [...prev, newGroup]);
    // Review20 pass8 core #6 + pass9 core #6: creating a group onto
    // an occupied standing slot must not create the Zoom/Calendar
    // series for the conflicting slot — but deferral is PER-SLOT:
    // the group's free slots reconcile + auto-sync normally, only
    // the conflicted slot(s) wait until the teacher moves one of
    // the groups and edits again (the deferral set is recomputed
    // then, so the retry cannot recreate a still-conflicted series).
    let deferredExternalSlots: ReturnType<typeof computeDeferredExternalSlots> = [];
    if (newGroup.type === 'online') {
      deferredExternalSlots = computeDeferredExternalSlots(newGroup, [...groups, newGroup]);
      const deferredSlotArgs = deferredExternalSlots.map(s => ({ weekday: s.weekday, startTime: s.time }));
      reconcileGroupSessionsState(newGroup, { deferredSlots: deferredSlotArgs });
      void triggerAutoZoomSync([newGroup], { [newGroup.id]: deferredSlotArgs });
      void triggerAutoCalendarSync([newGroup.id]);
    }
    autoSyncEngine.notifyMutation('groups', newGroup.id);
    if (!opts?.silent) {
      const createdMsg = _t(
        `تم إنشاء مجموعة "${newGroup.name}" ✓ — هتلاقيها في الطلاب والجدول`,
        `Created group "${newGroup.name}" ✓ — find it under Students & Schedule`,
        `Gruppe "${newGroup.name}" erstellt ✓ — unter Schüler & Stundenplan`
      );
      const deferredNote = deferredExternalSlots.length > 0
        ? ` — ${_t(
            // Pass10 #6: each deferred slot names its OWN occupant.
            `⚠️ ميعاد ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'ar')} ${s.time} يتعارض مع ${s.occupantName}`).join('، ')}، فلم يُنشأ اجتماع Zoom/التقويم للميعاد المتعارض بعد${getGroupScheduleSlots(newGroup).length > deferredExternalSlots.length ? ' — باقي المواعيد وحصصها تُنشأ عاديًا' : ''} — غيّر ميعاد إحدى المجموعتين ثم عدّل المجموعة مرة أخرى`,
            `⚠️ its ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'en')} ${s.time} slot conflicts with ${s.occupantName}`).join(', ')}, so the Zoom/Calendar series for the conflicted slot was not created yet${getGroupScheduleSlots(newGroup).length > deferredExternalSlots.length ? ' — the other slots and their lessons are created normally' : ''} — move one of the groups, then edit the group again`,
            `⚠️ ihr Termin ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'de')} ${s.time} überschneidet sich mit ${s.occupantName}`).join(', ')}; die Zoom-/Kalenderserie für den kollidierenden Termin wurde noch nicht erstellt${getGroupScheduleSlots(newGroup).length > deferredExternalSlots.length ? ' — die übrigen Termine und Lektionen werden normal erstellt' : ''} — bitte eine Gruppe verlegen und die Gruppe erneut bearbeiten`
          )}`
        : '';
      const englishNameNote = arabicGroupName
        ? ` — ${_t(
            `الاسم بقى بالإنجليزي (الأصلي: "${arabicGroupName}")`,
            `name converted to English (original: "${arabicGroupName}")`,
            `Name ins Englische übertragen (Original: "${arabicGroupName}")`
          )}`
        : '';
      triggerToast(`${createdMsg}${englishNameNote}${deferredNote}`);
    }
    return newGroup;
  }, [_t, groups, lessons, students, computeDeferredExternalSlots, reconcileGroupSessionsState, triggerAutoZoomSync, triggerAutoCalendarSync, triggerToast, wrapMutation]);

  const duplicateGroup = useCallback((groupId: string): Group => {
    const targetGroup = groups.find(g => g.id === groupId);
    if (!targetGroup) throw new Error('Group not found');

    // Standing rule: the copy's name is English too. An Arabic source
    // goes through englishizeGroupNames as "<arabic> (Kopie)" against
    // the existing groups, so conversion AND the collision suffix
    // ("Judy (Kopie)", then "Judy (Kopie) (2)") come from the same
    // pass; an English source keeps "<name> (Kopie)" and the helper's
    // candidate guard suffixes a repeat copy. The Arabic original is
    // kept on the copy.
    const arabicGroupName = hasArabicText(targetGroup.name) ? targetGroup.name : null;
    const candidateId = `g_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`;
    const candidate: Group = {
      ...targetGroup,
      id: candidateId,
      name: `${targetGroup.name} (Kopie)`,
      // Team11 2026-12-21: duplicating an archived/deleted group
      // copied deleted/status/archivedBatchAt + the member-id list,
      // so the "copy" was born invisible (or archived with a stale
      // restore batch) while claiming the source's students. A copy
      // is a new live group with no members yet.
      deleted: false,
      status: 'active',
      archived: false,
      archivedBatchAt: undefined,
      students: [],
      ...(arabicGroupName ? { originalArabicName: arabicGroupName } : {}),
    } as Group;
    const { groups: englishized } = englishizeGroupsPreservingOriginal([...groups, candidate], students, candidateId);
    const finalCandidate = englishized.find(g => g.id === candidateId) || candidate;
    const duplicatedGroup: Group = wrapMutation({
      ...finalCandidate,
      ...(arabicGroupName ? { originalArabicName: arabicGroupName } : {}),
    } as Group);
    groupsRef.current = [...groupsRef.current.filter(g => g.id !== duplicatedGroup.id), duplicatedGroup];
    setGroups(prev => [...prev, duplicatedGroup]);
    autoSyncEngine.notifyMutation('groups', duplicatedGroup.id);
    if (arabicGroupName || duplicatedGroup.name !== candidate.name) {
      triggerToast(_t(
        `تم نسخ المجموعة باسم "${duplicatedGroup.name}"${arabicGroupName ? ` — الاسم بقى بالإنجليزي (الأصلي: "${arabicGroupName}")` : ''}`,
        `Duplicated group as "${duplicatedGroup.name}"${arabicGroupName ? ` — name converted to English (original: "${arabicGroupName}")` : ''}`,
        `Gruppe als "${duplicatedGroup.name}" dupliziert${arabicGroupName ? ` – Name ins Englische übertragen (Original: "${arabicGroupName}")` : ''}`
      ));
    }
    /* confetti removed */
    return duplicatedGroup;
  }, [_t, groups, students, triggerToast, wrapMutation]);

  const updateGroup = useCallback((id: string, updates: Partial<Group>) => {
    const existingGroup = groups.find(g => g.id === id);
    if (!existingGroup) return;
    // Round11: flag-only archive/restore intents land as a real
    // status transition and both markers are written together.
    updates = normalizeArchivedUpdate(updates, existingGroup);
    // Standing rule: group names are English — an Arabic rename is
    // converted BEFORE every downstream check (archived guard, slot
    // diff, lesson sync, Zoom/Calendar titles all see the English
    // name). The candidate runs through englishizeGroupNames against
    // the OTHER groups, so a conversion landing on a live group's
    // name suffixes (" (2)") instead of merging two distinct groups;
    // the Arabic original is kept and the conversion is surfaced in
    // the update warnings toast at the end, never silent.
    let englishizedNameNote: string | null = null;
    if (typeof updates.name === 'string' && hasArabicText(updates.name)) {
      const arabicGroupName = updates.name;
      const candidate: Group = {
        ...existingGroup,
        ...updates,
        id,
        name: arabicGroupName,
        deleted: false,
        status: updates.status ?? existingGroup.status,
      } as Group;
      const { groups: englishized } = englishizeGroupsPreservingOriginal(
        [...groups.filter(g => g.id !== id), candidate],
        students,
        id
      );
      const finalName = englishized.find(g => g.id === id)?.name || toEnglishGroupName(arabicGroupName, students);
      updates = { ...updates, name: finalName, originalArabicName: arabicGroupName };
      englishizedNameNote = _t(
        `اسم المجموعة بقى بالإنجليزي: "${finalName}" (الأصلي: "${arabicGroupName}")`,
        `Group name converted to English: "${finalName}" (original: "${arabicGroupName}")`,
        `Gruppenname ins Englische übertragen: "${finalName}" (Original: "${arabicGroupName}")`
      );
    }
    // Review22 P3: archived = doesn't exist. Editing an archived (or
    // deleted) group regenerated its lessons and re-created the
    // Zoom/Calendar series archive had just torn down. The ONLY
    // allowed update is an explicit unarchive (status: 'active');
    // that path becomes active first, so generation/sync below run
    // for a live group only.
    const isExplicitUnarchive = updates.status === 'active' && !existingGroup.deleted;
    if ((existingGroup.deleted || isArchivedRecord(existingGroup)) && !isExplicitUnarchive) {
      triggerToast(_t('المجموعة مؤرشفة أو محذوفة — أعد تفعيلها أولًا قبل أي تعديل', 'This group is archived/deleted — unarchive it before editing', 'Diese Gruppe ist archiviert/gelöscht – bitte zuerst reaktivieren'));
      return;
    }

    const isExplicitlyPerLesson = updates.paymentCycle === 'per_lesson' || updates.paymentModel === 'per_session' || (updates.sessionCount !== undefined && updates.sessionCount <= 1);
    const isExplicitlyPackage = updates.paymentCycle === 'monthly' || updates.paymentModel === 'package' || (updates.sessionCount !== undefined && updates.sessionCount > 1);
    const isPerLesson = isExplicitlyPerLesson || (!isExplicitlyPackage && isGroupPerLesson(existingGroup));

    const mergedSessionCount = isPerLesson ? 1 : Math.max(2, updates.sessionCount ?? existingGroup.sessionCount ?? 4);
    const mergedStartingNumber = isPerLesson ? 1 : Math.max(1, updates.startingSessionNumber ?? existingGroup.startingSessionNumber ?? 1);
    const hasExplicitAnchorUpdate =
      updates.cycleAnchorSessionNumber !== undefined ||
      updates.cycleAnchorLessonId !== undefined ||
      updates.cycleAnchorDate !== undefined;
    const startingChangedWithoutAnchor =
      !hasExplicitAnchorUpdate &&
      updates.startingSessionNumber !== undefined &&
      updates.startingSessionNumber !== existingGroup.startingSessionNumber;
    // Taleen guard (2026-12-08): startingSessionNumber is the cycle anchor
    // for the first historical lesson, not the next lesson's number. A bare
    // change used to clear the anchor and renumber every lesson. When an
    // upcoming lesson exists, anchor it at its current computed number so
    // the bare change cannot shift the sequence; deliberate next-number
    // changes go through setLessonSessionNumberAnchor / explicit fields.
    const fullSourceLessonsForAnchorGuard =
      (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
    const preservedAnchorFields = (!isPerLesson && startingChangedWithoutAnchor)
      ? buildPreservedAnchorFieldsForBareStartingChange({
          group: {
            ...existingGroup,
            ...updates,
            paymentCycle: 'monthly',
            paymentModel: 'package',
            sessionCount: mergedSessionCount,
            startingSessionNumber: existingGroup.startingSessionNumber ?? 1,
            cycleAnchorLessonId: existingGroup.cycleAnchorLessonId,
            cycleAnchorDate: existingGroup.cycleAnchorDate,
            cycleAnchorTime: existingGroup.cycleAnchorTime,
            cycleAnchorSessionNumber: existingGroup.cycleAnchorSessionNumber
          },
          lessons: fullSourceLessonsForAnchorGuard,
          todayStr: formatLocalDate(),
          students
        })
      : null;
    if (preservedAnchorFields) {
      console.warn(
        '[group-anchor-guard] Preserved upcoming lesson numbering against a bare startingSessionNumber change',
        {
          groupId: id,
          proposedStartingSessionNumber: updates.startingSessionNumber,
          effectiveStartingSessionNumber: preservedAnchorFields.startingSessionNumber,
          cycleAnchorLessonId: preservedAnchorFields.cycleAnchorLessonId,
          cycleAnchorSessionNumber: preservedAnchorFields.cycleAnchorSessionNumber
        }
      );
    }
    const effectiveStartingNumber = preservedAnchorFields?.startingSessionNumber ?? mergedStartingNumber;
    const effectiveAnchorFields = isPerLesson
      ? {
          cycleAnchorLessonId: undefined,
          cycleAnchorDate: undefined,
          cycleAnchorTime: undefined,
          cycleAnchorSessionNumber: undefined
        }
      : preservedAnchorFields
        ? {
            cycleAnchorLessonId: preservedAnchorFields.cycleAnchorLessonId,
            cycleAnchorDate: preservedAnchorFields.cycleAnchorDate,
            cycleAnchorTime: preservedAnchorFields.cycleAnchorTime,
            cycleAnchorSessionNumber: preservedAnchorFields.cycleAnchorSessionNumber
          }
        : startingChangedWithoutAnchor
          ? {
              cycleAnchorLessonId: undefined,
              cycleAnchorDate: undefined,
              cycleAnchorTime: undefined,
              cycleAnchorSessionNumber: undefined
            }
      : hasExplicitAnchorUpdate
        ? {
            cycleAnchorLessonId: updates.cycleAnchorLessonId,
            cycleAnchorDate: updates.cycleAnchorDate,
            cycleAnchorTime: updates.cycleAnchorTime,
            cycleAnchorSessionNumber: updates.cycleAnchorSessionNumber
          }
        : {
            cycleAnchorLessonId: existingGroup.cycleAnchorLessonId,
            cycleAnchorDate: existingGroup.cycleAnchorDate,
            cycleAnchorTime: existingGroup.cycleAnchorTime,
            cycleAnchorSessionNumber: existingGroup.cycleAnchorSessionNumber
          };

    // P1-2 (re-review 2026-12-01): never invent a price on a partial
    // update — resolveGroupUpdatePrice falls back to 0, not 1200.
    const effectivePrice = resolveGroupUpdatePrice(isPerLesson, updates, existingGroup);

    // Review20 pass7 core #4 (UI path): duration extension overlap
    // preflight. Lengthening lessons propagated the new duration to
    // every upcoming lesson unchecked (60->120min at 17:00 overlaps
    // the 18:00 group weekly). Probe the candidate slots over the
    // next 8 weeks at the new duration against other groups'
    // materialized + projected standing slots; on collision keep
    // the OLD duration (the rest of the edit still applies) and warn
    // naming the first collision. MCP edit_group refuses atomically
    // before reaching here.
    const updateGroupWarnings: string[] = [];
    if (englishizedNameNote) updateGroupWarnings.push(englishizedNameNote);
    const oldDurationMinutes = existingGroup.lessonDurationMinutes || 60;
    let effectiveUpdates = updates;
    if (
      updates.lessonDurationMinutes !== undefined &&
      updates.lessonDurationMinutes > oldDurationMinutes
    ) {
      const candidateGroup: Group = { ...existingGroup, ...updates, id };
      const candidateSlots = getGroupScheduleSlots(candidateGroup);
      const preflightLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
        ? fullLessonsRef.current
        : lessons;
      const todayForPreflight = new Date();
      let collision: { date: string; time: string; occupantName: string; occupantTime: string } | null = null;
      // Upcoming materialized lessons of this group also receive the
      // new duration in the sync below — probe the ones that survive
      // the edit (matching a candidate slot, or locked by
      // payment/report) at their real date/time.
      const todayStrForPreflight = formatLocalDate(todayForPreflight);
      // Pass8 #1/#4: the lesson-sync map below lengthens EVERY
      // upcoming lesson of this group except completed/cancelled/past
      // — including in-progress and quiz/attendance-only locked
      // lessons the old scheduled-only, narrower-lock probe set
      // missed. Probe that exact set (shared locked definition),
      // and probe against same-group occupants too: a makeup lesson
      // at 18:00 is lengthened into the 17:00 lesson just as surely
      // as another group's lesson is overlapped. Same-group
      // occupants that will themselves be lengthened are probed at
      // the NEW duration; only the exact same slot is exempt.
      // Pass10 #1: only AUTO lessons are lengthened by the sync map
      // below now — a manual makeup keeps its own duration, so
      // probing it at the new group duration would false-block the
      // extension (and as an occupant it keeps its real duration).
      const willBeLengthened = (l: Lesson) =>
        l.groupId === id && Boolean(l.isAutoGenerated) && !l.deleted && l.status !== 'completed' && l.status !== 'cancelled'
        && normalizeDateToISO(l.date) >= todayStrForPreflight;
      const findDurationOccupant = (probe: { id: string; groupId: string; date: string; time: string; durationMinutes: number; status: 'scheduled' }) => {
        const adjust = (l: Lesson): Lesson =>
          willBeLengthened(l) ? { ...l, durationMinutes: updates.lessonDurationMinutes } : l;
        return (
          preflightLessons.find(l => l && l.id !== probe.id && l.status !== 'cancelled' && l.status !== 'completed'
            && checkOverlapIncludingSameGroup(probe, adjust(l))) ||
          // No excludeGroupId: this group's OTHER standing slot the
          // same day (projected past the materialized horizon) is an
          // occupant too; the exact slot is exempt in the helper.
          projectStandingGroupSlotsForDate(groups, probe.date, { explicitLessons: preflightLessons })
            .find(l => checkOverlapIncludingSameGroup(probe, adjust(l)))
        );
      };
      // Every lesson the sync map will lengthen gets probed — a
      // makeup at a non-slot time lengthens into the next group
      // exactly like a standing lesson does.
      const survivingOwn = preflightLessons
        .filter(l => l && willBeLengthened(l))
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
      for (const lesson of survivingOwn) {
        const probe = {
          id: lesson.id,
          groupId: id,
          date: normalizeDateToISO(lesson.date) || lesson.date,
          time: lesson.time,
          durationMinutes: updates.lessonDurationMinutes,
          status: 'scheduled' as const,
        };
        const occupant = findDurationOccupant(probe);
        if (occupant) {
          collision = {
            date: probe.date,
            time: probe.time,
            occupantName: occupant.groupName || occupant.title || 'حصة أخرى',
            occupantTime: occupant.time,
          };
          break;
        }
      }
      for (let offset = 0; offset < 56 && !collision; offset++) {
        const d = new Date(todayForPreflight.getFullYear(), todayForPreflight.getMonth(), todayForPreflight.getDate() + offset);
        if (!isDateMatchingGroupRecurrence(candidateGroup.scheduleRecurrence, d)) continue;
        const dateStr = formatLocalDate(d);
        for (const slot of candidateSlots) {
          if (getDayNumber(slot.day) !== d.getDay()) continue;
          const probe = {
            id: 'duration_extension_probe',
            groupId: id,
            date: dateStr,
            time: slot.time || '17:00',
            durationMinutes: updates.lessonDurationMinutes,
            status: 'scheduled' as const,
          };
          const occupant = findDurationOccupant(probe);
          if (occupant) {
            collision = {
              date: dateStr,
              time: probe.time,
              occupantName: occupant.groupName || occupant.title || 'حصة أخرى',
              occupantTime: occupant.time,
            };
            break;
          }
        }
      }
      if (collision) {
        effectiveUpdates = { ...updates, lessonDurationMinutes: oldDurationMinutes };
        blockedDurationExtensionsRef.current.set(id, {
          blockedMinutes: updates.lessonDurationMinutes,
          keptMinutes: oldDurationMinutes,
        });
        updateGroupWarnings.push(_t(
          `⚠️ لم تُطَل مدة حصة ${existingGroup.name} إلى ${updates.lessonDurationMinutes} دقيقة: حصة ${collision.date} الساعة ${collision.time} ستتعارض مع ${collision.occupantName} الساعة ${collision.occupantTime} — بقيت المدة ${oldDurationMinutes} دقيقة`,
          `⚠️ ${existingGroup.name} lesson duration was not lengthened to ${updates.lessonDurationMinutes} min: the ${collision.date} ${collision.time} lesson would overlap ${collision.occupantName} at ${collision.occupantTime} — duration kept at ${oldDurationMinutes} min`,
          `⚠️ Dauer von ${existingGroup.name} wurde nicht auf ${updates.lessonDurationMinutes} Min. verlängert: Lektion am ${collision.date} um ${collision.time} würde sich mit ${collision.occupantName} um ${collision.occupantTime} überschneiden — Dauer bleibt ${oldDurationMinutes} Min.`
        ));
      }
    }

    if (
      updates.lessonDurationMinutes !== undefined &&
      effectiveUpdates.lessonDurationMinutes === updates.lessonDurationMinutes
    ) {
      blockedDurationExtensionsRef.current.delete(id);
    }

    const mergedGroup: Group = {
      ...existingGroup,
      ...effectiveUpdates,
      // Team11 2026-12-21: unarchiving clears the archive batch
      // stamp at the choke point (Boody/MCP unarchive never passed
      // archivedBatchAt: undefined, leaving a stale stamp a later
      // restore could match against).
      ...(isArchivedRecord(existingGroup) && effectiveUpdates.status === 'active'
        ? { archivedBatchAt: undefined }
        : {}),
      // Round11: the flag follows the status transition both ways.
      ...(effectiveUpdates.status !== undefined
        ? { archived: effectiveUpdates.status === 'archived' }
        : {}),
      id,
      paymentCycle: isPerLesson ? 'per_lesson' : 'monthly',
      paymentModel: isPerLesson ? 'per_session' : 'package',
      sessionCount: mergedSessionCount,
      startingSessionNumber: effectiveStartingNumber,
      ...effectiveAnchorFields,
      pricePerSession: isPerLesson ? effectivePrice : (updates.pricePerSession ?? existingGroup.pricePerSession),
      monthlyPackagePrice: effectivePrice,
    };

    const updatedGroup: Group = stampFieldTimestamps(existingGroup, wrapMutation(mergedGroup as Group));

    const oldSlots = getGroupScheduleSlots(existingGroup);
    const newSlots = getGroupScheduleSlots(updatedGroup);

    // Strict slot comparison by day number and time
    // Review21: "5:00 PM" vs "17:00" is the same slot, not a schedule change.
    const normalizeSlotKey = (s: { day: string; time: string }) => `${getDayNumber(s.day)}_${normalizeTime(s.time) || s.time}`;
    const oldSlotKeys = new Set(oldSlots.map(normalizeSlotKey));
    const newSlotKeys = new Set(newSlots.map(normalizeSlotKey));

    const recurrenceChanged = (existingGroup.scheduleRecurrence || 'weekly') !== (updatedGroup.scheduleRecurrence || 'weekly');
    const scheduleChanged = (
      oldSlotKeys.size !== newSlotKeys.size ||
      [...oldSlotKeys].some(k => !newSlotKeys.has(k)) ||
      recurrenceChanged
    );

    const todayStr = formatLocalDate();

    // Cross-fix P2-1: explicit-move replacement is scoped to slots
    // this edit actually ADDS (or a recurrence flip, which re-sets
    // every slot). Editing Monday's time must not resurrect a
    // deliberately deleted Friday occurrence on the unchanged slot.
    const addedSlotKeys = new Set(
      newSlots.map(s => `${getDayNumber(s.day)}_${normalizeTime(s.time)}`)
        .filter(k => !oldSlots.some(s => `${getDayNumber(s.day)}_${normalizeTime(s.time)}` === k))
    );
    // FIX165-A (final review 01 P1): a series lesson moved by MCP
    // change_group_time keeps its deterministic id encoding the
    // ORIGINAL slot (l_auto_…_1600 now at 13:00). Moving the group
    // back to 16:00, the swept row's current slot (13:00) is not an
    // added slot, so it was not replaceable and its same-id row
    // blocked regenerating 16:00 — the lesson stranded at 13:00.
    // The id-encoded slot counts too.
    const idEncodedSlotKey = (l: Lesson): string | null => {
      const m = String(l.id || '').replace(/__slot_tombstone$/, '').match(/_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/);
      if (!m) return null;
      return `${parseLocalDate(m[1]).getDay()}_${m[2]}:${m[3]}`;
    };
    const isExplicitlyReplaceable = (l: Lesson): boolean => {
      if (!isReplaceableStaleAutoLesson(l, undefined, { explicitScheduleMove: true })) return false;
      if (recurrenceChanged) return true;
      const lessonSlotKey = `${parseLocalDate(normalizeDateToISO(l.date) || l.date).getDay()}_${normalizeTime(l.time)}`;
      if (addedSlotKeys.has(lessonSlotKey)) return true;
      const encoded = idEncodedSlotKey(l);
      return Boolean(encoded && addedSlotKeys.has(encoded));
    };
    // FIX165-A heal for rows already poisoned by a past MCP series
    // move (isAutoGenerated flipped false while sitting exactly on
    // the group's current slot): on a schedule change they are
    // series members, not manual makeups — a makeup manually placed
    // exactly on the standing slot is indistinguishable from the
    // series occurrence itself. Locked rows never reach the sweep.
    const oldSlotKeysNorm = new Set(oldSlots.map(sl => `${getDayNumber(sl.day)}_${normalizeTime(sl.time)}`));
    const newSlotKeysNorm = new Set(newSlots.map(sl => `${getDayNumber(sl.day)}_${normalizeTime(sl.time)}`));
    const isPoisonedSeriesRow = (l: Lesson): boolean => {
      // Judy 2026-12-18: a restored one-off lesson on the OLD slot
      // (Fri 10:00, group moved to Fri 22:00) has exactly the
      // poisoned shape — explicit restore / one-off always wins.
      if ((l as any).restoredAt || Number(l.totalSessionsInPackage) === 1) return false;
      if (l.isAutoGenerated || !String(l.id || '').startsWith('l_auto_')) return false;
      const slotKey = `${parseLocalDate(normalizeDateToISO(l.date) || l.date).getDay()}_${normalizeTime(l.time)}`;
      return oldSlotKeysNorm.has(slotKey) && !newSlotKeysNorm.has(slotKey);
    };


    // Locked / historical / active lessons that MUST NEVER BE MODIFIED OR DELETED.
    // Pass8 #4: shared definition (incl. studentAttendance-only and
    // paymentStatus:'paid' locks the old copy here missed, although
    // the generator sweep preserved them).
    const isHistoricalOrLocked = (l: Lesson) => {
      if (l.groupId !== id) return true;
      return isHistoricalOrLockedLesson(l, todayStr);
    };

    // Pre-calculate new generated lessons using authoritative full lessons snapshot so RAM & Storage stay 100% consistent
    const fullSourceLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
    const newGeneratedLessons: Lesson[] = [];
    const skippedUpdateGroupConflicts: Array<{ date: string; time: string; occupantName: string }> = [];
    if (scheduleChanged && newSlots.length > 0) {
      const sessionCount = updatedGroup.sessionCount || 4;

      const isPerLessonBool = Boolean(
        updatedGroup.paymentCycle === 'per_lesson' ||
        updatedGroup.paymentModel === 'per_session' ||
        (updatedGroup.sessionCount !== undefined && updatedGroup.sessionCount <= 1)
      );
      const perSessionPrice = isPerLessonBool && updatedGroup.pricePerSession
        ? updatedGroup.pricePerSession
        : Math.round((updatedGroup.monthlyPackagePrice || 0) / sessionCount);

      // Device bug 2026-12-18: an explicit schedule move onto a slot must
      // regenerate occurrences even when a deleted/cancelled auto row or a
      // pruned cleanup id sits on that slot (residue of an earlier move
      // away) — otherwise the sweep removes the old-time lesson and
      // nothing replaces it today. Clear pruned ids for the new slots and
      // exclude replaceable tombstones from the occupied-slot set; the
      // storage write below replaces them in place (same id).
      const prunedIds = getPrunedLessonIds();
      const prunedToClear = [...prunedIds].filter(pid => {
        const m = new RegExp(`^l_auto_${id}_(\\d{4}-\\d{2}-\\d{2})_(\\d{3,4})$`).exec(pid);
        if (!m || m[1] < todayStr) return false;
        const hhmm = m[2].padStart(4, '0');
        const pidTime = `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`;
        const pidWeekday = parseLocalDate(m[1]).getDay();
        return newSlots.some(s => getDayNumber(s.day) === pidWeekday && normalizeTime(s.time) === pidTime);
      });
      if (prunedToClear.length > 0) {
        prunedToClear.forEach(pid => prunedIds.delete(pid));
        setPrunedLessonIds(prunedIds);
      }
      const existingSlotSet = buildLessonSlotSet(
        fullSourceLessons.filter(l => !isExplicitlyReplaceable(l))
      );
      const today = new Date();
      const ROLLING_FUTURE_WINDOW_DAYS = 14;
      for (let dayOffset = 0; dayOffset <= ROLLING_FUTURE_WINDOW_DAYS; dayOffset++) {
        const d = new Date();
        d.setDate(today.getDate() + dayOffset);
        const dayNum = d.getDay();

        // Alternating week check (Week A vs Week B)
        if (!isDateMatchingGroupRecurrence(updatedGroup.scheduleRecurrence, d)) {
          continue;
        }

        const matchingSlots = newSlots.filter(s => getDayNumber(s.day) === dayNum);
        for (const matchingSlot of matchingSlots) {
          const dateStr = formatLocalDate(d);
          const sessionTime = normalizeTime(matchingSlot.time) || matchingSlot.time || '17:00'; // Review21: canonical time/id
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sessionTime)) continue; // Team09: corrupt slot time
          const slotKey = makeLessonSlotKey(id, dateStr, sessionTime);
          const autoLessonId = `l_auto_${updatedGroup.id}_${dateStr}_${sessionTime.replace(':', '')}`;

          // Army09 #2: a completed makeup at ANOTHER time must not
          // suppress generating this standing slot. Only a completed/
          // reported lesson at this slot time — or this slot's own
          // auto lesson moved to another time (same auto id) — does.
          const existingForGroupOnDate = fullSourceLessons.filter(l => l.groupId === id && l.date === dateStr && !l.deleted);
          const slotAlreadyHeld = existingForGroupOnDate.some(
            l => (l.status === 'completed' || (l.report && l.report.attendanceStatus)) &&
              (l.id === autoLessonId || normalizeTime(l.time) === normalizeTime(sessionTime))
          );
          if (slotAlreadyHeld) {
            continue;
          }

          if (!existingSlotSet.has(slotKey)) {
            // Review20 pass7 core #1: same cross-group overlap guard
            // as generateGroupScheduleLessons — editing a group's
            // day/time onto an occupied slot used to generate
            // overlapping lessons here, before the protected
            // generator ran, and nothing removed them. Skip the
            // conflicting weeks (paid/report lessons are never
            // touched by the sweep below) and surface the skip.
            const overlapProbe = {
              id: autoLessonId,
              groupId: id,
              date: dateStr,
              time: sessionTime,
              durationMinutes: updatedGroup.lessonDurationMinutes || 60,
              status: 'scheduled' as const,
            };
            // Pass8 #1 + pass9 #1: same-group lessons the sweep
            // below KEEPS (locked — paid/report/in-progress — and
            // manual makeups, now exempt from the sweep) are
            // occupants too: editing 17:00->17:30 used to generate
            // 17:30 lessons overlapping the surviving paid/manual
            // 17:00 lesson. Stale auto lessons are swept, so they
            // do not block.
            const occupant =
              fullSourceLessons.find(l => l && l.status !== 'cancelled' && l.status !== 'completed'
                // FIX165-A: poisoned series rows are swept below, so
                // they must not block generating the new slot.
                && !(l.groupId === id && isPoisonedSeriesRow(l) && !isHistoricalOrLocked(l))
                && (l.groupId !== id || isSurvivingSameGroupLesson(l, todayStr,
                  newSlots.some(sl => getDayNumber(sl.day) === parseLocalDate(l.date).getDay() && normalizeTime(sl.time) === normalizeTime(l.time))))
                && checkOverlapIncludingSameGroup(overlapProbe, l)) ||
              projectStandingGroupSlotsForDate(groups, dateStr, { excludeGroupId: id, explicitLessons: fullSourceLessons })
                .find(l => checkOverlap(overlapProbe, l)) ||
              newGeneratedLessons.find(l => checkOverlapIncludingSameGroup(overlapProbe, l));
            if (occupant) {
              skippedUpdateGroupConflicts.push({
                date: dateStr,
                time: sessionTime,
                occupantName: `${occupant.groupName || occupant.title || 'حصة أخرى'} ${occupant.time}`,
              });
              continue;
            }
            existingSlotSet.add(slotKey);
            // UNIFIED numbering (2026-12-11): continue from the previous
            // lesson's STORED number (anchor-aware), not the old count
            // formula that ignored manual anchors.
            const sessionNumber = isPerLessonBool
              ? 1
              : assignSessionNumberForNewLesson(
                { id: autoLessonId, groupId: updatedGroup.id, groupName: updatedGroup.name, date: dateStr, time: sessionTime, status: 'scheduled' as const },
                [...fullSourceLessons, ...newGeneratedLessons],
                { group: updatedGroup, students }
              );

            newGeneratedLessons.push(wrapMutation({
              id: autoLessonId,
              groupId: updatedGroup.id,
              groupName: updatedGroup.name,
              title: `${updatedGroup.name} Lektion`,
              date: dateStr,
              time: sessionTime,
              durationMinutes: updatedGroup.lessonDurationMinutes || 60,
              type: updatedGroup.type,
              grade: updatedGroup.grade,
              sessionNumber,
              totalSessionsInPackage: sessionCount,
              status: 'scheduled',
              paymentStatus: updatedGroup.type === 'offline' ? undefined : 'pending',
              amountDue: perSessionPrice,
              amountPaid: 0,
              meetingLink: updatedGroup.type === 'online'
                ? resolveActiveMeetingLinkForLesson({
                    group: updatedGroup,
                    lesson: { groupId: updatedGroup.id, date: dateStr, time: sessionTime },
                    groupWeeklySessions: groupWeeklySessionsRef.current,
                    defaultZoomLink: profile.defaultZoomLink
                  })
                : undefined,
              locationAddress: updatedGroup.type === 'offline' ? (updatedGroup.address || 'Cairo Center') : undefined,
              scheduleRecurrence: updatedGroup.scheduleRecurrence || 'weekly',
              biweeklyWeek: getAlternatingWeek(d),
              // Pass10 #1: without the flag these generated lessons
              // counted as manual makeups forever (sweep/sync-exempt).
              isAutoGenerated: true
            } as Lesson));
          }
        }
      }
    }

    // 1. Update groups state (ref first: same-handler readers —
    // restore-student recurrence alignment — must see the new group)
    groupsRef.current = groupsRef.current.some(g => g.id === id)
      ? groupsRef.current.map(g => (g.id === id ? updatedGroup : g))
      : [...groupsRef.current, updatedGroup];
    setGroups(prev => prev.map(g => (g.id === id ? updatedGroup : g)));

    // Team11 2026-12-21: unarchive restores the archive batch HERE,
    // at the choke point. Only StudentsView's restore button did
    // this; Boody unarchive_group / undo-of-archive / MCP status
    // flip revived an EMPTY group and stranded its students
    // archived with no group-restore path left. Same rules as
    // StudentsView: only the stamped batch, duplicate-name members
    // stay archived (named in the warning toast below).
    let groupRestoreRevokeInFlight = false;
    if (isArchivedRecord(existingGroup) && updates.status === 'active' && !existingGroup.deleted) {
      const batch = selectGroupArchiveRestoreBatch(students, existingGroup);
      const restoreIds = new Set<string>();
      const batchNames = new Set<string>();
      const skippedNames: string[] = [];
      for (const s of batch) {
        const key = normalizeStudentNameForGuard(s.name);
        const collides = key && (batchNames.has(key) ||
          findDuplicateNameInGroup(students, s.name, id, new Set(batch.map(x => x.id))));
        if (collides) { skippedNames.push(s.name); continue; }
        if (key) batchNames.add(key);
        restoreIds.add(s.id);
      }
      if (restoreIds.size > 0) {
        setStudents(prev => {
          const next = prev.map(s => {
            if (!restoreIds.has(s.id) || s.deleted || !isArchivedRecord(s)) return s;
            const alignment = alignStudentRecurrenceForGroup(s.scheduleRecurrence, updatedGroup.scheduleRecurrence);
            return stampFieldTimestamps(s, wrapMutation({
              ...s,
              status: 'active' as const,
              archived: false,
              groupId: id,
              archivedGroupId: '',
              archivedWithGroupId: '',
              archivedWithGroupAt: undefined,
              ...(alignment.aligned ? { scheduleRecurrence: alignment.recurrence } : {}),
              updatedAt: Date.now()
            } as Student));
          });
          storage.setItem('dl_students', next);
          return next;
        });
        autoSyncEngine.notifyMutation('students', id);
        // Team30 #4: restore must not revive a surviving portal
        // link (failed archive revoke) — detach/revoke it now; a
        // fresh link is created on demand.
        groupRestoreRevokeInFlight = restoreIds.size > 0;
        void revokePortalAccessForArchivedStudents([...restoreIds]).then(() =>
          requestPortalRepublish()
        );
      }
      if (batch.length > 0) {
        updateGroupWarnings.push(_t(
          `تمت استعادة المجموعة و${restoreIds.size} طالب${skippedNames.length ? ` — لم يُستعد ${skippedNames.join('، ')} (اسم مكرر في المجموعة)` : ''}`,
          `Group and ${restoreIds.size} student(s) restored${skippedNames.length ? ` — ${skippedNames.join(', ')} not restored (duplicate name in group)` : ''}`,
          `Gruppe und ${restoreIds.size} Schüler wiederhergestellt${skippedNames.length ? ` — ${skippedNames.join(', ')} nicht wiederhergestellt (doppelter Name)` : ''}`
        ));
      }
    }

    // 2. Synchronize lessons atomically against full storage (eliminates RAM-window vs storage split-brain)
    const updatedPerSessionPrice = isPerLesson
      ? effectivePrice
      : Math.round(effectivePrice / Math.max(1, mergedSessionCount));
    const todayIsoForPricing = formatLocalDate();

    const lessonStoragePromise = updateFullLessonsStorage(all => {
      let updated = all.map(l => {
        if (l.groupId !== id) return l;
        // S8-11: group edits sync UPCOMING lessons only — deleted and
        // historical (past/completed/cancelled) lessons keep the data
        // they were taught under.
        if (l.deleted) return l;
        if (l.status === 'completed' || l.status === 'cancelled') return l;
        if (normalizeDateToISO(l.date) < todayIsoForPricing) return l;

        const isDefaultTitle = !l.title ||
          l.title === `${existingGroup.name} Lektion` ||
          l.title === `${existingGroup.name} Lesson` ||
          l.title === existingGroup.name;

        const normalizedLessonDate = normalizeDateToISO(l.date);
        const shouldUpdateUpcomingAmountDue =
          l.paymentStatus !== 'paid' &&
          l.paymentStatus !== 'exempted' &&
          (!l.amountPaid || l.amountPaid === 0) &&
          normalizedLessonDate >= todayIsoForPricing;

        // Pass10 #1: manual lessons (makeups — explicit edits clear
        // isAutoGenerated) keep their own type/duration/venue/link/
        // recurrence/package/amount on a group edit; only the group
        // name (and a default title) follow the group. The old map
        // silently reset a 30-min offline makeup in a 60-min online
        // group on even a price-only save — duration lengthening
        // into the next lesson included, unprobed.
        if (!l.isAutoGenerated) {
          const nextTitle = isDefaultTitle ? `${updatedGroup.name} Lektion` : l.title;
          // Review21: don't bump updatedAt on an unchanged manual
          // lesson — the fresh stamp let a price-only group edit
          // outrank a peer's real edit to that lesson in sync merge.
          if (l.groupName === updatedGroup.name && l.title === nextTitle) return l;
          return wrapMutation({
            ...l,
            groupName: updatedGroup.name,
            title: nextTitle,
          } as Lesson);
        }
        return wrapMutation({
          ...l,
          groupName: updatedGroup.name,
          title: isDefaultTitle ? `${updatedGroup.name} Lektion` : l.title,
          grade: updatedGroup.grade || l.grade,
          type: updatedGroup.type || l.type,
          scheduleRecurrence: updatedGroup.scheduleRecurrence || 'weekly',
          biweeklyWeek: l.date ? getAlternatingWeek(l.date) : l.biweeklyWeek,
          meetingLink: updatedGroup.type === 'online'
            ? (resolveActiveMeetingLinkForLesson({
                group: updatedGroup,
                lesson: l,
                groupWeeklySessions: groupWeeklySessionsRef.current,
                defaultZoomLink: profile.defaultZoomLink
              }) || l.meetingLink)
            : undefined,
          locationAddress: updatedGroup.type === 'offline' ? (updatedGroup.address || l.locationAddress) : undefined,
          durationMinutes: updatedGroup.lessonDurationMinutes || l.durationMinutes || 60,
          totalSessionsInPackage: isPerLesson ? 1 : mergedSessionCount,
          ...(shouldUpdateUpcomingAmountDue ? { amountDue: updatedPerSessionPrice } : {}),
          isQuickLesson: false
        } as Lesson);
      });

      if (scheduleChanged) {
        // Mark stale future/today uncompleted lessons of this group as deleted
        // 2026-12-19: audit this sweep — it deleted lessons with no
        // trace, so a disappearance after a schedule edit was
        // indistinguishable from a bug.
        const scheduleSwept: Lesson[] = [];
        updated = updated.map(l => {
          if (l.groupId !== id || l.deleted) return l;
          // Pass11-restored: explicit restore survives a schedule edit.
          if ((l as any).restoredAt) return l;
          if (isHistoricalOrLocked(l)) return l;
          // Pass9 #1: manual lessons (makeups — explicit edits clear
          // isAutoGenerated) survive a schedule edit exactly like
          // they survive generation; only stale AUTO lessons sweep.
          // FIX165-A: except poisoned series rows (see above) —
          // sweep them like auto lessons, restoring the flag on the
          // deleted row so same-id regeneration can replace it.
          if (!l.isAutoGenerated) {
            if (!isPoisonedSeriesRow(l)) return l;
            scheduleSwept.push(l);
            return wrapDeletion({ ...l, isAutoGenerated: true } as Lesson);
          }
          const dayNum = parseLocalDate(l.date).getDay();
          const normLTime = normalizeTime(l.time);
          const matchesSlot = newSlots.some(s => getDayNumber(s.day) === dayNum && normalizeTime(s.time) === normLTime);
          if (!matchesSlot) { scheduleSwept.push(l); return wrapDeletion(l); }
          return l;
        });
        if (scheduleSwept.length > 0) {
          auditAutomaticLessonRemoval(scheduleSwept, 'group-schedule-change-sweep');
        }

        // Add newly generated lessons. A generated lesson whose
        // deterministic id matches a replaceable deleted/cancelled auto
        // row REPLACES that row in place (device bug 2026-12-18: adding
        // a duplicate-id live row left the tombstone suppressing it on
        // home/calendar, and a cancelled-auto row blocked the add).
        if (newGeneratedLessons.length > 0) {
          const existingKeys = new Set(
            updated
              .filter(l => !l.deleted && !isExplicitlyReplaceable(l))
              .map(l => makeLessonSlotKey(l.groupId || '', l.date, l.time))
          );
          const toAdd = newGeneratedLessons.filter(nl => !existingKeys.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time))
            // Cross-fix P2-1: a same-id row that is NOT replaceable
            // (data-carrying deleted/cancelled) blocks the add —
            // appending would leave a duplicate-id live twin next to
            // the preserved data row.
            && !updated.some(l => l && l.id === nl.id
              && !isExplicitlyReplaceable(l))
            // Authoritative re-check: never add a lesson overlapping
            // another group's live lesson in storage.
            && !updated.some(l => l && l.id !== nl.id && l.status !== 'cancelled' && l.status !== 'completed' && checkOverlapIncludingSameGroup(nl, l)));
          const replacementById = new Map(toAdd.map(nl => [nl.id, nl]));
          updated = updated.map(l => {
            const replacement = replacementById.get(l.id);
            if (replacement && isExplicitlyReplaceable(l)) {
              replacementById.delete(l.id);
              return replacement;
            }
            return l;
          });
          updated = [...updated, ...replacementById.values()];
        }
      }

      if (!isPerLesson) {
        updated = resequenceScheduledLessonsAfterChange(updated, { groupId: id, groupName: updatedGroup.name }, {
          group: updatedGroup,
          students,
          wrapMutation,
          // Pass10 #1: resequence must not undo the manual-makeup
          // exemption above by resetting its package size/number.
          preserveNonAutoTotals: true
        });
      } else {
        // For per-lesson groups: strictly enforce totalSessionsInPackage = 1 and sessionNumber = 1
        // (auto lessons only — pass10 #1 manual makeups keep theirs)
        updated.forEach((l, idx) => {
          if (l.groupId === id && l.isAutoGenerated && !l.deleted && l.status !== 'completed' && l.status !== 'cancelled' && normalizeDateToISO(l.date) >= todayIsoForPricing && (l.totalSessionsInPackage !== 1 || l.sessionNumber !== 1)) {
            updated[idx] = wrapMutation({
              ...updated[idx],
              sessionNumber: 1,
              totalSessionsInPackage: 1
            } as Lesson);
          }
        });
      }
      return updated;
    });

    // 3. Synchronize students of this group with the updated payment model (preserving per-student custom payment plans)
    const oldIsPerLesson = isGroupPerLesson(existingGroup);
    const oldSessionCount = oldIsPerLesson ? 1 : (existingGroup.sessionCount || 4);
    const oldEffectivePrice = oldIsPerLesson
      ? (existingGroup.pricePerSession || existingGroup.monthlyPackagePrice || 0)
      : (existingGroup.monthlyPackagePrice || 0);
    const oldDefaultPlan: PaymentPlanType = oldIsPerLesson
      ? 'per_lesson'
      : (oldSessionCount === 4 ? '4_lessons' : oldSessionCount === 8 ? '8_lessons' : oldSessionCount === 12 ? '12_lessons' : 'custom_bundle');
    const oldDefaultBundleSize = oldIsPerLesson ? 1 : oldSessionCount;
    const oldDefaultPricePerLesson = oldIsPerLesson ? oldEffectivePrice : Math.round(oldEffectivePrice / oldSessionCount);

    // Review20 pass7 core #2: recurrence flip propagation. Students
    // who inherited the OLD group label follow to the new one;
    // deliberately different labels are kept, with a warning when a
    // kept label is now opposite-parity (invisible in every roster).
    // Counts come from the pre-update closure for the warning toast;
    // the write itself happens in the setStudents map below (custom
    // payment plans included — recurrence is not a payment field).
    if (recurrenceChanged) {
      const groupStudentsNow = students.filter(s => s.groupId === id && !s.deleted && !isArchivedRecord(s));
      const followed = groupStudentsNow.filter(s =>
        syncStudentRecurrenceOnGroupFlip(s.scheduleRecurrence, existingGroup.scheduleRecurrence, updatedGroup.scheduleRecurrence).followed
      );
      const stranded = groupStudentsNow.filter(s =>
        syncStudentRecurrenceOnGroupFlip(s.scheduleRecurrence, existingGroup.scheduleRecurrence, updatedGroup.scheduleRecurrence).stranded
      );
      if (followed.length > 0) {
        updateGroupWarnings.push(_t(
          `تم ضبط نظام حضور ${followed.length} طالب في ${updatedGroup.name} ليتوافق مع نظام المجموعة الجديد حتى يظهروا في الحصص والتقارير`,
          `Attendance rhythm of ${followed.length} student(s) in ${updatedGroup.name} was aligned with the group's new rhythm so they stay visible in lessons and reports`,
          `Teilnahme-Rhythmus von ${followed.length} Schüler(n) in ${updatedGroup.name} wurde an den neuen Gruppenrhythmus angepasst`
        ));
      }
      if (stranded.length > 0) {
        const names = stranded.map(s => s.name).join('، ');
        updateGroupWarnings.push(_t(
          `⚠️ تنبيه: ${names} نظام حضورهم عكس نظام مجموعة ${updatedGroup.name} الجديد — لن يظهروا في حصصها حتى تعدّل نظام حضورهم`,
          `⚠️ Warning: ${names} attend on the opposite rhythm to ${updatedGroup.name}'s new rhythm — they will not appear in its lessons until you adjust their attendance rhythm`,
          `⚠️ Warnung: ${names} haben den entgegengesetzten Rhythmus zum neuen Rhythmus von ${updatedGroup.name} — sie erscheinen nicht in den Lektionen, bis ihr Rhythmus angepasst wird`
        ));
      }
    }
    if (skippedUpdateGroupConflicts.length > 0) {
      // Mark surfaced so the generate call right after this edit
      // does not re-toast the same skips over this warning.
      skippedUpdateGroupConflicts.forEach(c =>
        surfacedAutoGenConflictsRef.current.add(`${updatedGroup.name}_${c.date}_${c.time}_${c.occupantName}`)
      );
      const first = skippedUpdateGroupConflicts[0];
      updateGroupWarnings.push(_t(
        `⚠️ لم تُنشأ حصة ${updatedGroup.name} يوم ${first.date} الساعة ${first.time} لأنها تتعارض مع ${first.occupantName}${skippedUpdateGroupConflicts.length > 1 ? ` (+${skippedUpdateGroupConflicts.length - 1} حصص أخرى)` : ''}`,
        `⚠️ ${updatedGroup.name} lesson on ${first.date} at ${first.time} was not created — it conflicts with ${first.occupantName}${skippedUpdateGroupConflicts.length > 1 ? ` (+${skippedUpdateGroupConflicts.length - 1} more)` : ''}`,
        `⚠️ Lektion von ${updatedGroup.name} am ${first.date} um ${first.time} wurde nicht erstellt — Überschneidung mit ${first.occupantName}${skippedUpdateGroupConflicts.length > 1 ? ` (+${skippedUpdateGroupConflicts.length - 1} weitere)` : ''}`
      ));
    }

    const groupStudentIds = new Set<string>();
    setStudents(prev => {
      let studentsChanged = false;
      const updatedStudents = prev.map(s => {
        if (s.groupId !== id) return s;

        const recurrenceSync = recurrenceChanged
          ? syncStudentRecurrenceOnGroupFlip(s.scheduleRecurrence, existingGroup.scheduleRecurrence, updatedGroup.scheduleRecurrence)
          : null;

        const hasCustomPaymentPlan =
          s.paymentPlan === 'custom_bundle' ||
          (s.customBundlePrice !== undefined && s.customBundlePrice > 0) ||
          (s.paymentPlan !== undefined && s.paymentPlan !== oldDefaultPlan) ||
          (s.bundleSize !== undefined && s.bundleSize !== oldDefaultBundleSize) ||
          (s.monthlyFee !== undefined && s.monthlyFee !== oldEffectivePrice) ||
          (s.pricePerLesson !== undefined && s.pricePerLesson !== oldDefaultPricePerLesson);

        if (hasCustomPaymentPlan) {
          if (recurrenceSync?.followed) {
            studentsChanged = true;
            return wrapMutation({ ...s, scheduleRecurrence: recurrenceSync.recurrence } as Student);
          }
          return s;
        }

        groupStudentIds.add(s.id);

        const newPaymentPlan: PaymentPlanType = isPerLesson 
          ? 'per_lesson' 
          : (mergedSessionCount === 4 ? '4_lessons' : mergedSessionCount === 8 ? '8_lessons' : mergedSessionCount === 12 ? '12_lessons' : 'custom_bundle');

        const newBundleSize = isPerLesson ? 1 : mergedSessionCount;
        const newMonthlyFee = effectivePrice;
        const newPricePerLesson = isPerLesson ? effectivePrice : Math.round(effectivePrice / mergedSessionCount);

        if (
          s.paymentPlan !== newPaymentPlan ||
          s.bundleSize !== newBundleSize ||
          s.monthlyFee !== newMonthlyFee ||
          s.pricePerLesson !== newPricePerLesson ||
          recurrenceSync?.followed
        ) {
          studentsChanged = true;
          return wrapMutation({
            ...s,
            paymentPlan: newPaymentPlan,
            bundleSize: newBundleSize,
            monthlyFee: newMonthlyFee,
            pricePerLesson: newPricePerLesson,
            ...(recurrenceSync?.followed ? { scheduleRecurrence: recurrenceSync.recurrence } : {})
          } as Student);
        }
        return s;
      });

      if (studentsChanged) {
        storage.setItem('dl_students', updatedStudents);
        return updatedStudents;
      }
      return prev;
    });

    // 4. Synchronize pending/unpaid payment records for this group & its non-custom students (preserving discounts)
    setPayments(prev => {
      const targetBundle = isPerLesson ? 1 : mergedSessionCount;
      const { updatedPayments, changed } = recalculatePendingPaymentsForGroupPriceChange(
        prev,
        id,
        groupStudentIds,
        effectivePrice,
        targetBundle,
        wrapMutation
      );

      if (changed) {
        storage.setItem('dl_payments', updatedPayments);
        return updatedPayments;
      }
      return prev;
    });

    // Pass8 #6 + pass9 #6: editing onto an occupied slot skipped
    // the lessons but still moved/created the Zoom series +
    // Calendar sessions for the conflicting slot. Deferral is now
    // PER-SLOT and recomputed on EVERY edit (not only schedule
    // edits): free slots reconcile + auto-sync normally, a still-
    // conflicted slot stays deferred on the retry edit the warning
    // asks for, and it reconciles on the first edit after the
    // occupant moves. A single one-off makeup collision no longer
    // defers a biweekly series (standing collisions only).
    if (updatedGroup.type === 'online' || groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const deferredExternalSlots = updatedGroup.type === 'online'
        ? computeDeferredExternalSlots(updatedGroup, groups.map(g => (g.id === id ? updatedGroup : g)))
        : [];
      const deferredSlotArgs = deferredExternalSlots.map(s => ({ weekday: s.weekday, startTime: s.time }));
      if (scheduleChanged && deferredExternalSlots.length > 0) {
        updateGroupWarnings.push(_t(
          // Pass10 #6: each deferred slot names its OWN occupant.
          `⚠️ لم يُحدَّث اجتماع Zoom/التقويم لميعاد ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'ar')} ${s.time} يتعارض مع ${s.occupantName}`).join('، ')} في مجموعة ${updatedGroup.name}${newSlots.length > deferredExternalSlots.length ? ' — باقي المواعيد حُدِّثت عاديًا' : ''} — غيّر ميعاد إحدى المجموعتين ثم عدّل المجموعة مرة أخرى`,
          `⚠️ Zoom/Calendar series for the ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'en')} ${s.time} slot, which conflicts with ${s.occupantName}`).join(', ')} of ${updatedGroup.name} was not updated${newSlots.length > deferredExternalSlots.length ? ' — the other slots were updated normally' : ''} — move one of the groups, then edit the group again`,
          `⚠️ Zoom-/Kalenderserie für den Termin ${deferredExternalSlots.map(s => `${normalizeDayToDisplay(s.day, 'de')} ${s.time}, der mit ${s.occupantName} kollidiert`).join(', ')} von ${updatedGroup.name} wurde nicht aktualisiert${newSlots.length > deferredExternalSlots.length ? ' — die übrigen Termine wurden normal aktualisiert' : ''} — bitte eine Gruppe verlegen und die Gruppe erneut bearbeiten`
        ));
      }
      reconcileGroupSessionsState(updatedGroup, { deferredSlots: deferredSlotArgs });
      void triggerAutoZoomSync([updatedGroup], { [id]: deferredSlotArgs });
      void triggerAutoCalendarSync([id]);
    }

    autoSyncEngine.notifyMutation('groups', id);
    autoSyncEngine.notifyMutation('students', id);
    autoSyncEngine.notifyMutation('payments', id);
    setTimeout(() => {
      refreshCalendarAndDashboard();
    }, 50);

    // Portal auto-update (2026-12-04): a group edit (price / schedule /
    // sessionCount / cycle anchor) changes the snapshot's payment block
    // and next-lesson slot for every student in the group.
    // Team30 #4: on group restore the revoke-chained republish covers
    // this; publishing now could revive a surviving old link.
    if (!groupRestoreRevokeInFlight) requestPortalRepublish();
    // Review20 pass7: honest surfacing for the guards above (duration
    // kept, conflicting weeks skipped, recurrence followed/stranded)
    // — one toast naming everything, never a silent partial edit.
    if (updateGroupWarnings.length > 0) {
      triggerToast(updateGroupWarnings.join(' — '));
    }
    return lessonStoragePromise;
  }, [
    _t,
    groups,
    lessons,
    profile,
    computeDeferredExternalSlots,
    reconcileGroupSessionsState,
    refreshCalendarAndDashboard,
    students,
    triggerAutoZoomSync,
    triggerAutoCalendarSync,
    triggerToast,
    updateFullLessonsStorage,
    wrapDeletion,
    wrapMutation
  ]);

  const deleteGroup = useCallback(async (id: string) => {
    const targetGroup = groups.find(g => g.id === id);
    // Team11 2026-12-21: missing/already-deleted = no-op (same guard
    // archiveGroup/deleteStudent already had). Re-deleting minted a
    // duplicate trash entry and re-swept lessons/students; deleting
    // a missing id still unlinked students and deleted lessons
    // pointing at it. An ARCHIVED group may still be deleted.
    if (!targetGroup || targetGroup.deleted) return;
    // H12 (2026-12-06): the future lessons soft-deleted below are also
    // trashed (they were wiped silently), and the students unlinked below
    // are recorded on the group trash entry so restore re-links them.
    const todayStr0 = formatLocalDate();
    const futureLessonsToTrash = (fullLessonsRef.current || []).filter(
      l => !l.deleted && l.groupId === id && (l.date >= todayStr0 || l.status === 'scheduled' || l.status === 'in_progress' || l.status === 'pending_action') && l.status !== 'completed'
    );
    const unlinkedIds = students.filter(s => !s.deleted && s.groupId === id).map(s => s.id);
    if (targetGroup) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          groups: [{ item: targetGroup, deletedAt: new Date().toISOString(), ...(unlinkedIds.length > 0 ? { unlinkedStudentIds: unlinkedIds } : {}), cascadeStudentIds: [], cascadeLessonIds: futureLessonsToTrash.map(l => l.id), cascadePaymentIds: [] }, ...prev.groups],
          lessons: [
            ...futureLessonsToTrash.map(l => ({ item: l, deletedAt: new Date().toISOString() })),
            ...prev.lessons
          ]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    setGroups(prev => prev.map(g => g.id === id ? wrapDeletion(g) : g));
    // 2026-12-22: stamp the ref synchronously (plain flag — the
    // effect re-syncs the real wrapped row) so the refresh heal
    // below already sees the group gone, not the pre-delete closure.
    groupsRef.current = groupsRef.current.map(g => g.id === id ? { ...g, deleted: true } : g);
    auditAutomaticLessonRemoval(futureLessonsToTrash, 'group-deleted-sweep');

    // Soft-delete weekly Zoom sessions belonging to deleted group while preserving ZoomMeetingHistory for historical Grain lookup
    if (groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const nextSessions = groupWeeklySessionsRef.current.map((s) =>
        s.groupId === id ? sanitizeZoomRecordForStorage(wrapDeletion(s as any) as GroupWeeklySession) : s
      );
      groupWeeklySessionsRef.current = nextSessions;
      setGroupWeeklySessions(nextSessions);
      storage.setItem('glueck_group_weekly_sessions_v1', nextSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', id);
    }

    // Remove group association safely for linked students while preserving student records.
    // Team2 two-groups: a student with another live group promotes
    // it to primary (deleted group stays extra, restore revives it)
    // instead of landing ungrouped with a dangling extra list.
    const liveGroupIdsAfterDelete = new Set(groups
      .filter(g => g.id !== id && !g.deleted && !isArchivedRecord(g)).map(g => g.id));
    setStudents(prev => prev.map(s => {
      if (s.groupId !== id) return s;
      const promoted = promoteExtraGroupAfterPrimaryLoss(s, id, liveGroupIdsAfterDelete);
      return wrapMutation({ ...s, ...(promoted || { groupId: '' }) } as Student);
    }));

    // Cancel / delete future scheduled lessons belonging to the deleted group from both storage and RAM
    const todayStr = formatLocalDate();
    await updateFullLessonsStorage(all => all.map(l => {
      if (l.groupId === id && (l.date >= todayStr || l.status === 'scheduled' || l.status === 'in_progress' || l.status === 'pending_action') && l.status !== 'completed') {
        return wrapDeletion(l);
      }
      return l;
    }));
    // Mark any Grain group learning records for this group as obsolete without reassigning
    // Bundle E: grain chunk on demand; the obsolete marking replays
    // verbatim once it lands (fail closed: nothing marked on error).
    void grainServiceLazy.load().then((m) => {
      try {
        const records = m.loadGrainGroupLearningRecords();
        if (records.some((r) => r.groupId === id && !r.obsoleteGroup)) {
          m.saveGrainGroupLearningRecords(
            records.map((r) => (r.groupId === id ? { ...r, obsoleteGroup: true } : r))
          );
        }
      } catch {}
    }).catch(() => undefined);

    // Review22 P2 (Grain/Calendar): the weekly sessions were
    // soft-deleted above but nothing told Calendar — the recurring
    // series stayed live for a deleted group.
    void triggerAutoCalendarSync([id]);
    refreshCalendarAndDashboard();
  }, [fullLessonsRef, groups, refreshCalendarAndDashboard, students, triggerAutoCalendarSync, updateFullLessonsStorage, wrapDeletion, wrapMutation]);

  const archiveGroup = useCallback((id: string) => {
    // FIX165-B: re-archiving an already-archived (or deleted/missing)
    // group is a no-op — overwriting archivedBatchAt stranded the
    // batch students (their archivedWithGroupAt kept the old stamp,
    // so group restore revived 0 of them).
    const targetGroup = groups.find(g => g.id === id);
    if (!targetGroup || targetGroup.deleted || isArchivedRecord(targetGroup)) return;
    // S8-13: archiving the group archives its students — revoke each
    // portal link immediately (same rule as archiveStudent), instead of
    // leaving live links until the publisher sweep happens to run.
    // Team2 two-groups: a student whose extra group is still live
    // is NOT archived with this group (they would vanish from the
    // other group's roster/lessons) — the live extra promotes to
    // primary and this group stays extra, so un-archiving revives
    // the membership. Their portal link stays live too.
    const liveGroupIdsAfterArchive = new Set(groups
      .filter(g => g.id !== id && !g.deleted && !isArchivedRecord(g)).map(g => g.id));
    const archivedStudentIds = students
      .filter(s => s.groupId === id && !s.deleted && !isArchivedRecord(s)
        && !promoteExtraGroupAfterPrimaryLoss(s, id, liveGroupIdsAfterArchive))
      .map(s => s.id);
    // Review20 pass11 P2-2: stamp the batch this archive takes, so
    // restoring the group revives only these students — never one
    // archived individually before (individual archive clears the stamp).
    const archivedBatchAt = Date.now();
    // F12 (fourth pass): stamp _fieldUpdatedAt.status on the archive so
    // the sync merge can tell the archive apart from a stale active
    // snapshot — without the stamp a concurrent peer edit resurrects
    // the archived group/students (see mergeEngine archived guard).
    setGroups(prev => prev.map(g => g.id === id && !g.deleted && !isArchivedRecord(g) ? stampFieldTimestamps(g, wrapMutation({ ...g, status: 'archived', archived: true, archivedBatchAt } as Group)) : g));
    // 2026-12-22: same synchronous ref stamp as deleteGroup — the
    // archive audit only enqueues after the storage write, so the
    // refresh heal must see the group archived via the ref, or it
    // restored the swept lessons from the pre-archive closure.
    groupsRef.current = groupsRef.current.map(g => g.id === id ? { ...g, status: 'archived' as const, archived: true } : g);
    setStudents(prev => {
      const next = prev.map(s => {
        if (s.groupId === id && !s.deleted && !isArchivedRecord(s)) {
          const promoted = promoteExtraGroupAfterPrimaryLoss(s, id, liveGroupIdsAfterArchive);
          if (promoted) {
            return stampFieldTimestamps(s, wrapMutation({
              ...s, ...promoted, updatedAt: Date.now()
            } as Student));
          }
          return stampFieldTimestamps(s, wrapMutation({
            ...s,
            status: 'archived',
            archived: true,
            archivedGroupId: id,
            archivedWithGroupId: id,
            archivedWithGroupAt: archivedBatchAt,
            groupId: '',
            updatedAt: Date.now()
          } as Student));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    // Pass11 core #4: archive is sold as the history-keeping
    // option, but this sweep soft-deleted EVERY scheduled lesson
    // — past-dated history, prepaid/report-bearing (locked) and
    // manual makeups — with no trash entry, so no restore. Sweep
    // only explicit auto-generated unlocked lessons (the same
    // exemption the schedule-edit/generator sweeps use); locked,
    // manual and past lessons survive archiving.
    const archiveTodayStr = formatLocalDate();
    const archiveSwept: Lesson[] = [];
    void updateFullLessonsStorage(all => all.map(l => {
      if (l.groupId === id && l.status === 'scheduled' && !l.deleted
        && l.isAutoGenerated && !(l as any).restoredAt && !isHistoricalOrLockedLesson(l, archiveTodayStr)) {
        archiveSwept.push(l);
        return wrapDeletion(l);
      }
      return l;
    })).then(() => auditAutomaticLessonRemoval(archiveSwept, 'group-archived-sweep'));
    // Pass12 core #3: archive never touched groupWeeklySessions
    // (unlike deleteGroup/cascadeDeleteGroup), and no normal path
    // reaches reconcile's archived branch for an archived group —
    // background auto-sync/preview filter archived groups out — so
    // the recurring Zoom/Calendar series stayed live indefinitely
    // for a group that no longer meets. Soft-delete the sessions
    // exactly like deleteGroup; deleted-session cleanup then
    // removes the remote Calendar series, and restore reconciles
    // via updateGroup, recreating the series on un-archive.
    if (groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const nextSessions = groupWeeklySessionsRef.current.map((s) =>
        s.groupId === id ? sanitizeZoomRecordForStorage(wrapDeletion(s as any) as GroupWeeklySession) : s
      );
      groupWeeklySessionsRef.current = nextSessions;
      setGroupWeeklySessions(nextSessions);
      storage.setItem('glueck_group_weekly_sessions_v1', nextSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', id);
    }
    // Team30 #1/#28: one token list for the batch, transactional
    // per doc — parallel per-student revokes raced on family docs.
    void revokePortalAccessForArchivedStudents(archivedStudentIds);
    if (archivedStudentIds.length > 0) requestPortalRepublish();
    // Review22 P2 (Grain/Calendar): remove the remote Calendar
    // series for the just-soft-deleted weekly sessions.
    void triggerAutoCalendarSync([id]);
    refreshCalendarAndDashboard();
  }, [groups, refreshCalendarAndDashboard, students, triggerAutoCalendarSync, updateFullLessonsStorage, wrapDeletion, wrapMutation]);

  const cascadeDeleteGroup = useCallback(async (id: string) => {
    const targetGroup = groups.find(g => g.id === id);
    // Team11 2026-12-21: missing/already-deleted = no-op — a second
    // cascade minted duplicate trash entries and re-wiped payments
    // recorded after the first cascade.
    if (!targetGroup || targetGroup.deleted) return;
    // Archived = doesn't exist: ex-members are not cascade victims
    // (their payment history already survived by the H12 narrowing).
    const groupStudents = students.filter(s => s.groupId === id && !s.deleted && !isArchivedRecord(s));
    const groupStudentIds = new Set(groupStudents.map(s => s.id));
    // Review20 pass11 P2-4: `lessons` is the 60/365-day active window;
    // the wipe below runs over full storage. Trash/count/notify from
    // full storage (like deleteGroup) or older lessons are deleted
    // but never trashed and restore silently loses them.
    // Team2 2026-12-22: future quick lessons of the cascade
    // students go with them (name-only + quick_group sentinel
    // survived student+group deletion as scheduled orphans).
    const normCascadeName = (s: any) => String(s?.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const cascadeDeletedNames = new Set(groupStudents.map(normCascadeName).filter(Boolean));
    const cascadeLiveNames = new Set(students
      .filter(s => !groupStudentIds.has(s.id) && !s.deleted && !isArchivedRecord(s))
      .map(normCascadeName).filter(Boolean));
    const cascadeToday = formatLocalDate();
    const groupLessons = (fullLessonsRef.current || []).filter(l => !l.deleted
      && (l.groupId === id
        || isFutureLessonOfDeletedStudent(l, groupStudentIds, cascadeDeletedNames, cascadeLiveNames, cascadeToday)));
    const groupLessonIds = new Set(groupLessons.map(l => l.id));

    if (targetGroup) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          groups: [{ item: targetGroup, deletedAt: new Date().toISOString(), cascadeStudentIds: groupStudents.map(s => s.id), cascadeLessonIds: groupLessons.map(l => l.id), cascadePaymentIds: [] }, ...prev.groups],
          students: [
            ...groupStudents.map(s => ({ item: s, deletedAt: new Date().toISOString() })),
            ...prev.students
          ],
          lessons: [
            ...groupLessons.map(l => ({ item: l, deletedAt: new Date().toISOString() })),
            ...prev.lessons
          ]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }

    // H12 (2026-12-06): the payment wipe is narrowed to CURRENT members'
    // payments + unattributed group payments. The old predicate
    // (`p.groupId === id || groupStudentIds.has(p.studentId)`) also wiped
    // the payment history of ARCHIVED ex-members: archiving clears groupId
    // but the payment keeps groupId === id, and an ex-member is not in
    // groupStudentIds — so a cascade deleted their money history. Those
    // payments now survive. The wiped payments go to the trash (restorable
    // with the group) instead of vanishing silently.
    const wipedPayments = (fullPaymentsRef.current || []).filter(p =>
      !p.deleted && ((p.studentId && groupStudentIds.has(p.studentId)) || (p.groupId === id && !p.studentId))
    );
    if (targetGroup && wipedPayments.length > 0) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          // Stamp the payment batch on the group entry (P2-2).
          groups: prev.groups.map(d => d.item.id === id ? { ...d, cascadePaymentIds: wipedPayments.map(p => p.id) } : d),
          payments: [
            ...wipedPayments.map(p => ({ item: p, deletedAt: new Date().toISOString() })),
            ...(prev.payments || [])
          ]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }

    setGroups(prev => prev.map(g => g.id === id ? wrapDeletion(g) : g));
    // 2026-12-22: synchronous ref stamp (see deleteGroup) + audit
    // the cascade-swept lessons as a deliberate group deletion.
    // Cascade wrote NO audit, so its lessons restored via the
    // heal's pre-audit (Judy) path from the pre-delete closure.
    // Enqueued now, before the awaits, so the heal's audit-chain
    // wait always sees it.
    groupsRef.current = groupsRef.current.map(g => g.id === id ? { ...g, deleted: true } : g);
    auditAutomaticLessonRemoval(groupLessons, 'group-deleted-sweep');
    if (groupWeeklySessionsRef.current.some((s) => s.groupId === id && !s.deleted)) {
      const nextSessions = groupWeeklySessionsRef.current.map((s) =>
        s.groupId === id ? sanitizeZoomRecordForStorage(wrapDeletion(s as any) as GroupWeeklySession) : s
      );
      groupWeeklySessionsRef.current = nextSessions;
      setGroupWeeklySessions(nextSessions);
      storage.setItem('glueck_group_weekly_sessions_v1', nextSessions);
      autoSyncEngine.notifyMutation('groupWeeklySessions', id);
    }
    // Bundle E: grain chunk on demand; the obsolete marking replays
    // verbatim once it lands (fail closed: nothing marked on error).
    void grainServiceLazy.load().then((m) => {
      try {
        const records = m.loadGrainGroupLearningRecords();
        if (records.some((r) => r.groupId === id && !r.obsoleteGroup)) {
          m.saveGrainGroupLearningRecords(
            records.map((r) => (r.groupId === id ? { ...r, obsoleteGroup: true } : r))
          );
        }
      } catch {}
    }).catch(() => undefined);
    // Review22 P1: cascade students were soft-deleted with status
    // still 'active' and groupId intact — the portal publisher kept
    // publishing them and their parent links stayed live. Stamp
    // archived + clear groupId exactly like deleteStudent, then
    // revoke each link (publisher sweep retries a failed revoke).
    await updateFullStudentsStorage(all => all.map(s => groupStudentIds.has(s.id)
      ? stampFieldTimestamps(s, wrapDeletion({
          ...s,
          status: 'archived' as const,
          archived: true,
          archivedGroupId: id,
          archivedWithGroupId: '',
          archivedWithGroupAt: undefined,
          groupId: '',
          updatedAt: Date.now()
        }))
      : s));
    void revokePortalAccessForArchivedStudents(groupStudents.map(s => s.id));
    if (groupStudents.length > 0) requestPortalRepublish();
    await updateFullLessonsStorage(all => all.map(l => (l.groupId === id || groupLessonIds.has(l.id)) ? wrapDeletion(l) : l));
    // H12 (2026-12-06): see the narrowed predicate above — archived
    // ex-members' payment history is NOT wiped.
    await updateFullPaymentsStorage(all => all.map(p => ((p.studentId && groupStudentIds.has(p.studentId)) || (p.groupId === id && !p.studentId)) ? wrapDeletion(p) : p));
    setNotifications(prev => prev.map(n => (n.lessonId && groupLessonIds.has(n.lessonId)) ? wrapDeletion(n) : n));
    // Review22 P2 (Grain/Calendar): remove the remote Calendar
    // series for the just-soft-deleted weekly sessions.
    void triggerAutoCalendarSync([id]);
    refreshCalendarAndDashboard();
  }, [
    fullLessonsRef,
    fullPaymentsRef,
    groups,
    refreshCalendarAndDashboard,
    students,
    triggerAutoCalendarSync,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    updateFullStudentsStorage,
    wrapDeletion
  ]);

  // Student operations (Note: Pricing is automatically inherited from assigned group!)
  const addStudent = useCallback((studentData: Omit<Student, 'id' | 'documents' | 'joinedDate'>, opts?: { silent?: boolean }): Student => {
    // H14 (2026-12-06): the duplicate-name guard is scoped to the TARGET
    // GROUP. The old global match returned a same-name student from
    // another group, so adding "Omar" to group B silently enrolled group
    // A's Omar and billed the wrong child. Same name in a different group
    // is a different student.
    // Pass8 #3: look in the synchronous ref too — create-student-
    // with-group and AI import enrol into a group created in the
    // same handler, invisible to this render closure.
    const assignedGroup = studentData.groupId
      ? ((groupsRef.current.length > 0 ? groupsRef.current : groups)
          .find(g => g.id === studentData.groupId || (g.name && g.name.trim().toLowerCase() === studentData.groupId!.trim().toLowerCase())))
      : undefined;
    // DiscoveryA: an archived/deleted group does not exist — enrol
    // ungrouped rather than into an invisible group (modal guarded
    // this, MCP/import did not).
    const liveAssignedGroup = assignedGroup && !assignedGroup.deleted && !isArchivedRecord(assignedGroup)
      ? assignedGroup : undefined;
    const assignedGroupId = liveAssignedGroup?.id || '';
    // DiscoveryA: shared guard — Arabic-respelled duplicates collide,
    // archived students never block/return as the "added" student.
    const existingDuplicate = findDuplicateNameInGroup(students, studentData.name, assignedGroupId);
    if (existingDuplicate) {
      return existingDuplicate;
    }

    const isGrpPerLesson = liveAssignedGroup ? isGroupPerLesson(liveAssignedGroup) : false;
    const paymentPlan = isGrpPerLesson 
      ? 'per_lesson' 
      : (studentData.paymentPlan || (liveAssignedGroup?.sessionCount === 8 ? '8_lessons' : liveAssignedGroup?.sessionCount === 12 ? '12_lessons' : (liveAssignedGroup?.sessionCount === 4 ? '4_lessons' : undefined)));
    const bundleSize = isGrpPerLesson ? 1 : (studentData.bundleSize || liveAssignedGroup?.sessionCount);
    const pricePerLesson = studentData.pricePerLesson || (liveAssignedGroup ? (isGrpPerLesson ? (liveAssignedGroup.pricePerSession || liveAssignedGroup.monthlyPackagePrice) : Math.round((liveAssignedGroup.monthlyPackagePrice || 0) / (liveAssignedGroup.sessionCount || 4))) : undefined);
    const monthlyFee = studentData.monthlyFee || liveAssignedGroup?.monthlyPackagePrice;

    // Pass8 #3: recurrence is inherited from / aligned to the
    // assigned group at enrolment, whatever the entry path (MCP
    // add_student explicit opposite or omitted label, AddGroupModal
    // create-with-group omitting it, AiImportModal reusing a matched
    // existing group with the imported block's label). An opposite
    // biweekly label strands the student invisible in every lesson;
    // a weekly label in a biweekly group mislabels the rhythm.
    const recurrenceAlignment = liveAssignedGroup
      ? alignStudentRecurrenceForGroup(studentData.scheduleRecurrence, liveAssignedGroup.scheduleRecurrence)
      : null;
    const newStudent: Student = wrapMutation({
      ...studentData,
      ...(recurrenceAlignment ? { scheduleRecurrence: recurrenceAlignment.recurrence } : {}),
      // S8-12: store the resolved group ID, not the group NAME the caller
      // may have passed in studentData.groupId.
      groupId: isArchivedRecord(studentData) ? '' : assignedGroupId,
      // Sandbox 2026-12-22: creation may enrol into extra groups too
      // (was edit-only). Normalize + keep only live groups, never the
      // primary; an archived student joins nothing.
      extraGroupIds: isArchivedRecord(studentData) ? [] : normalizeExtraGroupIds(
        (studentData as any).extraGroupIds, assignedGroupId,
      ).filter((gid) => {
        const g = (groupsRef.current.length > 0 ? groupsRef.current : groups).find((x) => x.id === gid);
        return !!g && !g.deleted && !isArchivedRecord(g);
      }),
      // Round11: creation writes both archived markers together;
      // an archived student is never linked into a group.
      ...(isArchivedRecord(studentData)
        ? { status: 'archived' as const, archived: true, archivedGroupId: assignedGroupId }
        : { archived: false }),
      paymentPlan,
      bundleSize,
      pricePerLesson,
      monthlyFee,
      id: `s_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      documents: [],
      joinedDate: formatLocalDate()
    } as Student);
    setStudents(prev => {
      // H14: the in-store guard matches the scoped check above — same name
      // in a different group must not block the add (and must not silently
      // drop the new student while the caller keeps the returned id).
      if (findDuplicateNameInGroup(prev, newStudent.name, newStudent.groupId || '')) {
        return prev;
      }
      return [...prev, newStudent];
    });
    autoSyncEngine.notifyMutation('students', newStudent.id);
    if (!opts?.silent) {
      const addedMsg = _t(
        `تمت إضافة الطالب "${newStudent.name}" ✓ — هتلاقيه في مجموعته`,
        `Added student "${newStudent.name}" ✓ — find them in their group`,
        `Schüler "${newStudent.name}" hinzugefügt ✓ — in seiner Gruppe zu finden`
      );
      triggerToast(recurrenceAlignment?.aligned && liveAssignedGroup
        ? `${addedMsg} — ${_t(
            `تم ضبط نظام حضوره ليتوافق مع نظام مجموعة ${liveAssignedGroup.name} حتى يظهر في حصصها وتقاريرها`,
            `attendance rhythm aligned to ${liveAssignedGroup.name} so they appear in its lessons and reports`,
            `Teilnahme-Rhythmus an ${liveAssignedGroup.name} angepasst, damit er in Lektionen und Berichten erscheint`
          )}`
        : addedMsg);
    }
    return newStudent;
  }, [_t, groups, students, triggerToast, wrapMutation]);

  const updateStudent = useCallback((id: string, updates: Partial<Student>, opts?: { duplicateScopeGroupId?: string }) => {
    const existingStudent = students.find(s => s.id === id);
    // DiscoveryA: updating a nonexistent student returned true and
    // notified/republished — callers showed "saved" for nothing.
    if (!existingStudent) return false;
    // Round11: flag-only archive/restore intents land as a real
    // status transition and both markers are written together.
    updates = normalizeArchivedUpdate(updates, existingStudent);
    // Team11 2026-12-21: unarchive without an explicit groupId
    // re-links the former group when it is still live. Only
    // StudentsView's restore button passed groupId; Boody
    // unarchive_student / undo-of-archive restored the student
    // ungrouped and the active-branch below cleared archivedGroupId,
    // losing the link for good. An explicit groupId (including '')
    // is respected exactly as passed.
    if (isArchivedRecord(existingStudent) && updates.status === 'active' && updates.groupId === undefined) {
      const formerGroupId = (existingStudent as any).archivedGroupId || '';
      const formerGroup = formerGroupId
        ? (groupsRef.current.length > 0 ? groupsRef.current : groups).find(g => g.id === formerGroupId)
        : undefined;
      updates = { ...updates, groupId: isSelectableGroup(formerGroup) ? formerGroupId : '' };
    }
    const oldName = existingStudent?.name;
    // Pass8 #3: restore-after-flip. An archived student (groupId '')
    // does not follow a group recurrence flip while archived, and
    // the restore paths re-link the old label into the flipped
    // group, stranding the student invisible. Align on the
    // archived->active transition into a group; a deliberate
    // recurrence edit on an active student is untouched.
    let restoreAlignment: { recurrence: Student['scheduleRecurrence']; groupName: string } | null = null;
    if (
      existingStudent &&
      isArchivedRecord(existingStudent) &&
      updates.status === 'active'
    ) {
      const targetGroupId = updates.groupId !== undefined ? updates.groupId : ((existingStudent as any).archivedGroupId || '');
      const targetGroup = targetGroupId
        ? (groupsRef.current.length > 0 ? groupsRef.current : groups).find(g => g.id === targetGroupId)
        : undefined;
      if (targetGroup) {
        const alignment = alignStudentRecurrenceForGroup(
          updates.scheduleRecurrence ?? existingStudent.scheduleRecurrence,
          targetGroup.scheduleRecurrence
        );
        if (alignment.aligned) {
          restoreAlignment = { recurrence: alignment.recurrence, groupName: targetGroup.name };
        }
      }
    }

    // Review20 pass11 P3-5/P2-3: the duplicate guard scopes to the
    // RESULTING group (updates.groupId ?? current), not the group being
    // left — and it also covers restore (archived->active) and a raw
    // groupId change, which previously bypassed it. Routine edits that
    // change neither name, group nor status are not vetoed by a
    // pre-existing duplicate. A veto returns false + toasts, so callers
    // never show a success toast for a dropped edit.
    const resultingStatus = updates.status ?? (isArchivedRecord(existingStudent) ? 'archived' : existingStudent?.status);
    const resultingGroupId = resultingStatus === 'archived'
      ? ''
      : (opts?.duplicateScopeGroupId !== undefined
          ? opts.duplicateScopeGroupId
          : (updates.groupId !== undefined ? updates.groupId : (existingStudent?.groupId || '')));
    // Two-groups (2026-12-22): extraGroupIds is normalized against the
    // RESULTING primary (dedupe, drop primary/empties). Archiving
    // KEEPS extras stored (roster/duplicate checks filter archived
    // students out) so restore revives both memberships. A raw
    // primary change re-normalizes stored extras so the new primary
    // never also sits in the extra list.
    if (updates.extraGroupIds !== undefined) {
      updates = { ...updates, extraGroupIds: normalizeExtraGroupIds(updates.extraGroupIds, resultingGroupId) };
    } else if (updates.groupId !== undefined && (existingStudent.extraGroupIds || []).length) {
      updates = { ...updates, extraGroupIds: normalizeExtraGroupIds(existingStudent.extraGroupIds, resultingGroupId) };
    }
    const nameOrGroupOrRestoreChanged =
      opts?.duplicateScopeGroupId !== undefined ||
      (updates.name !== undefined && updates.name.trim().toLowerCase() !== (existingStudent?.name || '').trim().toLowerCase()) ||
      (updates.groupId !== undefined && (updates.groupId || '') !== (existingStudent?.groupId || '')) ||
      (isArchivedRecord(existingStudent) && updates.status === 'active');
    if (existingStudent && resultingStatus !== 'archived' && nameOrGroupOrRestoreChanged) {
      const duplicate = findDuplicateNameInGroup(
        students,
        updates.name ?? existingStudent.name,
        resultingGroupId,
        new Set([id])
      );
      if (duplicate) {
        triggerToast(_t(
          `يوجد طالب آخر بنفس الاسم «${duplicate.name}» في نفس المجموعة — لم يتم الحفظ`,
          `Another student named "${duplicate.name}" is already in that group — nothing was saved`,
          `Ein anderer Schüler namens „${duplicate.name}" ist bereits in dieser Gruppe — nichts gespeichert`
        ));
        return false;
      }
    }

    // Two-groups: a same-name student already in an EXTRA group also
    // blocks the save (findDuplicateNameInGroup counts extra members).
    if (resultingStatus !== 'archived' && updates.extraGroupIds?.length) {
      for (const extraId of updates.extraGroupIds) {
        if (findDuplicateNameInGroup(students, updates.name ?? existingStudent.name, extraId, new Set([id]))) {
          triggerToast(_t(
            'يوجد طالب آخر بنفس الاسم في إحدى المجموعات الإضافية — لم يتم الحفظ',
            'Another student with the same name is in one of the additional groups — nothing was saved',
            'Ein anderer Schüler mit demselben Namen ist in einer Zusatzgruppe — nichts gespeichert'
          ));
          return false;
        }
      }
    }

    // Team30 #4: archived->active restore revokes any surviving
    // portal token (failed archive revoke / created while archived)
    // so the old link never revives; republish after it lands.
    // (Archive path already requests republish at the end of
    // updateStudent, arming the sweep retry on a failed revoke.)
    const restoreRevokeInFlight =
      isArchivedRecord(existingStudent) && updates.status === 'active';
    if (restoreRevokeInFlight) {
      void revokePortalAccessForArchivedStudent(id).then(() =>
        requestPortalRepublish()
      );
    }
    setStudents(prev => {
      if (existingStudent && resultingStatus !== 'archived' && nameOrGroupOrRestoreChanged &&
        findDuplicateNameInGroup(prev, updates.name ?? existingStudent.name, resultingGroupId, new Set([id]))) {
        return prev;
      }
      const next = prev.map(s => {
        if (s.id === id) {
          const nextUpdates = { ...updates };
          if (restoreAlignment) {
            nextUpdates.scheduleRecurrence = restoreAlignment.recurrence;
          }
          if (nextUpdates.status === 'archived') {
            (nextUpdates as any).archived = true;
            if (!nextUpdates.archivedGroupId && (s.groupId || (s as any).archivedGroupId)) {
              nextUpdates.archivedGroupId = s.groupId || (s as any).archivedGroupId;
            }
            nextUpdates.groupId = '';
            if (isArchivedRecord(s) && nextUpdates.archivedWithGroupId === undefined) {
              // Round11: re-saving an already-archived student (incl.
              // legacy flag-only, normalized above) is not a fresh
              // individual archive — keep the group-restore batch.
              nextUpdates.archivedWithGroupId = (s as any).archivedWithGroupId || '';
              nextUpdates.archivedWithGroupAt = (s as any).archivedWithGroupAt;
            } else if (nextUpdates.archivedWithGroupId === undefined) {
              // Individual archive (P2-2): not part of any group batch.
              nextUpdates.archivedWithGroupId = '';
              nextUpdates.archivedWithGroupAt = undefined;
            }
          } else if (nextUpdates.status === 'active') {
            (nextUpdates as any).archived = false;
            nextUpdates.archivedGroupId = '';
            nextUpdates.archivedWithGroupId = '';
            nextUpdates.archivedWithGroupAt = undefined;
          } else if (isArchivedRecord(s)) {
            // Round11: any other edit of an archived student keeps
            // both markers and the archived => groupId '' invariant:
            // never link an archived student into a group without
            // restoring them.
            nextUpdates.status = 'archived';
            (nextUpdates as any).archived = true;
            if (nextUpdates.groupId) {
              nextUpdates.archivedGroupId = nextUpdates.archivedGroupId || nextUpdates.groupId;
            }
            nextUpdates.groupId = '';
          }
          // F12 (fourth pass): stamp per-field timestamps on every
          // student write — a status change (archive / restore) must
          // carry _fieldUpdatedAt.status so the sync merge never lets a
          // concurrent peer edit silently un-archive the student.
          return stampFieldTimestamps(s, wrapMutation({ ...s, ...nextUpdates } as Student));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', id);
    if (restoreAlignment && existingStudent) {
      const alignMsg = _t(
        `تم ضبط نظام حضور ${existingStudent.name} ليتوافق مع نظام مجموعة ${restoreAlignment.groupName} الحالي حتى يظهر في حصصها وتقاريرها بعد الاستعادة`,
        `${existingStudent.name}'s attendance rhythm was aligned to ${restoreAlignment.groupName}'s current rhythm so they appear in its lessons and reports after restore`,
        `Teilnahme-Rhythmus von ${existingStudent.name} wurde an den aktuellen Rhythmus von ${restoreAlignment.groupName} angepasst`
      );
      // Delayed past the restore handlers' own toast (single toast
      // slot) so the alignment is not silently overwritten.
      setTimeout(() => triggerToast(alignMsg), 3400);
    }

    // Review #26 (2026-12-06): archiving = the student does not exist
    // right now — revoke the portal link (the server 404s the token
    // afterwards). Fire-and-forget: the function never throws; a failed
    // write keeps the local token and the publisher sweep retries it.
    if (updates.status === 'archived') {
      void revokePortalAccessForArchivedStudent(id);
    }

    // Propagate student name changes to other synced database collections strictly by student ID
    if (updates.name && oldName && updates.name !== oldName) {
      const newName = updates.name;
      
      const lessonUpdater = (allLessons: Lesson[]) => allLessons.map(l => {
        if (l.studentId === id) {
          let updatedTitle = l.title;
          if (l.title && l.title.includes(oldName)) {
            updatedTitle = l.title.replace(oldName, newName);
          }
          return wrapMutation({
            ...l,
            studentName: newName,
            title: updatedTitle
          } as Lesson);
        }
        return l;
      });

      updateFullLessonsStorage(lessonUpdater);

      const paymentUpdater = (allPayments: PaymentRecord[]) => allPayments.map(p => {
        if (p.studentId === id) {
          let updatedNote = (p as any).note || (p as any).title;
          if (updatedNote && updatedNote.includes(oldName)) {
            updatedNote = updatedNote.replace(oldName, newName);
          }
          return wrapMutation({
            ...p,
            studentName: newName,
            note: updatedNote
          } as PaymentRecord);
        }
        return p;
      });

      if (fullPaymentsRef.current) {
        fullPaymentsRef.current = paymentUpdater(fullPaymentsRef.current);
      }
      updateFullPaymentsStorage(paymentUpdater);

      autoSyncEngine.notifyMutation('lessons', id);
      autoSyncEngine.notifyMutation('payments', id);
    }

    // Portal auto-update (2026-12-04): student data (grade / price /
    // payment timing / group / name) feeds the snapshot's payment, level
    // and cycle blocks. Covers promote_students too (it calls
    // updateStudent per student — the hook's ~5s debounce collapses the
    // batch into one pass, hash-dedupe writes only changed students).
    // Team30 #4: on restore, the republish chained after the revoke
    // above covers this — publishing now could resurrect the old link
    // before the revoke lands.
    if (!restoreRevokeInFlight) requestPortalRepublish();
    return true;
  }, [_t, groups, students, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]);

  // M20 (2026-12-06): deleting a student leaves phantom debts and phantom
  // future lessons behind — calculateStudentDueBannerTotals counts open
  // pending/partial records regardless of student active status, and
  // future 1:1 lessons stay scheduled for a student who no longer exists.
  // Shared by deleteStudent / deleteStudentsBulk / deleteStudentsByGroup.
  // Cancelled future 1:1 lessons and soft-deleted open records go to the
  // trash (restorable). PAID, exempted and advance records stay — they are
  // money history and Finance income stays consistent. Group lessons stay:
  // they belong to the group, not to the departing student. (A partial
  // record's already-paid money stays in Finance as income while the debt
  // record is gone — the teacher keeps the money, the debt is gone.)
  const cleanupDeletedStudentData = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const today = formatLocalDate();
    // Team2 2026-12-22: name-only quick lessons of the deleted
    // student are theirs too (quick_group sentinel blocked the old
    // predicate) — unless a live same-name student remains.
    const normStudentName = (s: any) => String(s?.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const deletedNames = new Set(students.filter(s => idSet.has(s.id)).map(normStudentName).filter(Boolean));
    const liveNames = new Set(students
      .filter(s => !idSet.has(s.id) && !s.deleted && !isArchivedRecord(s))
      .map(normStudentName).filter(Boolean));
    const lessonsToCancel = (fullLessonsRef.current || []).filter(
      l => isFutureLessonOfDeletedStudent(l, idSet, deletedNames, liveNames, today)
    );
    const openRecords = (fullPaymentsRef.current || []).filter(p => {
      if (p.deleted || !idSet.has(p.studentId || '')) return false;
      if (p.paymentType === 'exemption' || p.paymentType === 'advance_payment' || p.status === 'exempted') return false;
      return p.status === 'pending' || p.status === 'partial' || p.status === 'due' || p.status === 'not_paid';
    });
    const openRecordIds = new Set(openRecords.map(p => p.id));
    if (lessonsToCancel.length > 0) {
      auditAutomaticLessonRemoval(lessonsToCancel, 'student-deleted-cleanup');
      const lessonIdsToCancel = new Set(lessonsToCancel.map(l => l.id));
      setRecentlyDeleted(prev => {
        const next = { ...prev, lessons: [...lessonsToCancel.map(item => ({ item, deletedAt: new Date().toISOString() })), ...prev.lessons] };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      updateFullLessonsStorage(prev => prev.map(l => lessonIdsToCancel.has(l.id) ? wrapDeletion({ ...l, status: 'cancelled' as const }) : l));
    }
    if (openRecordIds.size > 0) {
      // Review20 pass11 P3-6: trash the open records too (the comment
      // above always promised it) — otherwise delete+restore quietly
      // forgave every open balance. They restore individually from
      // Recently Deleted like the cancelled lessons.
      setRecentlyDeleted(prev => {
        const next = { ...prev, payments: [...openRecords.map(item => ({ item, deletedAt: new Date().toISOString() })), ...(prev.payments || [])] };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      updateFullPaymentsStorage(prev => prev.map(p => openRecordIds.has(p.id) ? wrapDeletion(p) : p));
    }
  }, [fullLessonsRef, fullPaymentsRef, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion]);

  const deleteStudent = useCallback((id: string) => {
    const targetStudent = students.find(s => s.id === id);
    // DiscoveryA: like bulk delete, a missing/deleted/archived
    // student is a no-op — re-deleting minted duplicate trash
    // entries and re-ran cleanup/revoke for a student already gone.
    if (!targetStudent || targetStudent.deleted || isArchivedRecord(targetStudent)) return;
    if (targetStudent) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [{ item: targetStudent, deletedAt: new Date().toISOString() }, ...prev.students]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === id) {
          // F12: stamp the archive status (the record is tombstoned too,
          // but the status stamp keeps the merge's archived guard honest).
          return stampFieldTimestamps(s, wrapDeletion({
            ...s,
            status: 'archived' as const,
            archived: true,
            archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
            archivedWithGroupId: '',
            archivedWithGroupAt: undefined,
            groupId: '',
            updatedAt: Date.now()
          }));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', id);

    // M20 (2026-12-06): cancel future 1:1 lessons + soft-delete open
    // payment records so no phantom debt or phantom lesson survives.
    cleanupDeletedStudentData([id]);

    // Review #26 (2026-12-06): deleting archives the student, and an
    // archived student does not exist right now — revoke the portal link.
    // Review22 P2: a failed revoke was never retried — republish so
    // the publisher sweep retries it (and deletes the snapshot).
    void revokePortalAccessForArchivedStudent(id);
    requestPortalRepublish();
  }, [cleanupDeletedStudentData, students, wrapDeletion]);

  const deleteStudentsBulk = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    const studentsToDelete = students.filter(s => idSet.has(s.id) && !s.deleted && !isArchivedRecord(s)); // P3-11 stale selection
    const liveIds = studentsToDelete.map(s => s.id);
    const liveIdSet = new Set(liveIds);
    if (studentsToDelete.length > 0) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [
            ...studentsToDelete.map(item => ({ item, deletedAt: new Date().toISOString() })),
            ...prev.students
          ]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      setStudents(prev => {
        const next = prev.map(s => {
          if (liveIdSet.has(s.id)) {
            // F12: stamp the archive status (see deleteStudent).
            return stampFieldTimestamps(s, wrapDeletion({
              ...s,
              status: 'archived' as const,
              archived: true,
              archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
              archivedWithGroupId: '',
              archivedWithGroupAt: undefined,
              groupId: '',
              updatedAt: Date.now()
            }));
          }
          return s;
        });
        storage.setItem('dl_students', next);
        return next;
      });
      liveIds.forEach(id => {
        autoSyncEngine.notifyMutation('students', id);
      });
      // M20 (2026-12-06): cancel future 1:1 lessons + soft-delete open
      // payment records so no phantom debt or phantom lesson survives.
      cleanupDeletedStudentData(liveIds);
      // Review #26 (2026-12-06): bulk delete archives these students —
      // revoke each portal link (see deleteStudent).
      void revokePortalAccessForArchivedStudents(liveIds);
      requestPortalRepublish();
    }
  }, [cleanupDeletedStudentData, students, wrapDeletion]);

  const deleteStudentsByGroup = useCallback((groupId: string) => {
    // DiscoveryA: archived students still linked to the group were
    // re-deleted (duplicate trash), and the map below re-stamped
    // already-deleted rows too.
    const studentsToDelete = students.filter(s => s.groupId === groupId && !s.deleted && !isArchivedRecord(s));
    const deleteIdSet = new Set(studentsToDelete.map(s => s.id));
    if (studentsToDelete.length > 0) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          students: [
            ...studentsToDelete.map(item => ({ item, deletedAt: new Date().toISOString() })),
            ...prev.students
          ]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
      setStudents(prev => {
        const next = prev.map(s => {
          if (deleteIdSet.has(s.id)) {
            // F12: stamp the archive status (see deleteStudent).
            return stampFieldTimestamps(s, wrapDeletion({
              ...s,
              status: 'archived' as const,
              archived: true,
              archivedGroupId: groupId,
              archivedWithGroupId: '',
              archivedWithGroupAt: undefined,
              groupId: '',
              updatedAt: Date.now()
            }));
          }
          return s;
        });
        storage.setItem('dl_students', next);
        return next;
      });
      studentsToDelete.forEach(s => {
        autoSyncEngine.notifyMutation('students', s.id);
      });
      // M20 (2026-12-06): cancel future 1:1 lessons + soft-delete open
      // payment records so no phantom debt or phantom lesson survives.
      cleanupDeletedStudentData(studentsToDelete.map(s => s.id));
      // Review #26 (2026-12-06): deleting a group archives its students —
      // revoke each portal link (see deleteStudent).
      void revokePortalAccessForArchivedStudents(studentsToDelete.map(s => s.id));
      requestPortalRepublish();
    }
  }, [cleanupDeletedStudentData, students, wrapDeletion]);

  const moveStudent = useCallback((studentId: string, newGroupId: string): boolean => {
    const targetGroup = groups.find(g => g.id === newGroupId);
    // Review20 pass11 P2-1/P2-3/P3-11: refuse a move into an
    // archived/deleted/missing group (the move modals' select only
    // offers active groups — a stale default used to land students in
    // a dead group), refuse moving an archived/deleted student
    // (archived => groupId '' invariant), and refuse creating a
    // duplicate name in the target group.
    const studentToMove = students.find(s => s.id === studentId);
    if (!studentToMove || studentToMove.deleted || isArchivedRecord(studentToMove)) {
      triggerToast(_t('لا يمكن نقل طالب مؤرشف أو محذوف — استعده أولاً', 'An archived/deleted student cannot be moved — restore them first', 'Archivierter/gelöschter Schüler kann nicht verschoben werden'));
      return false;
    }
    if (newGroupId && !isSelectableGroup(targetGroup)) {
      triggerToast(_t('المجموعة المستهدفة مؤرشفة أو محذوفة — لم يتم النقل', 'Target group is archived/deleted — move cancelled', 'Zielgruppe archiviert/gelöscht — nicht verschoben'));
      return false;
    }
    const moveConflict = findMoveDuplicateConflict(students, [studentId], newGroupId || '');
    if (moveConflict) {
      triggerToast(_t(
        `يوجد طالب آخر بنفس الاسم «${moveConflict.conflictName}» في المجموعة المستهدفة — لم يتم نقل ${moveConflict.studentName}`,
        `Another student named "${moveConflict.conflictName}" is already in the target group — ${moveConflict.studentName} was not moved`,
        `Ein anderer Schüler namens „${moveConflict.conflictName}" ist bereits in der Zielgruppe — nicht verschoben`
      ));
      return false;
    }
    const todayStr = formatLocalDate();
    // Review20 pass7 core #2: buildMovedStudentRecord aligns an
    // opposite-parity/weekly label to a biweekly target group —
    // warn, don't silently rewrite the attendance rhythm.
    const movingStudent = students.find(s => s.id === studentId);
    const alignment = targetGroup && movingStudent
      ? alignStudentRecurrenceForGroup(movingStudent.scheduleRecurrence, targetGroup.scheduleRecurrence)
      : null;
    setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === studentId) {
          const oldGroup = groups.find(g => g.id === s.groupId);
          const moved = buildMovedStudentRecord(s, oldGroup, targetGroup, todayStr);
          // Two-groups: the new primary must not also stay an extra.
          return wrapMutation({ ...moved, extraGroupIds: normalizeExtraGroupIds((moved as any).extraGroupIds, newGroupId) });
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', studentId);
    if (alignment?.aligned && movingStudent && targetGroup) {
      triggerToast(_t(
        `تم ضبط نظام حضور ${movingStudent.name} إلى ${alignment.recurrence === 'biweekly_a' ? 'أسبوع وأسبوع (أ)' : 'أسبوع وأسبوع (ب)'} ليتوافق مع مجموعة ${targetGroup.name} حتى يظهر في حصصها وتقاريرها`,
        `${movingStudent.name}'s attendance rhythm was aligned to ${alignment.recurrence === 'biweekly_a' ? 'bi-weekly (A)' : 'bi-weekly (B)'} to match ${targetGroup.name}, so they stay visible in its lessons and reports`,
        `Teilnahme-Rhythmus von ${movingStudent.name} wurde auf ${alignment.recurrence === 'biweekly_a' ? 'alle 2 Wochen (A)' : 'alle 2 Wochen (B)'} angepasst, passend zu ${targetGroup.name}`
      ));
    }

    // Portal auto-update (2026-12-04): a move changes the student's
    // group, cycle and pricing — the snapshot must follow.
    requestPortalRepublish();
    return true;
  }, [_t, groups, students, triggerToast, wrapMutation]);

  const moveStudentsBulk = useCallback((studentIds: string[], newGroupId: string): boolean => {
    const targetGroup = groups.find(g => g.id === newGroupId);
    if (newGroupId && !isSelectableGroup(targetGroup)) {
      triggerToast(_t('المجموعة المستهدفة مؤرشفة أو محذوفة — لم يتم النقل', 'Target group is archived/deleted — move cancelled', 'Zielgruppe archiviert/gelöscht — nicht verschoben'));
      return false;
    }
    // P3-11: a stale selection must not move archived/deleted students.
    const liveIds = studentIds.filter(id => {
      const st = students.find(s => s.id === id);
      return st && !st.deleted && !isArchivedRecord(st);
    });
    if (liveIds.length === 0) return false;
    const bulkConflict = findMoveDuplicateConflict(students, liveIds, newGroupId || '');
    if (bulkConflict) {
      triggerToast(_t(
        `يوجد طالب آخر بنفس الاسم «${bulkConflict.conflictName}» في المجموعة المستهدفة — لم يتم نقل أي طالب (${bulkConflict.studentName})`,
        `Another student named "${bulkConflict.conflictName}" is already in the target group — nobody was moved (${bulkConflict.studentName})`,
        `Ein anderer Schüler namens „${bulkConflict.conflictName}" ist bereits in der Zielgruppe — niemand verschoben`
      ));
      return false;
    }
    const todayStr = formatLocalDate();
    const idSet = new Set(liveIds);
    const alignedStudents = targetGroup
      ? students.filter(s => idSet.has(s.id) && alignStudentRecurrenceForGroup(s.scheduleRecurrence, targetGroup.scheduleRecurrence).aligned)
      : [];
    setStudents(prev => {
      const next = prev.map(s => {
        if (idSet.has(s.id)) {
          const oldGroup = groups.find(g => g.id === s.groupId);
          const moved = buildMovedStudentRecord(s, oldGroup, targetGroup, todayStr);
          // Two-groups: the new primary must not also stay an extra.
          return wrapMutation({ ...moved, extraGroupIds: normalizeExtraGroupIds((moved as any).extraGroupIds, newGroupId) });
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    liveIds.forEach(id => {
      autoSyncEngine.notifyMutation('students', id);
    });
    if (alignedStudents.length > 0 && targetGroup) {
      triggerToast(_t(
        `تم ضبط نظام حضور ${alignedStudents.length} طالب ليتوافق مع مجموعة ${targetGroup.name} حتى يظهروا في حصصها وتقاريرها`,
        `Attendance rhythm of ${alignedStudents.length} student(s) was aligned to match ${targetGroup.name}, so they stay visible in its lessons and reports`,
        `Teilnahme-Rhythmus von ${alignedStudents.length} Schüler(n) wurde an ${targetGroup.name} angepasst`
      ));
    }

    // Portal auto-update (2026-12-04): same as moveStudent, for the bulk move.
    requestPortalRepublish();
    return true;
  }, [_t, groups, students, triggerToast, wrapMutation]);

  const archiveStudent = useCallback((id: string) => {
    // FIX165-B: already-archived/deleted/missing = no-op. Re-archiving
    // cleared archivedWithGroupId/At, silently detaching the student
    // from their group-archive restore batch.
    const targetStudent = students.find(s => s.id === id);
    if (!targetStudent || targetStudent.deleted) return;
    if (isArchivedRecord(targetStudent)) {
      // Round11: already archived (incl. legacy flag-only) — never
      // re-archive (that cleared the group-restore batch), but the
      // portal link must still be revoked / the sweep armed.
      void revokePortalAccessForArchivedStudent(id);
      requestPortalRepublish();
      return;
    }
    setStudents(prev => {
      const next = prev.map(s => {
        if (s.id === id && !s.deleted && !isArchivedRecord(s)) {
          // F12 (fourth pass): stamp _fieldUpdatedAt.status on the
          // archive (see archiveGroup) — a concurrent peer edit must
          // not resurrect the archived student on merge.
          return stampFieldTimestamps(s, wrapMutation({
            ...s,
            status: 'archived',
            archived: true,
            archivedGroupId: s.groupId || (s as any).archivedGroupId || '',
            archivedWithGroupId: '',
            archivedWithGroupAt: undefined,
            groupId: '',
            updatedAt: Date.now()
          } as Student));
        }
        return s;
      });
      storage.setItem('dl_students', next);
      return next;
    });
    autoSyncEngine.notifyMutation('students', id);

    // Review #26 (2026-12-06): an archived student does not exist right
    // now — revoke the portal link (the server 404s the token afterwards).
    // Review22 P2: republish so a failed revoke is retried by the
    // publisher sweep instead of leaving the link live forever.
    void revokePortalAccessForArchivedStudent(id);
    requestPortalRepublish();
  }, [students, wrapMutation]);

  // Student documents used to be stored as full uncapped base64 inside
  // dl_students, bloating every save/sync. Cap: 2 MB per document; images
  // are downscaled/compressed (max 1600px, JPEG 0.82) before saving.
  // (Avatars are preset cartoons, not file uploads — no avatar path here.)
  const MAX_STUDENT_DOCUMENT_BYTES = 2 * 1024 * 1024;

  const uploadStudentDocument = useCallback((studentId: string, file: File, category: 'homework' | 'exam' | 'doc') => {
    const docId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const mimeType = file.type || 'application/octet-stream';
    const fileType: 'pdf' | 'image' | 'doc' = mimeType.includes('pdf')
      ? 'pdf'
      : mimeType.includes('image')
      ? 'image'
      : 'doc';
    const uploadedAt = formatLocalDate();

    const rejectOversize = (sizeBytes: number) => {
      triggerToast(_t(
        `الملف كبير جدًا (${(sizeBytes / 1024 / 1024).toFixed(1)} ميجا) — الحد الأقصى 2 ميجا لكل مستند`,
        `File too large (${(sizeBytes / 1024 / 1024).toFixed(1)} MB) — max 2 MB per document`,
        `Datei zu groß (${(sizeBytes / 1024 / 1024).toFixed(1)} MB) — max. 2 MB pro Dokument`
      ));
    };

    const applyDocumentUrl = (persistentUrl: string, storedBytes: number) => {
      const fileSize = `${(storedBytes / 1024).toFixed(1)} KB`;
      const newDoc: StudentDocument = {
        id: docId,
        fileName: file.name,
        fileType,
        fileSize,
        uploadedAt,
        url: persistentUrl,
        category
      };
      setStudents(prev => {
        const next = prev.map(s => {
          if (s.id !== studentId) return s;
          const existingDocs = (s.documents || []).filter(d => d.id !== docId);
          return wrapMutation({ ...s, documents: [newDoc, ...existingDocs] } as Student);
        });
        storage.setItem('dl_students', next);
        return next;
      });
      autoSyncEngine.notifyMutation('students', studentId);
    };

    // Non-image documents: hard reject before reading anything.
    if (fileType !== 'image' && file.size > MAX_STUDENT_DOCUMENT_BYTES) {
      rejectOversize(file.size);
      return;
    }

    // Review20 pass7 core #5: images get a RAW pre-cap before
    // compressPageImageFile readAsDataURLs the whole file — a huge
    // pick hung/OOMed the WebView before the 2 MB stored cap could
    // ever apply. Refuse instantly, naming the raw limit ar/en/de.
    if (fileType === 'image' && !isStudentDocumentImageRawSizeValid(file.size)) {
      const rawLimitMb = Math.round(STUDENT_DOCUMENT_IMAGE_MAX_RAW_BYTES / 1024 / 1024);
      triggerToast(_t(
        `الصورة كبيرة جدًا (${(file.size / 1024 / 1024).toFixed(1)} ميجا) — الحد الأقصى قبل الضغط ${rawLimitMb} ميجا، اختر صورة أصغر`,
        `Image too large (${(file.size / 1024 / 1024).toFixed(1)} MB) — max ${rawLimitMb} MB before compression, pick a smaller image`,
        `Bild zu groß (${(file.size / 1024 / 1024).toFixed(1)} MB) — max. ${rawLimitMb} MB vor der Komprimierung, bitte ein kleineres Bild wählen`
      ));
      return;
    }

    // Images: downscale/compress first, then enforce the cap on the result.
    if (fileType === 'image') {
      compressPageImageFile(file, 1600, 0.82).then(({ base64Data, mimeType: outMime, sizeBytes }) => {
        if (sizeBytes > MAX_STUDENT_DOCUMENT_BYTES) {
          rejectOversize(sizeBytes);
          return;
        }
        applyDocumentUrl(`data:${outMime};base64,${base64Data}`, sizeBytes);
      }).catch((err) => {
        // Pass8 #5: decoded dimensions over the cap — refuse
        // honestly; never fall back to storing the raw file whose
        // decode the cap exists to prevent.
        if (isImageDimensionsTooLargeError(err)) {
          triggerToast(_t(
            `أبعاد الصورة كبيرة جدًا — الحد الأقصى ${IMAGE_DECODE_MAX_EDGE_PX} بكسل للضلع و${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} مليون بكسل إجمالاً، اختر صورة أصغر أبعادًا`,
            `Image dimensions too large — max ${IMAGE_DECODE_MAX_EDGE_PX}px per edge and ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} megapixels total, pick a smaller-dimension image`,
            `Bildabmessungen zu groß — max. ${IMAGE_DECODE_MAX_EDGE_PX}px pro Kante und ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} Megapixel insgesamt, bitte ein Bild mit kleineren Abmessungen wählen`
          ));
          return;
        }
        // Compression failed (e.g. no canvas): fall back to the direct read,
        // still capped by the raw file size.
        if (file.size > MAX_STUDENT_DOCUMENT_BYTES) {
          rejectOversize(file.size);
          return;
        }
        readFileAsDataUrl();
      });
      return;
    }

    readFileAsDataUrl();

    function readFileAsDataUrl() {
      if (typeof FileReader !== 'undefined') {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
            applyDocumentUrl(reader.result, file.size);
          }
        };
        reader.readAsDataURL(file);
      } else if (typeof file.arrayBuffer === 'function') {
        file.arrayBuffer().then(buf => {
          const bytes = new Uint8Array(buf);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(buf).toString('base64');
          applyDocumentUrl(`data:${mimeType};base64,${base64}`, file.size);
        }).catch(() => {});
      }
    }
  }, [MAX_STUDENT_DOCUMENT_BYTES, _t, triggerToast, wrapMutation]);

  const deleteStudentDocument = useCallback((studentId: string, docId: string) => {
    setStudents(prev => prev.map(s => s.id === studentId ? wrapMutation({
      ...s,
      documents: (s.documents || []).filter(d => d.id !== docId)
    } as Student) : s));
  }, [wrapMutation]);

  const updateStudentCertificateName = useCallback((studentId: string, certName: string) => {
    setStudents(prev => prev.map(s => (s.id === studentId ? wrapMutation({ ...s, certificateName: certName } as Student) : s)));
  }, [wrapMutation]);

  const updateStudentCertificateNamesBulk = useCallback((updates: { studentId: string; certificateName: string }[]) => {
    const updateMap = new Map(updates.map(u => [u.studentId, u.certificateName]));
    setStudents(prev => {
      const nextList = (prev || []).map(st => {
        if (updateMap.has(st.id)) {
          return wrapMutation({ ...st, certificateName: updateMap.get(st.id)! } as Student);
        }
        return st;
      });
      return nextList;
    });
  }, [wrapMutation]);

  const addCertificate = useCallback((cert: Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string }): CertificateRecord => {
    const newCert: CertificateRecord = {
      ...cert,
      id: cert.id || `cert_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: Date.now(),
      originDeviceId: syncStateRef.current?.localDeviceId || 'local',
      originRevision: syncRevisionRef.current + 1,
      deleted: false,
    };
    const tracked = wrapMutation(newCert);
    setCertificates(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, [wrapMutation]);

  const addCertificatesBulk = useCallback((certsList: (Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string })[]): CertificateRecord[] => {
    const createdList: CertificateRecord[] = certsList.map(c => {
      const newCert: CertificateRecord = {
        ...c,
        id: c.id || `cert_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        createdAt: Date.now(),
        originDeviceId: syncStateRef.current?.localDeviceId || 'local',
        originRevision: syncRevisionRef.current + 1,
        deleted: false,
      };
      return wrapMutation(newCert);
    });

    setCertificates(prev => [...createdList, ...(prev || [])]);
    return createdList;
  }, [wrapMutation]);

  const updateCertificate = useCallback((id: string, updates: Partial<CertificateRecord>) => {
    setCertificates(prev => (prev || []).map(c => (c.id === id ? wrapMutation({ ...c, ...updates, updatedAt: Date.now() } as CertificateRecord) : c)));
  }, [wrapMutation]);

  // OLD-17: deleteCertificate lives below applyCascadePurgeTombstonesToAppState
  // (after its definition) so it can list it in useCallback deps.

  // Quick Todos Methods
  const addTodo = useCallback((text: string, options?: { completed?: boolean; dueDate?: string; category?: string }): TodoItem => {
    const trimmed = text.trim();
    const newTodo: TodoItem = {
      id: `todo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      text: trimmed,
      completed: !!options?.completed,
      dueDate: options?.dueDate,
      category: options?.category,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
      deleted: false,
      originDeviceId: syncStateRef.current?.localDeviceId || 'local',
      originRevision: (syncRevisionRef.current || 0) + 1
    };
    const tracked = wrapMutation(newTodo);
    setTodos(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, [wrapMutation]);

  const updateTodo = useCallback((id: string, updates: Partial<TodoItem>) => {
    setTodos(prev => (prev || []).map(todo => {
      if (todo.id === id) {
        const updated: TodoItem = {
          ...todo,
          ...updates,
          updatedAt: Date.now(),
          version: (todo.version || 1) + 1
        };
        return wrapMutation(updated);
      }
      return todo;
    }));
  }, [wrapMutation]);

  const toggleTodo = useCallback((id: string) => {
    setTodos(prev => (prev || []).map(todo => {
      if (todo.id === id) {
        const updated: TodoItem = {
          ...todo,
          completed: !todo.completed,
          updatedAt: Date.now(),
          version: (todo.version || 1) + 1
        };
        return wrapMutation(updated);
      }
      return todo;
    }));
  }, [wrapMutation]);

  const deleteTodo = useCallback((id: string) => {
    setTodos(prev => (prev || []).map(todo => (todo.id === id ? wrapDeletion(todo) : todo)));
  }, [wrapDeletion]);

  // School & Lesson Notes Methods
  const addSchoolNote = useCallback((noteData: Omit<SchoolNote, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted'>): SchoolNote => {
    const newNote: SchoolNote = {
      id: `snote_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...noteData,
    };
    const tracked = wrapMutation(newNote);
    setSchoolNotes(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, []);

  const updateSchoolNote = useCallback((id: string, updates: Partial<SchoolNote>) => {
    setSchoolNotes(prev => (prev || []).map(note => {
      if (note.id === id) {
        const updated: SchoolNote = {
          ...note,
          ...updates,
          updatedAt: Date.now(),
          version: (note.version || 1) + 1,
        };
        return wrapMutation(updated);
      }
      return note;
    }));
  }, []);

  const deleteSchoolNote = useCallback((id: string) => {
    setSchoolNotes(prev => (prev || []).map(note => {
      if (note.id === id) {
        return wrapDeletion(note);
      }
      return note;
    }));
  }, []);

  const getNotesForClass = useCallback((className?: string, classId?: string): SchoolNote[] => {
    const active = getActiveRecords<SchoolNote>(schoolNotes || []);
    if (!className && !classId) return [];
    return active.filter(n => {
      if (classId && n.classId === classId) return true;
      if (className && n.className && n.className.trim().toLowerCase() === className.trim().toLowerCase()) return true;
      return false;
    });
  }, [schoolNotes]);

  const getNotesForStudent = useCallback((studentId: string): SchoolNote[] => {
    const active = getActiveRecords<SchoolNote>(schoolNotes || []);
    if (!studentId) return [];
    return active.filter(n => n.studentId === studentId);
  }, [schoolNotes]);

  const getNotesForLesson = useCallback((params: { date?: string; periodNumber?: number; className?: string; lessonId?: string }): SchoolNote[] => {
    const active = getActiveRecords<SchoolNote>(schoolNotes || []);
    return active.filter(n => {
      if (params.lessonId && n.lessonId === params.lessonId) return true;
      if (params.date && params.periodNumber !== undefined && params.className) {
        if (n.date === params.date && n.periodNumber === params.periodNumber && n.className?.trim().toLowerCase() === params.className.trim().toLowerCase()) {
          return true;
        }
      }
      return false;
    });
  }, [schoolNotes]);

  // Finance Methods
  const addFinanceAccount = useCallback((accountData: Omit<FinanceAccount, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>): FinanceAccount => {
    const initBal = accountData.initialBalance !== undefined 
      ? accountData.initialBalance 
      : (accountData.currentBalance !== undefined ? accountData.currentBalance : (accountData.openingBalance || 0));
    const newAccount: FinanceAccount = {
      id: `facc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...accountData,
      initialBalance: initBal,
      currentBalance: initBal,
    };
    const tracked = wrapMutation(sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(newAccount)));
    setFinanceAccounts(prev => {
      const nextAccounts = [tracked, ...(prev || [])];
      return recalculateAllAccountBalances(nextAccounts, financeTransactions);
    });
    return tracked;
  }, [financeTransactions]);

  const updateFinanceAccount = useCallback((id: string, updates: Partial<FinanceAccount>) => {
    setFinanceAccounts(prev => {
      const nextAccounts = (prev || []).map(acc => {
        if (acc.id === id) {
          // Army12 #4: type/currency are locked once transactions OR
          // live linked bills/installments exist (and always for the
          // default cash account) — enforce here too, not only in
          // the modal, so no caller can reinterpret scheduled money.
          const lock = financeAccountTypeCurrencyLock(
            id, financeTransactions, financeRecurring, financeInstallments, DEFAULT_FINANCE_ACCOUNT.id, groups
          );
          const safeUpdates = lock.locked
            ? { ...updates, type: acc.type, currency: acc.currency }
            : updates;
          return wrapMutation(sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber({ ...acc, ...safeUpdates, updatedAt: Date.now(), version: (acc.version || 1) + 1 })));
        }
        return acc;
      });
      return recalculateAllAccountBalances(nextAccounts, financeTransactions);
    });
  }, [financeTransactions, financeRecurring, financeInstallments, groups]);

  const deleteFinanceAccount = useCallback((id: string) => {
    // Army12 #2: the default cash account can never be deleted —
    // every default-routed payment/bill/installment lands there;
    // deleting it rerouted that money to the newest live account or
    // posted it invisibly into the deleted record.
    if (!canDeleteFinanceAccount(id, DEFAULT_FINANCE_ACCOUNT.id)) return;
    setFinanceAccounts(prev => (prev || []).map(acc => acc.id === id ? wrapDeletion(acc) : acc));
  }, []);

  const addFinanceCategory = useCallback((categoryData: Omit<FinanceCategory, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>): FinanceCategory => {
    const newCat: FinanceCategory = {
      id: `fcat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...categoryData,
    };
    const tracked = wrapMutation(newCat);
    setFinanceCategories(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, []);

  const updateFinanceCategory = useCallback((id: string, updates: Partial<FinanceCategory>) => {
    setFinanceCategories(prev => (prev || []).map(cat => {
      if (cat.id === id) {
        return wrapMutation({ ...cat, ...updates, updatedAt: Date.now(), version: (cat.version || 1) + 1 });
      }
      return cat;
    }));
  }, []);

  const deleteFinanceCategory = useCallback((id: string) => {
    setFinanceCategories(prev => (prev || []).map(cat => cat.id === id ? wrapDeletion(cat) : cat));
  }, []);

  const addFinanceTransaction = useCallback((transactionData: Omit<FinanceTransaction, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'> & { id?: string }): FinanceTransaction => {
    // Review16 #1: a caller-supplied deterministic id (generated
    // investment periods) is honoured by the spread below, so two
    // devices minting the same period produce ONE merged record.
    // M22 (2026-12-06): resolve the account(s) first — a transaction must
    // never resurrect an arbitrary unknown/deleted account id. Unknown ids
    // land on the default cash account; only the default itself is ever
    // created here (see the setFinanceAccounts updater below).
    // Review20 money F1: a balance adjustment books to the NAMED
    // account even when suspended — it corrects that account.
    const resolvedAccountId = resolveFinanceTransactionAccountId(transactionData, financeAccounts, DEFAULT_FINANCE_ACCOUNT.id);
    const resolvedToAccountId = transactionData.toAccountId
      ? resolveFinanceAccountId(transactionData.toAccountId, financeAccounts, DEFAULT_FINANCE_ACCOUNT.id)
      : undefined;
    const newTx: FinanceTransaction = {
      id: `ftx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...transactionData,
      accountId: resolvedAccountId,
      toAccountId: resolvedToAccountId,
    };
    const tracked = wrapMutation(newTx);
    
    setFinanceTransactions(prev => {
      const nextTxs = [tracked, ...(prev || [])];
      
      // Update account balances deterministically from the single source of truth
      setFinanceAccounts(prevAccs => {
        const accounts = (prevAccs && prevAccs.length > 0) ? prevAccs : [DEFAULT_FINANCE_ACCOUNT];
        // M22: only the known default account is ever created here — and
        // only when it is genuinely absent. Any other id was resolved to a
        // live account before the transaction was built, so it exists.
        let updatedList = accounts;
        const neededIds = [newTx.accountId, ...(newTx.type === 'transfer' && newTx.toAccountId ? [newTx.toAccountId] : [])];
        if (neededIds.includes(DEFAULT_FINANCE_ACCOUNT.id)) {
          // Army12 #2: a DELETED/INACTIVE default record used to
          // suppress creation, so the money posted invisibly into
          // the deleted account. Resurrect/reactivate it (or create
          // it) so the balance is visible in lists/totals. Boot
          // still never resurrects on its own (S8-20) — only a real
          // write that resolves to the default does.
          updatedList = ensureLiveDefaultFinanceAccount(accounts, DEFAULT_FINANCE_ACCOUNT)
            .map(acc => (acc.id === DEFAULT_FINANCE_ACCOUNT.id
              && accounts.some(a => a.id === acc.id && (a.deleted || a.isActive === false))
              ? wrapMutation({ ...acc, updatedAt: Date.now(), version: (acc.version || 1) + 1 })
              : acc));
        }
        
        const recalculated = recalculateAllAccountBalances(updatedList, nextTxs);
        return recalculated.map(acc => {
          if (acc.id === newTx.accountId || (newTx.type === 'transfer' && acc.id === newTx.toAccountId)) {
            return wrapMutation({
              ...acc,
              updatedAt: Date.now(),
              version: (acc.version || 1) + 1
            });
          }
          return acc;
        });
      });

      return nextTxs;
    });

    // Register streak gamification
    registerFinanceActivity();

    return tracked;
  }, [DEFAULT_FINANCE_ACCOUNT, financeAccounts, registerFinanceActivity]);

  const updateFinanceTransaction = useCallback((id: string, updates: Partial<FinanceTransaction>) => {
    setFinanceTransactions(prev => {
      const target = (prev || []).find(tx => tx.id === id);
      const nextTxs = (prev || []).map(tx => {
        if (tx.id === id) {
          // R2-B 2026-12-21 (Team14 partial): the update ingress
          // accepted a deleted/unknown account id (ghost money in no
          // balance) and a NaN/negative amount (income booked
          // backwards). Resolve accounts like addFinanceTransaction;
          // an unusable new amount keeps the stored one. A balance
          // adjustment's amount stays signed (its convention).
          const merged = { ...tx, ...updates };
          if (updates.amount !== undefined) {
            const n = Number(updates.amount);
            const usable = Number.isFinite(n)
              && (isBalanceAdjustmentTransaction(merged) ? n !== 0 : n > 0);
            merged.amount = usable ? n : tx.amount;
          }
          if (updates.accountId !== undefined) {
            merged.accountId = resolveFinanceTransactionAccountId(
              merged, financeAccounts, DEFAULT_FINANCE_ACCOUNT.id);
          }
          if (updates.toAccountId) {
            merged.toAccountId = resolveFinanceAccountId(
              updates.toAccountId, financeAccounts, DEFAULT_FINANCE_ACCOUNT.id);
          }
          return wrapMutation({ ...merged, updatedAt: Date.now(), version: (tx.version || 1) + 1 });
        }
        return tx;
      });

      setFinanceAccounts(prevAccs => {
        const recalculated = recalculateAllAccountBalances(prevAccs || [], nextTxs);
        // Review18 #2: editing a balance adjustment's amount/account
        // must move initialCapital by the same delta — the modal
        // folded the original difference into capital, so a stale
        // capital would compound returns on nonexistent money.
        if (!target || target.deleted || !isBalanceAdjustmentTransaction(target)) return recalculated;
        const next = nextTxs.find(tx => tx.id === id);
        if (!next) return recalculated;
        const oldAmount = Number(target.amount) || 0;
        const newAmount = isBalanceAdjustmentTransaction(next) ? (Number(next.amount) || 0) : 0;
        return recalculated.map(acc => {
          if (acc.type !== 'investment') return acc;
          let delta = 0;
          if (acc.id === target.accountId && acc.id === next.accountId) delta = newAmount - oldAmount;
          else if (acc.id === target.accountId) delta = -oldAmount;
          else if (acc.id === next.accountId) delta = newAmount;
          if (delta === 0) return acc;
          const capital = acc.initialCapital !== undefined ? acc.initialCapital : (acc.initialBalance || 0);
          return wrapMutation({
            ...acc,
            initialCapital: investmentCapitalAfterDelta(capital, delta),
            updatedAt: Date.now(),
            version: (acc.version || 1) + 1
          });
        });
      });

      return nextTxs;
    });
  }, [DEFAULT_FINANCE_ACCOUNT, financeAccounts]);

  const deleteFinanceTransaction = useCallback((id: string) => {
    setFinanceTransactions(prev => {
      const target = (prev || []).find(tx => tx.id === id);
      if (!target) return prev || [];
      
      const nextTxs = (prev || []).map(tx => tx.id === id ? wrapDeletion(tx) : tx);
      
      setFinanceAccounts(prevAccs => {
        const recalculated = recalculateAllAccountBalances(prevAccs || [], nextTxs);
        return recalculated.map(acc => {
          if (acc.id === target.accountId || (target.type === 'transfer' && acc.id === target.toAccountId)) {
            // Review18 #2: deleting a balance adjustment reverses the
            // initialCapital fold the modal made — balance AND capital
            // return to the pre-adjustment values, so returns are
            // never computed on money that no longer exists.
            const capitalReversal = acc.id === target.accountId
              && acc.type === 'investment'
              && !target.deleted
              && isBalanceAdjustmentTransaction(target)
              ? investmentCapitalAfterDelta(
                  acc.initialCapital !== undefined ? acc.initialCapital : (acc.initialBalance || 0),
                  -(Number(target.amount) || 0)
                )
              : undefined;
            return wrapMutation({
              ...acc,
              ...(capitalReversal !== undefined ? { initialCapital: capitalReversal } : {}),
              updatedAt: Date.now(),
              version: (acc.version || 1) + 1
            });
          }
          return acc;
        });
      });

      return nextTxs;
    });
  }, []);

  const addFinanceRecurring = useCallback((recurringData: Omit<FinanceRecurring, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>): FinanceRecurring => {
    const newRec: FinanceRecurring = {
      id: `frec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...recurringData,
    };
    const tracked = wrapMutation(newRec);
    setFinanceRecurring(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, []);

  const updateFinanceRecurring = useCallback((id: string, updates: Partial<FinanceRecurring>) => {
    setFinanceRecurring(prev => (prev || []).map(rec => {
      if (rec.id === id) {
        return wrapMutation({ ...rec, ...updates, updatedAt: Date.now(), version: (rec.version || 1) + 1 });
      }
      return rec;
    }));
  }, []);

  const deleteFinanceRecurring = useCallback((id: string) => {
    setFinanceRecurring(prev => (prev || []).map(rec => rec.id === id ? wrapDeletion(rec) : rec));
  }, []);

  const addFinanceInstallment = useCallback((installmentData: Omit<FinanceInstallment, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>): FinanceInstallment => {
    const newInst: FinanceInstallment = {
      id: `finst_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...installmentData,
    };
    const tracked = wrapMutation(newInst);
    setFinanceInstallments(prev => [tracked, ...(prev || [])]);
    return tracked;
  }, []);

  const updateFinanceInstallment = useCallback((id: string, updates: Partial<FinanceInstallment>) => {
    setFinanceInstallments(prev => (prev || []).map(inst => {
      if (inst.id === id) {
        const next = { ...inst, ...updates };
        // F16 (fourth-pass 2026-12-07): editing the money terms recomputes
        // the remainder from original − down − paid × installment, so the
        // stored remainingAmount can never go stale (a 12000/12 plan, 6
        // paid, edited to 15000/15 used to keep remaining 6000 instead of
        // 9000). Name/date-only edits keep the stored remainder, and an
        // explicit remainingAmount in the update (e.g. handleMarkPaid
        // booking a payment) always wins.
        const moneyChanged = updates.originalAmount !== undefined || updates.downPayment !== undefined ||
          updates.installmentAmount !== undefined || updates.totalInstallments !== undefined;
        if (moneyChanged && updates.remainingAmount === undefined) {
          next.remainingAmount = recomputeInstallmentRemainingAmount(next.originalAmount, next.downPayment, next.paidInstallments, next.installmentAmount);
        }
        // Review 15 #3: status follows the recomputed remainder when
        // the caller did not set it explicitly (handleMarkPaid does).
        // Editing a completed plan up used to leave status 'completed'
        // with remaining > 0 — real debt, no pay button, excluded
        // from every total. Editing down to 0 completes the plan.
        if (moneyChanged && updates.status === undefined) {
          next.status = installmentStatusForRemaining(next.remainingAmount ?? 0);
        }
        return wrapMutation({ ...next, updatedAt: Date.now(), version: (inst.version || 1) + 1 });
      }
      return inst;
    }));
  }, []);

  const deleteFinanceInstallment = useCallback((id: string) => {
    setFinanceInstallments(prev => (prev || []).map(inst => inst.id === id ? wrapDeletion(inst) : inst));
  }, []);

  const addFinanceNotification = useCallback((notification: Omit<FinanceNotification, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => {
    const newNotif: FinanceNotification = wrapMutation({
      ...notification,
      id: `fn_notif_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: new Date().toISOString()
    });
    setFinanceNotifications(prev => [newNotif, ...(prev || [])]);
    
    // Also trigger the native phone notification
    addAppNotification(
      notification.title,
      notification.message,
      'payment'
    );
    
    return newNotif;
  }, [addAppNotification]);

  const updateFinanceNotification = useCallback((id: string, updates: Partial<FinanceNotification>) => {
    setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? wrapMutation({ ...n, ...updates }) : n));
  }, []);

  const markFinanceNotificationAsRead = useCallback((id: string) => {
    setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? wrapMutation({ ...n, read: true }) : n));
  }, []);

  const markAllFinanceNotificationsAsRead = useCallback(() => {
    setFinanceNotifications(prev => (prev || []).map(n => wrapMutation({ ...n, read: true })));
  }, []);

  const deleteFinanceNotification = useCallback((id: string) => {
    setFinanceNotifications(prev => (prev || []).map(n => n.id === id ? wrapMutation({ ...n, deleted: true }) : n));
  }, []);

  // Recently Deleted (Soft Delete Recovery — strictly respects terminal PurgedRecordTombstones)
  const restoreItem = useCallback((type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) => {
    const targetId = (id || '').trim();
    const currentPurged = recentlyDeletedRef.current?.purgedRecords || recentlyDeleted.purgedRecords || [];
    const purgedIds = new Set(currentPurged.filter(p => p && p.id).map(p => p.id.trim()));
    const purgedGroupIds = new Set(currentPurged.filter(p => p && p.id && p.type === 'group').map(p => p.id.trim()));
    const purgedStudentIds = new Set(currentPurged.filter(p => p && p.id && p.type === 'student').map(p => p.id.trim()));

    // Terminal Purge Rule: once an ID is permanently purged, it can NEVER be restored
    if (purgedIds.has(targetId)) {
      return;
    }

    // Pass9 #4: a trashed student snapshot keeps the recurrence
    // label from delete time; if the group flipped A<->B while the
    // student was in the trash, restoring verbatim strands them on
    // the old parity (invisible in rosters/reports). Align every
    // student restore (single, group-linked, re-linked) against the
    // live/restored group and name it, like the archived restore.
    const alignRestoredStudent = (student: any, group: Group | undefined) => {
      if (!group || isArchivedRecord(student)) return { student, aligned: false };
      const alignment = alignStudentRecurrenceForGroup(student.scheduleRecurrence, group.scheduleRecurrence);
      return alignment.aligned
        ? { student: { ...student, scheduleRecurrence: alignment.recurrence }, aligned: true }
        : { student, aligned: false };
    };
    const toastRestoreAlignment = (names: string[], groupName: string) => {
      if (names.length === 0) return;
      const alignMsg = _t(
        `تم ضبط نظام حضور ${names.join('، ')} ليتوافق مع نظام مجموعة ${groupName} الحالي حتى يظهروا في حصصها وتقاريرها بعد الاستعادة من المحذوفات`,
        `${names.join(', ')}'s attendance rhythm was aligned to ${groupName}'s current rhythm so they appear in its lessons and reports after restore from trash`,
        `Teilnahme-Rhythmus von ${names.join(', ')} wurde an den aktuellen Rhythmus von ${groupName} angepasst, damit sie nach der Wiederherstellung in Lektionen und Berichten erscheinen`
      );
      // Delayed past the restore handlers' own toast (single slot).
      setTimeout(() => triggerToast(alignMsg), 3400);
    };

    if (type === 'student') {
      const target = recentlyDeleted.students.find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || target.item.archivedGroupId || '').trim();
        if (parentGroupId && purgedGroupIds.has(parentGroupId)) {
          return;
        }
        const liveGroup = target.item.groupId
          ? (groupsRef.current.length > 0 ? groupsRef.current : groups).find(g => g.id === target.item.groupId && !g.deleted)
          : undefined;
        // Review20 pass11 P2-2/P2-3: never restore an active student
        // into an archived/deleted group (invisible), never set groupId
        // on an archived student, and never create a duplicate name in
        // the target group — a colliding restore is refused and the
        // trash entry kept.
        const restoreIntoGroupId = !isArchivedRecord(target.item) && isSelectableGroup(liveGroup)
          ? target.item.groupId
          : '';
        if (!isArchivedRecord(target.item)) {
          const duplicate = findDuplicateNameInGroup(students, target.item.name, restoreIntoGroupId, new Set([targetId]));
          if (duplicate) {
            triggerToast(_t(
              `يوجد طالب آخر بنفس الاسم «${duplicate.name}» في نفس المجموعة — لم تتم استعادة ${target.item.name}`,
              `Another student named "${duplicate.name}" is already in that group — ${target.item.name} was not restored`,
              `Ein anderer Schüler namens „${duplicate.name}" ist bereits in dieser Gruppe — nicht wiederhergestellt`
            ));
            return;
          }
        }
        const restoredItem = {
          ...target.item,
          deleted: false,
          // Round11: trash restore writes both markers together —
          // a legacy flag-only student restores AS archived (groupId
          // '' below), a live one clears the flag.
          ...(isArchivedRecord(target.item)
            ? { status: 'archived' as const, archived: true }
            : { archived: false }),
          groupId: restoreIntoGroupId,
          archivedGroupId: isArchivedRecord(target.item)
            ? (target.item.archivedGroupId || target.item.groupId || '')
            : (restoreIntoGroupId ? '' : (target.item.groupId || target.item.archivedGroupId || '')),
          archivedWithGroupId: '',
          archivedWithGroupAt: undefined
        };
        const restoredAlignment = alignRestoredStudent(restoredItem, restoreIntoGroupId ? liveGroup : undefined);
        setStudents(prev => {
          const exists = prev.some(s => s.id === targetId);
          if (exists) {
            return prev.map(s => s.id === targetId ? wrapMutation(restoredAlignment.student as any) : s);
          }
          return [...prev, wrapMutation(restoredAlignment.student as any)];
        });
        if (restoredAlignment.aligned && liveGroup) {
          toastRestoreAlignment([target.item.name], liveGroup.name);
        }
        setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            students: prev.students.filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('students', targetId);
        // Team30 #4: trash restore must not revive a surviving link.
        void revokePortalAccessForArchivedStudent(targetId).then(() =>
          requestPortalRepublish()
        );
      }
    } else if (type === 'group') {
      const target = recentlyDeleted.groups.find(d => d.item.id === targetId);
      if (target) {
        setGroups(prev => {
          // Standing rule: a trashed group may still carry its Arabic
          // name (deleted before the rule, or trashed on a peer) —
          // englishize the restored candidate against the live groups
          // (conversion + collision suffix) before it re-enters state.
          const restoredCandidate = {
            ...target.item,
            deleted: false,
            // Round11: both markers together (see student restore).
            ...(isArchivedRecord(target.item)
              ? { status: 'archived' as const, archived: true }
              : { archived: false }),
          } as Group;
          const { groups: englishized } = englishizeGroupsPreservingOriginal(
            [...prev.filter(g => g.id !== targetId), restoredCandidate],
            students,
            targetId
          );
          const finalRestored = englishized.find(g => g.id === targetId) || restoredCandidate;
          const wrappedRestored = wrapMutation(finalRestored as any);
          const exists = prev.some(g => g.id === targetId);
          if (exists) {
            return prev.map(g => g.id === targetId ? wrappedRestored : g);
          }
          return [...prev, wrappedRestored];
        });

        // Review20 pass11 P2-2: restore only the batch this delete
        // trashed (cascadeStudentIds stamp). Students deleted
        // individually before the cascade stay deleted. Legacy
        // entries without a stamp keep the old linkage sweep.
        const batchStamped = hasTrashBatchStamp(target);
        const linkedByGroup = recentlyDeleted.students.filter(
          d => (d.item.groupId === targetId || d.item.archivedGroupId === targetId) && !purgedIds.has(d.item.id.trim())
        );
        const batchStudents = batchStamped
          ? filterTrashBatch(linkedByGroup, target.cascadeStudentIds)
          : linkedByGroup;
        // P2-3: skip (and keep in trash) any student whose name now
        // collides in the restored group — against live members or
        // against an earlier student in this same batch. Archived
        // batch members restore as archived and cannot collide.
        const linkedStudents: typeof batchStudents = [];
        const skippedDuplicateNames: string[] = [];
        const acceptedNames = new Set<string>();
        for (const d of batchStudents) {
          if (!isArchivedRecord(d.item)) {
            const key = (d.item.name || '').trim().toLowerCase();
            const duplicate = key && (acceptedNames.has(key) ||
              findDuplicateNameInGroup(students, d.item.name, targetId, new Set(batchStudents.map(x => x.item.id))));
            if (duplicate) {
              skippedDuplicateNames.push(d.item.name);
              continue;
            }
            if (key) acceptedNames.add(key);
          }
          linkedStudents.push(d);
        }
        if (skippedDuplicateNames.length > 0) {
          triggerToast(_t(
            `لم تتم استعادة ${skippedDuplicateNames.join('، ')} — يوجد طالب بنفس الاسم في المجموعة (بقي في المحذوفات)`,
            `${skippedDuplicateNames.join(', ')} not restored — a student with the same name is in the group (kept in trash)`,
            `${skippedDuplicateNames.join(', ')} nicht wiederhergestellt — gleichnamiger Schüler in der Gruppe`
          ));
        }
        const linkedStudentIds = new Set(linkedStudents.map(d => d.item.id));
        const restoreBatchStudent = (item: any) => isArchivedRecord(item)
          ? { ...item, status: 'archived', archived: true, groupId: '', archivedGroupId: targetId, archivedWithGroupId: '', archivedWithGroupAt: undefined, deleted: false }
          : { ...item, archived: false, groupId: targetId, archivedGroupId: '', archivedWithGroupId: '', archivedWithGroupAt: undefined, deleted: false };
        const restoredGroupForAlign = { ...target.item, deleted: false } as Group;
        const groupRestoreAlignedNames: string[] = [];
        if (linkedStudents.length > 0) {
          linkedStudents.forEach(d => {
            if (alignRestoredStudent(d.item, restoredGroupForAlign).aligned) {
              groupRestoreAlignedNames.push(d.item.name);
            }
          });
          setStudents(prev => {
            const existingIds = new Set(prev.map(s => s.id));
            const restored = linkedStudents
              .filter(d => !existingIds.has(d.item.id))
              .map(d => wrapMutation(alignRestoredStudent(restoreBatchStudent(d.item), restoredGroupForAlign).student as any));
            return [
              ...prev.map(s => linkedStudentIds.has(s.id) ? wrapMutation(alignRestoredStudent(restoreBatchStudent(s), restoredGroupForAlign).student as any) : s),
              ...restored
            ];
          });
          autoSyncEngine.notifyMutation('students', targetId);
          // Team30 #4: restored batch must not revive surviving links.
          void revokePortalAccessForArchivedStudents(
            linkedStudents.map(d => d.item.id)
          ).then(() => requestPortalRepublish());
        }

        // H12 (2026-12-06): plain deleteGroup unlinks live students without
        // trashing them — re-link the ones recorded on the group trash entry
        // whose groupId is currently empty. A student moved to another group
        // in the meantime (groupId non-empty) is left alone.
        // P2-2: a since-archived student is never re-linked (archived
        // => groupId ''); P2-3: nor one whose name now collides in
        // the group (against live members or another re-linked peer).
        const relinkCandidateIds = (target.unlinkedStudentIds || []).filter(Boolean);
        const relinkIds = new Set<string>();
        const relinkNames = new Set<string>();
        for (const id of relinkCandidateIds) {
          const st = students.find(s => s.id === id);
          if (!st || st.deleted || isArchivedRecord(st) || (st.groupId || '') !== '') continue;
          const key = (st.name || '').trim().toLowerCase();
          if (key && (relinkNames.has(key) ||
            findDuplicateNameInGroup(students, st.name, targetId, new Set(relinkCandidateIds)))) continue;
          if (key) relinkNames.add(key);
          relinkIds.add(id);
        }
        if (relinkIds.size > 0) {
          students.forEach(s => {
            if (relinkIds.has(s.id) && !s.deleted && !isArchivedRecord(s) && (s.groupId || '') === ''
              && alignRestoredStudent(s, restoredGroupForAlign).aligned) {
              groupRestoreAlignedNames.push(s.name);
            }
          });
          setStudents(prev => prev.map(s => relinkIds.has(s.id) && !s.deleted && !isArchivedRecord(s) && (s.groupId || '') === ''
            ? wrapMutation(alignRestoredStudent({ ...s, groupId: targetId }, restoredGroupForAlign).student as Student)
            : s));
          autoSyncEngine.notifyMutation('students', targetId);
        }
        toastRestoreAlignment(groupRestoreAlignedNames, restoredGroupForAlign.name);

        const linkedLessonsAll = recentlyDeleted.lessons.filter(
          d =>
            // Team2: cascade batch may carry quick lessons
            // (groupId quick_group) of the group's students.
            (d.item.groupId === targetId
              || (batchStamped && (target.cascadeLessonIds || []).includes(d.item.id))) &&
            !purgedIds.has(d.item.id.trim()) &&
            (!d.item.studentId || !purgedStudentIds.has(d.item.studentId.trim()))
        );
        const linkedLessons = batchStamped
          ? filterTrashBatch(linkedLessonsAll, target.cascadeLessonIds)
          : linkedLessonsAll;
        const linkedLessonIds = new Set(linkedLessons.map(d => d.item.id));
        if (linkedLessons.length > 0) {
          const restoredGroupObj = { ...target.item, deleted: false } as Group;
          updateFullLessonsStorage(all => {
            const existingIds = new Set(all.map(l => l.id));
            // Pass10 #4: an explicit restore is a teacher act (like an
            // explicit edit) — clear isAutoGenerated so a restored
            // lesson at a now-non-slot time / opposite parity is not
            // silently re-swept by the next group save or boot purge.
            const restored = linkedLessons
              .filter(d => !existingIds.has(d.item.id))
              .map(d => wrapMutation({ ...d.item, deleted: false, isAutoGenerated: false, restoredAt: Date.now() } as any));
            const combined = [...all.map(l => linkedLessonIds.has(l.id) ? wrapMutation({ ...l, deleted: false, isAutoGenerated: false, restoredAt: Date.now() } as any) : l), ...restored];
            return resequenceScheduledLessonsAfterChange(combined, { groupId: targetId }, {
              group: restoredGroupObj,
              students,
              wrapMutation
            });
          });
          autoSyncEngine.notifyMutation('lessons', targetId);
        }

        // H12 (2026-12-06): also restore the payments the cascade wiped
        // (trashed with the group) — current members' payments +
        // unattributed group payments. Archived ex-members' payments were
        // never wiped, so they are not here.
        const linkedPaymentsAll = (recentlyDeleted.payments || []).filter(
          d => (d.item.groupId === targetId || linkedStudentIds.has(d.item.studentId || '')) && !purgedIds.has(d.item.id.trim())
        );
        const linkedPayments = batchStamped
          ? filterTrashBatch(linkedPaymentsAll, target.cascadePaymentIds)
          : linkedPaymentsAll;
        const linkedPaymentIds = new Set(linkedPayments.map(d => d.item.id));
        if (linkedPayments.length > 0) {
          updateFullPaymentsStorage(all => {
            const existingIds = new Set(all.map(p => p.id));
            const restored = linkedPayments
              .filter(d => !existingIds.has(d.item.id))
              .map(d => wrapMutation({ ...d.item, deleted: false } as PaymentRecord));
            return [...all.map(p => linkedPaymentIds.has(p.id) ? wrapMutation({ ...p, deleted: false } as PaymentRecord) : p), ...restored];
          });
          autoSyncEngine.notifyMutation('payments', targetId);
        }

        setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            groups: prev.groups.filter(d => d.item.id !== targetId),
            students: prev.students.filter(d => !linkedStudentIds.has(d.item.id)),
            lessons: prev.lessons.filter(d => !linkedLessonIds.has(d.item.id)),
            payments: (prev.payments || []).filter(d => !linkedPaymentIds.has(d.item.id)),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('groups', targetId);
      }
    } else if (type === 'payment') {
      // H12 (2026-12-06): restore a single trashed payment record.
      const target = (recentlyDeleted.payments || []).find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || '').trim();
        const parentStudentId = (target.item.studentId || '').trim();
        if ((parentGroupId && purgedGroupIds.has(parentGroupId)) || (parentStudentId && purgedStudentIds.has(parentStudentId))) {
          return;
        }
        updateFullPaymentsStorage(all => {
          const exists = all.some(p => p.id === targetId);
          return exists
            ? all.map(p => p.id === targetId ? wrapMutation({ ...target.item, deleted: false } as PaymentRecord) : p)
            : [...all, wrapMutation({ ...target.item, deleted: false } as PaymentRecord)];
        });
        setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            payments: (prev.payments || []).filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('payments', targetId);
      }
    } else if (type === 'lesson') {
      const target = recentlyDeleted.lessons.find(d => d.item.id === targetId);
      if (target) {
        const parentGroupId = (target.item.groupId || '').trim();
        const parentStudentId = (target.item.studentId || '').trim();
        if ((parentGroupId && purgedGroupIds.has(parentGroupId)) || (parentStudentId && purgedStudentIds.has(parentStudentId))) {
          return;
        }
        // Review22 P3: archived = doesn't exist — restoring a lesson
        // into an archived/deleted (or vanished) group/student put a
        // live lesson back under a dead parent. Refuse and KEEP the
        // trash entry so it can restore after the parent returns.
        const parentGroup = parentGroupId && parentGroupId !== 'quick_group'
          ? groups.find(g => g.id === parentGroupId) : undefined;
        const parentStudent = parentStudentId
          ? students.find(st => st.id === parentStudentId) : undefined;
        if ((parentGroupId && parentGroupId !== 'quick_group' && (!parentGroup || parentGroup.deleted || isArchivedRecord(parentGroup)))
          || (parentStudentId && (!parentStudent || parentStudent.deleted || isArchivedRecord(parentStudent)))) {
          triggerToast(_t('لا يمكن استرجاع الحصة — مجموعتها أو طالبها مؤرشف أو محذوف. استرجع المجموعة/الطالب أولًا والحصة هتفضل في سلة المحذوفات', 'Cannot restore this lesson — its group/student is archived or deleted. Restore the group/student first; the lesson stays in the trash', 'Lektion kann nicht wiederhergestellt werden – Gruppe/Schüler archiviert oder gelöscht. Sie bleibt im Papierkorb'));
          return;
        }
        // Pass10 #4: explicit restore clears isAutoGenerated (see
        // group-linked restore above) so it survives later sweeps.
        const restoredLessonItem = { ...target.item, deleted: false, isAutoGenerated: false, restoredAt: Date.now() } as Lesson;
        const grp = groups.find(g => (parentGroupId && g.id === parentGroupId) || (restoredLessonItem.groupName && g.name === restoredLessonItem.groupName));
        const st = students.find(s => (parentStudentId && s.id === parentStudentId) || (restoredLessonItem.studentName && s.name === restoredLessonItem.studentName));

        const lessonRestorer = (allLessons: Lesson[]) => {
          const exists = allLessons.some(l => l.id === targetId);
          const merged = exists
            ? allLessons.map(l => l.id === targetId ? wrapMutation(restoredLessonItem) : l)
            : [...allLessons, wrapMutation(restoredLessonItem)];
          return resequenceScheduledLessonsAfterChange(merged, restoredLessonItem, {
            group: grp,
            student: st,
            students,
            wrapMutation,
            // Team10 2026-12-21: a replacement lesson added while this
            // one was deleted may have taken its number (assign treats
            // deleted rows as out of scope). The resequence guard
            // shifts the tail up ONLY in that duplicate case; a plain
            // restore (next lesson holds the successor) is untouched.
            // A restored CANCELLED lesson goes through the guarded
            // cancel-compaction path instead.
            uncancelShiftUp: restoredLessonItem.status !== 'cancelled'
          });
        };

        updateFullLessonsStorage(lessonRestorer);

        setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            lessons: prev.lessons.filter(d => d.item.id !== targetId),
            // Explicit restore removes THIS lesson's purge tombstone;
            // keeping it re-deleted the restored lesson on the next
            // sync/startup sweep (Judy loop). restoredAt on the row
            // also beats a peer's older tombstone in merge.
            purgedRecords: (prev.purgedRecords || []).filter(p => !(p.type === 'lesson' && p.id.trim() === targetId.trim()))
          };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('lessons', targetId);
      }
    } else if (type === 'set') {
      // M42 (2026-12-06): restore a soft-deleted learning set from the trash.
      const target = (recentlyDeleted.sets || []).find(d => d.item.id === targetId);
      if (target) {
        setLernstudioSets(prev => {
          const exists = prev.some(s => s.id === targetId);
          const restored = wrapMutation({ ...target.item, deleted: false } as any);
          const updated = exists
            ? prev.map(s => s.id === targetId ? restored : s)
            : [...prev, restored];
          storage.setItem('dl_lernstudio_sets', updated);
          return updated;
        });
        setRecentlyDeleted(prev => {
          const next = {
            ...prev,
            sets: (prev.sets || []).filter(d => d.item.id !== targetId),
            purgedRecords: prev.purgedRecords || [] // NEVER remove tombstones on restore
          };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next);
          return next;
        });
        autoSyncEngine.notifyMutation('lernstudioSets', targetId);
      }
    }
  }, [_t, groups, recentlyDeleted, students, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]);

  const applyCascadePurgeTombstonesToAppState = useCallback((newTombstones: PurgedRecordTombstone[]) => {
    const currentRec = recentlyDeletedRef.current || recentlyDeleted;
    const mergedPurged = mergePurgedTombstones(currentRec.purgedRecords, newTombstones);

    const purgedGroupIds = new Set(mergedPurged.filter(p => p.type === 'group').map(p => p.id.trim()));
    const purgedStudentIds = new Set(mergedPurged.filter(p => p.type === 'student').map(p => p.id.trim()));
    const purgedLessonIds = new Set(mergedPurged.filter(p => p.type === 'lesson').map(p => p.id.trim()));
    const purgedLernstudioSetIds = new Set(mergedPurged.filter(p => p.type === 'lernstudioSet' || p.type === 'lernstudioSets').map(p => p.id.trim()));
    const allPurgedIds = new Set(mergedPurged.map(p => p.id.trim()));

    const nextRecentlyDeleted = mergeRecentlyDeleted(
      {
        ...currentRec,
        purgedRecords: mergedPurged
      },
      {
        students: [],
        groups: [],
        lessons: [],
        sets: [],
        purgedRecords: mergedPurged
      }
    );
    recentlyDeletedRef.current = nextRecentlyDeleted;
    setRecentlyDeleted(nextRecentlyDeleted);
    storage.setItem('dl_recently_deleted', nextRecentlyDeleted);

    // Sweep active/soft-deleted groups
    setGroups(prev => {
      const filtered = prev.filter(g => g && g.id && !allPurgedIds.has(g.id.trim()) && !purgedGroupIds.has(g.id.trim()));
      if (filtered.length !== prev.length) {
        storage.setItem('dl_groups', filtered);
      }
      return filtered;
    });

    // Sweep active/soft-deleted students
    setStudents(prev => {
      const filtered = prev.filter(s => {
        if (!s || !s.id) return false;
        const sid = s.id.trim();
        const grpId = (s.groupId || s.archivedGroupId || '').trim();
        return !allPurgedIds.has(sid) && !purgedStudentIds.has(sid) && (!grpId || !purgedGroupIds.has(grpId));
      });
      if (filtered.length !== prev.length) {
        storage.setItem('dl_students', filtered);
      }
      return filtered;
    });

    // Sweep lernstudio sets deleted via tombstone (local delete or P2P sync)
    setLernstudioSets(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !purgedLernstudioSetIds.has(s.id.trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_lernstudio_sets', filtered);
      }
      return filtered;
    });

    // Sweep active/historical/soft-deleted lessons. A lesson the
    // teacher explicitly restored after its purge survives (Judy).
    const lessonPurgedTimeById = new Map<string, number>();
    for (const p of mergedPurged) {
      if (p && p.id && p.type === 'lesson') {
        const pid = p.id.trim();
        // Round2-D: raw Date.parse let a future purgedAt outrank a
        // genuine restore forever; parseTimestampMs guards skew.
        const t = Math.max(parseTimestampMs(p.purgedAt), parseTimestampMs(p.updatedAt));
        lessonPurgedTimeById.set(pid, Math.max(lessonPurgedTimeById.get(pid) || 0, t));
      }
    }
    updateFullLessonsStorage(allLessons => {
      const removed: Lesson[] = [];
      const kept = allLessons.filter(l => {
        if (!l || !l.id) return false;
        const lid = l.id.trim();
        const grpId = (l.groupId || '').trim();
        const stId = (l.studentId || '').trim();
        const restoredWins = isExplicitlyRestoredAfterPurge(l, lessonPurgedTimeById.get(lid) || 0);
        const keep = (
          (restoredWins || (!allPurgedIds.has(lid) && !purgedLessonIds.has(lid))) &&
          (!grpId || !purgedGroupIds.has(grpId)) &&
          (!stId || !purgedStudentIds.has(stId))
        );
        if (!keep && !l.deleted) removed.push(l);
        return keep;
      });
      if (removed.length > 0) {
        auditAutomaticLessonRemoval(removed, 'purge-tombstone-cascade');
        setTimeout(() => triggerToast(_t(
          `تم حذف ${removed.length} حصة نهائيًا بسبب علامة حذف سابقة.`,
          `${removed.length} lesson(s) permanently removed by an earlier deletion marker.`,
          `${removed.length} Lektion(en) durch eine frühere Löschmarkierung endgültig entfernt.`
        )), 0);
      }
      return kept;
    });

    // H12 (2026-12-06): sweep permanently-purged payments — a trashed
    // payment deleted permanently is removed from storage, and purging a
    // group/student removes its payments too (same cascade as lessons).
    updateFullPaymentsStorage(allPayments => {
      return allPayments.filter(p => {
        if (!p || !p.id) return false;
        const pid = p.id.trim();
        const grpId = (p.groupId || '').trim();
        const stId = (p.studentId || '').trim();
        return (
          !allPurgedIds.has(pid) &&
          (!grpId || !purgedGroupIds.has(grpId)) &&
          (!stId || !purgedStudentIds.has(stId))
        );
      });
    });

    // Sweep dependent schoolNotes & notifications while preserving payments & financeTransactions
    setSchoolNotes(prev => {
      const filtered = prev.filter(n => {
        if (!n || !n.id) return false;
        const stId = (n.studentId || '').trim();
        const lesId = (n.lessonId || '').trim();
        return (!stId || !purgedStudentIds.has(stId)) && (!lesId || !purgedLessonIds.has(lesId));
      });
      if (filtered.length !== prev.length) {
        storage.setItem('dl_school_notes', filtered);
      }
      return filtered;
    });

    setNotifications(prev => {
      const filtered = prev.filter(notif => {
        if (!notif || !notif.id) return false;
        const lesId = (notif.lessonId || '').trim();
        return !lesId || !purgedLessonIds.has(lesId);
      });
      if (filtered.length !== prev.length) {
        storage.setItem('dl_notifications', filtered);
      }
      return filtered;
    });

    const purgedAssignmentIds = new Set(
      mergedPurged
        .filter(p => p.type === 'homeworkAssignments' || p.type === 'homeworkAssignment')
        .map(p => p.id.trim())
    );

    // Sweep certificates, HOD datasets, and customAiBackgrounds by purged ID
    setCertificates(prev => {
      const filtered = (prev || []).filter(c => c && c.id && !allPurgedIds.has(String(c.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_certificates', filtered);
      }
      return filtered;
    });

    setHodStudents(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !allPurgedIds.has(String(s.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_german_students', filtered);
      }
      return filtered;
    });

    setHodComplaints(prev => {
      const filtered = (prev || []).filter(c => c && c.id && !allPurgedIds.has(String(c.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_complaints', filtered);
      }
      return filtered;
    });

    setHodActionPlans(prev => {
      const filtered = (prev || []).filter(p => p && p.id && !allPurgedIds.has(String(p.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_student_action_plans', filtered);
      }
      return filtered;
    });

    setHodVisits(prev => {
      const filtered = (prev || []).filter(v => v && v.id && !allPurgedIds.has(String(v.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('hod_visit_records', filtered);
      }
      return filtered;
    });

    setProfile(prev => {
      const existingVisits = (prev?.schoolSettings as any)?.visitRecords;
      if (!Array.isArray(existingVisits) || existingVisits.length === 0) return prev;
      const filteredVisits = existingVisits.filter((v: any) => v && v.id && !allPurgedIds.has(String(v.id).trim()));
      if (filteredVisits.length === existingVisits.length) return prev;
      const updated = {
        ...prev,
        schoolSettings: {
          ...(prev.schoolSettings as any),
          visitRecords: filteredVisits
        }
      };
      storage.setItem('dl_profile', updated);
      return updated;
    });

    setCustomAiBackgrounds(prev => {
      const filtered = (prev || []).filter(b => b && b.id && !allPurgedIds.has(String(b.id).trim()));
      if (filtered.length !== (prev || []).length) {
        storage.setItem('dl_custom_ai_backgrounds', filtered);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
        }
      }
      return filtered;
    });

    setGroupWeeklySessions(prev => {
      const filtered = (prev || []).filter(s => s && s.id && !allPurgedIds.has(String(s.id).trim()) && (!s.groupId || !purgedGroupIds.has(s.groupId.trim())));
      if (filtered.length !== (prev || []).length) {
        groupWeeklySessionsRef.current = filtered;
        storage.setItem('glueck_group_weekly_sessions_v1', filtered);
      }
      return filtered;
    });

    setZoomMeetingRecords(prev => {
      const filtered = (prev || []).filter(r => r && r.id && !allPurgedIds.has(String(r.id).trim()) && (!r.groupId || !purgedGroupIds.has(r.groupId.trim())));
      if (filtered.length !== (prev || []).length) {
        zoomMeetingRecordsRef.current = filtered;
        storage.setItem('glueck_zoom_meeting_records_v1', filtered);
      }
      return filtered;
    });

    setGrainRecordingMatches(prev => {
      const filtered = (prev || []).filter(m => {
        if (!m || !m.id || allPurgedIds.has(String(m.id).trim())) return false;
        const lId = (m.matchedLessonId || m.lessonId || '').trim();
        const gId = (m.matchedGroupId || m.groupId || '').trim();
        return (!lId || !purgedLessonIds.has(lId)) && (!gId || !purgedGroupIds.has(gId));
      });
      if (filtered.length !== (prev || []).length) {
        storage.setItem('glueck_grain_recording_matches_v1', filtered);
      }
      return filtered;
    });

    // Clean dependent and directly-purged homework assignments & submissions in UID-scoped localStorage
    try {
      for (const pid of purgedAssignmentIds) {
        markAssignmentDeletedLocally(pid);
      }
      const parsedHw = getLocalAssignments();
      if (Array.isArray(parsedHw) && parsedHw.length > 0) {
        const filteredHw = parsedHw.filter((hw: any) => {
          if (!hw || !hw.id) return false;
          const hwId = String(hw.id).trim();
          const grpId = (hw.groupId || '').trim();
          const stId = (hw.studentId || '').trim();
          const lesId = (hw.lessonId || '').trim();
          const removed =
            allPurgedIds.has(hwId) ||
            purgedAssignmentIds.has(hwId) ||
            (grpId && purgedGroupIds.has(grpId)) ||
            (stId && purgedStudentIds.has(stId)) ||
            (lesId && purgedLessonIds.has(lesId));
          if (removed) {
            markAssignmentDeletedLocally(hwId);
            if (hw.shortId) markShortIdRevokedLocally(hw.shortId);
          }
          return !removed;
        });
        if (filteredHw.length !== parsedHw.length) {
          writeLocalAssignmentsForScope(filteredHw);
          storage.setItem(getAssignmentsStorageKey(), filteredHw);
        }
      }
      const parsedSub = getLocalSubmissions();
      if (Array.isArray(parsedSub) && parsedSub.length > 0) {
        const filteredSub = parsedSub.filter((sub: any) => {
          if (!sub || !sub.id) return false;
          const subId = String(sub.id).trim();
          const assignId = (sub.assignmentId || '').trim();
          const grpId = (sub.groupId || '').trim();
          const stId = (sub.studentId || '').trim();
          const lesId = (sub.lessonId || '').trim();
          return (
            !allPurgedIds.has(subId) &&
            (!assignId || (!allPurgedIds.has(assignId) && !purgedAssignmentIds.has(assignId))) &&
            (!grpId || !purgedGroupIds.has(grpId)) &&
            (!stId || !purgedStudentIds.has(stId)) &&
            (!lesId || !purgedLessonIds.has(lesId))
          );
        });
        if (filteredSub.length !== parsedSub.length) {
          writeLocalSubmissionsForScope(filteredSub);
          storage.setItem(getSubmissionsStorageKey(), filteredSub);
        }
      }
    } catch {}

    bumpSyncRevision();
    autoSyncEngine.notifyMutation('settings', 'singleton_teacher_settings');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('gluck-local-data-mutated'));
    }
  }, [bumpSyncRevision, recentlyDeleted, updateFullLessonsStorage, updateFullPaymentsStorage]);

  // OLD-17: moved here from the Lernstudio / certificates sections above —
  // deleteCertificate still calls applyCascadePurgeTombstonesToAppState, so
  // it must be declared AFTER it to list it in useCallback deps.
  // M42 (2026-12-06): deleting a learning set is a soft delete now — the
  // set stays in state with deleted:true and lands in Recently Deleted, so
  // it can be restored. No purge tombstone here: permanent removal happens
  // only from the trash (permanentlyDeleteItem / clearRecentlyDeleted).
  const deleteLernstudioSet = useCallback((setId: string) => {
    const target = lernstudioSets.find(s => s.id === setId);
    if (target) {
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          sets: [{ item: target, deletedAt: new Date().toISOString() }, ...(prev.sets || [])]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    setLernstudioSets(prev => {
      const updated = prev.map(s => s.id === setId ? wrapDeletion(s) : s);
      storage.setItem('dl_lernstudio_sets', updated);
      return updated;
    });
    autoSyncEngine.notifyMutation('lernstudioSets', setId);
  }, [lernstudioSets, setLernstudioSets, wrapDeletion]);

  const deleteCertificate = useCallback((id: string) => {
    setCertificates(prev => (prev || []).map(c => (c.id === id ? wrapDeletion(c) : c)));
    if (id) {
      applyCascadePurgeTombstonesToAppState([
        {
          id: id.trim(),
          type: 'certificates',
          purgedAt: new Date().toISOString(),
          updatedAt: Date.now(),
          originRevision: (syncRevisionRef.current || 1) + 1
        }
      ]);
    }
  }, [applyCascadePurgeTombstonesToAppState, setCertificates, syncRevisionRef, wrapDeletion]);

  const permanentlyDeleteItem = useCallback((type: 'student' | 'group' | 'lesson' | 'payment' | 'set', id: string) => {
    const targetId = (id || '').trim();
    const nowStr = new Date().toISOString();
    const nowMs = Date.now();
    const rev = (syncRevisionRef.current || 1) + 1;

    const currentRec = recentlyDeletedRef.current || recentlyDeleted;
    const allKnownStudents: Student[] = [
      ...students,
      ...(currentRec.students || []).map(d => d.item)
    ];
    const allKnownLessons: Lesson[] = [
      ...((fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons),
      ...(currentRec.lessons || []).map(d => d.item)
    ];

    // M42 (2026-12-06): a trashed set purges as a 'lernstudioSet' tombstone.
    const tombstoneType: PurgedRecordTombstone['type'] = type === 'set' ? 'lernstudioSet' : type;
    const newTombstones: PurgedRecordTombstone[] = [
      { id: targetId, type: tombstoneType, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev }
    ];

    if (type === 'group') {
      const cascadedStudentIds = new Set<string>();
      for (const s of allKnownStudents) {
        if (!s || !s.id) continue;
        if (s.groupId === targetId || s.archivedGroupId === targetId) {
          cascadedStudentIds.add(s.id.trim());
          newTombstones.push({ id: s.id.trim(), type: 'student', purgedAt: nowStr, updatedAt: nowMs, originRevision: rev });
        }
      }
      for (const l of allKnownLessons) {
        if (!l || !l.id) continue;
        if (l.groupId === targetId || (l.studentId && cascadedStudentIds.has(l.studentId.trim()))) {
          newTombstones.push({ id: l.id.trim(), type: 'lesson', purgedAt: nowStr, updatedAt: nowMs, originRevision: rev });
        }
      }
    } else if (type === 'student') {
      for (const l of allKnownLessons) {
        if (!l || !l.id) continue;
        if (l.studentId === targetId) {
          newTombstones.push({ id: l.id.trim(), type: 'lesson', purgedAt: nowStr, updatedAt: nowMs, originRevision: rev });
        }
      }
    }

    applyCascadePurgeTombstonesToAppState(newTombstones);
  }, [applyCascadePurgeTombstonesToAppState, lessons, recentlyDeleted, students]);

  const clearRecentlyDeleted = useCallback(() => {
    const nowStr = new Date().toISOString();
    const nowMs = Date.now();
    const rev = (syncRevisionRef.current || 1) + 1;
    const currentRec = recentlyDeletedRef.current || recentlyDeleted;

    const groupIdsBeingPurged = new Set<string>(
      (currentRec.groups || []).filter(g => g?.item?.id).map(g => String(g.item.id).trim())
    );
    const studentIdsBeingPurged = new Set<string>(
      (currentRec.students || []).filter(s => s?.item?.id).map(s => String(s.item.id).trim())
    );

    const allKnownStudents: Student[] = [
      ...students,
      ...(currentRec.students || []).map(d => d.item)
    ];
    for (const s of allKnownStudents) {
      if (!s || !s.id) continue;
      const grpId = (s.groupId || s.archivedGroupId || '').trim();
      if (grpId && groupIdsBeingPurged.has(grpId)) {
        studentIdsBeingPurged.add(s.id.trim());
      }
    }

    const allKnownLessons: Lesson[] = [
      ...((fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons),
      ...(currentRec.lessons || []).map(d => d.item)
    ];
    const lessonIdsBeingPurged = new Set<string>(
      (currentRec.lessons || []).filter(l => l?.item?.id).map(l => String(l.item.id).trim())
    );
    // M42 (2026-12-06): emptying the trash also purges trashed sets.
    const setIdsBeingPurged = new Set<string>(
      (currentRec.sets || []).filter(s => s?.item?.id).map(s => String(s.item.id).trim())
    );
    // FIX165-E (07-3): trashed payments were left behind by
    // clear-all (e.g. student restored individually, payment stayed
    // in trash) — purge them like every other trash bucket.
    const paymentIdsBeingPurged = new Set<string>(
      (currentRec.payments || []).filter(p => p?.item?.id).map(p => String(p.item.id).trim())
    );
    for (const l of allKnownLessons) {
      if (!l || !l.id) continue;
      const grpId = (l.groupId || '').trim();
      const stId = (l.studentId || '').trim();
      if ((grpId && groupIdsBeingPurged.has(grpId)) || (stId && studentIdsBeingPurged.has(stId))) {
        lessonIdsBeingPurged.add(l.id.trim());
      }
    }

    const newTombstones: PurgedRecordTombstone[] = [
      ...Array.from(groupIdsBeingPurged).map(id => ({ id, type: 'group' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev })),
      ...Array.from(studentIdsBeingPurged).map(id => ({ id, type: 'student' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev })),
      ...Array.from(lessonIdsBeingPurged).map(id => ({ id, type: 'lesson' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev })),
      ...Array.from(setIdsBeingPurged).map(id => ({ id, type: 'lernstudioSet' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev })),
      ...Array.from(paymentIdsBeingPurged).map(id => ({ id, type: 'payment' as const, purgedAt: nowStr, updatedAt: nowMs, originRevision: rev }))
    ];

    applyCascadePurgeTombstonesToAppState(newTombstones);
  }, [applyCascadePurgeTombstonesToAppState, lessons, recentlyDeleted, students]);

  // Lesson operations with session calculation
  const addLesson = useCallback((lessonData: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage'> & { id?: string }, repeatWeeks: number = 1, opts?: { silent?: boolean }): Lesson[] => {
    const targetGroup = groups.find(g => (g.id === lessonData.groupId || (g.name && lessonData.groupId && g.name.trim().toLowerCase() === lessonData.groupId.trim().toLowerCase())) && !g.deleted);
    // Review21: archived = doesn't exist. Every picker filters
    // archived groups/students, but this choke point did not — a
    // stale draft/MCP call created an invisible lesson for them.
    const lessonStudent = lessonData.studentId
      ? students.find(st => st.id === lessonData.studentId)
      : undefined;
    // CROSS A: a DELETED group is filtered out of targetGroup above,
    // so it (and a nonexistent group/student id) slipped past the
    // archived check and created a phantom lesson.
    const groupMissing = Boolean(lessonData.groupId && lessonData.groupId !== 'quick_group' && !targetGroup);
    const studentMissing = Boolean(lessonData.studentId && !lessonStudent);
    if (groupMissing || studentMissing
      || (targetGroup && isArchivedRecord(targetGroup))
      || (lessonStudent && (lessonStudent.deleted || isArchivedRecord(lessonStudent)))) {
      if (!opts?.silent) {
        triggerToast(_t('المجموعة أو الطالب مؤرشف — الحصة لم تُحفظ. استرجعهم الأول لو عايز تضيف حصة.', 'The group or student is archived — the lesson was not saved. Restore them first to add a lesson.', 'Gruppe oder Schüler ist archiviert – Lektion nicht gespeichert.'));
      }
      return [];
    }
    // DiscoveryA: this choke point trusted date/time/duration/repeat
    // from every caller (stale draft, MCP, Boody). An invalid date
    // saved as 'NaN-NaN-NaN' with a success toast and no calendar
    // entry; a corrupt repeatWeeks could mint thousands of lessons.
    const safeDate = normalizeDateToISO(String(lessonData.date || ''));
    const safeTime = normalizeTime(String(lessonData.time || ''));
    if (!safeDate || !/^\d{2}:\d{2}$/.test(safeTime)) {
      if (!opts?.silent) {
        triggerToast(_t('تاريخ أو وقت الحصة غير صالح — الحصة لم تُحفظ.', 'Invalid lesson date or time — the lesson was not saved.', 'Ungültiges Datum oder ungültige Zeit – Lektion nicht gespeichert.'));
      }
      return [];
    }
    const rawDuration = Number(lessonData.durationMinutes);
    lessonData = {
      ...lessonData,
      date: safeDate,
      time: safeTime,
      durationMinutes: Number.isFinite(rawDuration) && rawDuration > 0
        ? Math.min(600, Math.max(1, Math.round(rawDuration)))
        : (targetGroup?.lessonDurationMinutes || 60),
    };
    repeatWeeks = Number.isFinite(repeatWeeks)
      ? Math.min(52, Math.max(1, Math.floor(repeatWeeks)))
      : 1;
    const allLessonsSource = fullLessonsRef.current.length > 0 ? fullLessonsRef.current : lessons;
    const activeLessons = allLessonsSource.filter(l => !l.deleted && l.status !== 'cancelled');
    const groupLessons = activeLessons.filter(l => l.groupId === lessonData.groupId);
    const isPerLesson = isGroupPerLesson(targetGroup);
    const totalSessions = isPerLesson ? 1 : (targetGroup?.sessionCount || 4);

    const createdLessons: Lesson[] = [];
    const baseDate = parseLocalDate(lessonData.date);
    const effectiveRecurrence = lessonData.scheduleRecurrence || targetGroup?.scheduleRecurrence || 'weekly';
    const weekStep = effectiveRecurrence === 'weekly' ? 1 : 2;

    for (let week = 0; week < repeatWeeks; week++) {
      const lessonDate = new Date(baseDate);
      lessonDate.setDate(baseDate.getDate() + (week * 7 * weekStep));
      const dateStr = formatLocalDate(lessonDate);

      // Check if an active non-deleted lesson already exists on this date/time for this target
      const candidate = {
        ...lessonData,
        id: lessonData.id || `probe_${Date.now()}`,
        date: dateStr
      };

      // Review21: a completed lesson at the slot is history — it
      // must not block (or be returned as) a new extra lesson there.
      const existingMatch = activeLessons.find(l =>
        !(l.status === 'completed' && candidate.status !== 'completed')
        && areDuplicateLessons(l, candidate, students));
      if (!existingMatch) {
        const probeLesson: Lesson = {
          ...(lessonData as any),
          id: (week === 0 && lessonData.id) ? lessonData.id : `l_${Date.now()}_${week}_${Math.random().toString(36).substring(2, 6)}`,
          date: dateStr,
          sessionNumber: 1,
          totalSessionsInPackage: totalSessions,
          meetingLink: lessonData.type === 'online'
            ? resolveActiveMeetingLinkForLesson({
                group: targetGroup,
                lesson: { groupId: targetGroup?.id || lessonData.groupId, date: dateStr, time: lessonData.time, meetingLink: lessonData.meetingLink },
                groupWeeklySessions: groupWeeklySessionsRef.current,
                defaultZoomLink: profile.defaultZoomLink
              })
            : undefined,
          locationAddress: lessonData.type === 'offline' ? (lessonData.locationAddress || targetGroup?.address || '') : undefined,
          scheduleRecurrence: effectiveRecurrence,
          biweeklyWeek: getAlternatingWeek(lessonDate)
        };
        const targetStudent = students.find(s => (lessonData.studentId && s.id === lessonData.studentId) || (lessonData.studentName && s.name === lessonData.studentName));
        const resolved = resolveLessonCycleNumber(probeLesson, [...activeLessons, ...createdLessons], {
          group: targetGroup,
          student: targetStudent,
          students
        });

        createdLessons.push(wrapMutation({
          ...probeLesson,
          // UNIFIED numbering (2026-12-11): a new lesson continues from the
          // previous lesson's STORED number, never renumbering existing ones.
          sessionNumber: assignSessionNumberForNewLesson(probeLesson, [...activeLessons, ...createdLessons], {
            group: targetGroup,
            student: targetStudent,
            students
          }),
          totalSessionsInPackage: resolved.totalCycleSessions
        } as Lesson));
      } else {
        // Return existing lesson instead of creating duplicate
        createdLessons.push(existingMatch);
      }
    }

    if (createdLessons.length > 0) {
      const targetStudent = students.find(s => (lessonData.studentId && s.id === lessonData.studentId) || (lessonData.studentName && s.name === lessonData.studentName));
      // Team2 2026-12-22: a manual lesson inserted mid-cycle (extra
      // revision tomorrow, makeup after a cancel) takes the number
      // its neighbours imply and shifts the tail up — assign alone
      // gave it the smallest unused number or a duplicate (Session
      // 3/4 twice). Resequence each created lesson in order, first
      // synchronously so the returned lesson carries its real
      // number, then again on full storage for the tail shift.
      let numberedPreview: Lesson[] = [...activeLessons, ...createdLessons];
      for (const created of createdLessons) {
        numberedPreview = resequenceScheduledLessonsAfterChange(numberedPreview, created, {
          group: targetGroup,
          student: targetStudent,
          students,
          insertShiftUp: true
        });
      }
      for (const created of createdLessons) {
        const fixed = numberedPreview.find(l => l.id === created.id);
        if (fixed && fixed.sessionNumber !== created.sessionNumber) {
          created.sessionNumber = fixed.sessionNumber;
        }
      }
      updateFullLessonsStorage(prev => {
        const existingIds = new Set(prev.map(l => l.id));
        const newOnly = createdLessons.filter(cl => !existingIds.has(cl.id));
        let combined = [...prev, ...newOnly];
        for (const created of createdLessons) {
          combined = resequenceScheduledLessonsAfterChange(combined, created, {
            group: targetGroup,
            student: targetStudent,
            students,
            wrapMutation,
            insertShiftUp: true
          });
        }
        return combined;
      });
      autoSyncEngine.notifyMutation('lessons', createdLessons[0]?.id || 'new');
    }
    if (!opts?.silent && createdLessons.length > 0) {
      triggerToast(_t(
        createdLessons.length > 1
          ? `تم حفظ ${createdLessons.length} حصص ✓ — هتلاقيهم في الجدول`
          : 'تم حفظ الحصة ✓ — هتلاقيها في الجدول',
        createdLessons.length > 1
          ? `Saved ${createdLessons.length} lessons ✓ — find them in the Schedule`
          : 'Saved the lesson ✓ — find it in the Schedule'
      ));
    }
    // Portal auto-update (2026-12-04): a new lesson changes the
    // next-lesson slot (and the cycle numbering) for its student(s).
    if (createdLessons.length > 0) requestPortalRepublish();
    return createdLessons;
  }, [
    _t,
    groups,
    lessons,
    profile,
    students,
    triggerToast,
    updateFullLessonsStorage,
    wrapMutation
  ]);

  const updateLesson = useCallback((id: string, updates: Partial<Lesson>, lessonSnapshot?: Lesson) => {
    const normalizedStudentPaymentsUpdate = updates.studentPayments
      ? normalizeStudentPaymentsForLesson(updates.studentPayments as any, students)
      : undefined;
    const sanitizedUpdates: Partial<Lesson> = {
      ...updates,
      ...(updates.studentPayments
        ? normalizedStudentPaymentsUpdate
          ? { studentPayments: normalizedStudentPaymentsUpdate }
          : {}
        : {})
    };
    if (updates.studentPayments && !normalizedStudentPaymentsUpdate) {
      delete sanitizedUpdates.studentPayments;
    }

    const updater = (allLessons: Lesson[]) => {
      let found = false;
      let targetItem: Lesson | undefined;
      let previousStatus: LessonStatus | undefined;
      let previousDate: string | undefined;
      let previousTime: string | undefined;
      let previousGroupId: string | undefined;
      let previousGroupName: string | undefined;
      // FIX165-A (final review 01 P1): a caller passing
      // isAutoGenerated:true alongside a date/time edit is moving
      // the whole SERIES (MCP change_group_time), not manually
      // rescheduling one lesson — preserve series membership and
      // skip the slot tombstone below. Without this every MCP-moved
      // lesson became a manual makeup and the next UI time change
      // duplicated/stranded the series.
      const isSeriesMove = sanitizedUpdates.isAutoGenerated === true;
      // CROSS165-X1 (neighbour of FIX165-A 01-P1): explicit-edit was
      // value-blind — writing the SAME date/time/status flipped an
      // auto series lesson to manual. An MCP no-op reschedule
      // (explicitly allowed, writes {date: same}) and a ScheduleView
      // save-without-changing poisoned the lesson exactly like the
      // pre-A MCP series move. Only a value that actually changes
      // is an explicit edit; a report write always is (new object).
      // Review21 integrator (CrossA partial): same canonical
      // comparison as lessonPersistenceEngine — a format-variant
      // same value ('19.12.2026' vs ISO, '5:00:00 PM' vs '17:00')
      // is still a no-op, not a manual move.
      const sameDateValue = (a?: string, b?: string) =>
        (normalizeDateToISO(a || '') || a || '') === (normalizeDateToISO(b || '') || b || '');
      const sameTimeValue = (a?: string, b?: string) =>
        (normalizeTime(a) || a || '') === (normalizeTime(b) || b || '');
      const dateChanged = (prevDate?: string) =>
        sanitizedUpdates.date !== undefined && !sameDateValue(sanitizedUpdates.date, prevDate);
      const timeChanged = (prevTime?: string) =>
        sanitizedUpdates.time !== undefined && !sameTimeValue(sanitizedUpdates.time, prevTime);
      const isExplicitFieldEditFor = (prev: Lesson) =>
        !isSeriesMove && (
        (sanitizedUpdates.status !== undefined && sanitizedUpdates.status !== prev.status) ||
        dateChanged(prev.date) ||
        timeChanged(prev.time) ||
        sanitizedUpdates.report !== undefined);
      let updated = allLessons.map(l => {
        if (l.id === id) {
          found = true;
          previousStatus = l.status;
          previousDate = l.date;
          previousTime = l.time;
          previousGroupId = l.groupId;
          previousGroupName = l.groupName;
          // Team10 replacement: a completed lesson cannot be
          // cancelled through the generic update either (cancelLesson
          // choke point already refuses) — strip the status flip so
          // report/payment/numbering stay as taught.
          const effectiveUpdates = l.status === 'completed' && sanitizedUpdates.status === 'cancelled'
            ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
          const nextRaw = {
            ...l,
            ...effectiveUpdates,
            ...(isExplicitFieldEditFor(l) ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = stampFieldTimestamps(l, wrapMutation(nextRaw));
          targetItem = mutated;
          return mutated;
        }
        return l;
      });
      if (!found) {
        const base =
          lessonSnapshot ||
          ((selectedLesson && selectedLesson.id === id)
            ? selectedLesson
            : lessons.find(l => l.id === id));
        if (base) {
          previousStatus = base.status;
          previousDate = base.date;
          previousTime = base.time;
          previousGroupId = base.groupId;
          previousGroupName = base.groupName;
          const effectiveUpdates = base.status === 'completed' && sanitizedUpdates.status === 'cancelled'
            ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
          const nextRaw = {
            ...base,
            ...effectiveUpdates,
            ...(isExplicitFieldEditFor(base) ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = stampFieldTimestamps(base, wrapMutation(nextRaw));
          targetItem = mutated;
          updated.unshift(mutated);
        }
      }

      // Team10 replacement: completed->cancelled was stripped above.
      const effectiveStatusUpdate = previousStatus === 'completed' && updates.status === 'cancelled'
        ? undefined : updates.status;
      const requiresResequence =
        effectiveStatusUpdate === 'cancelled' ||
        (previousStatus === 'cancelled' && Boolean(effectiveStatusUpdate)) ||
        dateChanged(previousDate) ||
        timeChanged(previousTime) ||
        updates.groupId !== undefined ||
        updates.studentId !== undefined;

      // S7-1: moving a projected (l_auto_) lesson off its original slot
      // must tombstone that slot, or the projector recreates the lesson
      // there alongside the moved one. The moved row keeps its id (payment
      // / recording references stay valid); the tombstone is a separate
      // deleted row keyed by the original group+date+time slot.
      if (
        !isSeriesMove &&
        targetItem && previousDate && previousTime &&
        id.startsWith('l_auto_') &&
        (dateChanged(previousDate) || timeChanged(previousTime)) &&
        !updated.some(l => l.deleted && l.groupId === targetItem!.groupId && sameDateValue(l.date, previousDate) && sameTimeValue(l.time, previousTime))
      ) {
        updated = [wrapDeletion({
          ...targetItem,
          id: `${id}__slot_tombstone`,
          date: previousDate,
          time: previousTime,
          status: 'scheduled' as LessonStatus,
          isAutoGenerated: true,
          report: undefined,
          studentPayments: undefined,
          amountPaid: 0,
        } as Lesson), ...updated];
      }

      if (requiresResequence && targetItem) {
        if (updates.groupId !== undefined && previousGroupId && updates.groupId !== previousGroupId) {
          const prevGrp = groups.find(g => g.id === previousGroupId || (previousGroupName && g.name === previousGroupName));
          // Team10 replacement: cancel+group-move frees the number
          // in the OLD group (compact there from the original slot);
          // the new group never consumed it. Plain active move
          // stays sticky as before.
          const cancelGroupMovePivot = previousStatus !== 'cancelled'
            && effectiveStatusUpdate === 'cancelled' && targetItem
            ? { ...targetItem, groupId: previousGroupId, groupName: previousGroupName, date: previousDate || targetItem.date, time: previousTime || targetItem.time }
            : null;
          updated = resequenceScheduledLessonsAfterChange(
            updated,
            cancelGroupMovePivot || { groupId: previousGroupId, groupName: prevGrp?.name || previousGroupName },
            {
              group: prevGrp,
              students,
              wrapMutation
            }
          );
        }

        const targetGroupId = targetItem.groupId;
        const targetStudentId = targetItem.studentId;
        const targetStudentName = targetItem.studentName;
        const grp = groups.find(g => (targetGroupId && g.id === targetGroupId) || (targetItem?.groupName && g.name === targetItem?.groupName));
        const st = students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));

        // CANCEL COMPACTION inverse (2026-12-11): re-activating a cancelled
        // lesson (un-cancel) takes its old number back and shifts the tail
        // back UP by one. A plain reschedule / group move never passes this.
        const isUncancel = previousStatus === 'cancelled' && Boolean(effectiveStatusUpdate) && effectiveStatusUpdate !== 'cancelled';
        // Team10 2026-12-21: cancel+move in one update — compaction
        // runs from the ORIGINAL slot (where the number was freed),
        // not the moved row's new position, or the lessons between
        // the two slots keep a gap and the tail duplicates a number.
        const isCancelMove = previousStatus !== 'cancelled' && effectiveStatusUpdate === 'cancelled'
          && (dateChanged(previousDate) || timeChanged(previousTime)) && Boolean(previousDate);
        const resequencePivot = isCancelMove
          ? { ...targetItem, date: previousDate!, time: previousTime || targetItem.time }
          : targetItem;
        updated = resequenceScheduledLessonsAfterChange(updated, resequencePivot, {
          group: grp,
          student: st,
          students,
          wrapMutation,
          uncancelShiftUp: isUncancel,
          // Team10 replacement: already-cancelled lesson rescheduled
          // / re-cancelled / moved, or cancel+group-move seen from
          // the new group — number already freed, never re-compact
          // from the new slot (corrupted the tail: f1 -> f3).
          suppressCancelCompaction: (previousStatus === 'cancelled'
            && (!effectiveStatusUpdate || effectiveStatusUpdate === 'cancelled'))
            || (previousStatus !== 'cancelled' && effectiveStatusUpdate === 'cancelled'
              && updates.groupId !== undefined && Boolean(previousGroupId)
              && updates.groupId !== previousGroupId)
        });
      }

      return updated;
    };
    const storagePromise = updateFullLessonsStorage(updater);
    if (selectedLesson && selectedLesson.id === id) {
      setSelectedLesson(prev => prev ? { ...prev, ...updates } : null);
    }
    autoSyncEngine.notifyMutation('lessons', id);
    // Portal auto-update (2026-12-04): a lesson edit (time / status /
    // group / student) changes the next-lesson slot and attendance. Also
    // covers late-arriving Grain recordings — the background Grain fetch
    // applies matches through updateLesson.
    requestPortalRepublish();
    return storagePromise;
  }, [groups, lessons, selectedLesson, students, updateFullLessonsStorage, wrapDeletion, wrapMutation]);

  /**
   * Atomically anchors a group's package cycle to a specific lesson & session number
   * against the authoritative full lesson history (never the 60-day RAM window),
   * persists the anchor on the Group, and resequences all active lessons consistently.
   */
  const setLessonSessionNumberAnchor = useCallback((
    lesson: Partial<Lesson>,
    desiredSessionNumber: number,
    targetGroupOverride?: Partial<Group> | null
  ) => {
    if (!lesson || !Number.isFinite(desiredSessionNumber) || desiredSessionNumber < 1) return;
    const fullSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
    const resolvedGroupId = targetGroupOverride?.id || lesson.groupId;
    const liveGroup = resolvedGroupId
      ? groups.find(g => g.id === resolvedGroupId)
      : (lesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupName!.trim().toLowerCase()) : undefined);
    const liveStudent = lesson.studentId
      ? students.find(s => s.id === lesson.studentId)
      : (lesson.studentName ? students.find(s => s.name === lesson.studentName) : undefined);

    const effectiveGroup = liveGroup || (targetGroupOverride as Group | undefined);
    const isPerLesson = isGroupPerLesson(effectiveGroup) || (!effectiveGroup && liveStudent && (liveStudent.paymentPlan === 'per_lesson' || liveStudent.bundleSize === 1));
    const totalCycleSessions = isPerLesson
      ? 1
      : ((effectiveGroup?.sessionCount && effectiveGroup.sessionCount > 1)
          ? effectiveGroup.sessionCount
          : (lesson.totalSessionsInPackage && lesson.totalSessionsInPackage > 1 ? lesson.totalSessionsInPackage : 4));
    const clampedDesired = isPerLesson ? 1 : Math.min(totalCycleSessions, Math.max(1, Math.floor(desiredSessionNumber)));

    let anchoredGroup: Group | undefined = liveGroup;
    if (liveGroup && !isPerLesson) {
      const anchorFields = buildGroupCycleAnchorFields(lesson, clampedDesired, fullSource, {
        group: liveGroup,
        student: liveStudent,
        students
      });
      anchoredGroup = wrapMutation({
        ...liveGroup,
        ...anchorFields
      } as Group);
      setGroups(prev => prev.map(g => (g.id === liveGroup.id ? anchoredGroup! : g)));
      autoSyncEngine.notifyMutation('groups', liveGroup.id);
    }

    updateFullLessonsStorage(allLessons => {
      let updated = [...allLessons];
      let targetIdx = lesson.id ? updated.findIndex(l => l.id === lesson.id) : -1;
      if (targetIdx === -1 && lesson.id) {
        const materialized = wrapMutation({
          ...lesson,
          sessionNumber: clampedDesired,
          totalSessionsInPackage: totalCycleSessions,
          isAutoGenerated: false
        } as Lesson);
        updated = [materialized, ...updated];
        targetIdx = 0;
      } else if (targetIdx !== -1) {
        updated[targetIdx] = stampFieldTimestamps(
          updated[targetIdx],
          wrapMutation({
            ...updated[targetIdx],
            sessionNumber: clampedDesired,
            totalSessionsInPackage: totalCycleSessions
          } as Lesson)
        );
      }

      if (anchoredGroup && !isPerLesson) {
        // Recompute anchor fields against the exact latest storage list inside the queue in case concurrent writes occurred
        const exactAnchorFields = buildGroupCycleAnchorFields(
          targetIdx !== -1 ? updated[targetIdx] : lesson,
          clampedDesired,
          updated,
          { group: anchoredGroup, student: liveStudent, students }
        );
        const queuedAnchoredGroup: Group = { ...anchoredGroup, ...exactAnchorFields };
        // UNIFIED numbering (2026-12-11): this is the ONE explicit manual
        // correction path — it re-derives the anchor lesson and the tail
        // after it from the new anchor, so the correction visibly follows
        // through. Every automatic resequence stays sticky.
        updated = resequenceScheduledLessonsAfterChange(
          updated,
          targetIdx !== -1 ? updated[targetIdx] : lesson,
          { group: queuedAnchoredGroup, student: liveStudent, students, wrapMutation, rederiveFromAnchor: true }
        );
      }
      return updated;
    });

    if (selectedLesson && lesson.id && selectedLesson.id === lesson.id) {
      setSelectedLesson(prev =>
        prev ? { ...prev, sessionNumber: clampedDesired, totalSessionsInPackage: totalCycleSessions } : null
      );
    }
    if (lesson.id) {
      autoSyncEngine.notifyMutation('lessons', lesson.id);
    }
  }, [groups, lessons, selectedLesson, students, updateFullLessonsStorage, wrapMutation]);

  // S7-5: a paid/completed lesson's money lives in payment records +
  // Finance; deleting the row would orphan both (cancelLesson is the path
  // that reverses payment). Safest non-destructive choice: BLOCK the
  // delete and tell the teacher to cancel instead. 0 is never paid.
  const isPaidOrCompletedLesson = (l?: Lesson | null): boolean => {
    if (!l) return false;
    if (l.status === 'completed') return true;
    if (l.paymentStatus === 'paid' && (Number(l.amountPaid) || 0) > 0) return true;
    if ((Number(l.amountPaid) || 0) > 0) return true;
    const entries = [
      ...Object.values(l.studentPayments || {}),
      ...Object.values((l.report?.studentPayments as any) || {}),
    ] as any[];
    return entries.some(e => e && (e.paymentStatus === 'paid' || e.status === 'paid')
      && (Number(e.amountPaid ?? e.amount ?? 0) || 0) > 0);
  };

  const deleteLesson = useCallback((id: string, lessonSnapshot?: Lesson) => {
    // S7-1: a projected lesson has no stored row and may not be selected;
    // the caller's snapshot materializes it as deleted so the slot stays gone.
    const targetLesson = (fullLessonsRef.current || lessons).find(l => l.id === id)
      || (selectedLesson?.id === id ? selectedLesson : null)
      || (lessonSnapshot?.id === id ? lessonSnapshot : null);
    if (isPaidOrCompletedLesson(targetLesson)) {
      triggerToast(_t('لا يمكن حذف حصة مدفوعة أو مكتملة — ألغِ الحصة بدلًا من ذلك لعكس الدفع.', 'A paid/completed lesson cannot be deleted — cancel it instead so the payment is reversed.', 'Eine bezahlte/abgeschlossene Lektion kann nicht gelöscht werden – bitte stattdessen absagen, damit die Zahlung storniert wird.'));
      return Promise.resolve(fullLessonsRef.current || lessons);
    }
    if (targetLesson) {
      auditAutomaticLessonRemoval([targetLesson], 'teacher-delete-lesson');
      setRecentlyDeleted(prev => {
        const next = {
          ...prev,
          lessons: [{ item: targetLesson, deletedAt: new Date().toISOString() }, ...prev.lessons]
        };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next);
        return next;
      });
    }
    const updater = (allLessons: Lesson[]) => {
      let found = false;
      let deletedItem: Lesson | undefined;
      let updated = allLessons.map(l => {
        if (l.id === id) {
          found = true;
          deletedItem = wrapDeletion(l);
          return deletedItem;
        }
        return l;
      });
      if (!found && targetLesson) {
        deletedItem = wrapDeletion(targetLesson);
        updated = [deletedItem, ...updated];
      }
      const baseLesson = targetLesson || deletedItem;
      if (baseLesson && baseLesson.status !== 'cancelled') {
        const targetGroupId = baseLesson.groupId;
        const targetStudentId = baseLesson.studentId;
        const targetStudentName = baseLesson.studentName;
        const grp = groups.find(g => (targetGroupId && g.id === targetGroupId) || (baseLesson.groupName && g.name === baseLesson.groupName));
        const st = students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));
        updated = resequenceScheduledLessonsAfterChange(updated, { ...baseLesson, deleted: true }, {
          group: grp,
          student: st,
          students,
          wrapMutation
        });
      }
      return updated;
    };
    const storagePromise = updateFullLessonsStorage(updater);
    setNotifications(prev => prev.map(n => n.lessonId === id ? wrapDeletion(n) : n));
    if (selectedLesson?.id === id) {
      closeLessonControl();
    }
    refreshCalendarAndDashboard();
    autoSyncEngine.notifyMutation('lessons', id);
    // Portal auto-update (2026-12-04): deleting a lesson changes the
    // next-lesson slot and the attendance counts.
    requestPortalRepublish();
    return storagePromise;
  }, [
    _t,
    groups,
    lessons,
    refreshCalendarAndDashboard,
    selectedLesson,
    students,
    triggerToast,
    updateFullLessonsStorage,
    wrapDeletion,
    wrapMutation
  ]);

  const deleteFutureGroupLessons = useCallback((groupId: string, fromDate: string, currentLessonId?: string, lessonSnapshot?: Lesson) => {
    // Army09 #1 (P2): 'quick_group' is shared by EVERY quick lesson —
    // group-scoped deletion must never run against it.
    if (!groupId || groupId === 'quick_group') return Promise.resolve([] as Lesson[]);
    const grp = groups.find(g => g.id === groupId);
    const futureDeleted: Lesson[] = [];
    const updater = (allLessons: Lesson[]) => {
      let updated = allLessons.map(l => {
        if (l.groupId === groupId && !l.deleted) {
          const isTarget = (currentLessonId && l.id === currentLessonId) || l.date >= fromDate;
          const isModifiable = l.status === 'scheduled' && (!l.report || (!l.report.attendanceStatus && !l.report.teacherNotes));
          // S7-5: never delete a paid/completed row here either.
          if (isTarget && isModifiable && !isPaidOrCompletedLesson(l)) {
            futureDeleted.push(l);
            return wrapDeletion(l);
          }
        }
        return l;
      });
      auditAutomaticLessonRemoval(futureDeleted, 'teacher-delete-future-lessons');
      // S7-1: tombstone the projected slots (incl. the snapshot's own slot
      // when it was never stored) so the projector cannot resurrect them.
      // Horizon: 2 years from fromDate — beyond that the group schedule
      // itself is the thing to change/archive.
      if (grp) {
        const horizon = new Date(`${fromDate}T12:00:00`);
        horizon.setFullYear(horizon.getFullYear() + 2);
        const horizonStr = formatLocalDate(horizon);
        const existingSlots = new Set(updated.filter(l => l.deleted).map(l => `${l.groupId}_${l.date}_${l.time}`));
        const tombstones = buildProjectedSlotTombstones(grp, fromDate, horizonStr)
          .filter(t => !existingSlots.has(`${t.groupId}_${t.date}_${t.time}`))
          .map(t => wrapDeletion(t));
        if (lessonSnapshot && lessonSnapshot.groupId === groupId
          && !updated.some(l => l.id === lessonSnapshot.id)) {
          tombstones.unshift(wrapDeletion({ ...lessonSnapshot, amountPaid: 0, studentPayments: undefined }));
        }
        updated = [...tombstones, ...updated];
      }
      return updated;
    };
    const storagePromise = updateFullLessonsStorage(updater);
    if (selectedLesson && selectedLesson.groupId === groupId && (selectedLesson.id === currentLessonId || selectedLesson.date >= fromDate)) {
      closeLessonControl();
    }
    autoSyncEngine.notifyMutation('lessons', groupId);
    // Portal auto-update (2026-12-04): deleting a group's future lessons
    // changes the next-lesson slot for every student in the group.
    requestPortalRepublish();
    return storagePromise;
  }, [groups, selectedLesson, updateFullLessonsStorage, wrapDeletion]);

  const deleteAllGroupLessons = useCallback((groupId: string, onlyScheduled: boolean = false, lessonSnapshot?: Lesson) => {
    // Army09 #1 (P2): see deleteFutureGroupLessons.
    if (!groupId || groupId === 'quick_group') return Promise.resolve([] as Lesson[]);
    const grp = groups.find(g => g.id === groupId);
    const allDeleted: Lesson[] = [];
    const updater = (allLessons: Lesson[]) => {
      let updated = allLessons.map(l => {
        if (l.groupId === groupId && !l.deleted) {
          // S7-5: paid/completed rows (and their money) are kept even in
          // delete-all; cancel is the reversing path.
          if (isPaidOrCompletedLesson(l)) return l;
          if (onlyScheduled) {
            if (l.status === 'scheduled' && !l.report) {
              allDeleted.push(l);
              return wrapDeletion(l);
            }
            return l;
          }
          allDeleted.push(l);
          return wrapDeletion(l);
        }
        return l;
      });
      auditAutomaticLessonRemoval(allDeleted, 'teacher-delete-all-lessons');
      // S7-1: tombstone projected slots past and future (1y back, 2y
      // forward) so delete-all does not resurrect from the projector.
      if (grp && !onlyScheduled) {
        const today = new Date();
        const from = new Date(today); from.setFullYear(from.getFullYear() - 1);
        const to = new Date(today); to.setFullYear(to.getFullYear() + 2);
        const existingSlots = new Set(updated.filter(l => l.deleted).map(l => `${l.groupId}_${l.date}_${l.time}`));
        const tombstones = buildProjectedSlotTombstones(
          grp, formatLocalDate(from), formatLocalDate(to)
        )
          .filter(t => !existingSlots.has(`${t.groupId}_${t.date}_${t.time}`))
          .map(t => wrapDeletion(t));
        if (lessonSnapshot && lessonSnapshot.groupId === groupId
          && !updated.some(l => l.id === lessonSnapshot.id)) {
          tombstones.unshift(wrapDeletion({ ...lessonSnapshot, amountPaid: 0, studentPayments: undefined }));
        }
        updated = [...tombstones, ...updated];
      }
      return updated;
    };
    const storagePromise = updateFullLessonsStorage(updater);
    if (selectedLesson && selectedLesson.groupId === groupId) {
      closeLessonControl();
    }
    autoSyncEngine.notifyMutation('lessons', groupId);
    // Portal auto-update (2026-12-04): deleting all of a group's lessons
    // changes the next-lesson slot and attendance for its students.
    requestPortalRepublish();
    return storagePromise;
  }, [groups, selectedLesson, updateFullLessonsStorage, wrapDeletion]);

  // In-flight guard for background Grain fetches (one at a time).
  const grainFetchInFlightRef = useRef(false);
  const triggerBackgroundGrainFetchRef = useRef<((options?: { onlyIfRecentUnlinked?: boolean }) => void) | null>(null);

  // Background Grain recording fetch (no timer, no polling): pulls new
  // recordings from Grain and auto-matches them to lessons, reusing the same
  // incremental sync the title picker and the Grain panels use. Called when
  // a lesson is marked completed (saveLessonReport) and once on app init for
  // recent unlinked lessons. Never throws — a failed fetch simply leaves the
  // recordings for the next trigger (or the teacher's manual sync).
  const triggerBackgroundGrainFetch = useCallback((options?: { onlyIfRecentUnlinked?: boolean }): void => {
    if (grainFetchInFlightRef.current) return;
    if (!grainServiceLazy.peek()) {
      // Bundle E: load grainService (and grainSummaryComposer behind
      // it) on demand, then re-run this trigger exactly once.
      void grainServiceLazy.load()
        .then(() => triggerBackgroundGrainFetchRef.current?.(options))
        .catch(() => undefined);
      return;
    }
    let meta: ReturnType<typeof loadGrainIntegrationMeta>;
    try {
      meta = loadGrainIntegrationMeta();
    } catch {
      return;
    }
    if (!meta.connected || !meta.enabled) return;
    const currentLessons =
      fullLessonsRef.current && fullLessonsRef.current.length > 0 ? fullLessonsRef.current : lessons;
    if (options?.onlyIfRecentUnlinked) {
      const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const hasRecentUnlinked = currentLessons.some((l) => {
        if (!l || l.deleted || l.type !== 'online') return false;
        if (l.recordingLink || (l as any).recordingLink2) return false;
        if (l.status !== 'completed' && l.status !== 'scheduled') return false;
        const ms = Date.parse(`${l.date || ''}T${l.time || '00:00'}:00`);
        return Number.isFinite(ms) && ms >= weekAgoMs;
      });
      if (!hasRecentUnlinked) return;
    }
    grainFetchInFlightRef.current = true;
    void syncGrainRecordingsIncrementally({
      lessons: currentLessons,
      groups,
      students,
      onUpdateLesson: updateLesson
    })
      .then(async (result) => {
        // Grain -> YouTube mirror republish (2026-12-05): this fetch may
        // have linked a recording whose mirror landed after the last
        // snapshot publish (the mirror job runs on its own schedule, and
        // a mirror can also appear between the save and this fetch).
        // When any newly matched lesson/recording already has a
        // *complete* mirror, ask for a republish pass — the publisher
        // hook's content-hash dedupe makes it a no-op write when the
        // snapshot did not actually change. Best-effort only: a failed
        // check leaves the next save/cancel to republish. No new
        // listeners, no polling — one one-shot lookup per fetch.
        try {
          if (!result.success) return;
          const matchedIds = result.autoMatchedLessonIds || [];
          if (matchedIds.length === 0) return;
          const ids = new Set<string>();
          for (const rec of result.recordings || []) {
            const linkedId = rec.confirmedLessonId || rec.suggestedLessonId;
            if (linkedId && matchedIds.includes(linkedId) && rec.id) ids.add(rec.id);
          }
          const freshLessons =
            fullLessonsRef.current && fullLessonsRef.current.length > 0
              ? fullLessonsRef.current
              : currentLessons;
          for (const id of collectLessonGrainRecordingIds(
            freshLessons.filter((les) => matchedIds.includes(les.id)),
            matchedIds.length
          )) {
            ids.add(id);
          }
          if (ids.size === 0) return;
          if (await hasAnyRecordingMirror(Array.from(ids))) requestPortalRepublish();
        } catch {
          // Best-effort only; the next save/cancel still republishes.
        }
      })
      .catch(() => undefined)
      .finally(() => {
        grainFetchInFlightRef.current = false;
      });
  }, [groups, lessons, students, updateLesson]);
  triggerBackgroundGrainFetchRef.current = triggerBackgroundGrainFetch;

  // OLD-17: moved up from the timer-engine section below — these must be
  // declared BEFORE saveLessonReport / cancelLesson / performBackup /
  // importBackupFile, which list them in useCallback deps (a dep declared
  // later would throw a TDZ error on every render). Behaviour unchanged.
  const closeLessonControl = useCallback(() => {
    setIsControlModalOpen(false);
    setSelectedLesson(null);
  }, []);

  // Active Running Lesson Timer Engine State
  const activeLessonSessionUpdatedAtRef = useRef<number>((() => {
    const storedTs = initialData['dl_active_lesson_session_updated_at'];
    if (typeof storedTs === 'number' && Number.isFinite(storedTs)) return storedTs;
    const saved = initialData['dl_active_lesson_session'];
    if (saved && typeof saved.updatedAt === 'number') return saved.updatedAt;
    return 0;
  })());

  const [activeLessonSession, setActiveLessonSession] = useState<ActiveLessonSession | null>(() => {
    const saved = initialData['dl_active_lesson_session'];
    if (!saved || typeof saved !== 'object' || !saved.lessonId) return null;
    const allL = initialLessonDeduplication.deduplicated;
    const existing = allL.find(l => l && l.id === saved.lessonId);
    if (!existing || existing.status === 'completed' || existing.status === 'cancelled' || existing.deleted) {
      storage.removeItem('dl_active_lesson_session');
      return null;
    }
    return saved;
  });

  useEffect(() => {
    if (activeLessonSession) {
      storage.setItem('dl_active_lesson_session', activeLessonSession);
    } else {
      storage.removeItem('dl_active_lesson_session');
      clearActiveLessonNotification();
    }
  }, [activeLessonSession]);

  const saveLessonReport = useCallback((
    lessonId: string,
    report: LessonReport,
    packageCount?: number,
    sessionNumber?: number,
    lessonSnapshot?: Lesson
  ) => {
    const targetLesson =
      (fullLessonsRef.current || []).find(l => l.id === lessonId) ||
      lessons.find(l => l.id === lessonId) ||
      (selectedLesson && selectedLesson.id === lessonId ? selectedLesson : undefined) ||
      lessonSnapshot;
    if (!targetLesson) return;

    // Review20 pass3 core #2: never complete a FUTURE lesson at this choke
    // point — it would stamp offline students paid, book Finance income and
    // resequence the cycle for a lesson not yet taught (MCP complete_lesson
    // refuses too; this covers every other caller). Re-saving an already
    // completed lesson whose date was later moved future is also refused:
    // its report stays as stored until the date is corrected.
    const normalizedLessonDate = normalizeDateToISO(String(targetLesson.date || ''));
    if (normalizedLessonDate && normalizedLessonDate > formatLocalDate()) {
      triggerToast(_t('هذه الحصة لم تُدرَّس بعد — لا يمكن حفظ تقريرها قبل موعدها', 'This lesson has not been taught yet — its report cannot be saved before its date', 'Diese Stunde hat noch nicht stattgefunden – der Bericht kann nicht vor ihrem Termin gespeichert werden.'));
      return;
    }

    // Review 2026-12-16 P1: which payment records already contain this
    // lesson NOW, before the modal's follow-up updateLessonPaymentStatus
    // write lands — see resolveSavePrevLessonContribution.
    const paymentRecordIdsContainingLessonAtSaveStart = new Set(
      (fullPaymentsRef.current || [])
        .filter(p => p && !p.deleted && (p.lessonId === lessonId || (p.lessonIds || []).includes(lessonId)))
        .map(p => p.id)
    );

    // P2-12 (re-review 2026-12-01): strip absent students' grades here, at
    // the single choke point — bypass saves (parent-report modal's
    // onSaveReport, history view, blur-saves, StartLessonNow, timeline)
    // call saveLessonReport directly and used to persist unstripped grades.
    // Idempotent: the main form path already strips before calling.
    const reportToStore = stripAbsentStudentGradesFromReport(report);

    // P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): an
    // old saved 'paid' entry with no money and no price behind it is "no
    // price", not a payment — return it to pending at the save choke
    // point, except for a truly free (exempted) lesson. The converted map
    // feeds every consumer below (stored report, normalized top-level
    // map, payment-record updater, student status), so a paid-on-0 entry
    // can no longer create or settle a Finance record either: without
    // this, a 'paid'/0 entry on the cycle's last lesson would create a
    // PaymentRecord marked paid for the full bundle price (initPaid falls
    // back to bundlePrice whenever the entry status is 'paid').
    const isExemptedLesson =
      targetLesson.paymentStatus === 'exempted' ||
      report.paymentStatus === 'exempted';
    const { map: convertedReportPayments } = convertPaidOnZeroEntriesToPending(report.studentPayments as any, isExemptedLesson);
    let reportPaymentsForSave = convertedReportPayments ?? report.studentPayments;
    const { map: convertedStoredPayments } = convertPaidOnZeroEntriesToPending(reportToStore.studentPayments as any, isExemptedLesson);
    let reportToStoreFinal =
      convertedStoredPayments !== reportToStore.studentPayments
        ? { ...reportToStore, studentPayments: convertedStoredPayments as any }
        : reportToStore;

    const targetGroup = groups.find(g => g.id === targetLesson.groupId || (g.name && targetLesson.groupId && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()));
    const targetStudentObj = students.find(s => (targetLesson.studentId && s.id === targetLesson.studentId) || (targetLesson.studentName && s.name === targetLesson.studentName));
    const fullLessonsForCycle = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
    const cycleRes = resolveLessonCycleNumber(targetLesson, fullLessonsForCycle, {
      group: targetGroup,
      student: targetStudentObj,
      students
    });
    const isPerLesson = cycleRes.isPerLesson;
    // Cycle-number stability (2026-12-19, Abdo: "رقم الحصة بتاعت السايكل
    // بيتغير"): completing/saving a report keeps the lesson's STORED
    // number. The chronological resolver (cycleRes) recomputes from the
    // current list, so a cancel/delete/restore/backdated lesson before
    // this one — or a pruned history — silently renumbered the lesson
    // at save time whenever the caller passed no explicit number
    // (ArabicParentReportModal, SessionHistoryView, StartLessonNow,
    // MCP). Same stored-first rule as lessonPersistenceEngine; the
    // resolver is only the fallback inside getLessonSessionNumber for
    // a lesson with no stored number yet.
    const storedSessionNumber = getLessonSessionNumber(targetLesson, fullLessonsForCycle, {
      group: targetGroup,
      student: targetStudentObj,
      students
    });
    const finalSessionNumber = isPerLesson
      ? 1
      : (sessionNumber !== undefined && sessionNumber > 0
          ? sessionNumber
          : storedSessionNumber);
    const updatedTotalSessions = isPerLesson ? 1 : (targetGroup?.sessionCount || packageCount || cycleRes.totalCycleSessions || 4);

    // If the teacher explicitly selected a different session number before saving the report,
    // anchor the group to this lesson so resequenceScheduledLessonsAfterChange preserves it!
    let effectiveTargetGroup = targetGroup;
    if (
      targetGroup &&
      !isPerLesson &&
      sessionNumber !== undefined &&
      sessionNumber > 0 &&
      // Only an explicit change FROM the stored number re-anchors the
      // group. Comparing against the chronological recomputation
      // re-anchored on every save whose stored number legitimately
      // differed from the recomputation, moving the anchor (and with
      // it future projected/assigned numbers) without the teacher
      // touching the number.
      sessionNumber !== storedSessionNumber
    ) {
      const anchorFields = buildGroupCycleAnchorFields(targetLesson, finalSessionNumber, fullLessonsForCycle, {
        group: targetGroup,
        student: targetStudentObj,
        students
      });
      effectiveTargetGroup = wrapMutation({
        ...targetGroup,
        ...anchorFields
      } as Group);
      setGroups(prev => prev.map(g => (g.id === targetGroup.id ? effectiveTargetGroup! : g)));
      autoSyncEngine.notifyMutation('groups', targetGroup.id);
    }

    const finalAmountPaid = report.amountPaid ?? targetLesson.amountPaid;
    const today = formatLocalDate();

    const groupSts = targetLesson.groupId 
      ? students.filter(s => !s.deleted && !isArchivedRecord(s) && s.groupId === targetLesson.groupId)
      : [];

    // Offline auto-paid / report-card paid registers in Finance
    // (2026-12-09): at this single save choke point, an attended student
    // with NO explicit entry on an offline lesson (quick-complete, instant
    // save, parent-report save) gets a paid entry at the per-session fee,
    // and a report saved paid with money taken fills its paid/0 entry with
    // that amount instead of flipping to pending. An explicit pending
    // entry (Abdo marked unpaid) is never overwritten; fee 0 never paid;
    // absent never paid; cancelled never auto-paid.
    {
      const saveTargetStudents = groupSts.length > 0
        ? groupSts
        : (targetStudentObj ? [targetStudentObj] : []);
      const offlineLesson = isEffectivelyOfflineLesson(targetLesson, targetGroup);
      const reportPaidMoney = report.paymentStatus === 'paid' && Number(report.amountPaid) > 0;
      if (targetLesson.status !== 'cancelled' && (offlineLesson || reportPaidMoney) && saveTargetStudents.length > 0) {
        const nextPayments: Record<string, any> = { ...((reportPaymentsForSave as any) || {}) };
        let changed = false;
        saveTargetStudents.forEach(st => {
          const att = report.studentAttendance?.[st.id] || report.attendanceStatus || 'present';
          if (att === 'absent') return;
          // Tenth review P2: a pre-join student was not in this lesson —
          // never stamp them offline-paid for it.
          if (isLessonBeforeStudentJoinedGroup(targetLesson, st, targetLesson.groupId || st.groupId)) return;
          const fee = getStudentCyclePricing(st, targetGroup).pricePerSession || 0;
          const entry: any = nextPayments[st.id];
          const entryStatus = entry ? entry.status || entry.paymentStatus : undefined;
          const entryAmount = Number(entry?.amount ?? entry?.amountPaid ?? 0) || 0;
          if (!entry) {
            const amount = offlineLesson
              ? fee
              : (saveTargetStudents.length === 1 ? Number(report.amountPaid) : fee);
            if (amount > 0) {
              nextPayments[st.id] = { status: 'paid', amount };
              changed = true;
            }
          } else if (
            // N9-L17: an explicit 'pending' entry (Abdo marked unpaid) is
            // NEVER flipped back to 'paid' by this block — only fill
            // entries that are missing or paid-on-0. The old
            // reportPaidMoney clause re-paid it whenever a stale
            // top-level 'paid' rode along with the save.
            (entryStatus === 'paid' && entryAmount <= 0)
          ) {
            const amount = saveTargetStudents.length === 1 && reportPaidMoney
              ? Number(report.amountPaid)
              : fee;
            if (amount > 0) {
              nextPayments[st.id] = { ...entry, status: 'paid', amount };
              changed = true;
            }
          }
        });
        if (changed) {
          reportPaymentsForSave = nextPayments as any;
          reportToStoreFinal = { ...reportToStoreFinal, studentPayments: nextPayments as any };
        }
      }
    }

    // Review22 (money): normalize the TOP-LEVEL paid-on-0 too — the
    // per-student entries were converted above, but a report/lesson
    // stamped paymentStatus 'paid' with amountPaid 0 stayed paid
    // everywhere the top level is read. 0 is never paid; exempted
    // keeps its own status. Applied to the stored report, the
    // lesson row, the student status fallback and the selection.
    const topLevelAmountPaid = report.amountPaid !== undefined ? report.amountPaid : (targetLesson.amountPaid ?? finalAmountPaid);
    const rawTopPaymentStatus = report.paymentStatus !== undefined ? report.paymentStatus : (targetLesson.paymentStatus || 'pending');
    const normalizedTopPaymentStatus = (rawTopPaymentStatus === 'paid' && !(Number(topLevelAmountPaid) > 0) && !isExemptedLesson)
      ? 'pending' as const
      : rawTopPaymentStatus;
    const normalizedReportPaymentStatus = (report.paymentStatus === 'paid' && !(Number(topLevelAmountPaid) > 0) && !isExemptedLesson)
      ? 'pending' as const
      : report.paymentStatus;
    if (reportToStoreFinal.paymentStatus === 'paid' && normalizedTopPaymentStatus === 'pending') {
      reportToStoreFinal = { ...reportToStoreFinal, paymentStatus: 'pending' as const };
    }

    const reportUpdater = (allLessons: Lesson[]) => {
      let found = false;
      const updatedStudentPayments =
        // F-P2-10: never invent a 200 EGP fee for a lesson with no price —
        // unknown amountDue normalizes to 0 ("no fee recorded").
        normalizeStudentPaymentsForLesson(reportPaymentsForSave as any, students, targetLesson.amountDue ?? 0) || {};

      const updated = allLessons.map(l => {
        if (l.id === lessonId) {
          found = true;
          const mutated = wrapMutation({
            ...l,
            status: 'completed',
            isAutoGenerated: false,
            sessionNumber: finalSessionNumber,
            totalSessionsInPackage: updatedTotalSessions,
            // X-P1-2: teacherNotes is teacher-private and must never land in
            // topic — the parent portal reads topic as "what was explained".
            // No explanation saved => keep the previous topic (or none).
            topic: report.arabicTopicsExplained || (l as any).topic,
            paymentStatus: normalizedTopPaymentStatus,
            amountPaid: report.amountPaid !== undefined ? report.amountPaid : (l.amountPaid ?? finalAmountPaid),
            recordingLink: report.recordingLink !== undefined ? report.recordingLink : l.recordingLink,
            recordingLink2: report.recordingLink2 !== undefined ? report.recordingLink2 : l.recordingLink2,
            studentPayments: Object.keys(updatedStudentPayments).length > 0 ? updatedStudentPayments : l.studentPayments,
            report: reportToStoreFinal
          } as Lesson);
          return stampFieldTimestamps(l, mutated);
        }
        return l;
      });

      const withCompleted = !found
        ? [
            stampFieldTimestamps(
              targetLesson,
              wrapMutation({
                ...targetLesson,
                status: 'completed',
                isAutoGenerated: false,
                sessionNumber: finalSessionNumber,
                totalSessionsInPackage: updatedTotalSessions,
                // X-P1-2: teacherNotes is teacher-private and must never land in
                // topic — the parent portal reads topic as "what was explained".
                // No explanation saved => keep the previous topic (or none).
                topic: report.arabicTopicsExplained || (targetLesson as any).topic,
                paymentStatus: normalizedTopPaymentStatus,
                amountPaid: report.amountPaid !== undefined ? report.amountPaid : (targetLesson.amountPaid ?? finalAmountPaid),
                recordingLink: report.recordingLink !== undefined ? report.recordingLink : targetLesson.recordingLink,
                recordingLink2: report.recordingLink2 !== undefined ? report.recordingLink2 : targetLesson.recordingLink2,
                studentPayments: Object.keys(updatedStudentPayments).length > 0 ? updatedStudentPayments : targetLesson.studentPayments,
                report: reportToStoreFinal
              } as Lesson)
            ),
            ...updated
          ]
        : updated;

      const sequenceChanged =
        !found ||
        targetLesson.sessionNumber !== finalSessionNumber ||
        targetLesson.totalSessionsInPackage !== updatedTotalSessions ||
        effectiveTargetGroup !== targetGroup;

      if (!sequenceChanged) {
        return withCompleted;
      }

      const st = students.find(s => (targetLesson.studentId && s.id === targetLesson.studentId) || (targetLesson.studentName && s.name === targetLesson.studentName));
      const completedPivot = withCompleted.find(l => l.id === lessonId);
      return resequenceScheduledLessonsAfterChange(withCompleted, completedPivot, {
        group: effectiveTargetGroup,
        student: st,
        students,
        wrapMutation
      });
    };

    void syncEventQueue.enqueue('lesson_updated', { lessonId, status: 'completed', timestamp: Date.now() })
      .then(ev => { if (!ev.durable) triggerToast(_t('⚠ حدث المزامنة لسه متحفظش على الجهاز — هيتعاد حفظه تلقائياً، متقفليش البرنامج دلوقتي.', '⚠ A sync event is not saved on this device yet — it will retry automatically; keep the app open.')); })
      .catch(() => {}); // R20P2-6
    // DIAG-FLIP (temporary): was the lesson stored, or is this a projected
    // lesson saved via the !found twin-prepend branch?
    const saveWasFound = fullLessonsForCycle.some(l => l && l.id === lessonId);
    diagFlipLog(`SAVE id=${diagFlipShortId(lessonId)} found=${saveWasFound} twin=${!saveWasFound} who=${targetLesson.groupName || targetLesson.studentName || ''}`);
    const lessonUpdatePromise = updateFullLessonsStorage(reportUpdater, 'saveLessonReport');

    // L-D3 (2026-12-08, lesson flip-back): post-write confirmation INSIDE
    // the same queue. A save that lands and is then dropped by a later
    // dedup/merge (e.g. a stale scheduled copy with the same id) must not
    // silently vanish: if the lesson is not completed or its report is
    // gone right after the write resolves, re-apply the SAME updater
    // exactly once through the same queue and warn with what changed.
    // The payment chain below waits on the VERIFIED promise, so it always
    // sees the healed list; Grain fetch + portal republish are untouched
    // (they run independently below).
    const verifiedLessonUpdatePromise = lessonUpdatePromise.then((written) => {
      const lostFields = detectLostLessonSave(fullLessonsRef.current || [], lessonId);
      // DIAG-FLIP (temporary): guard outcome for the flip-back diagnosis.
      if (lostFields.length === 0) {
        diagFlipLog(`GUARD save id=${diagFlipShortId(lessonId)} passed`);
        return written;
      }
      diagFlipLog(`GUARD save id=${diagFlipShortId(lessonId)} LOST fields=${lostFields.join(',')} re-applying-once`);
      console.warn('[lesson-save-guard] saved lesson lost after write, re-applying once', {
        lessonId,
        changedFields: lostFields
      });
      return updateFullLessonsStorage(reportUpdater, 'saveLessonReport-guard-retry').then((rewritten) => {
        // DIAG-FLIP (temporary): did the one retry heal it, or is it
        // still lost (a later writer drops it again)?
        const stillLost = detectLostLessonSave(fullLessonsRef.current || [], lessonId);
        diagFlipLog(`GUARD save id=${diagFlipShortId(lessonId)} retry ${stillLost.length === 0 ? 'HEALED' : `STILL-LOST fields=${stillLost.join(',')}`}`);
        return rewritten;
      });
    });

    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Auto-sync payment records directly into Payments Center (Zahlungszentrum) based on attended lesson cycles
    const absentReversals: { recordId: string; amount: number }[] = [];
    const paymentUpdater = (prevPayments: PaymentRecord[]) => {
      let nextPayments = [...prevPayments];
      const latestLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;

      const targetStudents = groupSts.length > 0
        ? groupSts
        : (targetLesson.studentId
            ? students.filter(s => s.id === targetLesson.studentId)
            : (targetLesson.studentName ? students.filter(s => s.name === targetLesson.studentName) : []));

      if (targetStudents.length > 0) {
        targetStudents.forEach(st => {
          // Check attendance status for student in this lesson
          const stAttendance = report.studentAttendance?.[st.id] || report.attendanceStatus || 'present';
          // Review 2026-12-15 P2-17: absent on a RE-save reverses a
          // lesson that was already billed — skipping left the lesson
          // and its money in the record. Idempotent (lesson removed).
          if (stAttendance === 'absent') {
            const prevEntry: any = targetLesson.studentPayments?.[st.id]
              || (targetLesson.report?.studentPayments as any)?.[st.id];
            const contribution = (prevEntry?.paymentStatus === 'paid' || prevEntry?.status === 'paid')
              ? (Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0)
              : 0;
            const res = applyAbsentLessonPaymentReversal(nextPayments, {
              studentId: st.id,
              lessonId: targetLesson.id,
              lessonDateIso: normalizeDateToISO(targetLesson.date || '') || undefined,
              contribution,
              lessonFee: Number(prevEntry?.amountDue) || 0
            });
            nextPayments = res.payments.map((rec, i) =>
              rec !== nextPayments[i]
                ? ((rec as any).deleted ? wrapDeletion(rec) : wrapMutation(rec))
                : rec);
            if (res.recordId && res.reversedAmount > 0
              && !absentReversals.some(r => r.recordId === res.recordId)) {
              absentReversals.push({ recordId: res.recordId, amount: res.reversedAmount });
            }
            return;
          }

          // Review 2026-12-14 (#3): a group lesson from before this
          // student joined the group is not theirs — never bill a
          // current member for a pre-join lesson's report.
          if (isLessonBeforeStudentJoinedGroup(targetLesson, st, targetLesson.groupId || st.groupId)) return;

          // Determine bundle size and price for student using canonical pricing utility.
          // #3: the LESSON's group prices/scopes this billing — the
          // student's current group must not hijack an old-group lesson.
          const grp = groups.find(g => g.id === (targetLesson.groupId || st.groupId));
          const { cycleLength: bundleSize, amountDue: bundlePrice } = getStudentCyclePricing(st, grp);

          // Format lesson date as DD/MM/YYYY
          const parts = targetLesson.date.split('-');
          const formattedDate = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : targetLesson.date;

          // Get starting session offset for the first cycle
          // Tenth review P1-5: only a paid billing record for THIS
          // lesson's group ends prorating (advance/private/old-group
          // payments must not zero the virtual offset).
          const hasPaidPayments = nextPayments.some(p =>
            p.studentId === st.id && p.status === 'paid' &&
            p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' &&
            (Number(p.amountPaid) || 0) > 0 &&
            (targetLesson.groupId ? p.groupId === targetLesson.groupId : !p.groupId)
          );
          const startSess = grp?.startingSessionNumber || 1;
          const virtualOffset = !hasPaidPayments && bundleSize > 1 && startSess > 1
            ? Math.min(startSess - 1, bundleSize - 1)
            : 0;

          const stPayChoice = reportPaymentsForSave?.[st.id];
          const targetGroupId = targetLesson.groupId || '';

          // Compute how many unbilled lessons this student has right now.
          // Review 2026-12-14 (#3): scope is the TARGET lesson's group
          // (or the private student), bounded by the join date — the
          // old filter used the student's CURRENT group with no join
          // check, so a report save billed pre-join lessons and lessons
          // from another group the student also appears in.
          const paidLessonIds = new Set<string>();
          const otherGroupBilledIds = new Set<string>();
          nextPayments.forEach(p => {
            if (p.studentId !== st.id || p.deleted) return;
            const ids = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])];
            if (p.status === 'paid') ids.forEach(id => paidLessonIds.add(id));
            if (targetGroupId && p.groupId && p.groupId !== targetGroupId) {
              ids.forEach(id => otherGroupBilledIds.add(id));
            }
          });

          const unbilledCompletedLessons = latestLessons.filter(l => {
             if (l.deleted) return false;
             if (l.status !== 'completed' && l.id !== targetLesson.id) return false;

             const inScope = targetGroupId
               ? l.groupId === targetGroupId
               : (!l.groupId && (l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name)));
             if (!inScope) return false;
             if (isLessonBeforeStudentJoinedGroup(l, st, targetGroupId || st.groupId)) return false;
             if (otherGroupBilledIds.has(l.id) && l.id !== targetLesson.id) return false;

             if (paidLessonIds.has(l.id) && l.id !== targetLesson.id) return false;
             const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || (l.id === targetLesson.id ? stAttendance : 'present');
             if (att === 'absent') return false;
             return true;
          });

          // Tenth review P1-3: bound the unbilled set to the TARGET
          // lesson's own cycle. Eight backfilled lessons used to mint
          // ONE record listing all 8 at ONE package price, erasing the
          // second cycle's debt. Earlier/later cycles stay unbilled
          // and surface through calculateDuePaymentCycles chunking.
          const sortedUnbilled = [...unbilledCompletedLessons].sort(compareLessonsChronologically);
          const targetUnbilledIdx = sortedUnbilled.findIndex(l => l.id === targetLesson.id);
          if (bundleSize > 1 && targetUnbilledIdx >= 0 && sortedUnbilled.length > bundleSize) {
            const cycleStart = Math.max(0,
              Math.floor((targetUnbilledIdx + virtualOffset) / bundleSize) * bundleSize - virtualOffset);
            const bounded = sortedUnbilled.slice(
              cycleStart,
              cycleStart + (cycleStart === 0 ? bundleSize - virtualOffset : bundleSize)
            );
            unbilledCompletedLessons.length = 0;
            unbilledCompletedLessons.push(...bounded);
          }

          // GUARD (push 17 — one lesson = one payment record): look for
          // ANY existing record for this student that already contains
          // this lesson — even if already 'paid' — before creating or
          // writing into anything else.
          const alreadyBilledRecord = findAlreadyBilledPaymentRecord(nextPayments, st.id, targetLesson.id);
          const alreadyBilledIndex = alreadyBilledRecord ? nextPayments.indexOf(alreadyBilledRecord) : -1;

          // Find the open payment record cycle for THIS lesson's group.
          // S8-3: never write into a deleted / exempted / advance /
          // exemption record. #3: never hijack another group's open
          // record — the record's group must match the lesson's group
          // (a legacy record with no groupId matches only when its
          // lessons overlap this cycle, or the lesson is private).
          const unbilledIds = new Set(unbilledCompletedLessons.map(l => l.id));
          const foundOpenCycleIndex = nextPayments.findIndex(p => {
            if (p.studentId !== st.id || p.deleted) return false;
            if (p.status === 'paid' || p.status === 'exempted') return false;
            if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption') return false;
            if ((p.lessonDates?.length || 0) >= (p.bundleSize || bundleSize)) return false;
            const recordGroupId = p.groupId || '';
            if (recordGroupId === targetGroupId) return true;
            // A different NAMED group never matches. An unnamed record
            // (legacy) or a private lesson (whose record may carry the
            // student's groupId) matches only on lesson overlap.
            if (recordGroupId && targetGroupId) return false;
            const recIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])];
            return recIds.some(id => unbilledIds.has(id) || id === targetLesson.id);
          });
          // One lesson = one record: when this lesson is already billed
          // in a DIFFERENT record, that record wins over any open cycle.
          // P2-8: only a real BILLING record suppresses the open
          // cycle — an advance/exemption-only match leaves the open
          // cycle (or creation below) free to bill the cycle, with
          // the covered share discounted in those branches.
          const alreadyBilledIsBilling = alreadyBilledIndex >= 0
            && !isAdvanceOrExemptionRecord(nextPayments[alreadyBilledIndex]);
          const openCycleIndex = alreadyBilledIsBilling && alreadyBilledIndex !== foundOpenCycleIndex
            ? -1
            : foundOpenCycleIndex;
          // Covered share = per-session fee x covered lessons in THIS
          // cycle (advance/exemption records), at least the target.
          const coveredCycleCount = (() => {
            if (!(alreadyBilledIndex >= 0 && !alreadyBilledIsBilling)) return 0;
            const coveredIds = new Set<string>();
            nextPayments.forEach(rec => {
              if (rec.studentId !== st.id || rec.deleted || !isAdvanceOrExemptionRecord(rec)) return;
              (rec.lessonIds || []).forEach(id => coveredIds.add(id));
              if (rec.lessonId) coveredIds.add(rec.lessonId);
            });
            const targetCycle = resolveLessonCycleNumber(targetLesson, latestLessons, { group: grp, student: st, students }).cycleIndex;
            const count = latestLessons.filter(l =>
              l && !l.deleted && l.status === 'completed' && coveredIds.has(l.id)
              && resolveLessonCycleNumber(l, latestLessons, { group: grp, student: st, students }).cycleIndex === targetCycle
            ).length;
            return Math.max(1, count);
          })();
          const coveredOnlyShare = coveredCycleCount > 0 && bundleSize > 0
            ? Math.round((bundlePrice / bundleSize) * coveredCycleCount * 100) / 100
            : 0;
          
          const reachedBundleSize = 
            (bundleSize > 1 && (finalSessionNumber >= bundleSize || finalSessionNumber % bundleSize === 0)) ||
            ((unbilledCompletedLessons.length + virtualOffset) >= bundleSize) ||
            unbilledCompletedLessons.some(l => l.sessionNumber && bundleSize > 1 && (l.sessionNumber >= bundleSize || l.sessionNumber % bundleSize === 0));
          const isPayingNow = stPayChoice?.amount !== undefined && stPayChoice.amount > 0;

          if (!reachedBundleSize && !isPayingNow) {
            // DO NOT CREATE PAYMENT RECORD
            return;
          }

          const formattedDateWithSession = `${formattedDate} (Session ${finalSessionNumber}/${bundleSize})`;

          // Helper to format date
          const formatSingleDate = (d: string) => {
            const pts = d.split('-');
            return pts.length === 3 ? `${pts[2]}/${pts[1]}/${pts[0]}` : d;
          };

          // Review 2026-12-14 (#2/#3): a virtual/missing session slot
          // may borrow a real lesson's DATE only when that lesson is a
          // completed, attended, in-scope, post-join lesson dated no
          // later than this report's lesson — never a scheduled,
          // cancelled, absent, pre-join or next-cycle lesson.
          const findVirtualDateLesson = (sessionNum: number) => latestLessons.find(l => {
            if (!l || l.deleted || l.status !== 'completed') return false;
            if (l.sessionNumber !== sessionNum || l.id === targetLesson.id) return false;
            const inScope = targetGroupId
              ? l.groupId === targetGroupId
              : (!l.groupId && l.studentId === st.id);
            if (!inScope) return false;
            if (isLessonBeforeStudentJoinedGroup(l, st, targetGroupId || st.groupId)) return false;
            const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
            if (att === 'absent') return false;
            const lessonIso = normalizeDateToISO(l.date || '') || '';
            const targetIso = normalizeDateToISO(targetLesson.date || '') || '';
            return !!lessonIso && (!targetIso || lessonIso <= targetIso);
          });

          // #1: prorated first-cycle due for a record being written —
          // only auto-created cycle records (or a record sitting at the
          // full package price) are re-priced; a teacher-set custom
          // amount on a Finance record is left alone.
          const proratedDueForRecord = (record: PaymentRecord, realLessonIds: string[]): number | null => {
            const prorated = computeProratedFirstCycleAmountDue(
              bundlePrice, bundleSize, virtualOffset,
              realLessonIds.filter(id => id && !id.startsWith('virtual_')).length
            );
            if (prorated === null) return null;
            const isAutoRecord = record.paymentType === 'package_bundle'
              || /^(Paket|Zahlungszyklus)\b/.test(record.notes || '');
            return isAutoRecord || (Number(record.amountDue) || 0) >= bundlePrice ? prorated : null;
          };

          if (openCycleIndex >= 0) {
            // Update existing open payment cycle
            const currentRec = nextPayments[openCycleIndex];
            const existingDates = currentRec.lessonDates || [];
            const existingIds = currentRec.lessonIds || [];

            const updatedDates = [...existingDates];
            const updatedIds = [...existingIds];

            if (!updatedIds.includes(targetLesson.id)) {
              updatedIds.push(targetLesson.id);
            }

            // Generate virtual dates for the first cycle if needed
            if (virtualOffset > 0) {
              for (let i = 1; i <= virtualOffset; i++) {
                const matchedLesson = findVirtualDateLesson(i);
                const pastDate = matchedLesson?.date || calculateEstimatedPastDate(targetLesson.date, i, finalSessionNumber, grp?.scheduleDays);
                // R1-21: no matched lesson => the date is estimated, mark it so Finance never shows it as a real lesson date.
                const vLabel = formatPaymentLessonDateLabel(pastDate, i, bundleSize, !matchedLesson);
                if (!updatedDates.includes(vLabel)) {
                  updatedDates.push(vLabel);
                }
              }
            }

            // Add all unbilled completed lessons
            if (reachedBundleSize) {
              unbilledCompletedLessons.forEach(l => {
                const lDate = l.date.split('-').length === 3 ? `${l.date.split('-')[2]}/${l.date.split('-')[1]}/${l.date.split('-')[0]}` : l.date;
                const sess = l.id === targetLesson.id ? finalSessionNumber : (l.sessionNumber || 1);
                const formattedLDate = `${lDate} (Session ${sess}/${bundleSize})`;
                if (!updatedIds.includes(l.id)) updatedIds.push(l.id);
                if (!updatedDates.includes(formattedLDate)) updatedDates.push(formattedLDate);
              });
              if (!updatedDates.includes(formattedDateWithSession)) {
                updatedDates.push(formattedDateWithSession);
              }

              // Fill missing sessions so the record has all bundleSize sessions with real past dates
              if (updatedDates.length < bundleSize) {
                const existingNums = new Set<number>();
                updatedDates.forEach(d => {
                  const m = d.match(/Session (\d+)\//);
                  if (m) existingNums.add(parseInt(m[1], 10));
                });
                for (let i = 1; i <= bundleSize; i++) {
                  if (!existingNums.has(i)) {
                    const matchedLesson = findVirtualDateLesson(i);
                    const pastDate = matchedLesson?.date || calculateEstimatedPastDate(targetLesson.date, i, finalSessionNumber, grp?.scheduleDays);
                    // R1-21: no matched lesson => the date is estimated, mark it so Finance never shows it as a real lesson date.
                    const vLabel = formatPaymentLessonDateLabel(pastDate, i, bundleSize, !matchedLesson);
                    updatedDates.push(vLabel);
                  }
                }
                updatedDates.sort((a, b) => {
                  const na = parseInt(a.match(/Session (\d+)\//)?.[1] || '0', 10);
                  const nb = parseInt(b.match(/Session (\d+)\//)?.[1] || '0', 10);
                  return na - nb;
                });
              }
            } else {
              if (!updatedDates.includes(formattedDateWithSession)) {
                updatedDates.push(formattedDateWithSession);
              }
            }

            // F-P2-11: accumulate — swap THIS lesson's previous share out
            // for the new amount instead of replacing the cycle's collected
            // total. A Finance-paid partial (e.g. 1200 of 2400) is never
            // regressed by a later report save, and re-saving the same
            // report is a no-op. The previous share counts only when this
            // lesson is already inside the record; the status is derived
            // from the amounts, never from the status the report asked for
            // (F-P1-4). An exempted record is never re-billed here.
            const prevEntry: any = targetLesson.studentPayments?.[st.id]
              || (targetLesson.report?.studentPayments as any)?.[st.id];
            const lessonAlreadyInRecord = (currentRec.lessonIds || []).includes(targetLesson.id)
              || currentRec.lessonId === targetLesson.id;
            let prevLessonContribution = lessonAlreadyInRecord
              && (prevEntry?.paymentStatus === 'paid' || prevEntry?.status === 'paid')
              ? (Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0)
              : 0;
            const newLessonAmount = stPayChoice?.status === 'paid' && !(stPayChoice.amount > 0)
              ? (bundlePrice / Math.max(1, bundleSize))
              : stPayChoice?.amount !== undefined
                ? stPayChoice.amount
                : prevLessonContribution;
            // Review 2026-12-16 P1: a record that gained this lesson
            // after the save started already holds its money (the
            // modal's updateLessonPaymentStatus write) — swap, don't add.
            if (lessonAlreadyInRecord) {
              prevLessonContribution = resolveSavePrevLessonContribution(
                prevLessonContribution,
                paymentRecordIdsContainingLessonAtSaveStart.has(currentRec.id),
                newLessonAmount,
                currentRec.amountPaid || 0
              );
            }
            // #1: a prorated first cycle (started mid-package) is due
            // only for its real lessons — an auto record minted at the
            // full price, or at an early partial prorate, is re-priced
            // to the real lessons now in the record.
            const recDue = proratedDueForRecord(currentRec, updatedIds)
              ?? (currentRec.amountDue || bundlePrice);
            // P2-8: advance/exemption-covered lesson joining an open
            // cycle record discounts its share — never billed twice.
            const recDiscount = Number(currentRec.discountAmount || 0)
              + (lessonAlreadyInRecord ? 0 : coveredOnlyShare);
            const curPaid = currentRec.status === 'exempted'
              ? (currentRec.amountPaid || 0)
              : applyLessonPaymentToRecord(currentRec.amountPaid || 0, prevLessonContribution, newLessonAmount);
            const curStatus = currentRec.status === 'exempted'
              ? currentRec.status
              : derivePaymentRecordStatus(curPaid, recDue, recDiscount);

            const updatedRecord: PaymentRecord = wrapMutation({
              ...currentRec,
              groupId: targetLesson.groupId || currentRec.groupId || st.groupId || '',
              groupName: grp?.name || targetLesson.groupName || 'Gruppe',
              bundleSize: currentRec.bundleSize || bundleSize,
              amountDue: recDue,
              amountPaid: curPaid,
              discountAmount: recDiscount > 0 ? recDiscount : currentRec.discountAmount,
              remainingBalance: computePaymentRemainingBalance(recDue, curPaid, recDiscount),
              dueDate: targetLesson.date,
              lessonIds: updatedIds,
              lessonDates: updatedDates,
              status: curStatus,
              paidDate: curStatus === 'paid' ? today : currentRec.paidDate,
              // Pass5 core #3: maintain paymentHistory like every other
              // collection path — the delta collected at report time
              // lands today, the prior collected sum keeps its dates
              // (legacy no-history records seed on paidDate/dueDate).
              paymentHistory: appendPaymentHistory(currentRec, currentRec.amountPaid || 0, round2(curPaid - (currentRec.amountPaid || 0)), today),
              notes: `Paket (${updatedDates.length}/${currentRec.bundleSize || bundleSize} Lektionen)`
            } as PaymentRecord);

            nextPayments[openCycleIndex] = updatedRecord;
          } else if (alreadyBilledIsBilling) {
            // GUARD (push 17): this lesson is already billed — update the
            // existing record in place with the same accumulate math as the
            // open branch (a plain re-save is a no-op: the lesson's previous
            // share is swapped out for the same new amount). Never mint a
            // second record for the same lesson. An exempted record is never
            // re-billed: it is left untouched and no record is created.
            const billedRec = nextPayments[alreadyBilledIndex];
            // Tenth review P1-2: an advance-credit record containing
            // this lesson is not its billing — a report re-save must
            // never rewrite its amounts/status/bundleSize.
            if (billedRec.status !== 'exempted' && billedRec.paymentType !== 'advance_payment') {
              const prevEntry: any = targetLesson.studentPayments?.[st.id]
                || (targetLesson.report?.studentPayments as any)?.[st.id];
              let prevLessonContribution = (prevEntry?.paymentStatus === 'paid' || prevEntry?.status === 'paid')
                ? (Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0)
                : 0;
              const newLessonAmount = stPayChoice?.status === 'paid' && !(stPayChoice.amount > 0)
                ? (bundlePrice / Math.max(1, bundleSize))
                : stPayChoice?.amount !== undefined
                  ? stPayChoice.amount
                  : prevLessonContribution;
              // Review 2026-12-16 P1: first offline save — the record
              // was created by the modal's updateLessonPaymentStatus
              // write after this save started and already holds the
              // share; swapping keeps 400 at 400 instead of 800.
              prevLessonContribution = resolveSavePrevLessonContribution(
                prevLessonContribution,
                paymentRecordIdsContainingLessonAtSaveStart.has(billedRec.id),
                newLessonAmount,
                billedRec.amountPaid || 0
              );
              const mergedIds = [...(billedRec.lessonIds || [])];
              if (!mergedIds.includes(targetLesson.id)) mergedIds.push(targetLesson.id);
              // #1: heal a full-price auto record for a prorated first
              // cycle on re-save; #30: heal a missing bundleSize.
              // Review 2026-12-16 P1: the concurrent toggle record is a
              // single-lesson record (due = one share); healing its
              // bundleSize below without healing the due would settle
              // the whole cycle at that one share.
              const billedDue = !paymentRecordIdsContainingLessonAtSaveStart.has(billedRec.id) && bundleSize > 1
                && mergedIds.filter(id => id && !id.startsWith('virtual_')).length <= 1
                ? (computeProratedFirstCycleAmountDue(
                    bundlePrice, bundleSize, virtualOffset,
                    mergedIds.filter(id => id && !id.startsWith('virtual_')).length
                  ) ?? bundlePrice)
                : (proratedDueForRecord(billedRec, mergedIds)
                  ?? (billedRec.amountDue || bundlePrice));
              const billedDiscount = Number(billedRec.discountAmount || 0);
              const billedPaid = applyLessonPaymentToRecord(billedRec.amountPaid || 0, prevLessonContribution, newLessonAmount);
              const billedStatus = derivePaymentRecordStatus(billedPaid, billedDue, billedDiscount);
              nextPayments[alreadyBilledIndex] = wrapMutation({
                ...billedRec,
                bundleSize: billedRec.bundleSize || bundleSize,
                amountDue: billedDue,
                amountPaid: billedPaid,
                remainingBalance: computePaymentRemainingBalance(billedDue, billedPaid, billedDiscount),
                status: billedStatus,
                lessonIds: mergedIds,
                // Keep the original paid date: a re-save must not make the
                // payment look freshly paid.
                paidDate: billedStatus === 'paid' ? (billedRec.paidDate || today) : billedRec.paidDate,
                // Pass5 core #3: history follows the amount delta — a
                // plain re-save (delta 0) keeps the original dates.
                paymentHistory: appendPaymentHistory(billedRec, billedRec.amountPaid || 0, round2(billedPaid - (billedRec.amountPaid || 0)), today)
              } as PaymentRecord);
            }
          } else if (coveredOnlyShare > 0 && reachedBundleSize
            && unbilledCompletedLessons.every(l => l.id === targetLesson.id)) {
            // P2-8 guard: every other cycle lesson is already
            // advance/exemption-covered — creating a record here
            // would bill the covered cycle again.
            return;
          } else {
            // Create a brand new payment cycle record for student.
            // S8-3: the collected amount is the ENTRY's amount — a paid
            // entry for one lesson must not settle the whole bundle, and
            // a paid entry with 0 collected stays pending (0 never paid).
            const initPaid = Math.max(0, Number(stPayChoice?.amount ?? (stPayChoice as any)?.amountPaid ?? 0) || 0);
            
            const initialIds = [targetLesson.id];
            const initialDates: string[] = [];

            if (virtualOffset > 0) {
              for (let i = 1; i <= virtualOffset; i++) {
                const matchedLesson = findVirtualDateLesson(i);
                const pastDate = matchedLesson?.date || calculateEstimatedPastDate(targetLesson.date, i, finalSessionNumber, grp?.scheduleDays);
                // R1-21: no matched lesson => the date is estimated, mark it so Finance never shows it as a real lesson date.
                const vLabel = formatPaymentLessonDateLabel(pastDate, i, bundleSize, !matchedLesson);
                initialDates.push(vLabel);
              }
            }

            if (reachedBundleSize) {
              unbilledCompletedLessons.forEach(l => {
                const lDate = l.date.split('-').length === 3 ? `${l.date.split('-')[2]}/${l.date.split('-')[1]}/${l.date.split('-')[0]}` : l.date;
                const sess = l.id === targetLesson.id ? finalSessionNumber : (l.sessionNumber || 1);
                const formattedLDate = `${lDate} (Session ${sess}/${bundleSize})`;
                if (!initialIds.includes(l.id)) initialIds.push(l.id);
                if (!initialDates.includes(formattedLDate)) {
                  initialDates.push(formattedLDate);
                }
              });
              if (!initialDates.includes(formattedDateWithSession)) {
                initialDates.push(formattedDateWithSession);
              }

              if (initialDates.length < bundleSize) {
                const existingNums = new Set<number>();
                initialDates.forEach(d => {
                  const m = d.match(/Session (\d+)\//);
                  if (m) existingNums.add(parseInt(m[1], 10));
                });
                for (let i = 1; i <= bundleSize; i++) {
                  if (!existingNums.has(i)) {
                    const matchedLesson = findVirtualDateLesson(i);
                    const pastDate = matchedLesson?.date || calculateEstimatedPastDate(targetLesson.date, i, finalSessionNumber, grp?.scheduleDays);
                    // R1-21: no matched lesson => the date is estimated, mark it so Finance never shows it as a real lesson date.
                    const vLabel = formatPaymentLessonDateLabel(pastDate, i, bundleSize, !matchedLesson);
                    initialDates.push(vLabel);
                  }
                }
                initialDates.sort((a, b) => {
                  const na = parseInt(a.match(/Session (\d+)\//)?.[1] || '0', 10);
                  const nb = parseInt(b.match(/Session (\d+)\//)?.[1] || '0', 10);
                  return na - nb;
                });
              }
            } else {
              initialDates.push(formattedDateWithSession);
            }

            // Review 2026-12-14 (#1): a first cycle that started
            // mid-package (e.g. session 3/4, two real lessons) is
            // prorated to its real lessons even when the cycle is
            // complete — the old `reachedBundleSize ? bundlePrice`
            // made the prorate unreachable exactly at cycle end and
            // billed the full package after 2 lessons.
            const actualCount = initialIds.filter(id => id && !id.startsWith('virtual_')).length;
            const adjustedAmountDue = computeProratedFirstCycleAmountDue(bundlePrice, bundleSize, virtualOffset, actualCount)
              ?? bundlePrice;

            // P2-8: a covered-only lesson discounts its share of the
            // new cycle record; the record itself is NOT exempted
            // wholesale for one exempt/advance lesson.
            const initStatus = stPayChoice?.status === 'exempted' && coveredOnlyShare === 0
              ? 'exempted'
              : derivePaymentRecordStatus(initPaid, adjustedAmountDue, coveredOnlyShare);
            const newRecord: PaymentRecord = wrapMutation({
              id: `pay_cycle_${st.id}_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
              studentId: st.id,
              studentName: st.name,
              groupId: targetLesson.groupId || st.groupId || '',
              groupName: grp?.name || targetLesson.groupName || 'Gruppe',
              bundleSize: bundleSize,
              amountDue: adjustedAmountDue,
              amountPaid: initPaid,
              discountAmount: coveredOnlyShare > 0 ? coveredOnlyShare : undefined,
              remainingBalance: computePaymentRemainingBalance(adjustedAmountDue, initPaid, coveredOnlyShare),
              dueDate: targetLesson.date,
              paidDate: initStatus === 'paid' ? today : undefined,
              // Pass5 core #3: seed history with today's collection
              // (empty when nothing was collected — 0 is never paid).
              paymentHistory: appendPaymentHistory({} as PaymentRecord, 0, initPaid, today),
              status: initStatus,
              lessonIds: initialIds,
              lessonDates: initialDates,
              paymentType: bundleSize > 1 ? 'package_bundle' : 'lesson_fee',
              
              notes: `Zahlungszyklus (${bundleSize}er Paket)`,
              createdAt: new Date().toISOString()
            } as PaymentRecord);
            nextPayments.unshift(newRecord);
          }

        });
      }

      return nextPayments;
    };

    // M27 (2026-12-06): the payment write is chained after the lesson
    // write with one retry + a toast — the old fire-and-forget dropped
    // the payment update whenever storage failed, leaving a saved report
    // with no payment record. L-D3: chained after the VERIFIED lesson
    // write, so payments are computed from the healed list.
    verifiedLessonUpdatePromise.then(
      () => {
        updateFullPaymentsStorage(paymentUpdater)
          .catch(() => updateFullPaymentsStorage(paymentUpdater))
          .catch(() => triggerToast(_t('تعذّر حفظ بيانات الدفع — أعد فتح التقرير واحفظه مجدداً.', 'Could not save the payment data — reopen the report and save it again.', 'Die Zahlungsdaten konnten nicht gespeichert werden – bitte den Bericht erneut öffnen und speichern.')))
          .then(() => {
            // P2-17: reverse the absent lesson's share out of Finance
            // income (once — absentReversals is deduped by record).
            absentReversals.forEach(r => {
              const linked = (financeTransactions || []).filter(tx =>
                !tx.deleted && tx.type === 'income' && tx.relatedPaymentId === r.recordId);
              planIncomeReversal(linked.map(tx => ({ id: tx.id, amount: tx.amount })), r.amount)
                .forEach(a => {
                  if (a.action === 'delete') deleteFinanceTransaction(a.id);
                  else if (typeof a.amount === 'number') updateFinanceTransaction(a.id, { amount: a.amount });
                });
            });
            autoSyncEngine.notifyMutation('payments', lessonId);
          });
      },
      () => triggerToast(_t('تعذّر حفظ التقرير — حاول مجدداً.', 'Could not save the report — try again.', 'Der Bericht konnte nicht gespeichert werden – bitte erneut versuchen.'))
    );

    // Update students payment status in state
    setStudents(prev => prev.map(s => {
      if (s.deleted || isArchivedRecord(s)) return s;
      const isGroupMember = targetLesson.groupId && s.groupId === targetLesson.groupId;
      const isIndividual = targetLesson.studentId ? s.id === targetLesson.studentId : (!!targetLesson.studentName && s.name === targetLesson.studentName);

      if (isGroupMember || isIndividual) {
        const stPayChoice = reportPaymentsForSave?.[s.id];
        // If it's a group member, only set paid if this student specifically has paid in stPayChoice
        const newStatus = isGroupMember
          ? (stPayChoice?.status || 'pending')
          : (stPayChoice?.status || normalizedReportPaymentStatus || s.paymentStatus || 'pending');
        return wrapMutation({
          ...s,
          paymentStatus: newStatus
        } as Student);
      }
      return s;
    }));

    const isCycleEnd = (updatedTotalSessions > 1 && (finalSessionNumber >= updatedTotalSessions || finalSessionNumber % updatedTotalSessions === 0));
    if (isCycleEnd) {
      const packageTitle = targetLesson.groupName || targetLesson.studentName || targetLesson.title;
      const notifMsg = `اكتملت دورة الحصص (السايكل): الحصة ${finalSessionNumber} من ${updatedTotalSessions} اكتملت لـ ${packageTitle}. السايكل اكتمل ومطلوب السداد.`;
      
      addAppNotification('⚠️ السايكل اكتملت ومستحق السداد', notifMsg, 'payment', { 
        lessonId,
        groupId: targetLesson.groupId,
        studentId: targetLesson.studentId
      });
    }

    if (selectedLesson && selectedLesson.id === lessonId) {
      setSelectedLesson(prev => prev ? {
        ...prev,
        status: 'completed',
        sessionNumber: finalSessionNumber,
        totalSessionsInPackage: updatedTotalSessions,
        paymentStatus: normalizedTopPaymentStatus,
        amountPaid: report.amountPaid !== undefined ? report.amountPaid : (prev.amountPaid ?? finalAmountPaid),
        report
      } : null);
    }

    if (activeLessonSession && activeLessonSession.lessonId === lessonId) {
      const clearedAt = bumpSettingsTimestamp();
      activeLessonSessionUpdatedAtRef.current = clearedAt;
      storage.setItem('dl_active_lesson_session_updated_at', clearedAt);
      setActiveLessonSession(null);
      clearActiveLessonNotification();
      storage.removeItem('dl_active_lesson_session');
      bumpSyncRevision();
    }

    // Lesson completed: fetch Grain recordings in the background so the
    // recording (and its title options) are already there when the teacher
    // opens the report — no manual Grain sync needed.
    triggerBackgroundGrainFetch();

    // Lesson saved: the parent portal snapshot is republished from here
    // (2026-11-30 P0 — snapshots publish ONLY on lesson save / cancel, no
    // periodic pass). Debounced ~5s inside the publisher hook.
    requestPortalRepublish();

    /* confetti removed */
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
  }, [
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    addAppNotification,
    bumpSettingsTimestamp,
    bumpSyncRevision,
    deleteFinanceTransaction,
    financeTransactions,
    fullLessonsRef,
    groups,
    lessons,
    selectedLesson,
    setActiveLessonSession,
    setGroups,
    setSelectedLesson,
    setStudents,
    students,
    triggerBackgroundGrainFetch,
    triggerToast,
    updateFinanceTransaction,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapDeletion,
    wrapMutation
  ]);

  // F-P1-5: reverse the income transaction(s) linked to a payment record.
  // Consumes `amountToReverse` from the linked transactions, newest first:
  // a transaction fully covered by the reversal is soft-deleted (so the
  // account balance is recomputed without it by deleteFinanceTransaction),
  // a partly-covered one is shrunk by the rest. Any amount with no linked
  // transaction simply has no money to reverse here — e.g. cash that entered
  // through a multi-record FIFO advance whose transaction is linked to
  // another record; that case is reported, not guessed at.
  // OLD-17: memoized — recordPayment, cancelLesson and
  // updateLessonPaymentStatus list it in their useCallback deps.
  const reverseRecordIncomeTransactions = useCallback((paymentRecordId: string, amountToReverse: number, extraRelatedId?: string) => {
    const linked = (financeTransactions || []).filter(tx =>
      !tx.deleted && tx.type === 'income' &&
      (tx.relatedPaymentId === paymentRecordId || (extraRelatedId !== undefined && tx.relatedPaymentId === extraRelatedId))
    );
    const actions = planIncomeReversal(linked.map(tx => ({ id: tx.id, amount: tx.amount })), amountToReverse);
    actions.forEach(a => {
      if (a.action === 'delete') {
        deleteFinanceTransaction(a.id);
      } else if (a.action === 'update' && typeof a.amount === 'number') {
        updateFinanceTransaction(a.id, { amount: a.amount });
      }
    });
  }, [deleteFinanceTransaction, financeTransactions, updateFinanceTransaction]);

  const cancelLesson = useCallback((lessonId: string, notes?: string, lessonSnapshot?: Lesson) => {
    // F-P1-5(c): snapshot the lesson BEFORE it is sealed as cancelled, so
    // its paid share can be reversed from the payment records and Finance
    // below. (The lesson updater itself runs async in the storage queue.)
    const cancelTarget = (fullLessonsRef.current || []).find(l => l.id === lessonId)
      || lessons.find(l => l.id === lessonId)
      || (selectedLesson?.id === lessonId ? selectedLesson : null)
      // Outside quick-cancel (2026-12-08): Home can show a PROJECTED
      // lesson that has no stored row yet and is not selected. Without
      // the shown snapshot this cancel silently no-opped (updater found
      // nothing and had no twin to prepend), while cancelling from
      // inside the modal worked via selectedLesson.
      || (lessonSnapshot?.id === lessonId ? lessonSnapshot : null);
    // Team10 2026-12-21: choke-point guard (UI/executor already hide
    // or refuse these, direct Boody/quick-cancel callers did not).
    // Re-cancelling stripped the report again and re-ran payment
    // reversal; cancelling a COMPLETED lesson wiped its grades and
    // reversed its payment; cancelling a DELETED row reversed money
    // for a lesson already in the trash. The stored row decides —
    // a stale scheduled snapshot cannot cancel a completed lesson.
    if (cancelTarget && (cancelTarget.deleted
      || cancelTarget.status === 'cancelled'
      || cancelTarget.status === 'completed')) {
      return;
    }
    void syncEventQueue.enqueue('session_cancelled', { lessonId, notes, timestamp: Date.now() })
      .then(ev => { if (!ev.durable) triggerToast(_t('⚠ حدث إلغاء الحصة لسه متحفظش على الجهاز — هيتعاد حفظه تلقائياً، متقفليش البرنامج دلوقتي.', '⚠ The cancellation sync event is not saved on this device yet — it will retry automatically; keep the app open.')); })
      .catch(() => {}); // R20P2-6
    // Per payment record containing this lesson: how much of the record's
    // collected money belongs to this lesson, and whether the record covers
    // only this lesson (then the debt dies with it).
    const cancelPaymentReversals: { recordId: string; contribution: number; singleLesson: boolean; lessonFee: number; advanceOnly?: boolean }[] = [];
    if (cancelTarget) {
      const cancelPaymentSources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
      cancelPaymentSources.forEach(p => {
        if (!p || p.deleted) return;
        if (!(p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId)))) return;
        // Tenth review P1-2: cancelling a lesson linked to advance
        // credit only frees the credit (unlink) — the advance cash was
        // not refunded, so never delete/shrink/reverse the record.
        if (p.paymentType === 'advance_payment') {
          cancelPaymentReversals.push({ recordId: p.id, contribution: 0, singleLesson: false, lessonFee: 0, advanceOnly: true });
          return;
        }
        // Review 2026-12-16 P5: an exemption is lesson-specific, not
        // capacity like advance credit — cancelling must leave the
        // record completely untouched (no delete, no shrink, no
        // unlink), or un-cancelling the lesson makes a free lesson
        // billable again. The cancelled lesson is excluded everywhere
        // by its status; the exemption re-applies on un-cancel.
        if (p.paymentType === 'exemption' || p.status === 'exempted') {
          return;
        }
        const ids = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(Boolean);
        const uniqueRealIds = [...new Set(ids)].filter(id => id && !id.startsWith('virtual_'));
        const singleLesson = uniqueRealIds.length <= 1;
        const entry: any = p.studentId
          ? (cancelTarget.studentPayments?.[p.studentId] || (cancelTarget.report?.studentPayments as any)?.[p.studentId])
          : undefined;
        const entryPaid = entry?.paymentStatus === 'paid' || entry?.status === 'paid';
        const entryAmount = Number(entry?.amountPaid ?? entry?.amount ?? 0) || 0;
        const lessonFee = Number(entry?.amountDue ?? cancelTarget.amountDue ?? 0) || 0;
        let contribution = 0;
        if (singleLesson) {
          // The record IS this lesson's money, whatever the lesson state
          // says (e.g. it was marked paid from Finance without touching
          // the lesson). The whole collected amount is reversed.
          contribution = Number(p.amountPaid) || 0;
        } else if (entryPaid) {
          contribution = entryAmount;
        } else if (!cancelTarget.groupId && cancelTarget.paymentStatus === 'paid') {
          contribution = Number(cancelTarget.amountPaid) || 0;
        }
        // Otherwise the lesson's share cannot be attributed from the
        // lesson state (e.g. paid via a multi-record FIFO advance) — the
        // record is left untouched rather than guessed at.
        cancelPaymentReversals.push({ recordId: p.id, contribution, singleLesson, lessonFee });
      });
    }

    const updater = (allLessons: Lesson[]): Lesson[] => {
      let found = false;
      const target = allLessons.find(l => l.id === lessonId)
        || (selectedLesson?.id === lessonId ? selectedLesson : null)
        || (lessonSnapshot?.id === lessonId ? lessonSnapshot : null);
      const targetGroupId = target?.groupId;
      const targetStudentId = target?.studentId;
      const targetStudentName = target?.studentName;

      const updated = allLessons.map(l => {
        if (l.id === lessonId) {
          found = true;
          const existingNotes = l.report?.teacherNotes || l.quickNotes || '';
          const combinedNotes = notes 
            ? (existingNotes ? `${existingNotes} | Absage-Notiz: ${notes}` : `Absage-Notiz: ${notes}`) 
            : existingNotes;

          // Review 2026-12-16 P5: an exempted lesson stays 'exempted'
          // through the cancel, so un-cancelling restores a free
          // lesson instead of a billable 'pending' one.
          const wasExempted = l.paymentStatus === 'exempted' || l.report?.paymentStatus === 'exempted';
          const mutated = wrapMutation({
            ...l,
            status: 'cancelled' as LessonStatus,
            isAutoGenerated: false,
            paymentStatus: (wasExempted ? 'exempted' : 'pending') as PaymentStatus,
            report: l.report ? {
              ...l.report,
              // F-P2-8: a cancelled lesson contributes nothing — strip
              // grades, per-student performance, homework, attendance and
              // per-student payment entries from the kept report.
              ...CANCELLED_LESSON_REPORT_STRIP,
              paymentStatus: wasExempted ? 'exempted' : 'pending',
              teacherNotes: combinedNotes,
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            } : {
              homeworkStatus: 'not_completed' as HomeworkStatus,
              paymentStatus: wasExempted ? 'exempted' : 'pending',
              teacherNotes: combinedNotes || 'Lektion abgesagt',
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          } as Lesson);
          return stampFieldTimestamps(l, mutated);
        }
        return l;
      });

      if (!found && target) {
        const combinedNotes = notes ? `Absage-Notiz: ${notes}` : 'Lektion abgesagt';
        const cancelledBase: Lesson = stampFieldTimestamps(
          target,
          wrapMutation({
            ...target,
            status: 'cancelled' as LessonStatus,
            isAutoGenerated: false,
            // P5: keep 'exempted' through the cancel (see above).
            paymentStatus: (target.paymentStatus === 'exempted' || target.report?.paymentStatus === 'exempted' ? 'exempted' : 'pending') as PaymentStatus,
            report: {
              homeworkStatus: 'not_completed' as HomeworkStatus,
              paymentStatus: target.paymentStatus === 'exempted' || target.report?.paymentStatus === 'exempted' ? 'exempted' : 'pending',
              teacherNotes: combinedNotes,
              savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            }
          } as Lesson)
        );
        updated.unshift(cancelledBase);
      }

      // Re-sequence scheduled lessons after the cancelled lesson in the group or student so session numbering stays continuous
      const grp = groups.find(g => (targetGroupId && g.id === targetGroupId) || (target?.groupName && g.name === target?.groupName));
      const st = students.find(s => (targetStudentId && s.id === targetStudentId) || (targetStudentName && s.name === targetStudentName));
      const cancelledPivot = updated.find(l => l.id === lessonId) || (target ? { ...target, status: 'cancelled' as LessonStatus } : null);

      return resequenceScheduledLessonsAfterChange(updated, cancelledPivot, {
        group: grp,
        student: st,
        students,
        wrapMutation
      });
    };

    // M27 (2026-12-06): the payment reversal is chained after the lesson
    // write with one retry + a toast — the old fire-and-forget dropped the
    // reversal whenever storage failed, leaving a cancelled lesson's money
    // in Finance. The reversal updater is idempotent: a record that no
    // longer contains the lesson is skipped, so a retry after a partial
    // failure cannot subtract the share twice. The Finance reversal runs
    // at most once per cancel (guarded by cancelFinanceReversed).
    let cancelFinanceReversed = false;
    // DIAG-FLIP (temporary): was the lesson stored, or is this a projected
    // lesson cancelled via the !found twin-prepend branch?
    const cancelWasFound = (fullLessonsRef.current || []).some(l => l.id === lessonId) || lessons.some(l => l.id === lessonId);
    diagFlipLog(`CANCEL id=${diagFlipShortId(lessonId)} target=${cancelTarget ? 'present' : 'absent'} found=${cancelWasFound} twin=${!cancelWasFound && !!cancelTarget}`);
    const runCancelPaymentReversals = () => {
      if (cancelPaymentReversals.length === 0) return Promise.resolve();
      const cancelledDateIso = cancelTarget?.date ? normalizeDateToISO(cancelTarget.date) : '';
      return updateFullPaymentsStorage(prev => prev.map(p => {
        const plan = cancelPaymentReversals.find(r => r.recordId === p.id);
        if (!plan || p.deleted) return p;
        if (p.lessonId !== lessonId && !(p.lessonIds && p.lessonIds.includes(lessonId))) return p;
        const remainingIds = (p.lessonIds || []).filter(id => id !== lessonId);
        const lessonIdGone = p.lessonId === lessonId || !p.lessonId;
        if (plan.advanceOnly) {
          return wrapMutation({
            ...p,
            lessonId: p.lessonId === lessonId ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds
          } as PaymentRecord);
        }
        if (plan.singleLesson || (remainingIds.length === 0 && lessonIdGone)) {
          return wrapDeletion(p);
        }
        const nextPaid = removeLessonPaymentFromRecord(p.amountPaid || 0, plan.contribution);
        const nextDue = Math.max(0, round2((Number(p.amountDue) || 0) - plan.lessonFee));
        // #25: scale the discount with the removed lesson; #3: shrink
        // bundleSize so expansion cannot waive the replacement lesson.
        const idsBefore = [...new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])])]
          .filter(id => id && !id.startsWith('virtual_')).length;
        const discount = scaleDiscountAfterLessonRemoval(Number(p.discountAmount || 0), idsBefore);
        // R20-finance8: remove only ONE label for the cancelled date —
        // a second lesson the same day keeps its label.
        let removedDateLabel = false;
        const remainingDates = (p.lessonDates || []).filter(d => {
          if (!cancelledDateIso || removedDateLabel) return true;
          const m = d?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
          if (m && normalizeDateToISO(m[1]) === cancelledDateIso) { removedDateLabel = true; return false; }
          return true;
        });
        return wrapMutation({
          ...p,
          amountDue: nextDue,
          amountPaid: nextPaid,
          discountAmount: discount > 0 ? discount : p.discountAmount,
          bundleSize: p.bundleSize ? Math.max(1, p.bundleSize - 1) : p.bundleSize,
          remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
          status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
          lessonId: lessonIdGone ? (remainingIds[0] || undefined) : p.lessonId,
          lessonIds: remainingIds,
          lessonDates: remainingDates,
          paidDate: nextPaid > 0 ? p.paidDate : undefined
        } as PaymentRecord);
      })).then(() => {
        if (!cancelFinanceReversed) {
          cancelFinanceReversed = true;
          cancelPaymentReversals.forEach(r => {
            if (r.contribution > 0) reverseRecordIncomeTransactions(r.recordId, r.contribution);
          });
        }
        autoSyncEngine.notifyMutation('payments', lessonId);
      });
    };
    updateFullLessonsStorage(updater, 'cancelLesson').then(
      () => {
        // DIAG-FLIP (temporary): did the cancel stick right after the write?
        const afterCancel = (fullLessonsRef.current || []).find(l => l.id === lessonId);
        diagFlipLog(`CANCEL-DONE id=${diagFlipShortId(lessonId)} status=${afterCancel ? afterCancel.status : 'MISSING'}`);
        return runCancelPaymentReversals()
          .catch(() => runCancelPaymentReversals())
          .catch(() => triggerToast(_t('تعذّر إلغاء بيانات الدفع للحصة — أعد المحاولة.', 'Could not reverse the payment data for this lesson — try again.', 'Die Zahlungsdaten für diese Lektion konnten nicht storniert werden – bitte erneut versuchen.')));
      },
      () => triggerToast(_t('تعذّر إلغاء الحصة — حاول مجدداً.', 'Could not cancel the lesson — try again.', 'Die Lektion konnte nicht abgesagt werden – bitte erneut versuchen.'))
    );

    if (selectedLesson && selectedLesson.id === lessonId) {
      setSelectedLesson(prev => prev ? {
        ...prev,
        status: 'cancelled',
        // P5: keep 'exempted' through the cancel (see storage updater).
        paymentStatus: prev.paymentStatus === 'exempted' || prev.report?.paymentStatus === 'exempted' ? 'exempted' : prev.paymentStatus,
        report: prev.report ? {
          ...prev.report,
          // F-P2-8: same strip as the storage updater above.
          ...CANCELLED_LESSON_REPORT_STRIP,
          paymentStatus: prev.paymentStatus === 'exempted' || prev.report?.paymentStatus === 'exempted' ? 'exempted' : 'pending',
          teacherNotes: notes ? (prev.report.teacherNotes ? `${prev.report.teacherNotes} | Absage-Notiz: ${notes}` : `Absage-Notiz: ${notes}`) : prev.report.teacherNotes
        } : {
          homeworkStatus: 'not_completed',
          paymentStatus: prev.paymentStatus === 'exempted' ? 'exempted' : 'pending',
          teacherNotes: notes ? `Absage-Notiz: ${notes}` : 'Lektion abgesagt',
          savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      } : null);
      closeLessonControl();
    }

    if (activeLessonSession && activeLessonSession.lessonId === lessonId) {
      const clearedAt = bumpSettingsTimestamp();
      activeLessonSessionUpdatedAtRef.current = clearedAt;
      storage.setItem('dl_active_lesson_session_updated_at', clearedAt);
      setActiveLessonSession(null);
      clearActiveLessonNotification();
      storage.removeItem('dl_active_lesson_session');
      bumpSyncRevision();
    }

    storage.removeItem(`dl_draft_report_${lessonId}`);
    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Lesson cancelled: republish the portal snapshot from here (2026-11-30
    // P0 — snapshots publish ONLY on lesson save / cancel). A cancelled
    // lesson changes attendance counts and the next-lesson slot.
    requestPortalRepublish();
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
  }, [
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    bumpSettingsTimestamp,
    bumpSyncRevision,
    closeLessonControl,
    fullLessonsRef,
    fullPaymentsRef,
    groups,
    lessons,
    payments,
    reverseRecordIncomeTransactions,
    selectedLesson,
    setActiveLessonSession,
    setSelectedLesson,
    students,
    triggerToast,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapDeletion,
    wrapMutation
  ]);

  const generateGroupScheduleLessons = useCallback((groupId: string, days: string[], defaultTime: string, numWeeks: number = 52, customDayTimes?: Record<string, string>, groupOverride?: Group) => {
    const rawTargetGroup = groupOverride || groups.find(g => g.id === groupId && !g.deleted);
    // Review21: archived = doesn't exist — never generate its lessons.
    if (!rawTargetGroup || isArchivedRecord(rawTargetGroup)) return;
    // Review20 pass7 core #4: never generate at a duration extension
    // updateGroup just refused for overlap (the caller passes the
    // un-reverted override right after the edit).
    const blockedDuration = blockedDurationExtensionsRef.current.get(groupId);
    const targetGroup: Group = blockedDuration && rawTargetGroup.lessonDurationMinutes === blockedDuration.blockedMinutes
      ? { ...rawTargetGroup, lessonDurationMinutes: blockedDuration.keptMinutes }
      : rawTargetGroup;

    const effectiveGroup: Group = {
      ...targetGroup,
      scheduleDays: days && days.length > 0 ? days : targetGroup.scheduleDays,
      scheduleTime: defaultTime || targetGroup.scheduleTime,
      scheduleDayTimes: customDayTimes || targetGroup.scheduleDayTimes,
    };

    const slots = getGroupScheduleSlots(effectiveGroup);
    if (slots.length === 0) return;

    const newLessons: Lesson[] = [];
    const skippedGenerateConflicts: Array<{ date: string; time: string; occupantName: string }> = [];
    const today = new Date();

    // Authoritative full snapshot when available: the RAM window
    // misses far-future materialized lessons the guard must see.
    const sourceLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : lessons;
    const activeLessons = sourceLessons.filter(l => !l.deleted && l.status !== 'cancelled');
    const existingSlotSet = buildLessonSlotSet(activeLessons);
    // Cycle-number stability (2026-12-19): each generated lesson is
    // numbered at ITS OWN slot via assignSessionNumberForNewLesson
    // (continues from the chronologically previous lesson's stored
    // number). The old anchor was the LATEST lesson overall — up to
    // 52 generated weeks out — so filling a near gap (a deleted /
    // moved / conflict-skipped week) numbered the new lesson as if
    // it came after the far-future tail, and the sticky resequence
    // then kept that wrong number forever.
    const isPerLesson = isGroupPerLesson(targetGroup);
    const perSessionPrice = isPerLesson && targetGroup.pricePerSession
      ? targetGroup.pricePerSession
      : Math.round((targetGroup.monthlyPackagePrice || 0) / (targetGroup.sessionCount || 4));

    // Review20 pass7 core #1/#3: use the shared checkOverlap seam
    // (real durations; cancelled/completed/deleted never block —
    // the old local copy blocked on completed lessons and read
    // 12h times raw) against materialized lessons AND other
    // groups' projected standing slots, so generation far beyond
    // the rolling window cannot double-book a weekly slot.
    const projectedCache = new Map<string, Lesson[]>();
    const projectedFor = (dateStr: string): Lesson[] => {
      let rows = projectedCache.get(dateStr);
      if (!rows) {
        rows = projectStandingGroupSlotsForDate(groups, dateStr, {
          excludeGroupId: groupId,
          explicitLessons: sourceLessons,
        });
        projectedCache.set(dateStr, rows);
      }
      return rows;
    };

    // Team09: cap the generation horizon (Boody weeks was unbounded —
    // a huge value froze the app materializing years of lessons).
    const cappedNumWeeks = Math.min(104, Math.max(0, Math.floor(numWeeks) || 0));
    for (let dayOffset = 0; dayOffset < cappedNumWeeks * 7; dayOffset++) {
      const d = new Date();
      d.setDate(today.getDate() + dayOffset);
      const dayNum = d.getDay();

      const matchingSlots = slots.filter(s => getDayNumber(s.day) === dayNum)
        .sort((a, b) => (normalizeTime(a.time) || '').localeCompare(normalizeTime(b.time) || ''));

      for (const matchingSlot of matchingSlots) {
        // Alternating week check (Week A vs Week B)
        if (!isDateMatchingGroupRecurrence(targetGroup.scheduleRecurrence, d)) {
          continue;
        }

        const dateStr = formatLocalDate(d);
        const sessionTime = normalizeTime(matchingSlot.time || defaultTime) || matchingSlot.time || defaultTime || '17:00'; // Review21
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(sessionTime)) continue; // Team09: corrupt slot time
        const slotKey = makeLessonSlotKey(groupId, dateStr, sessionTime);

        if (!existingSlotSet.has(slotKey)) {
          const dummyLesson = { 
            id: 'dummy', 
            date: dateStr, 
            time: sessionTime, 
            durationMinutes: targetGroup.lessonDurationMinutes || 60,
            groupId: targetGroup.id,
            scheduleRecurrence: targetGroup.scheduleRecurrence || 'weekly'
          };
          
          // Conflict check: materialized + projected standing slots
          // + this batch. Pass8 #1: same-group SURVIVING lessons
          // (locked/manual makeup/slot-matching) count too; stale
          // auto-generated sweep fodder does not block regeneration.
          const occupant =
            activeLessons.find(l =>
              l.status !== 'completed' &&
              (l.groupId !== groupId || isSurvivingSameGroupLesson(l, formatLocalDate(today),
                slots.some(sl => getDayNumber(sl.day) === dayNum && normalizeTime(sl.time) === normalizeTime(l.time)))) &&
              checkOverlapIncludingSameGroup(dummyLesson, l)
            ) ||
            projectedFor(dateStr).find(l => checkOverlap(dummyLesson, l)) ||
            newLessons.find(l => checkOverlapIncludingSameGroup(dummyLesson, l));

          if (occupant) {
            skippedGenerateConflicts.push({
              date: dateStr,
              time: sessionTime,
              occupantName: `${occupant.groupName || occupant.title || 'حصة أخرى'} ${occupant.time}`,
            });
          } else {
            existingSlotSet.add(slotKey);
            newLessons.push(wrapMutation({
              id: `l_auto_${targetGroup.id}_${dateStr}_${sessionTime.replace(':', '')}`,
              isAutoGenerated: true,
              groupId: targetGroup.id,
              groupName: targetGroup.name,
              title: `${targetGroup.name} Lektion`,
              date: dateStr,
              time: sessionTime,
              durationMinutes: targetGroup.lessonDurationMinutes || 60,
              type: targetGroup.type,
              grade: targetGroup.grade,
              sessionNumber: isPerLesson ? 1 : assignSessionNumberForNewLesson(
                { id: `l_auto_${targetGroup.id}_${dateStr}_${sessionTime.replace(':', '')}`, groupId: targetGroup.id, groupName: targetGroup.name, date: dateStr, time: sessionTime, status: 'scheduled' } as Lesson,
                [...sourceLessons, ...newLessons],
                { group: targetGroup, students }
              ),
              totalSessionsInPackage: isPerLesson ? 1 : (targetGroup.sessionCount || 4),
              status: 'scheduled',
              paymentStatus: targetGroup.type === 'offline' ? undefined : 'pending',
              amountDue: perSessionPrice,
              amountPaid: 0,
              meetingLink: targetGroup.type === 'online'
                ? resolveActiveMeetingLinkForLesson({
                    group: targetGroup,
                    lesson: { groupId: targetGroup.id, date: dateStr, time: sessionTime },
                    groupWeeklySessions: groupWeeklySessionsRef.current,
                    defaultZoomLink: profile.defaultZoomLink
                  })
                : undefined,
              locationAddress: targetGroup.type === 'offline' ? (targetGroup.address || 'Cairo Center') : undefined,
              scheduleRecurrence: targetGroup.scheduleRecurrence || 'weekly',
              biweeklyWeek: getAlternatingWeek(d)
            } as Lesson));
          }
        }
      }
    }

    const todayIso = formatLocalDate();
    const generationPromise = updateFullLessonsStorage(prev => {
      // Soft-delete stale future scheduled lessons of this group that don't match the new alternating week recurrence
      let cleanedPrev = prev;
      if (targetGroup.scheduleRecurrence && targetGroup.scheduleRecurrence !== 'weekly') {
        const paritySwept: Lesson[] = [];
        cleanedPrev = prev.map(l => {
          if (l.groupId !== groupId) return l;
          if (l.deleted || l.status !== 'scheduled' || l.date < todayIso) return l;
          // Never sweep a locked lesson — pass8 #4 shared definition
          // (paid/report/attendance/quiz/studentPayments locks).
          if (isHistoricalOrLockedLesson(l, todayIso)) return l;
          // Pass9 #1: manual makeups survive this sweep too — a
          // price-only group save calls this generator after every
          // save, and an explicit opposite-parity makeup vanished.
          if (!l.isAutoGenerated) return l;
          // Pass11-restored: explicit restore survives generation.
          if ((l as any).restoredAt) return l;
          const onSlot = slots.some(sl => getDayNumber(sl.day) === parseLocalDate(normalizeDateToISO(l.date) || l.date).getDay()
            && normalizeTime(sl.time) === normalizeTime(l.time));
          if (!onSlot && !isDateMatchingGroupRecurrence(targetGroup.scheduleRecurrence, l.date)) {
            paritySwept.push(l);
            return wrapDeletion(l);
          }
          return l;
        });
        if (paritySwept.length > 0) {
          auditAutomaticLessonRemoval(paritySwept, 'biweekly-parity-sweep');
        }
      }

      if (newLessons.length === 0) {
        return cleanedPrev;
      }

      // Device bug 2026-12-18: a deleted/cancelled auto row with the
      // generated lesson's deterministic id blocked the add forever when
      // the group moved back onto that slot. Replace stale tombstones
      // (deleted before the group's last SCHEDULE change — groupsRef
      // carries the field stamps updateGroup just wrote, the caller's
      // override may not). Cross-fix P2-1: this generator also runs
      // after price-only saves; the schedule stamp keeps a deliberate
      // deletion/cancellation deleted through those.
      const freshGroupScheduleChangedAt = groupScheduleChangedAt(
        groupsRef.current.find(g => g.id === groupId) ?? targetGroup);
      const prevById = new Map(cleanedPrev.map(l => [l.id, l]));
      const prevSlotSet = buildLessonSlotSet(
        cleanedPrev.filter(l => !isReplaceableStaleAutoLesson(l, freshGroupScheduleChangedAt))
      );
      const deduplicated = newLessons.filter(
        nl => {
          const sameId = prevById.get(nl.id);
          if (sameId && !isReplaceableStaleAutoLesson(sameId, freshGroupScheduleChangedAt)) return false;
          if (!sameId && prevSlotSet.has(makeLessonSlotKey(nl.groupId || '', nl.date, nl.time))) return false;
          return !cleanedPrev.some(l => {
            if (!l || l.id === nl.id || l.status === 'cancelled' || l.status === 'completed') return false;
            if (l.groupId === nl.groupId) {
              const nlWeekday = parseLocalDate(normalizeDateToISO(nl.date) || nl.date).getDay();
              const matchesSlot = slots.some(
                sl => getDayNumber(sl.day) === nlWeekday && normalizeTime(sl.time) === normalizeTime(l.time)
              );
              if (!isSurvivingSameGroupLesson(l, todayIso, matchesSlot)) return false;
            }
            return checkOverlapIncludingSameGroup(nl, l);
          });
        }
      );
      const replacementById = new Map(deduplicated.map(nl => [nl.id, nl]));
      const replacedPrev = cleanedPrev.map(l => {
        const replacement = replacementById.get(l.id);
        if (replacement && isReplaceableStaleAutoLesson(l, freshGroupScheduleChangedAt)) {
          replacementById.delete(l.id);
          return replacement;
        }
        return l;
      });
      const combined = deduplicated.length > 0 ? [...replacedPrev, ...replacementById.values()] : cleanedPrev;
      return resequenceScheduledLessonsAfterChange(combined, { groupId: targetGroup.id }, {
        group: targetGroup,
        students,
        wrapMutation,
        // Pass10 #1: manual makeups keep package size/number here too.
        preserveNonAutoTotals: true
      });
    });
    // Honest surfacing for skipped conflicting weeks (deduped per
    // session, shared with the rolling generator).
    const freshSkips = skippedGenerateConflicts.filter(c => {
      const key = `${targetGroup.name}_${c.date}_${c.time}_${c.occupantName}`;
      if (surfacedAutoGenConflictsRef.current.has(key)) return false;
      surfacedAutoGenConflictsRef.current.add(key);
      return true;
    });
    if (freshSkips.length > 0) {
      const first = freshSkips[0];
      triggerToast(_t(
        `⚠️ لم تُنشأ حصة ${targetGroup.name} يوم ${first.date} الساعة ${first.time} لأنها تتعارض مع ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} حصص أخرى متعارضة)` : ''} — غيّر ميعاد إحدى المجموعتين`,
        `⚠️ ${targetGroup.name} lesson on ${first.date} at ${first.time} was not created — it conflicts with ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} more conflicting lessons)` : ''}. Move one of the groups.`,
        `⚠️ Lektion von ${targetGroup.name} am ${first.date} um ${first.time} wurde nicht erstellt — Überschneidung mit ${first.occupantName}${freshSkips.length > 1 ? ` (+${freshSkips.length - 1} weitere)` : ''}. Bitte eine Gruppe verlegen.`
      ));
    }
    return generationPromise;
  }, [_t, groups, lessons, profile, students, triggerToast, updateFullLessonsStorage, wrapDeletion, wrapMutation]);

  // Payments
  // F-P2-12: this path has no UI caller today, but it must be correct if
  // ever called: the collected amount is clamped at zero, a refund that
  // drops the record out of 'paid' un-marks its lessons, and the refunded
  // money is reversed out of Finance (linked income transactions are
  // deleted/shrunk, F-P1-5) instead of staying as income. The lesson and
  // reversal steps run after the storage write resolves — the updater runs
  // async in the storage queue, so reading coveredLessonIds synchronously
  // here would always see an empty list.
  const recordPayment = useCallback((
    paymentId: string,
    paidAmount: number,
    method: 'cash' | 'vodafone_cash' | 'bank_transfer' | 'instapay' | 'paypal',
    notes?: string,
    discountAmount: number = 0,
    advanceAmount: number = 0,
    refundAmount: number = 0,
    accountId?: string
  ) => {
    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account,
    // never the first account in the list.
    const targetAccountId = resolveFinanceAccountId(accountId, financeAccounts);
    let coveredLessonIds: string[] = [];
    let refundUnmarksLessonIds: string[] = [];
    let refundedAmount = 0;
    let refundRemainingPaid = 0;

    // N31 (third-pass 2026-12-07): the income transaction is minted only
    // AFTER the payment write resolves (see paymentsPromise.then below).
    // Minting it inside the updater left orphan income in Finance when
    // the durable payment write failed.
    let pendingIncomeTx: { amount: number; accountId: string; note: string; relatedStudentId: string; relatedPaymentId: string } | null = null;
    let linkStudentId = '';
    // P14 (fifth-pass 2026-12-07, N2 residual): the record totals for the
    // lessons this payment settles in full, so the .then lesson-marking
    // can write per-student entries (not just top-level paid flags).
    let coveredLessonPayment: { studentId: string; studentName: string; amountPaid: number; amountDue: number } | null = null;

    const paymentsPromise = updateFullPaymentsStorage(prev => {
      const mapped = prev.map(p => {
      if (p.id === paymentId) {
        linkStudentId = p.studentId;
        // F-P2-12: clamp at zero — a refund larger than the collected
        // amount must never drive amountPaid negative.
        const newPaid = Math.max(0, (p.amountPaid || 0) + paidAmount + advanceAmount - refundAmount);
        const totalDiscount = (p.discountAmount || 0) + discountAmount;
        const netDue = Math.max(0, p.amountDue - totalDiscount);
        const rem = Math.max(0, netDue - newPaid);
        // M23 (2026-12-06): 'paid' requires money to have moved (or a
        // discount that settles the whole due). The old `rem === 0` alone
        // flipped a 0-due record to paid on a 0-amount call.
        const newStatus: PaymentStatus = rem === 0 && (newPaid > 0 || totalDiscount > 0) ? 'paid' : newPaid > 0 ? 'partial' : 'pending';
        const wasPaid = p.status === 'paid';

        const recordLessonIds: string[] = [];
        if (p.lessonId && !p.lessonId.startsWith('virtual_')) recordLessonIds.push(p.lessonId);
        if (p.lessonIds && Array.isArray(p.lessonIds)) {
          p.lessonIds.forEach(id => {
            if (id && !id.startsWith('virtual_')) recordLessonIds.push(id);
          });
        }

        if (newStatus === 'paid') {
          coveredLessonIds = recordLessonIds;
          coveredLessonPayment = { studentId: p.studentId, studentName: p.studentName, amountPaid: newPaid, amountDue: p.amountDue };
        } else if (refundAmount > 0 && wasPaid) {
          // F-P2-12: a refund that drops the record out of 'paid' must
          // un-mark its lessons — they are no longer paid.
          refundUnmarksLessonIds = recordLessonIds;
          refundedAmount = refundAmount;
          refundRemainingPaid = newPaid;
        }

        // Auto-create transaction in Finance — staged here, minted only
        // once the payment write has persisted (N31, see .then below).
        if (paidAmount > 0) {
          pendingIncomeTx = {
            amount: paidAmount,
            accountId: targetAccountId,
            note: `سداد اشتراك: ${p.studentName} (${p.groupName})` + (notes ? ` - ${notes}` : ''),
            relatedStudentId: p.studentId,
            relatedPaymentId: p.id
          };
        }

        return wrapMutation({
          ...p,
          amountPaid: newPaid,
          discountAmount: totalDiscount,
          advanceAmount: (p.advanceAmount || 0) + advanceAmount,
          refundAmount: (p.refundAmount || 0) + refundAmount,
          remainingBalance: rem,
          status: newStatus,
          paidDate: newStatus === 'paid' ? today : (newPaid > 0 ? p.paidDate : undefined),
          financeAccountId: targetAccountId,
          notes: notes ? (p.notes ? `${p.notes} • ${notes}` : notes) : p.notes
        } as PaymentRecord);
      }
      return p;
    });
      // N11 (third-pass 2026-12-07): lessons settled in full by this
      // payment consume any advance credit that had waived them, so the
      // same credit cannot re-apply to later lessons.
      if (coveredLessonIds.length > 0 && linkStudentId) {
        const lessonSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
        return linkPaidLessonsToAdvanceCredit(mapped, linkStudentId, coveredLessonIds, lessonSource, wrapMutation);
      }
      return mapped;
    });

    paymentsPromise.then(() => {
      if (pendingIncomeTx) {
        const tx = pendingIncomeTx;
        addFinanceTransaction({
          type: 'income',
          amount: tx.amount,
          accountId: tx.accountId,
          categoryId: 'cat_student_fees',
          date: today,
          note: tx.note,
          relatedStudentId: tx.relatedStudentId,
          relatedPaymentId: tx.relatedPaymentId
        });
      }
      if (coveredLessonIds.length > 0) {
        const idsSet = new Set(coveredLessonIds);
        // P14 (fifth-pass 2026-12-07, N2 residual): write the per-student
        // entries too, not just the top-level paid flags — the
        // markCyclePaymentPaid accumulator reads ONLY these entries, so
        // a lesson marked paid here without one was later re-stamped
        // with just the second instalment's share, and a cancel/un-pay
        // reversed too little. Shares follow the record's lesson order
        // (lessonId first, then lessonIds).
        const paidShares = coveredLessonPayment
          ? splitPaymentAcrossLessons(coveredLessonPayment.amountPaid, coveredLessonIds.length)
          : [];
        const dueShares = coveredLessonPayment
          ? splitPaymentAcrossLessons(coveredLessonPayment.amountDue, coveredLessonIds.length)
          : [];
        updateFullLessonsStorage(allLessons => allLessons.map(l => {
          if (idsSet.has(l.id)) {
            const shareIdx = coveredLessonIds.indexOf(l.id);
            const entry = coveredLessonPayment ? {
              studentId: coveredLessonPayment.studentId,
              studentName: coveredLessonPayment.studentName,
              paymentStatus: 'paid' as PaymentStatus,
              amountPaid: paidShares[shareIdx] ?? paidShares[paidShares.length - 1] ?? 0,
              amountDue: dueShares[shareIdx] ?? dueShares[dueShares.length - 1] ?? 0
            } : undefined;
            return wrapMutation({
              ...l,
              paymentStatus: 'paid',
              // F-P2-10: never invent a 200 EGP amountPaid.
              amountPaid: l.amountPaid || l.amountDue || 0,
              studentPayments: entry
                ? { ...(l.studentPayments || {}), [entry.studentId]: entry }
                : l.studentPayments,
              report: l.report ? {
                ...l.report,
                paymentStatus: 'paid',
                amountPaid: l.report.amountPaid || l.amountPaid || l.amountDue || 0,
                studentPayments: entry
                  ? { ...(l.report.studentPayments || {}), [entry.studentId]: entry }
                  : l.report.studentPayments
              } : undefined
            } as Lesson);
          }
          return l;
        }));
      }
      if (refundUnmarksLessonIds.length > 0) {
        const idsSet = new Set(refundUnmarksLessonIds);
        updateFullLessonsStorage(allLessons => {
          // N9-F6: clear the refunded student's per-student entries too —
          // the old top-level-only flip left isLessonEffectivelyPaidForStudent
          // true, so the refunded debt stayed invisible in due cycles,
          // dispatch reminders and the standalone-record loop. The helper
          // recomputes each lesson from the entries that remain (another
          // student's paid entry keeps the lesson 'partial', not 'pending').
          const cleared = removeStudentPaymentFromLessons(allLessons, {
            studentId: linkStudentId,
            lessonIds: refundUnmarksLessonIds,
            lessonDates: []
          });
          return cleared.map((l, i) => {
            if (!idsSet.has(l.id)) return l;
            if (cleared[i] !== allLessons[i]) return wrapMutation(cleared[i]);
            // No settled entry existed (legacy top-level-only paid flag) —
            // fall back to the old top-level flip so the refund still shows.
            return wrapMutation({
              ...l,
              paymentStatus: 'pending',
              // Fully refunded: nothing was collected for this lesson.
              // Partially refunded: the remaining collected amount lives
              // on the record — attributing it per lesson would be a guess.
              amountPaid: refundRemainingPaid === 0 ? 0 : (l.amountPaid || 0),
              report: l.report ? {
                ...l.report,
                paymentStatus: 'pending',
                amountPaid: refundRemainingPaid === 0 ? 0 : (l.report.amountPaid || l.amountPaid || 0)
              } : undefined
            } as Lesson);
          });
        });
      }
      if (refundedAmount > 0) {
        // F-P2-12: reverse the refunded money out of Finance — the linked
        // income transaction(s) are deleted/shrunk, so the account balance
        // no longer counts money that was given back.
        reverseRecordIncomeTransactions(paymentId, refundedAmount);
      }
    }).catch(() => {
      // The storage write itself already logs the failure; the lesson and
      // reversal steps simply do not run when the refund never landed.
    });

    /* confetti removed */
  }, [addFinanceTransaction, financeAccounts, lessons, reverseRecordIncomeTransactions, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]);

  const addPaymentRecord = useCallback((record: Omit<PaymentRecord, 'id'>) => {
    const rem = Math.max(0, (record.amountDue || 0) - (record.amountPaid || 0) - (record.discountAmount || 0));
    const newRecord: PaymentRecord = wrapMutation({
      ...record,
      id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      remainingBalance: rem,
      createdAt: new Date().toISOString()
    } as PaymentRecord);
    updateFullPaymentsStorage(prev => [newRecord, ...prev]);
  }, [updateFullPaymentsStorage, wrapMutation]);

  const markCyclePaymentPaid = useCallback((data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
    accountId?: string;
    bundleSize?: number;
    cycleLength?: number;
    accountChangeOnly?: boolean;
    paidDate?: string;
    /** Sandbox 2026-12-22: NEW discount granted with this payment
     * (on top of any discount already on the record). amountDue is
     * the NET still owed; cash + discount may settle it together. */
    discountAmount?: number;
  }): Promise<{ ok: boolean; error?: unknown }> => {
    // P2-3 (re-review 2026-12-01): a cycle with no amount due is "no
    // price", never "0 due" — it must never be markable as paid. (Due
    // cycles exclude zero cycles, so this is defence in depth; the
    // prorate modal passes a teacher-typed amount that could still be 0.)
    if (!data.accountChangeOnly && (data.amountDue ?? 0) <= 0 && (data.amountPaid ?? 0) <= 0) {
      triggerToast(_t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return Promise.resolve({ ok: false, error: 'no-price' });
    }
    const today = formatLocalDate();
    // Review17 #4: income/paidDate book on the transfer's own date,
    // not the confirmation date (month-end transfers confirmed next
    // month distorted both months' income).
    const paidDateIso = normalizeDateToISO(data.paidDate || '');
    const effectivePaidDate = paidDateIso && paidDateIso <= today ? paidDateIso : today;
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(data.accountId, financeAccounts);
    const targetIds = new Set((data.lessonIds || []).filter(id => !id.startsWith('virtual_')));
    // Review 2026-12-14 (#30): every Finance-created cycle record
    // carries its bundleSize — without it a paid bundle never settles
    // its whole cycle (expandPaidLessonIdsToCycles) and reappears due.
    const resolvedBundleSize = resolveCycleBundleSize(
      data,
      students.find(s => s.id === data.studentId)?.bundleSize
    );

    const existingSources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
    const recordRealIds = (p: any): string[] => [
      ...(p.lessonId ? [p.lessonId] : []),
      ...(Array.isArray(p.lessonIds) ? p.lessonIds : [])
    ].filter((id: any) => id && !id.startsWith('virtual_'));
    // Exact-set match first (same billing unit, same lessons).
    const exactSetMatch = (!data.existingPaymentRecordId && targetIds.size > 0)
      ? existingSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId) return false;
          if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption' || p.status === 'exempted') return false;
          const recIds = recordRealIds(p);
          return recIds.length === targetIds.size && recIds.every(id => targetIds.has(id));
        })
      : undefined;
    // GUARD (push 17 — one lesson = one payment record): the exact
    // set match above misses a paid record that covers only some of
    // these lessons (e.g. a single-lesson record made when the
    // lesson was marked paid, now settled again as a whole cycle).
    // Fall back to ANY record for this student that already contains
    // one of the target lessons — even if already 'paid' — and update
    // it in place instead of minting a second record for the same
    // lesson. The updater's accumulate math keeps re-settling an
    // already-paid record a no-op.
    // F5 (fourth-pass 2026-12-07): never hijack a record whose lessons
    // are a strict subset of the target cycle when the incoming payment
    // exceeds that record's own due — the single-lesson 400/400 record
    // above used to be re-settled at 1600/400 with all four lesson ids.
    const fallbackMatch = (!data.existingPaymentRecordId && targetIds.size > 0 && !exactSetMatch)
      ? existingSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId) return false;
          if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption' || p.status === 'exempted') return false;
          if (!recordRealIds(p).some(id => targetIds.has(id))) return false;
          return !shouldSkipFallbackPaymentMatch(recordRealIds(p), [...targetIds], data.amountPaid, p.amountDue);
        })
      : undefined;
    const matchedExistingRecord = data.existingPaymentRecordId
      ? existingSources.find(p => p && !p.deleted && p.id === data.existingPaymentRecordId &&
          p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' && p.status !== 'exempted')
      : (exactSetMatch ?? fallbackMatch);
    // F5: whether the match came from the overlap fallback (not an
    // explicit id, not the exact set) — the updater caps such a paid
    // record at its own due instead of re-settling it at the cycle total.
    const matchedViaFallback = !data.existingPaymentRecordId && !exactSetMatch && !!fallbackMatch;

    const resolvedExistingId = matchedExistingRecord?.id;
    let finalPaymentId = resolvedExistingId || buildCyclePaymentId(data.studentId);

    // Review 2026-12-16 (13th) P3: an account change on an existing
    // record moves ONLY the receiving account (record + linked income
    // tx). The old path re-ran the payment math: a partially-paid
    // cycle record gained the lesson amount again and lost its other
    // lessons. The fully-paid guard never covered partial records.
    // With no existing record there is nothing to move — an account
    // change must never mint a payment, so it is a no-op.
    if (data.accountChangeOnly && !matchedExistingRecord) {
      return Promise.resolve({ ok: true as const });
    }
    if (data.accountChangeOnly && matchedExistingRecord) {
      const movePromise = updateFullPaymentsStorage(prev => prev.map(p =>
        p.id === matchedExistingRecord.id && !p.deleted
          ? wrapMutation({ ...p, financeAccountId: targetAccountId } as PaymentRecord)
          : p
      ));
      return movePromise.then(
        () => {
          financeTransactions
            .filter(tx => !tx.deleted && tx.type === 'income' && tx.relatedPaymentId === matchedExistingRecord.id)
            .forEach(tx => updateFinanceTransaction(tx.id, { accountId: targetAccountId }));
          autoSyncEngine.notifyMutation('payments', matchedExistingRecord.id);
          return { ok: true as const };
        },
        (error: unknown) => ({ ok: false as const, error })
      );
    }

    // Review 2026-12-16 (13th) P2/P4: the scope this call bills on the
    // existing record (fresh-lesson share shrinks it, remaining
    // lessons / whole-cycle choice grow it) — see
    // resolveMarkCycleRecordScope. Settle/excess math below reads the
    // effective gross, not the stale record gross.
    const recordScope = matchedExistingRecord
      ? resolveMarkCycleRecordScope(matchedExistingRecord, data)
      : null;

    // N2/N12 (third-pass 2026-12-07): whether THIS payment fully settles
    // the cycle, mirroring the updater's own accumulate math below (a
    // partial record's previous paid amount accumulates; an already-paid
    // record re-marked at/below its total is already settled). The lesson
    // entries and the duplicate-settle branch both read this — a partial
    // payment must never stamp lessons 'paid' or settle a duplicate.
    const recordDueForSettle = recordScope?.effectiveAmountDue ?? data.amountDue;
    const newDiscount = Math.max(0, round2(Number(data.discountAmount) || 0));
    const recordDiscountForSettle = Number(matchedExistingRecord?.discountAmount || 0) + newDiscount;
    // P14 (fifth-pass 2026-12-07): captured at function scope — the lesson
    // accumulator below (in the updateFullLessonsStorage callback) reads it
    // as the fallback for a prior instalment's share. It was previously
    // declared inside the else block below, which left the later use
    // out of scope (TS2304).
    const prevPaidForSettle = matchedExistingRecord && matchedExistingRecord.status !== 'paid' ? (matchedExistingRecord.amountPaid || 0) : 0;
    let recordFullySettled: boolean;
    if (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0)) {
      recordFullySettled = true;
    } else {
      recordFullySettled = computePaymentRemainingBalance(recordDueForSettle, prevPaidForSettle + data.amountPaid, recordDiscountForSettle) <= 0;
    }

    // F-P2-18: capture the storage promises so the caller can learn
    // whether the writes actually persisted (a failure used to vanish
    // into an unhandled rejection while the toast claimed success).
    // Review 2026-12-15 P1-5: cash above the cycle's net due is an
    // ADVANCE, not stranded overpayment on the cycle record (the
    // auto-payment card promises the leftover stays as advance).
    // Converted via the FIFO allocator after the cycle settles;
    // income below still books the full cash once.
    const netDueForExcess = Math.max(0, round2(recordDueForSettle - recordDiscountForSettle));
    const totalCashForExcess = matchedExistingRecord?.status === 'paid'
      ? Math.max(data.amountPaid, matchedExistingRecord.amountPaid || 0)
      : prevPaidForSettle + data.amountPaid;
    const excessCash = recordFullySettled && !matchedViaFallback
      ? Math.max(0, round2(totalCashForExcess - netDueForExcess))
      : 0;
    const paymentsPromise = updateFullPaymentsStorage(prev => {
      let updatedExisting = false;
      // N11: lessons paid here consume advance credit that waived them
      // (linkPaidLessonsToAdvanceCredit at the returns below); P1-5
      // excess cash then becomes advance credit via FIFO allocation.
      const withExcessAdvance = (list: PaymentRecord[], lessonSource: Lesson[]): PaymentRecord[] =>
        excessCash > 0
          ? allocateAdvancePaymentFifo({
              studentId: data.studentId,
              studentName: data.studentName,
              groupId: data.groupId,
              groupName: data.groupName,
              numberOfLessons: 0,
              amount: excessCash,
              accountId: targetAccountId,
              notes: data.notes,
              todayStr: effectivePaidDate,
              paymentId: `pay_adv_${data.studentId}_${Date.now()}_overpay`
            }, list, students, groups, lessonSource, wrapMutation).updatedPayments
          : list;

      const next = prev.map(p => {
        if (resolvedExistingId && p.id === resolvedExistingId) {
          updatedExisting = true;
          finalPaymentId = p.id;
          // H10 / R1-5 (2026-12-06): re-marking an already-paid record with
          // an amount at or below its recorded total changes nothing — the
          // payment is already settled. Without this, a retry (or a third
          // mark-paid tap) re-settled the record at the incremental amount
          // and regressed amountPaid.
          if (p.status === 'paid' && data.amountPaid <= (p.amountPaid || 0)) {
            // #30: amounts stay untouched, but a legacy paid record
            // missing bundleSize is healed so it settles its cycle,
            // and a changed receiving account still moves (P3).
            const healedBundle = data.bundleSize || p.bundleSize || resolvedBundleSize;
            return (healedBundle === p.bundleSize && p.financeAccountId === targetAccountId)
              ? p
              : wrapMutation({ ...p, bundleSize: healedBundle, financeAccountId: targetAccountId } as PaymentRecord);
          }
          const prevPaid = p.status !== 'paid' ? (p.amountPaid || 0) : 0;
          const discount = Number(p.discountAmount || 0) + newDiscount;
          let totalPaid = Math.round((prevPaid + data.amountPaid) * 100) / 100;
          // F5 (fourth-pass 2026-12-07): a paid record reached through the
          // overlap fallback keeps its own due as a ceiling and keeps its
          // own lesson set — the cycle payment still settles the lessons
          // (recordFullySettled below), but the record itself must never
          // read paid-above-due or claim lessons it never billed. (The
          // income tx still books the full cash collected — see the H10
          // reconcile below — so no money is lost by the cap.)
          const cappedByFallback = matchedViaFallback && p.status === 'paid';
          if (cappedByFallback) totalPaid = Math.min(totalPaid, Number(p.amountDue) || 0);
          if (excessCash > 0) totalPaid = Math.min(totalPaid, netDueForExcess);
          // P2/P4 scope, recomputed on the queued record: shrink to a
          // fresh-lesson share / existing-only half cycle, grow to the
          // whole cycle / remaining lessons. A fallback-capped paid
          // record keeps its own gross and lesson set (F5).
          const scope = cappedByFallback
            ? { effectiveAmountDue: Number(p.amountDue) || 0, bundleSize: undefined as number | undefined, scopeChanged: false, shrink: false }
            : resolveMarkCycleRecordScope(p, data);
          const effectiveDue = scope.effectiveAmountDue;
          const nextRemaining = Math.max(0, Math.round((effectiveDue - discount - totalPaid) * 100) / 100);
          // Lesson set: a shrink keeps only the billed lessons; every
          // other call unions — a subset call must never wipe the
          // record's other cycle lessons (P3).
          const unionLessonIds = [...new Set([...(p.lessonIds || []), ...(data.lessonIds || [])])];
          return wrapMutation({
            ...p,
            bundleSize: scope.bundleSize ?? (p.bundleSize || resolvedBundleSize),
            amountDue: effectiveDue,
            amountPaid: totalPaid,
            discountAmount: discount > 0 ? discount : p.discountAmount,
            remainingBalance: nextRemaining,
            // R1-12 (2026-12-06): keep the original paid date — re-marking
            // must not make the payment look freshly paid. A first
            // completion (no paid date yet) still stamps today.
            status: derivePaymentRecordStatus(totalPaid, effectiveDue, discount),
            paidDate: p.paidDate || effectivePaidDate,
            // R20-finance2 + pass4 core #2: record this collection on
            // its own day. History keys off the record's REAL prior
            // collected amount, not the cash-math prevPaid (0 for an
            // already-paid record): a paid record topped up after a
            // price correction keeps its original collection dates and
            // only the delta lands today. A capped total below the
            // prior amount trims the newest entries (negative delta),
            // so history always sums to amountPaid.
            paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, round2(totalPaid - (p.amountPaid || 0)), effectivePaidDate),
            lessonDates: cappedByFallback
              ? p.lessonDates
              : scope.shrink
                ? data.lessonDates
                : ((data.lessonDates || []).length >= (p.lessonDates || []).length ? data.lessonDates : p.lessonDates),
            lessonIds: cappedByFallback
              ? p.lessonIds
              : scope.shrink
                ? data.lessonIds
                : unionLessonIds,
            financeAccountId: targetAccountId,
            notes: data.notes || `Bezahlt am ${effectivePaidDate}`
          } as PaymentRecord);
        }
        // Settle any duplicate or lingering pending record for the same student whose lesson IDs are covered
        // P2-15 (review round 3): a pending record with no price
        // (amountDue 0) must never be settled as paid by another cycle's
        // payment — leave it pending until a price is set.
        // N12 (third-pass 2026-12-07): a PARTIAL payment must never fully
        // settle a duplicate — only a payment that fully settles the cycle
        // settles the duplicate billing of it. Otherwise the duplicate
        // stays open with its own remaining balance.
        if (recordFullySettled && (p.amountDue ?? 0) > 0 && shouldSettlePendingCycleRecord(p, { studentId: data.studentId, lessonIds: data.lessonIds, lessonDates: data.lessonDates })) {
          return wrapMutation({
            ...p,
            bundleSize: p.bundleSize || resolvedBundleSize,
            status: 'paid',
            // Review 2026-12-15 P2-19: net of discount — writing the
            // gross invented money the discount had waived.
            amountPaid: Math.max(0, round2((Number(p.amountDue) || 0) - (Number(p.discountAmount) || 0))),
            remainingBalance: 0,
            paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, Math.round((Math.max(0, round2((Number(p.amountDue) || 0) - (Number(p.discountAmount) || 0))) - (p.amountPaid || 0)) * 100) / 100, effectivePaidDate), // R20P2-2
            paidDate: p.paidDate || effectivePaidDate,
            notes: `${p.notes || ''} (مسدد بالكامل)`.trim()
          } as PaymentRecord);
        }
        return p;
      });

      if (!updatedExisting) {
        // M26 / R1-20 (2026-12-06): the new record's status is derived
        // from its amounts — never hardcoded 'paid' with zero remaining.
        // A partial first payment used to be recorded as a fully-paid
        // cycle and the remaining debt silently vanished.
        const cappedPaid = excessCash > 0 ? Math.min(data.amountPaid, netDueForExcess) : data.amountPaid;
        const newRemaining = computePaymentRemainingBalance(data.amountDue, cappedPaid, newDiscount);
        const newStatus: PaymentStatus = derivePaymentRecordStatus(cappedPaid, data.amountDue, newDiscount);
        const newRecord: PaymentRecord = wrapMutation({
          id: finalPaymentId,
          studentId: data.studentId,
          studentName: data.studentName,
          groupId: data.groupId,
          groupName: data.groupName,
          // #30: bundleSize + paymentType — a paid bundle record must
          // settle its whole cycle, not reappear as due.
          bundleSize: resolvedBundleSize,
          paymentType: resolvedBundleSize > 1 ? 'package_bundle' : 'lesson_fee',
          amountDue: data.amountDue,
          amountPaid: cappedPaid,
          discountAmount: newDiscount > 0 ? newDiscount : undefined,
          remainingBalance: newRemaining,
          dueDate: today,
          paidDate: cappedPaid > 0 ? effectivePaidDate : undefined,
          paymentHistory: cappedPaid > 0 ? [{ date: effectivePaidDate, amount: cappedPaid }] : [],
          status: newStatus,
          financeAccountId: targetAccountId,
          lessonDates: data.lessonDates,
          lessonIds: data.lessonIds,
          notes: data.notes || `Bezahlt am ${effectivePaidDate}`,
          createdAt: new Date().toISOString()
        } as PaymentRecord);
        const lessonSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
        return withExcessAdvance(linkPaidLessonsToAdvanceCredit([newRecord, ...next], data.studentId, data.lessonIds, lessonSource, wrapMutation), lessonSource);
      }
      const lessonSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
      return withExcessAdvance(linkPaidLessonsToAdvanceCredit(next, data.studentId, data.lessonIds, lessonSource, wrapMutation), lessonSource);
    });

    // Update all covered lessons by lesson ID so paying one lesson never marks other lessons on the same date
    const targetDates = new Set<string>();
    if (targetIds.size === 0) {
      (data.lessonDates || []).forEach(dStr => {
        const match = dStr?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
        if (match) targetDates.add(normalizeDateToISO(match[1]));
      });
    }

    // F-P2-18: capture the storage promise — see paymentsPromise above.
    const lessonsPromise = updateFullLessonsStorage(allLessons => {
      const matchingIndices: number[] = [];
      allLessons.forEach((l, idx) => {
        const matchesId = targetIds.has(l.id);
        const matchesDate = targetIds.size === 0 && (l.studentId === data.studentId || (l.groupId && l.groupId === data.groupId)) && targetDates.has(normalizeDateToISO(l.date));
        if (matchesId || matchesDate) {
          matchingIndices.push(idx);
        }
      });

      const splitCount = matchingIndices.length > 0 ? matchingIndices.length : Math.max(1, data.lessonIds.length);
      // P14 (fifth-pass 2026-12-07, N2 residual): the accumulator below
      // must add only the NEW money this call brings, and must credit the
      // money a prior instalment already collected. `data.amountPaid` is
      // new money except on an H10 no-op re-mark of an already-paid
      // record (re-adding it double-counted the lesson on every retry);
      // a paid record re-settled above its total brings only the excess.
      // And a prior instalment paid via recordPayment never wrote
      // per-student entries, so its share is invisible to prevEntryPaid
      // — `priorShares` carries this call's share of the record's
      // previous paid amount (prevPaidForSettle, captured before this
      // write) as the fallback.
      const rawNewMoneyTotal = (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0))
        ? 0
        : (matchedExistingRecord?.status === 'paid'
          ? Math.max(0, round2(data.amountPaid - (matchedExistingRecord.amountPaid || 0)))
          : data.amountPaid);
      const newMoneyTotal = excessCash > 0
        ? Math.min(rawNewMoneyTotal, Math.max(0, round2(netDueForExcess - prevPaidForSettle)))
        : rawNewMoneyTotal;
      const shares = splitPaymentAcrossLessons(newMoneyTotal, splitCount);
      const priorShares = splitPaymentAcrossLessons(prevPaidForSettle, splitCount);
      const dueShares = splitPaymentAcrossLessons(recordDueForSettle, splitCount);
      const shareByLessonIndex = new Map<number, number>();
      const priorShareByLessonIndex = new Map<number, number>();
      const dueShareByLessonIndex = new Map<number, number>();
      matchingIndices.forEach((lessonIdx, orderIdx) => {
        shareByLessonIndex.set(lessonIdx, shares[orderIdx] ?? shares[shares.length - 1]);
        priorShareByLessonIndex.set(lessonIdx, priorShares[orderIdx] ?? priorShares[priorShares.length - 1]);
        dueShareByLessonIndex.set(lessonIdx, dueShares[orderIdx] ?? dueShares[dueShares.length - 1]);
      });

      return allLessons.map((l, idx) => {
        if (shareByLessonIndex.has(idx)) {
          const perLessonFee = shareByLessonIndex.get(idx)!;
          const perLessonDue = dueShareByLessonIndex.get(idx)!;
          const currentStudentPayments = l.studentPayments || {};
          // N2 (third-pass 2026-12-07): a partial cycle payment must NOT
          // stamp the lesson 'paid'. The entry accumulates (previous paid
          // + this instalment's share) and reads 'partial' until the
          // record is fully settled — otherwise the remaining debt
          // vanishes from the due-cycles list, which reads these entries.
          const prevEntry: any = currentStudentPayments[data.studentId]
            || (l.report?.studentPayments as any)?.[data.studentId];
          const prevEntryPaid = Number(prevEntry?.amountPaid ?? prevEntry?.amount ?? 0) || 0;
          // P14: the entry already carries the money prior mark-paid
          // instalments attributed to this lesson; the record's previous
          // paid amount may hold MORE (a recordPayment instalment wrote
          // no entry). Credit the larger of the two as the prior money —
          // never both — then add this instalment's share.
          const priorShare = priorShareByLessonIndex.get(idx) ?? 0;
          const cumulativePaid = round2(Math.max(prevEntryPaid, priorShare) + perLessonFee);
          const entryStatus: PaymentStatus = recordFullySettled
            ? 'paid'
            : (cumulativePaid > 0 ? 'partial' : 'pending');
          const updatedStudentPayments = {
            ...currentStudentPayments,
            [data.studentId]: {
              studentId: data.studentId,
              studentName: data.studentName,
              paymentStatus: entryStatus,
              amountPaid: cumulativePaid,
              amountDue: perLessonDue
            }
          };

          const isGroupLesson = Boolean(l.groupId);
          let allGroupStudentsPaid = false;
          if (isGroupLesson) {
            const groupSts = students.filter(s => s.groupId === l.groupId && !s.deleted && !isArchivedRecord(s));
            allGroupStudentsPaid = groupSts.length > 0 && groupSts.every(gst => {
              const sp = updatedStudentPayments[gst.id];
              return sp?.paymentStatus === 'paid' || (sp as any)?.status === 'paid'
                || sp?.paymentStatus === 'exempted' || (sp as any)?.status === 'exempted';
            });
          }

          const overallStatus = isGroupLesson
            ? (allGroupStudentsPaid ? 'paid' : 'partial')
            : entryStatus;

          const totalPaidOnLesson = Object.values(updatedStudentPayments).reduce(
            (sum: number, sp: any) => sum + (sp?.amountPaid || sp?.amount || 0), 0
          );

          return wrapMutation({
            ...l,
            paymentStatus: overallStatus,
            amountPaid: totalPaidOnLesson,
            studentPayments: updatedStudentPayments,
            report: l.report ? {
              ...l.report,
              paymentStatus: overallStatus,
              amountPaid: totalPaidOnLesson,
              studentPayments: updatedStudentPayments
            } : undefined
          } as any);
        }
        return l;
      });
    });

    // N31 (third-pass 2026-12-07): the income reconciliation runs only
    // AFTER the payment write resolves. Minting it synchronously left
    // orphan income in Finance when the durable payment write failed.
    paymentsPromise.then(() => {
      if (data.amountPaid > 0) {
        const txNote = `دورة دراسية: ${data.studentName} (${data.groupName})` + (data.notes ? ` - ${data.notes}` : '');
        // H10 (2026-12-06): the income for a cycle is ONE transaction for
        // the record's TOTAL paid amount — never one per mark-paid tap. A
        // record settled in two instalments has two txs; re-marking paid used
        // to update the FIRST tx to the full amount while the second stayed,
        // double-counting income. Reconcile: keep the first linked tx at the
        // record total, delete any extra linked txs. An already-paid record
        // re-settled with an amount at or below its recorded total keeps
        // that total (idempotent re-mark).
        // #2: new cash only — a no-op re-mark brings none, a paid
        // record re-settled above its total brings the excess.
        const newCashForTx = (matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0))
          ? 0
          : (matchedExistingRecord?.status === 'paid'
            ? Math.max(0, round2(data.amountPaid - (matchedExistingRecord.amountPaid || 0)))
            : data.amountPaid);
        const linkedTxs = financeTransactions.filter(
          tx => !tx.deleted && tx.type === 'income' && tx.relatedPaymentId === finalPaymentId
        );
        const totalPaidForTx = resolveCycleIncomeTxAmount({
          linkedIncomeTotal: linkedTxs.length > 0
            ? linkedTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0)
            : null,
          prevRecordStatus: matchedExistingRecord?.status,
          prevAmountPaid: matchedExistingRecord?.amountPaid || 0,
          newCash: newCashForTx
        });
        if (linkedTxs.length > 0) {
          updateFinanceTransaction(linkedTxs[0].id, {
            amount: totalPaidForTx,
            accountId: targetAccountId,
            note: txNote
          });
          linkedTxs.slice(1).forEach(tx => deleteFinanceTransaction(tx.id));
        } else if (totalPaidForTx > 0) {
          addFinanceTransaction({
            type: 'income',
            amount: totalPaidForTx,
            accountId: targetAccountId,
            categoryId: 'cat_student_fees',
            date: effectivePaidDate,
            note: txNote,
            relatedStudentId: data.studentId,
            relatedPaymentId: finalPaymentId
          });
        }
      }
    }).catch(() => {
      // The payment write failed — no income is minted for it (N31).
    });

    // N2: the student reads 'paid' only when the cycle is fully settled;
    // a partial payment leaves them 'partial', never 'paid'.
    setStudents(prev => prev.map(s => s.id === data.studentId ? wrapMutation({ ...s, paymentStatus: recordFullySettled ? 'paid' : (data.amountPaid > 0 ? 'partial' : s.paymentStatus) } as Student) : s));
    autoSyncEngine.notifyMutation('payments', finalPaymentId);
    autoSyncEngine.notifyMutation('lessons', data.studentId);
    /* confetti removed */
    // F-P2-18: resolve with the real outcome of both storage writes —
    // ok:false (never a rejection) when either write failed.
    return Promise.all([paymentsPromise, lessonsPromise]).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error })
    );
  }, [
    addFinanceTransaction,
    deleteFinanceTransaction,
    financeAccounts,
    financeTransactions,
    groups,
    lessons,
    payments,
    students,
    updateFinanceTransaction,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]);

  const markCyclePaymentNotYet = useCallback((data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    bundleSize?: number;
    cycleLength?: number;
  }) => {
    // #30: Finance-created cycle records carry their bundleSize.
    const resolvedBundleSize = resolveCycleBundleSize(data);
    // N28 (third-pass 2026-12-07): with no id, resolve the record first —
    // an existing open record for the same student with overlapping lesson
    // ids is updated in place instead of minting a duplicate pending
    // record (a rapid double-tap used to mint two records for one cycle
    // and double-count the due total).
    let resolvedExistingId = data.existingPaymentRecordId;
    if (!resolvedExistingId) {
      const sources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
      const targetIds = new Set((data.lessonIds || []).filter(id => id && !id.startsWith('virtual_')));
      const found = targetIds.size > 0 ? sources.find(p => {
        if (!p || p.deleted || p.studentId !== data.studentId) return false;
        if (p.status === 'paid' || p.status === 'exempted') return false;
        const recIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(id => id && !id.startsWith('virtual_'));
        return recIds.some(id => targetIds.has(id));
      }) : undefined;
      if (found) resolvedExistingId = found.id;
    }
    if (!resolvedExistingId) {
      const today = formatLocalDate();
      const newRecord: PaymentRecord = wrapMutation({
        // N9-F11: random suffix (as addPaymentRecord does) — two taps in
        // the same millisecond used to mint the same id twice.
        id: `pay_due_${data.studentId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentId: data.studentId,
        studentName: data.studentName,
        groupId: data.groupId,
        groupName: data.groupName,
        bundleSize: resolvedBundleSize,
        paymentType: resolvedBundleSize > 1 ? 'package_bundle' : 'lesson_fee',
        amountDue: data.amountDue,
        amountPaid: 0,
        remainingBalance: data.amountDue,
        dueDate: today,
        status: 'pending',
        lessonDates: data.lessonDates,
        lessonIds: data.lessonIds,
        notes: 'Noch offen (In Erwartung)',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      updateFullPaymentsStorage(prev => {
        // N9-F11: the N28 pre-check above reads a snapshot — two taps
        // before the first write lands both see no existing record and
        // both mint. Re-check inside the queued updater (which sees the
        // first write) and skip the mint when a live open record already
        // covers one of these lessons.
        const targetIds = new Set((data.lessonIds || []).filter(id => id && !id.startsWith('virtual_')));
        if (targetIds.size > 0) {
          const dup = prev.find(p => {
            if (!p || p.deleted || p.studentId !== data.studentId) return false;
            if (p.status === 'paid' || p.status === 'exempted') return false;
            const recIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(id => id && !id.startsWith('virtual_'));
            return recIds.some(id => targetIds.has(id));
          });
          if (dup) return prev;
        }
        return [newRecord, ...prev];
      });
      return;
    }
    // M25 (2026-12-06): with an existing record the old code did nothing
    // — the "mark as unpaid invoice" tap in Finance silently failed and
    // the prorated invoice stayed settled. Update the record in place:
    // the passed amountDue is the NET amount still owed, so the record's
    // amountDue is rebuilt as paid + discount + that net amount (keeping
    // its remaining balance equal to the passed amount). Paid and exempted
    // records are never reopened this way.
    updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.id !== resolvedExistingId || p.deleted || p.status === 'paid' || p.status === 'exempted') return p;
      if (!(data.amountDue > 0)) return p;
      const paid = Number(p.amountPaid || 0);
      const discount = Number(p.discountAmount || 0);
      const nextDue = Math.max(0, round2(paid + discount + data.amountDue));
      // Review 2026-12-16 (13th) P2 (pending variant): the invoice
      // scope follows the teacher's choice — existing-only shrinks
      // the bundle to the lessons done so far, whole-cycle grows it.
      // The old `p.bundleSize ||` kept a stale full-cycle bundle on a
      // half-cycle invoice (and vice versa).
      const scope = resolveMarkCycleRecordScope(p, data);
      return wrapMutation({
        ...p,
        bundleSize: scope.bundleSize ?? (p.bundleSize || resolvedBundleSize),
        amountDue: nextDue,
        remainingBalance: computePaymentRemainingBalance(nextDue, paid, discount),
        status: derivePaymentRecordStatus(paid, nextDue, discount),
        paidDate: paid > 0 ? p.paidDate : undefined,
        lessonDates: data.lessonDates,
        lessonIds: data.lessonIds,
        notes: 'Noch offen (In Erwartung)'
      } as PaymentRecord);
    }));
  }, [payments, updateFullPaymentsStorage, wrapMutation]);

  const recordAdvancePayment = useCallback((data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    numberOfLessons: number;
    amount: number;
    accountId?: string;
    notes?: string;
  }) => {
    // S8-60 (eighth review): a zero/negative advance is not a payment —
    // no FIFO materialization of debts, no status flip, no writes.
    if (!(Number(data.amount) > 0)) return;
    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(data.accountId, financeAccounts);
    const finalPaymentId = `pay_adv_${data.studentId}_${Date.now()}`;
    // P6: FIFO allocation — apply paid amount to oldest due debts first, preserve unpaid remainders,
    // and convert ONLY the excess cash into advance lesson credit (never double-counting money or income).
    // S8-19: the allocation is computed INSIDE the queued updater from
    // `prev` — computing it from a snapshot taken before the queue and
    // writing that snapshot back overwrote any payment change that
    // landed in between.
    let allocation: ReturnType<typeof allocateAdvancePaymentFifo> | null = null;
    const paymentsPromise = updateFullPaymentsStorage((prev) => {
      const currentLessonsSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
        ? fullLessonsRef.current
        : lessons;
      allocation = allocateAdvancePaymentFifo(
        {
          studentId: data.studentId,
          studentName: data.studentName,
          groupId: data.groupId,
          groupName: data.groupName,
          numberOfLessons: data.numberOfLessons,
          amount: data.amount,
          accountId: targetAccountId,
          notes: data.notes,
          todayStr: today,
          paymentId: finalPaymentId
        },
        prev,
        students,
        groups,
        currentLessonsSource,
        wrapMutation
      );
      return allocation.updatedPayments;
    });

    // N31: side effects only after the payment write lands — and only
    // then is `allocation` (computed inside the updater) final.
    paymentsPromise.then(() => {
    if (!allocation) return;
    const settledAllocation = allocation;
    // Mark lessons covered by any debt record that became fully settled via FIFO
    if (settledAllocation.fullySettledLessonIds.length > 0) {
      const allocation = settledAllocation;
      const settledSet = new Set(allocation.fullySettledLessonIds);
      updateFullLessonsStorage(allLessons =>
        allLessons.map(l => {
          if (!l || !settledSet.has(l.id)) return l;
          const existingSp = l.studentPayments?.[data.studentId];
          const updatedStudentPayments = {
            ...(l.studentPayments || {}),
            [data.studentId]: {
              studentId: data.studentId,
              studentName: data.studentName,
              paymentStatus: 'paid' as const,
              amountPaid: existingSp?.amountDue || l.amountDue || 0,
              amountDue: existingSp?.amountDue || l.amountDue || 0
            }
          };
          const isGroupLesson = Boolean(l.groupId);
          let allGroupStudentsPaid = false;
          if (isGroupLesson) {
            const groupSts = students.filter(s => s.groupId === l.groupId && !s.deleted && !isArchivedRecord(s));
            allGroupStudentsPaid = groupSts.length > 0 && groupSts.every(gst => {
              const sp = updatedStudentPayments[gst.id];
              return sp?.paymentStatus === 'paid' || (sp as any)?.status === 'paid'
                || sp?.paymentStatus === 'exempted' || (sp as any)?.status === 'exempted';
            });
          }
          const overallStatus = isGroupLesson ? (allGroupStudentsPaid ? 'paid' : 'partial') : 'paid';
          return wrapMutation({
            ...l,
            paymentStatus: overallStatus,
            studentPayments: updatedStudentPayments,
            report: l.report ? {
              ...l.report,
              paymentStatus: overallStatus,
              studentPayments: updatedStudentPayments
            } : undefined
          } as any);
        })
      );
    }

    // Strictly ONE treasury income transaction for the cash actually received (`data.amount`)
    if (data.amount > 0) {
      const txNote = settledAllocation.allocatedToDebtAmount > 0 && settledAllocation.excessAdvanceAmount > 0
        ? `سداد FIFO (${settledAllocation.allocatedToDebtAmount} للديون + ${settledAllocation.excessAdvanceAmount} رصيد مقدم لعدد ${settledAllocation.excessAdvanceLessons} حصص): ${data.studentName} (${data.groupName})`
        : settledAllocation.allocatedToDebtAmount > 0
          ? `سداد ديون مستحقة FIFO: ${data.studentName} (${data.groupName})`
          : `سداد حصص مقدم: ${data.studentName} (${settledAllocation.excessAdvanceLessons} حصص - ${data.groupName})` + (data.notes ? ` - ${data.notes}` : '');
      addFinanceTransaction({
        type: 'income',
        amount: data.amount,
        accountId: targetAccountId,
        categoryId: 'cat_student_fees',
        date: today,
        note: txNote,
        relatedStudentId: data.studentId,
        relatedPaymentId: settledAllocation.primaryPaymentRecordId
      });
    }

    const hasRemainingUnpaidDebt = settledAllocation.updatedPayments.some(
      p => !p.deleted && p.studentId === data.studentId && p.status !== 'paid' && p.status !== 'exempted' && (p.remainingBalance ?? (p.amountDue - (p.amountPaid || 0) - (p.discountAmount || 0))) > 0
    );
    setStudents(prev => prev.map(s => s.id === data.studentId ? wrapMutation({ ...s, paymentStatus: hasRemainingUnpaidDebt ? 'partial' : 'paid' } as Student) : s));
    autoSyncEngine.notifyMutation('payments', settledAllocation.primaryPaymentRecordId);
    }).catch(() => {
      // The payment write failed — no income is minted for it (N31).
    });
    /* confetti removed */
  }, [
    addFinanceTransaction,
    financeAccounts,
    fullLessonsRef,
    groups,
    lessons,
    students,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]);

  const exemptCyclePayment = useCallback((data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    lessonIds: string[];
    existingPaymentRecordId?: string;
    notes?: string;
  }) => {
    const today = formatLocalDate();

    // 1. Mark lessons as exempted — including the per-student payment
    // state in `studentPayments` and the lesson report (N29, third-pass
    // 2026-12-07: the old code left the report still reading 'paid' with
    // the old amounts while the lesson itself read 'exempted').
    // N9-F1: a shared group lesson exempts ONLY this student — see
    // applyCycleExemptionToLesson (S8-18 mirror). The old inline code
    // zeroed paymentStatus/amountDue/amountPaid on the whole lesson.
    if (data.lessonIds && data.lessonIds.length > 0) {
      updateFullLessonsStorage(prev => prev.map(l => {
        if (data.lessonIds.includes(l.id)) {
          const groupStudentIds = l.groupId
            ? students
              .filter(st => !st.deleted && !isArchivedRecord(st) && st.groupId === l.groupId)
              .map(st => st.id)
            : [];
          return wrapMutation(applyCycleExemptionToLesson(l, data.studentId, groupStudentIds));
        }
        return l;
      }));
    }

    // 2. Soft-delete the existing payment record (never hard-delete — the
    // record is money history) and save an exemption record with 0 amount.
    // H11 (2026-12-06): the old hard-delete kept the collected money in
    // Finance while the debt record vanished. The collected amount is
    // reversed out of Finance with the record.
    // N29 (third-pass 2026-12-07): with no record id, fall back to a
    // lesson-id lookup (as updateLessonPaymentStatus does) — otherwise the
    // lessons were zeroed while the payment record stayed fully live.
    const exemptSources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
    const exemptRecordIds = (p: PaymentRecord): string[] =>
      Array.from(new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(Boolean)));
    // Review 2026-12-15 P2-16: an advance/exemption record is never
    // the exempt target — exempting lessons linked to advance credit
    // used to soft-delete the advance record and reverse its whole
    // income. Advance cash stays; only billing records are exempted.
    const exemptTarget = data.existingPaymentRecordId
      ? (fullPaymentsRef.current || []).find(p => p.id === data.existingPaymentRecordId
          && !p.deleted && p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' && p.status !== 'exempted')
      : exemptSources.find(p => {
          if (!p || p.deleted || p.studentId !== data.studentId || p.status === 'exempted') return false;
          if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption') return false;
          const ids = exemptRecordIds(p);
          return ids.length > 0 && ids.some(id => (data.lessonIds || []).includes(id));
        });
    const resolvedExemptId = exemptTarget?.id;
    // Money to reverse out of Finance: the whole collected amount when
    // the record is fully covered by the exemption, otherwise only the
    // exempted lessons' pro-rata share of a fully-paid record.
    let collectedAmount = 0;
    if (exemptTarget) {
      const targetIds = exemptRecordIds(exemptTarget);
      const exemptedCount = targetIds.filter(id => (data.lessonIds || []).includes(id)).length;
      const fullyCovered = targetIds.length > 0 && exemptedCount >= targetIds.length;
      if (fullyCovered) {
        collectedAmount = exemptTarget.amountPaid || 0;
      } else if (exemptTarget.status === 'paid' && targetIds.length > 0 && exemptedCount > 0) {
        // Review17 #6: the collected share is NET of discount — the
        // parent paid (due − discount), so exempting refunds that
        // slice, not the gross slice.
        const netDue = Math.max(0, (Number(exemptTarget.amountDue) || 0) - (Number(exemptTarget.discountAmount) || 0));
        const share = Math.round((netDue / targetIds.length) * exemptedCount * 100) / 100;
        collectedAmount = Math.min(exemptTarget.amountPaid || 0, share);
      }
    }
    // P13 (fifth-pass 2026-12-07, N31 residual): the Finance reversal
    // runs only AFTER the payment write resolves — the old synchronous
    // call deleted/shrank the income transaction while the dl_payments
    // write was still in flight, so a failed write left the record paid
    // with its money gone from Finance. Mirrors toggleQuickPaymentStatus.
    const paymentsPromise = updateFullPaymentsStorage(prev => {
      let remainingPayments = prev;
      if (resolvedExemptId) {
        const liveTarget = prev.find(p => p.id === resolvedExemptId);
        const targetIds = liveTarget ? exemptRecordIds(liveTarget) : [];
        const fullyCovered = targetIds.length > 0 && targetIds.every(id => (data.lessonIds || []).includes(id));
        if (fullyCovered) {
          remainingPayments = prev.map(p => p.id === resolvedExemptId ? wrapDeletion(p) : p);
        } else if (liveTarget && targetIds.length > 0) {
          // The record also bills lessons that stay payable: shrink it by
          // the exempted lessons' share instead of killing the whole debt
          // (same share math as exemptSingleLesson).
          const exemptedCount = targetIds.filter(id => (data.lessonIds || []).includes(id)).length;
          const share = Math.round(((Number(liveTarget.amountDue) || 0) / targetIds.length) * exemptedCount * 100) / 100;
          const nextDue = Math.max(0, round2((Number(liveTarget.amountDue) || 0) - share));
          // Review17 #6: discount shrinks with the exempted lessons
          // and a paid record gives back only the NET share.
          const discount = scaleDiscountAfterLessonRemoval(
            Number(liveTarget.discountAmount || 0), targetIds.length, exemptedCount
          );
          const netShare = Math.max(0, round2(share - (Number(liveTarget.discountAmount || 0) - discount)));
          const nextPaid = liveTarget.status === 'paid'
            ? Math.max(0, round2((Number(liveTarget.amountPaid) || 0) - netShare))
            : (Number(liveTarget.amountPaid) || 0);
          const remainingIds = (liveTarget.lessonIds || []).filter(id => !(data.lessonIds || []).includes(id));
          remainingPayments = prev.map(p => p.id === resolvedExemptId ? wrapMutation({
            ...p,
            amountDue: nextDue,
            amountPaid: nextPaid,
            discountAmount: discount > 0 ? discount : p.discountAmount,
            bundleSize: p.bundleSize ? Math.max(1, p.bundleSize - exemptedCount) : p.bundleSize,
            remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
            status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
            lessonId: p.lessonId && (data.lessonIds || []).includes(p.lessonId) ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds,
            paidDate: nextPaid > 0 ? p.paidDate : undefined
          } as PaymentRecord) : p);
        }
      }
      const exemptionRecord: PaymentRecord = wrapMutation({
        id: `pay_exempt_${data.studentId}_${Date.now()}`,
        studentId: data.studentId,
        studentName: data.studentName,
        groupId: data.groupId,
        groupName: data.groupName,
        // Tenth review P1-1: bundleSize is the lessons actually
        // exempted — copying the target cycle's full bundleSize made
        // a partial exemption settle the whole cycle.
        bundleSize: resolveCycleBundleSize({ lessonIds: data.lessonIds || [] }),
        amountDue: 0,
        amountPaid: 0,
        remainingBalance: 0,
        status: 'exempted',
        paymentType: 'exemption',
        dueDate: today,
        paidDate: today,
        lessonIds: data.lessonIds || [],
        notes: data.notes || 'تم الإعفاء من الدفع ومسح الاستحقاق',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      return [exemptionRecord, ...remainingPayments];
    });
    paymentsPromise.then(() => {
      if (exemptTarget && collectedAmount > 0) {
        reverseRecordIncomeTransactions(exemptTarget.id, collectedAmount);
      }
    }).catch(() => {
      // The payment write failed — no Finance reversal is applied.
    });

    autoSyncEngine.notifyMutation('payments', `exempt_${data.studentId}`);
    autoSyncEngine.notifyMutation('lessons', data.studentId);
  }, [fullPaymentsRef, payments, reverseRecordIncomeTransactions, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]);

  const exemptSingleLesson = useCallback((lessonId: string, notes?: string) => {
    const today = formatLocalDate();
    const targetLesson = lessons.find(l => l.id === lessonId);
    if (!targetLesson) return;

    updateFullLessonsStorage(prev => prev.map(l => {
      if (l.id === lessonId) {
        // S8-18: a group lesson is exempted only in THIS student's entry
        // — zeroing the whole lesson erased every other student's fee.
        if (l.groupId && targetLesson.studentId) {
          const nextStudentPayments = {
            ...(l.studentPayments || {}),
            [targetLesson.studentId]: {
              ...((l.studentPayments || {})[targetLesson.studentId] || {}),
              studentId: targetLesson.studentId,
              paymentStatus: 'exempted' as PaymentStatus,
              status: 'exempted' as PaymentStatus,
              amountPaid: 0,
              amount: 0
            }
          };
          const groupStudentIds = students
            .filter(st => !st.deleted && !isArchivedRecord(st) && st.groupId === l.groupId)
            .map(st => st.id);
          return wrapMutation({
            ...l,
            studentPayments: nextStudentPayments,
            paymentStatus: groupStudentIds.length > 0
              ? deriveGroupLessonPaymentStatus(nextStudentPayments as any, groupStudentIds)
              : l.paymentStatus,
            report: l.report ? { ...l.report, studentPayments: nextStudentPayments as any } : l.report
          } as Lesson);
        }
        // Review 2026-12-16 P18 (same class): clear per-student entries
        // in both shapes, or readers still see 'paid' + amount on an
        // exempted lesson.
        const clearEntries = (entries: Record<string, any> | undefined) => entries
          ? Object.fromEntries(Object.entries(entries).map(([id, e]: [string, any]) => [id, {
              ...e, paymentStatus: 'exempted' as PaymentStatus, status: 'exempted' as PaymentStatus,
              amountPaid: 0, amount: 0, amountDue: 0
            }]))
          : entries;
        return wrapMutation({
          ...l,
          paymentStatus: 'exempted' as PaymentStatus,
          amountDue: 0,
          amountPaid: 0,
          studentPayments: clearEntries(l.studentPayments as any),
          report: l.report ? {
            ...l.report,
            paymentStatus: 'exempted' as PaymentStatus,
            amountPaid: 0,
            studentPayments: clearEntries(l.report.studentPayments as any)
          } : l.report
        } as Lesson);
      }
      return l;
    }));

    // H11 (2026-12-06): a multi-lesson record keeps the exempted lesson's
    // share in its amounts no longer — drop the lesson and its share of the
    // price. A record already paid in full gives that share back (same
    // money-back rule as cancelling a paid lesson); a pending/partial
    // record just owes less. Single-lesson records still die with the
    // lesson. (lessonId + lessonIds can name the same lesson twice — the
    // id set is deduplicated before counting.)
    const lessonDateIso = targetLesson.date ? normalizeDateToISO(targetLesson.date) : '';
    const recordLessonIds = (p: PaymentRecord): string[] =>
      Array.from(new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].filter(Boolean)));
    const exemptSources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
    const exemptPlans: { recordId: string; share: number; wasPaid: boolean }[] = [];
    exemptSources.forEach(p => {
      if (!p || p.deleted || p.status === 'exempted') return;
      // S8-18: only this student's records — a shared lesson id must not
      // exempt (or reverse) another student's money.
      if (targetLesson.studentId && p.studentId !== targetLesson.studentId) return;
      const ids = recordLessonIds(p);
      if (!ids.includes(lessonId)) return;
      // S8-18: single-lesson records get a reversal plan too — they used
      // to be hard-deleted with their collected income left in Finance.
      // Review17 #6: reversal share is NET of the lesson's discount
      // slice (what was actually collected for it).
      const netDue = Math.max(0, (Number(p.amountDue) || 0) - (Number(p.discountAmount) || 0));
      const share = ids.length <= 1
        ? (Number(p.amountPaid) || 0)
        : Math.round((netDue / ids.length) * 100) / 100;
      exemptPlans.push({ recordId: p.id, share, wasPaid: p.status === 'paid' || (Number(p.amountPaid) || 0) > 0 });
    });

    // P13 (fifth-pass 2026-12-07, N31 residual): same staging as
    // exemptCyclePayment — reverse Finance income only after the
    // payment write resolves, mirroring toggleQuickPaymentStatus.
    const paymentsPromise = updateFullPaymentsStorage(prev => {
      const updated = prev
        .map(p => {
          if (p.deleted || p.status === 'exempted') return p;
          if (targetLesson.studentId && p.studentId !== targetLesson.studentId) return p;
          const ids = recordLessonIds(p);
          if (!ids.includes(lessonId)) return p;
          // S8-18: soft-delete the single-lesson record (tombstone syncs,
          // income reversed via exemptPlans) instead of hard-filtering it.
          if (ids.length <= 1) return wrapDeletion(p);
          const plan = exemptPlans.find(r => r.recordId === p.id);
          const netShare = plan ? plan.share : Math.round((Math.max(0, (Number(p.amountDue) || 0) - (Number(p.discountAmount) || 0)) / ids.length) * 100) / 100;
          const grossShare = Math.round(((Number(p.amountDue) || 0) / ids.length) * 100) / 100;
          const remainingIds = (p.lessonIds || []).filter(id => id !== lessonId);
          const lessonIdGone = p.lessonId === lessonId || !p.lessonId;
          const nextDue = Math.max(0, round2((Number(p.amountDue) || 0) - grossShare));
          const nextPaid = p.status === 'paid' ? Math.max(0, round2((Number(p.amountPaid) || 0) - netShare)) : (Number(p.amountPaid) || 0);
          // #25/#3: scale discount + bundleSize with the removed lesson.
          const discount = scaleDiscountAfterLessonRemoval(Number(p.discountAmount || 0), ids.length);
          const remainingDates = (p.lessonDates || []).filter(d => {
            if (!lessonDateIso) return true;
            const m = d?.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
            return !(m && normalizeDateToISO(m[1]) === lessonDateIso);
          });
          return wrapMutation({
            ...p,
            amountDue: nextDue,
            amountPaid: nextPaid,
            // Review17 #6: PERSIST the scaled discount (it was only
            // used for remainingBalance, so every recompute read the
            // full discount again: 800 remaining instead of 900) and
            // shrink bundleSize with the removed lesson.
            discountAmount: discount > 0 ? discount : p.discountAmount,
            bundleSize: p.bundleSize ? Math.max(1, p.bundleSize - 1) : p.bundleSize,
            remainingBalance: computePaymentRemainingBalance(nextDue, nextPaid, discount),
            status: derivePaymentRecordStatus(nextPaid, nextDue, discount),
            lessonId: lessonIdGone ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds,
            lessonDates: remainingDates,
            paidDate: nextPaid > 0 ? p.paidDate : undefined
          } as PaymentRecord);
        });
      const exemptionRecord: PaymentRecord = wrapMutation({
        id: `pay_exempt_l_${lessonId}_${Date.now()}`,
        studentId: targetLesson.studentId || '',
        studentName: targetLesson.studentName || targetLesson.groupName || targetLesson.title,
        groupId: targetLesson.groupId || '',
        groupName: targetLesson.groupName || 'Gruppe',
        lessonId: targetLesson.id,
        lessonIds: [targetLesson.id],
        amountDue: 0,
        amountPaid: 0,
        remainingBalance: 0,
        dueDate: targetLesson.date || today,
        paidDate: today,
        status: 'exempted',
        paymentType: 'exemption',
        notes: notes || 'تم الإعفاء من الدفع للحصة الفردية ومسح الاستحقاق',
        createdAt: new Date().toISOString()
      } as PaymentRecord);
      return [exemptionRecord, ...updated];
    });
    paymentsPromise.then(() => {
      exemptPlans.forEach(plan => {
        if (plan.wasPaid && plan.share > 0) reverseRecordIncomeTransactions(plan.recordId, plan.share);
      });
    }).catch(() => {
      // The payment write failed — no Finance reversal is applied.
    });

    autoSyncEngine.notifyMutation('lessons', lessonId);
  }, [fullPaymentsRef, lessons, payments, reverseRecordIncomeTransactions, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]);

  const toggleQuickPaymentStatus = useCallback((paymentId: string) => {
    const today = formatLocalDate();
    // H9 (2026-12-06): a 0-amount record can never be marked paid — no
    // price, no payment. Refuse with the price prompt instead of writing
    // a paid record with 0 due / 0 paid. (Un-paying a paid record is
    // unaffected — the toggle's other direction.)
    const targetRec = payments.find(p => p.id === paymentId)
      || (fullPaymentsRef.current || []).find(p => p.id === paymentId);
    // S8-17: an exempted record is settled by exemption — the quick
    // toggle must never convert it into a payment.
    if (targetRec && (targetRec.status === 'exempted' || targetRec.paymentType === 'exemption')) {
      return;
    }
    if (targetRec && targetRec.status !== 'paid' && (targetRec.amountDue || 0) <= 0) {
      triggerToast(_t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return;
    }
    // S8-17: derive the student BEFORE the async write — the updater
    // runs inside the payment queue, so reading a variable it sets
    // synchronously afterwards always saw '' and the student status
    // never updated.
    const targetStId = targetRec?.studentId || '';
    let newStStatus: PaymentStatus = 'pending';
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(undefined, financeAccounts);
    // N3/N14/N31 (third-pass 2026-12-07): Finance side-effects are staged
    // here and applied only AFTER the payment write resolves (see .then
    // below) — never inside the updater, and never for money already
    // collected. The pay branch books only the REMAINDER, and the un-pay
    // branch reverses ALL linked income, not just the first transaction.
    let pendingIncomeTx: { amount: number; accountId: string; note: string; relatedStudentId: string; relatedPaymentId: string } | null = null;
    let pendingReversal: { paymentId: string; amount: number } | null = null;
    // F2 (fourth-pass 2026-12-07): the lesson-level entries the record's
    // payment wrote — cleared only after the payment write lands (N31).
    let pendingLessonClear: { studentId: string; groupId?: string; lessonIds: string[]; lessonDates: string[] } | null = null;

    const paymentsPromise = updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.id === paymentId) {
        if (p.status === 'exempted' || p.paymentType === 'exemption') return p;
        const isPaid = p.status === 'paid' || (p.amountPaid >= p.amountDue && p.amountDue > 0);
        if (isPaid) {
          newStStatus = 'pending';
          // N14: reverse every linked income transaction for the amount
          // actually collected — a record settled in two instalments has
          // two txs, and voiding only the first left orphan income.
          pendingReversal = { paymentId, amount: p.amountPaid || 0 };
          // F2: the lessons this record paid for still carry 'paid'
          // studentPayments entries (written by markCyclePaymentPaid).
          // Without clearing them the reopened debt stays invisible in
          // every due surface — the lessons look paid while the record
          // is pending again.
          pendingLessonClear = {
            studentId: p.studentId,
            groupId: p.groupId,
            lessonIds: [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])],
            lessonDates: p.lessonDates || []
          };
          return wrapMutation({
            ...p,
            amountPaid: 0,
            // N9-F5: the remainder is due − paid − discount — writing
            // amountDue alone re-adds the discount to the reopened debt.
            remainingBalance: computePaymentRemainingBalance(p.amountDue, 0, p.discountAmount),
            status: 'pending',
            paidDate: undefined,
            // Pass5 core #3: un-paying reverses the collection, so its
            // history goes too — otherwise a later re-pay would report
            // the money in the original month (Finance already reversed
            // and re-books in full on re-pay).
            paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, round2(0 - (p.amountPaid || 0)), today)
          } as PaymentRecord);
        } else {
          // H9 defence in depth: the pre-check above normally refuses a
          // 0-amount record, but the storage updater must never write a
          // paid record with 0 due even if the pre-check raced past it.
          // (The student status below only flips when the record does.)
          if ((p.amountDue || 0) <= 0) {
            return p;
          }
          newStStatus = 'paid';
          // N3: book only the remainder (due − paid − discount), never the
          // full amountDue again — a partial record's already-paid money
          // was booked once already. Skip the tx entirely when the
          // remainder is 0 (e.g. a discount settles the rest).
          const remainder = computePaymentRemainingBalance(p.amountDue, p.amountPaid, p.discountAmount);
          if (remainder > 0) {
            pendingIncomeTx = {
              amount: remainder,
              accountId: p.financeAccountId || targetAccountId,
              note: `سداد اشتراك (1-كليك): ${p.studentName} (${p.groupName})`,
              relatedStudentId: p.studentId,
              relatedPaymentId: p.id
            };
          }
          return wrapMutation({
            ...p,
            amountPaid: round2((p.amountPaid || 0) + remainder),
            remainingBalance: 0,
            status: 'paid',
            paidDate: today,
            // Pass5 core #3: only the remainder collected now lands
            // today; a prior partial keeps its original dates, and a
            // re-pay after un-pay (history cleared, prior 0) seeds the
            // full re-collected amount today.
            paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, remainder, today),
            financeAccountId: p.financeAccountId || targetAccountId
          } as PaymentRecord);
        }
      }
      return p;
    }));

    // N31: mint/reverse Finance transactions only once the payment write
    // has persisted — a failed write must leave no orphan income behind.
    paymentsPromise.then(() => {
      if (pendingIncomeTx) {
        const tx = pendingIncomeTx;
        addFinanceTransaction({
          type: 'income',
          amount: tx.amount,
          accountId: tx.accountId,
          categoryId: 'cat_student_fees',
          date: today,
          note: tx.note,
          relatedStudentId: tx.relatedStudentId,
          relatedPaymentId: tx.relatedPaymentId
        });
      }
      if (pendingReversal) {
        reverseRecordIncomeTransactions(pendingReversal.paymentId, pendingReversal.amount);
      }
      if (pendingLessonClear) {
        const clear = pendingLessonClear;
        updateFullLessonsStorage(prevLessons => {
          const next = removeStudentPaymentFromLessons(prevLessons, clear);
          if (next.every((l, i) => l === prevLessons[i])) return prevLessons;
          return next.map((l, i) => (l === prevLessons[i] ? l : wrapMutation(l)));
        });
      }
      // S8-17: student status follows the landed write (newStStatus is
      // set inside the queued updater, so it is only final here).
      if (targetStId) {
        setStudents(prev => prev.map(s => s.id === targetStId ? wrapMutation({ ...s, paymentStatus: newStStatus } as Student) : s));
      }
    }).catch(() => {
      // The payment write failed — no Finance side-effect is applied.
    });
  }, [addFinanceTransaction, financeAccounts, fullPaymentsRef, payments, reverseRecordIncomeTransactions, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]);

  const toggleStudentPaymentStatus = useCallback((studentId: string) => {
    const today = formatLocalDate();
    const targetSt = students.find(s => s.id === studentId);
    if (!targetSt) return;

    // FIX (Abdo 2026-12-04, bug #1): the quick "اتدفع" button must NEVER
    // touch a paid record. The old fallback `|| payments.find(...)` picked
    // ANY record when no unpaid one existed — i.e. a paid one — and the
    // toggle then flipped it to unpaid, zeroed amountPaid and voided the
    // Finance income. One tap on a paid student cancelled their payment.
    // Paid-ness uses the toggle's own definition (status 'paid', or the
    // amount fully paid), so the button can never hand it a paid record.
    const isRecordPaid = (p: PaymentRecord) =>
      p.status === 'paid' || (p.amountPaid >= p.amountDue && p.amountDue > 0);
    // Review 2026-12-16 (13th) P8: only a PAYABLE record may be picked.
    // A zero-due (no price) or exempted record first in the list used
    // to be handed to the toggle, which refused/silently returned —
    // every later quick payment for the student was stuck behind it.
    const existingPayment = payments.find(p => p.studentId === studentId && !isRecordPaid(p) && isQuickPayableRecord(p));
    // With no payable record, a due cycle (new lessons after a paid /
    // exempt / zero record) is still payable through the cycle path
    // below instead of the button dying on the old record.
    const lessonSource = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : lessons;
    const dueCycle = existingPayment ? undefined : selectDueCycleForQuickPay(
      calculateDuePaymentCycles([targetSt], groups, lessonSource, payments),
      targetSt.groupId || ''
    );

    if (existingPayment) {
      toggleQuickPaymentStatus(existingPayment.id);
    } else if (!dueCycle && payments.some(p => p.studentId === studentId && !p.deleted && isRecordPaid(p))) {
      // Every record this student has is already paid and nothing new
      // is due — change nothing.
      triggerToast('الطالب دافع خلاص');
    } else {
      // Create payment record and mark as paid
      // No-fee rule (Abdo 2026-12-01): never invent 200 EGP. A student with
      // no monthly fee gets amount 0; the record stays visible in Finance so
      // he can type the real price himself. N9-F2: the paid path below
      // routes through markCyclePaymentPaid (which refuses a <= 0 cycle)
      // and only runs when the due cycle's amountDue > 0, so no invented
      // income is recorded for a 0 fee.
      const fee = targetSt.monthlyFee || 0;
      const grp = groups.find(g => g.id === targetSt.groupId);
      // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
      const targetAccountId = resolveFinanceAccountId(undefined, financeAccounts);
      const newPayId = `pay_st_${studentId}_${Date.now()}`;

      // H9 (2026-12-06): a 0-amount record can never be marked paid. With
      // no fee recorded the tap creates a PENDING record (still visible in
      // Finance so the real price can be typed in) — no paidDate, no Finance
      // transaction, and the student stays unpaid. P8: only when the
      // student has no live record yet and no priced due cycle — a
      // second tap must not mint another zero record, and a due cycle
      // priced from the group pays even when monthlyFee is unset.
      if (!dueCycle && fee <= 0) {
        if (payments.some(p => p.studentId === studentId && !p.deleted)) {
          triggerToast(_t('لا يوجد سعر مسجّل لهذا الطالب — أدخل السعر أولاً.', 'This student has no price recorded — enter the price first.', 'Für diesen Schüler ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
          return;
        }
        const pendingRec: PaymentRecord = wrapMutation({
          id: newPayId,
          studentId: targetSt.id,
          studentName: targetSt.name,
          groupId: targetSt.groupId,
          groupName: grp?.name || 'Einzelunterricht',
          amountDue: 0,
          amountPaid: 0,
          remainingBalance: 0,
          dueDate: today,
          paidDate: undefined,
          status: 'pending',
          financeAccountId: targetAccountId,
          notes: 'Schnell-Buchung (1-Klick Status) — بلا سعر مسجّل'
        } as PaymentRecord);
        updateFullPaymentsStorage(prev => [pendingRec, ...prev]);
        triggerToast(_t('لا يوجد سعر مسجّل لهذا الطالب — أدخل السعر أولاً.', 'This student has no price recorded — enter the price first.', 'Für diesen Schüler ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
        return;
      }

      // N9-F2: never mint a paid record attached to no lesson — the
      // student's completed lessons stay due in Finance and the dispatch
      // queue while the student reads 'paid', and the booked income
      // (monthlyFee) need not equal the group cycle price at all. Settle
      // the student's current due cycle through markCyclePaymentPaid
      // instead (record + per-student lesson entries + Finance income,
      // all from the cycle price). With no due cycle there is nothing to
      // pay for, so refuse instead of inventing a payment.
      if (!dueCycle || !(dueCycle.amountDue > 0)) {
        triggerToast(_t('لا توجد حصص مستحقة لهذا الطالب بعد — لا يمكن تعليمه مدفوعاً بدون حصة مستحقة.', 'This student has no due lessons yet — they cannot be marked paid without a due lesson.', 'Für diesen Schüler sind noch keine Stunden fällig – er kann ohne fällige Stunde nicht als bezahlt markiert werden.'));
        return;
      }
      void markCyclePaymentPaid({
        studentId: targetSt.id,
        studentName: targetSt.name,
        groupId: dueCycle.groupId || targetSt.groupId || '',
        groupName: dueCycle.groupName || grp?.name || 'Einzelunterricht',
        amountDue: dueCycle.amountDue,
        amountPaid: dueCycle.amountDue,
        lessonDates: dueCycle.lessonDates || [],
        lessonIds: dueCycle.lessonIds || [],
        existingPaymentRecordId: dueCycle.existingPaymentRecordId,
        bundleSize: freshShareBundleSize(dueCycle),
        notes: 'Schnell-Buchung (1-Klick Status)'
      });
    }
  }, [
    fullLessonsRef,
    groups,
    lessons,
    markCyclePaymentPaid,
    payments,
    students,
    toggleQuickPaymentStatus,
    triggerToast,
    updateFullPaymentsStorage,
    wrapMutation
  ]);

  // OLD-17: memoized so the provider value holds its identity across
  // renders that do not touch this function's inputs.
  const updateStudentPaymentPlan = useCallback((
    studentId: string,
    paymentPlan: 'per_lesson' | '4_lessons' | '8_lessons' | '12_lessons' | 'custom_bundle',
    pricePerLesson?: number,
    bundleSize?: number,
    customBundlePrice?: number
  ) => {
    setStudents(prev => prev.map(s => {
      if (s.id === studentId) {
        return wrapMutation({
          ...s,
          paymentPlan,
          pricePerLesson: pricePerLesson ?? s.pricePerLesson,
          bundleSize: bundleSize ?? s.bundleSize,
          customBundlePrice: customBundlePrice ?? s.customBundlePrice
        } as Student);
      }
      return s;
    }));
    /* confetti removed */
  }, [setStudents, wrapMutation]);

  // OLD-17: memoized so the provider value holds its identity across
  // renders that do not touch this function's inputs.
  const updateLessonPaymentStatus = useCallback((lessonId: string, status: PaymentStatus, customAmountPaid?: number, accountId?: string, targetStudentId?: string, lessonSnapshot?: Lesson) => {
    // Projected lessons (shown from the schedule, no stored row yet) must
    // still register in Finance when the report card says paid — the
    // snapshot the modal is showing is the lesson (2026-12-09). Without
    // it this silently no-opped while the card/toast claimed Bezahlt.
    const targetLesson = (fullLessonsRef.current || []).find(l => l.id === lessonId)
      || lessons.find(l => l.id === lessonId)
      || (lessonSnapshot?.id === lessonId ? lessonSnapshot : undefined);
    if (!targetLesson) return;
    if (status === 'paid' && targetLesson.status === 'cancelled') return;
    // Review17 #1: a future lesson has not been taught — marking it
    // paid books income today for a lesson that has not happened and
    // bills the group's CURRENT roster. Advance money has its own
    // prepaid path; un-paying a future lesson stays allowed.
    if (status === 'paid') {
      const lessonIso = normalizeDateToISO(targetLesson.date || '');
      if (lessonIso && lessonIso > formatLocalDate()) return;
    }

    // BUG-09 fix (extended P2-3, re-review 2026-12-01): a lesson with no
    // recorded price is NEVER assumed to cost 200 EGP — and a price of 0
    // IS "no price", not a free lesson (a genuinely free lesson is
    // 'exempted'). Marking a lesson paid when the amount that would be
    // recorded is 0 is blocked with a clear error instead of writing a
    // fictional payment. This covers the LessonControlModal toggle too:
    // it passes an explicit amount, but that amount is the per-student
    // fee — which is 0 when there is no price — so the old "no explicit
    // amount" carve-out let paid-at-0 straight through. (The two
    // quick-mark buttons guard at the UI and never reach this branch
    // without a price.)
    const hasPrice = targetLesson.amountDue !== undefined && targetLesson.amountDue !== null;
    const due = hasPrice ? targetLesson.amountDue : 0;
    const finalPaid = customAmountPaid !== undefined
      ? customAmountPaid
      : (status === 'paid' ? due : 0);
    if (status === 'paid' && finalPaid <= 0) {
      triggerToast(_t('لا يمكن تعليم الحصة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this lesson paid — it has no price recorded. Enter the price first.', 'Diese Stunde kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return;
    }

    const today = formatLocalDate();
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(accountId, financeAccounts);

    const effectiveStudentId = targetStudentId || targetLesson.studentId;

    // #1 fix (review 2026-12-06): the student a newly created payment
    // record — and its linked income transaction — belongs to. For a group
    // lesson this is ONLY the student actually tapped (targetStudentId) or
    // the lesson's own student for 1:1 lessons. A group lesson with no
    // tapped student stays unattributed ('') instead of silently landing
    // on the first roster member, who never paid.
    const resolvedStudentId = effectiveStudentId || '';

    // F-P1-4/F-P1-5(a): what this lesson already contributed to the student's
    // payment record (pre-call snapshot). Paying swaps this share out for
    // the new amount instead of adding on top (re-saving an already-paid
    // lesson is a no-op, correcting the amount adjusts the total); un-paying
    // subtracts exactly this share — and its income transaction — back out.
    const prevStudentPayEntry: any = effectiveStudentId
      ? (targetLesson.studentPayments?.[effectiveStudentId] || (targetLesson.report?.studentPayments as any)?.[effectiveStudentId])
      : undefined;
    // Review 2026-12-16 P2: a PARTIAL entry's money is already inside
    // the record too — swapping only 'paid' shares added the full fee
    // on top of a partial payment (Reports 'سداد' on a partial lesson).
    const lessonAlreadyPaidForStudent = effectiveStudentId
      ? (prevStudentPayEntry?.paymentStatus === 'paid' || prevStudentPayEntry?.status === 'paid'
        || prevStudentPayEntry?.paymentStatus === 'partial' || prevStudentPayEntry?.status === 'partial')
      : (targetLesson.paymentStatus === 'paid' || targetLesson.paymentStatus === 'partial');
    const prevLessonContribution = lessonAlreadyPaidForStudent
      ? (Number(prevStudentPayEntry?.amountPaid ?? prevStudentPayEntry?.amount ?? targetLesson.amountPaid) || 0)
      : 0;

    // Update lesson status, studentPayments, and report. A projected
    // lesson with no stored row is materialized from the snapshot so the
    // paid entry persists (same pattern as saveLessonReport/cancel).
    const applyPaymentToLesson = (l: Lesson): Lesson => {
        const currentStudentPayments = l.studentPayments || {};
        const updatedStudentPayments = effectiveStudentId ? {
          ...currentStudentPayments,
          [effectiveStudentId]: {
            studentId: effectiveStudentId,
            studentName: students.find(s => s.id === effectiveStudentId)?.name || targetLesson.studentName || 'Schüler',
            paymentStatus: status,
            amountPaid: finalPaid,
            amountDue: due
          }
        } : currentStudentPayments;

        const isGroupLesson = Boolean(l.groupId);
        const groupStudentIds = isGroupLesson
          ? students.filter(s => s.groupId === l.groupId && !s.deleted && !isArchivedRecord(s)).map(s => s.id)
          : [];
        // F-P1-5(b): the overall status is recomputed from the per-student
        // entries that remain — never from the stale l.paymentStatus, so
        // un-marking one student of a fully-paid group cannot leave the
        // lesson reading 'paid'.
        const overallStatus = isGroupLesson
          ? (groupStudentIds.length === 0 ? status : deriveGroupLessonPaymentStatus(updatedStudentPayments, groupStudentIds))
          : status;

        const totalPaidOnLesson = Object.keys(updatedStudentPayments).length > 0
          ? Object.values(updatedStudentPayments).reduce((sum: number, sp: any) => sum + (sp?.amountPaid || sp?.amount || 0), 0)
          : finalPaid;

        return wrapMutation({
          ...l,
          paymentStatus: overallStatus,
          amountPaid: totalPaidOnLesson,
          studentPayments: Object.keys(updatedStudentPayments).length > 0 ? updatedStudentPayments : l.studentPayments,
          report: l.report ? {
            ...l.report,
            paymentStatus: overallStatus,
            amountPaid: totalPaidOnLesson,
            studentPayments: effectiveStudentId ? {
              ...(l.report.studentPayments || {}),
              [effectiveStudentId]: {
                status,
                amount: finalPaid
              }
            } : l.report.studentPayments
          } : undefined
        } as Lesson);
    };
    const lessonUpdater = (allLessons: Lesson[]) =>
      allLessons.some(l => l.id === lessonId)
        ? allLessons.map(l => (l.id === lessonId ? applyPaymentToLesson(l) : l))
        : [applyPaymentToLesson(targetLesson), ...allLessons];

    updateFullLessonsStorage(lessonUpdater);
    autoSyncEngine.notifyMutation('lessons', lessonId);

    // Update student payment status for individual student
    if (effectiveStudentId) {
      setStudents(prev => prev.map(s => s.id === effectiveStudentId ? wrapMutation({ ...s, paymentStatus: status } as Student) : s));
      autoSyncEngine.notifyMutation('students', effectiveStudentId);
    }

    // Sync corresponding payment records in payments list (match by
    // lessonId ONLY — BUG-09 fix: the old date-only fallback merged two
    // same-day lessons for one student into a single payment record).
    const existingPaymentSources = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments;
    const preMatchedPayment = existingPaymentSources.find(p => {
      if (!p || p.deleted) return false;
      // N9-F7: an exempted record is never a match here — matching it
      // suppressed the fresh record AND booked Finance income against the
      // exemption record's id (see the updater below).
      if (p.status === 'exempted' || p.paymentType === 'exemption') return false;
      // Tenth review P1-2: advance credit is not this lesson's billing.
      if (p.paymentType === 'advance_payment') return false;
      if (effectiveStudentId && p.studentId && p.studentId !== effectiveStudentId) return false;
      const matchesId = p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId));
      return Boolean(matchesId);
    });
    let paymentRecordId = preMatchedPayment?.id || `pay_l_${lessonId}_${Date.now()}`;

    const paymentUpdater = (prevPayments: PaymentRecord[]) => {
      let matchedAny = false;
      // R20-finance6 + R20P2-11: overlapping records containing this
      // lesson must not EACH gain the share — apply to the PRE-MATCHED
      // record specifically (not merely the first overlapping row in
      // array order, which could be a different cycle). Only when the
      // pre-matched record is absent from the queued list does the
      // first overlapping billing record take it.
      const targetPaymentId = preMatchedPayment && prevPayments.some(p => p && p.id === preMatchedPayment.id)
        ? preMatchedPayment.id : null;
      let amountApplied = false;
      const updated = prevPayments.map(p => {
        // Strictly match student if effectiveStudentId is present
        if (effectiveStudentId && p.studentId && p.studentId !== effectiveStudentId) {
          return p;
        }
        const matchesId = p.lessonId === lessonId || (p.lessonIds && p.lessonIds.includes(lessonId));
        if (matchesId && p.paymentType === 'advance_payment') {
          // Paying/un-paying in cash frees the advance credit for
          // another lesson: unlink only, amounts/bundle untouched,
          // and it does not count as the matched billing record.
          const remainingIds = (p.lessonIds || []).filter(id => id !== lessonId);
          return wrapMutation({
            ...p,
            lessonId: p.lessonId === lessonId ? (remainingIds[0] || undefined) : p.lessonId,
            lessonIds: remainingIds
          } as PaymentRecord);
        }
        if (matchesId) {
          // N9-F7: an exempted record is never re-billed here AND never
          // counts as matched — counting it suppressed the fresh
          // single-lesson record, so the lesson read paid with no payment
          // record and Finance booked income against the exemption id.
          if (p.status === 'exempted' || p.paymentType === 'exemption') return p;
          if (targetPaymentId && p.id !== targetPaymentId) return p; // R20P2-11 pre-matched record only
          if (amountApplied) return p; // R20-finance6
          amountApplied = true;
          matchedAny = true;
          paymentRecordId = p.id;
          const discount = Number(p.discountAmount || 0);
          // ADD, don't replace: paying swaps this lesson's previous share
          // for the new amount on top of what the cycle already collected;
          // un-paying takes exactly this lesson's share back out. The
          // status is derived from the amounts — 'paid' ONLY when nothing
          // remains due, so one paid lesson leaves a 2400 cycle partial
          // at 600 with 1800 still due instead of flipping it to 'paid'.
          const nextPaid = status === 'paid'
            ? applyLessonPaymentToRecord(p.amountPaid || 0, prevLessonContribution, finalPaid)
            : removeLessonPaymentFromRecord(p.amountPaid || 0, prevLessonContribution);
          const nextStatus = derivePaymentRecordStatus(nextPaid, p.amountDue, discount);
          const existingIds = p.lessonIds || [];
          const updatedIds = existingIds.includes(lessonId) ? existingIds : [...existingIds, lessonId];
          return wrapMutation({
            ...p,
            amountPaid: nextPaid,
            remainingBalance: computePaymentRemainingBalance(p.amountDue, nextPaid, discount),
            status: nextStatus,
            lessonIds: updatedIds,
            financeAccountId: targetAccountId,
            // R20P2-2: quick-toggle collections also write history
            // (reconciled to prevPaid, delta on its own day; un-pay
            // trims the newest entries).
            paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, Math.round((nextPaid - (p.amountPaid || 0)) * 100) / 100, today),
            paidDate: nextStatus === 'paid' ? (p.paidDate || today) : (nextPaid > 0 ? p.paidDate : undefined)
          } as PaymentRecord);
        }
        return p;
      });

      if (matchedAny) {
        return updated;
      } else {
        // #1 fix (review 2026-12-06): the record belongs to the student
        // actually tapped (resolvedStudentId, derived from
        // effectiveStudentId above) — never to the first roster member of
        // the group. studentObj is only used for the display name.
        const studentObj = effectiveStudentId
          ? students.find(s => s.id === effectiveStudentId)
          : undefined;
        const resolvedStudentName = targetLesson.studentName || studentObj?.name || targetLesson.groupName || targetLesson.title;

        const newRec: PaymentRecord = wrapMutation({
          id: paymentRecordId,
          studentId: resolvedStudentId,
          studentName: resolvedStudentName,
          groupId: targetLesson.groupId || '',
          groupName: targetLesson.groupName || 'Gruppe',
          lessonId: targetLesson.id,
          lessonIds: [targetLesson.id],
          lessonDates: [targetLesson.date],
          amountDue: due,
          amountPaid: finalPaid,
          remainingBalance: computePaymentRemainingBalance(due, finalPaid, 0),
          dueDate: targetLesson.date,
          paidDate: finalPaid > 0 ? today : undefined,
          paymentHistory: finalPaid > 0 ? [{ date: today, amount: finalPaid }] : [], // R20P2-2
          status: derivePaymentRecordStatus(finalPaid, due, 0),
          financeAccountId: targetAccountId,
          notes: `حصة منتهية (${targetLesson.date}): ${targetLesson.title}`
        } as PaymentRecord);
        return [newRec, ...prevPayments];
      }
    };

    const paymentsPromise = updateFullPaymentsStorage(paymentUpdater);
    autoSyncEngine.notifyMutation('payments', lessonId);

    // N31 (third pass 2026-12-07): keep the linked income in step with the
    // record ONLY once the payment write has persisted — minting it
    // synchronously left orphan income behind when the write failed.
    // F-P1-4/F-P1-5(a): the record's new total is mirrored here from the
    // pre-call snapshot using the same math as the updater. Paying only
    // ever adds the NEW money (a re-save tops nothing up); un-paying
    // reverses exactly this lesson's share.
    paymentsPromise.then(() => {
      const nextRecordPaid = preMatchedPayment && preMatchedPayment.status !== 'exempted'
        ? (status === 'paid'
            ? applyLessonPaymentToRecord(preMatchedPayment.amountPaid || 0, prevLessonContribution, finalPaid)
            : removeLessonPaymentFromRecord(preMatchedPayment.amountPaid || 0, prevLessonContribution))
        : (preMatchedPayment ? (preMatchedPayment.amountPaid || 0) : null);
      const txNote = `سداد حصة: ${targetLesson.studentName || targetLesson.groupName || targetLesson.title}`;
      if (status === 'paid' && finalPaid > 0) {
        const nextPaid = nextRecordPaid ?? finalPaid;
        const linkedTxs = (financeTransactions || []).filter(
          tx => !tx.deleted && tx.type === 'income' && (tx.relatedPaymentId === paymentRecordId || tx.relatedPaymentId === `pay_l_${lessonId}`)
        );
        const linkedTotal = linkedTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
        if (linkedTxs.length === 0) {
          addFinanceTransaction({
            type: 'income',
            amount: finalPaid,
            accountId: targetAccountId,
            categoryId: 'cat_student_fees',
            date: today,
            note: txNote,
            relatedStudentId: resolvedStudentId,
            relatedPaymentId: paymentRecordId || `pay_l_${lessonId}`
          });
        } else if (linkedTotal < nextPaid) {
          const newestTx = linkedTxs[0];
          updateFinanceTransaction(newestTx.id, {
            amount: Math.round(((Number(newestTx.amount) || 0) + (nextPaid - linkedTotal)) * 100) / 100,
            accountId: targetAccountId,
            note: txNote
          });
        } else if (linkedTotal > nextPaid) {
          // Amount corrected downwards while still paid: shrink the linked income.
          reverseRecordIncomeTransactions(paymentRecordId, linkedTotal - nextPaid, `pay_l_${lessonId}`);
        }
        /* confetti removed */
      } else if (status !== 'paid' && prevLessonContribution > 0) {
        // F-P1-5(a): reversing a payment takes its money back out of
        // Finance — the income transaction and the account balance go with it.
        reverseRecordIncomeTransactions(paymentRecordId, prevLessonContribution, `pay_l_${lessonId}`);
      }
    }).catch(() => {
      // The payment write failed — no Finance side-effect is applied.
    });
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
  }, [
    _t,
    addFinanceTransaction,
    financeAccounts,
    financeTransactions,
    fullLessonsRef,
    fullPaymentsRef,
    lessons,
    payments,
    reverseRecordIncomeTransactions,
    setStudents,
    students,
    triggerToast,
    updateFinanceTransaction,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]);

  // Notifications
  const markNotificationRead = useCallback((id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);


  // Quick Lesson operations
  const addQuickLesson = useCallback((data: Omit<Lesson, 'id' | 'sessionNumber' | 'totalSessionsInPackage' | 'groupId' | 'groupName'> & {
    studentName: string;
    quickStudentPhone?: string;
    quickParentPhone?: string;
    quickNotes?: string;
  }): Lesson => {
    // Check if an active lesson on this date & time already exists for this student
    const existing = lessons.find(l => !l.deleted && l.status !== 'cancelled' && areDuplicateLessons(l, {
      id: 'quick_check',
      studentName: data.studentName,
      date: data.date,
      time: data.time,
      durationMinutes: data.durationMinutes
    }, students));

    if (existing) {
      return existing;
    }

    const newLesson: Lesson = wrapMutation({
      ...data,
      id: `ql_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      groupId: 'quick_group',
      groupName: 'Quick Lesson',
      studentName: data.studentName,
      title: `⚡ Quick Lesson: ${data.studentName}`,
      sessionNumber: 1,
      totalSessionsInPackage: 1,
      isQuickLesson: true,
      quickStudentPhone: data.quickStudentPhone || '',
      quickParentPhone: data.quickParentPhone || '',
      quickNotes: data.quickNotes || '',
      meetingLink: data.type === 'online' ? (data.meetingLink || profile.defaultZoomLink) : undefined,
      locationAddress: data.type === 'offline' ? (data.locationAddress || 'Kairo Schulungsraum') : undefined,
    } as Lesson);

    setLessons(prev => [newLesson, ...prev]);

    // Create corresponding payment record so it reflects in Revenue & Reports
    // M22 (2026-12-06): no explicit account → the DEFAULT cash account.
    const targetAccountId = resolveFinanceAccountId(undefined, financeAccounts);
    const finalStatus = data.paymentStatus || (data.amountPaid >= data.amountDue ? 'paid' : data.amountPaid > 0 ? 'partial' : 'pending');
    const newPayId = `p_ql_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newPayment: PaymentRecord = wrapMutation({
      id: newPayId,
      studentId: `temp_qs_${Date.now()}`,
      studentName: data.studentName,
      groupId: 'quick_group',
      groupName: 'Quick Lesson',
      amountDue: data.amountDue || 0,
      amountPaid: data.amountPaid || 0,
      dueDate: data.date,
      paidDate: finalStatus === 'paid' ? (data.date || formatLocalDate()) : undefined,
      status: finalStatus,
      financeAccountId: targetAccountId,
      notes: `⚡ Quick Lesson Payment (${data.date}): ${data.quickNotes || ''}`
    } as PaymentRecord);

    updateFullLessonsStorage(prev => [newLesson, ...prev.filter(l => l.id !== newLesson.id)]);
    updateFullPaymentsStorage(prev => [newPayment, ...prev.filter(p => p.id !== newPayment.id)]);

    if ((data.amountPaid || 0) > 0) {
      addFinanceTransaction({
        type: 'income',
        amount: data.amountPaid,
        accountId: targetAccountId,
        categoryId: 'cat_student_fees',
        date: data.date || formatLocalDate(),
        note: `حصة سريعة: ${data.studentName} (${data.title || 'درس'})`,
        relatedPaymentId: newPayId
      });
    }

    /* confetti removed */
    return newLesson;
  }, [
    addFinanceTransaction,
    financeAccounts,
    lessons,
    profile,
    students,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]);

  const convertQuickLessonToStudent = useCallback((lessonId: string): Student | null => {
    const targetLesson = lessons.find(l => l.id === lessonId);
    if (!targetLesson || !targetLesson.studentName) return null;

    let defaultGroup = groups[0];
    if (!defaultGroup) {
      defaultGroup = addGroup({
        name: 'Einzelunterricht (1-on-1)',
        grade: targetLesson.grade || resolveDefaultGrade(groups, profile.defaultGrade),
        type: targetLesson.type || 'online',
        monthlyPackagePrice: 0,
        sessionCount: 4,
        color: '#3b82f6'
      }, { silent: true });
    }

    const newStudent: Student = wrapMutation({
      id: `s_${Date.now()}`,
      name: targetLesson.studentName,
      groupId: defaultGroup.id,
      grade: targetLesson.grade || defaultGroup.grade || 'Grade 9',
      parentName: `${targetLesson.studentName}'s Eltern`,
      parentPhone: targetLesson.quickParentPhone || '',
      studentPhone: targetLesson.quickStudentPhone || '',
      notes: `Konvertiert aus Quick Lesson vom ${targetLesson.date}. Notizen: ${targetLesson.quickNotes || 'Keine'}`,
      documents: [],
      joinedDate: formatLocalDate()
    } as Student);

    setStudents(prev => [newStudent, ...prev]);

    // Convert all matching quick lessons to permanent student lessons
    updateFullLessonsStorage(prev => prev.map(l => {
      if (l.studentName === targetLesson.studentName && (l.isQuickLesson || l.groupId === 'quick_group')) {
        return wrapMutation({
          ...l,
          studentId: newStudent.id,
          groupId: defaultGroup.id,
          groupName: defaultGroup.name,
          title: `${newStudent.name} - Lektion`,
          isQuickLesson: false
        } as Lesson);
      }
      return l;
    }));

    // Update payment records
    updateFullPaymentsStorage(prev => prev.map(p => {
      if (p.studentName === targetLesson.studentName) {
        return wrapMutation({
          ...p,
          studentId: newStudent.id,
          groupId: defaultGroup.id,
          groupName: defaultGroup.name
        } as PaymentRecord);
      }
      return p;
    }));

    /* confetti removed */
    return newStudent;
  }, [addGroup, groups, lessons, profile, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]);

  // BACKUP & SYNC VERIFICATION SYSTEM
  // OLD-17: memoized so the provider value holds its identity across
  // renders that do not touch this function's inputs.
  const performBackup = useCallback(async (): Promise<string> => {
    const { capInlineAvatars } = await loadBackupEngine();
    // Bundle E: fail closed — never write a backup with empty
    // homework/grain/zoom sections because a chunk failed to load.
    await Promise.all([
      homeworkStorageSyncLazy.load(),
      grainServiceLazy.load(),
      zoomServiceLazy.load(),
    ]);
    const hwAssignments = getLocalAssignments();
    const hwSubmissions = getLocalSubmissions();

    const pickerNames = readMergedPickerNames().names || [];

    const aiBackgroundsFromStorage = await storage.getItem<AICertificateBackground[]>('dl_custom_ai_backgrounds');
    const aiBackgrounds =
      Array.isArray(aiBackgroundsFromStorage) && aiBackgroundsFromStorage.length > 0
        ? aiBackgroundsFromStorage
        : (customAiBackgrounds.length > 0 ? customAiBackgrounds : await getAllAIBackgroundsIncludingDeleted());
    const prunedIds = (await storage.getItem<string[]>('dl_pruned_lesson_ids')) || [];
    const financeNotifs = (await storage.getItem<FinanceNotification[]>('dl_finance_notifications')) || [];
    const notes = (await storage.getItem<SchoolNote[]>('dl_school_notes')) || [];
    const recDeleted = recentlyDeletedRef.current || (await storage.getItem<any>('dl_recently_deleted')) || recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
    const dismissedLessons = (await storage.getItem<string[]>('dl_dismissed_dashboard_lessons')) || dismissedDashboardLessonIds || [];

    const backupObj: BackupData & { prunedLessonIds?: string[] } = {
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      profile,
      schoolSettings: profile.schoolSettings,
      groups,
      // Team25: performBackup (auto snapshots + dl_local_backup_data)
      // carried uncapped inline avatars — the snapshot could exceed
      // the 25MB restore cap and be listed yet unrestorable. Same
      // export budget exportBackupFile already applies.
      students: capInlineAvatars(students),
      lessons: fullLessonsRef.current.length > 0 ? fullLessonsRef.current : lessons,
      payments: fullPaymentsRef.current.length > 0 ? fullPaymentsRef.current : payments,
      prunedLessonIds: prunedIds.length > 0 ? prunedIds : Array.from(getPrunedLessonIds()),
      notifications,
      certificates,
      customAiBackgrounds: aiBackgrounds,
      todos,
      theme,
      accentColor,
      reportLanguage,
      mobileBottomNavOrder: bottomNavOrder,
      sidebarNavOrder,
      notificationSettings,
      inspirationSettings,
      inspirationMessages,
      hodStudents,
      hodComplaints,
      hodActionPlans,
      hodVisits,
      schoolNotes: notes.length > 0 ? notes : schoolNotes,
      financeAccounts,
      financeCategories,
      financeTransactions,
      financeRecurring,
      financeInstallments,
      financeNotifications: financeNotifs.length > 0 ? financeNotifs : (financeNotifications || []),
      lernstudioSets,
      homeworkAssignments: hwAssignments,
      homeworkSubmissions: hwSubmissions,
      grainGroupLearningRecords: await loadGrainGroupLearningRecords(),
      groupWeeklySessions: groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingRecords: zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingHistory: zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)),
      grainRecordingMatches: grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x)),
      pickerNames,
      recentlyDeleted: recDeleted,
      dismissedDashboardLessons: dismissedLessons,
      // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
      // payment-reminder "sent" markers — without them a restore (or a
      // new device) re-offers every already-sent report as unsent.
      dispatchedSentState: collectDispatchedSentState(),
      localState: collectBackupLocalState(),
      activeLessonSessionState: {
        session: activeLessonSession || null,
        updatedAt: activeLessonSessionUpdatedAtRef.current || activeLessonSession?.updatedAt || 0
      },
      syncQueue: []
    };

    const jsonStr = JSON.stringify(backupObj);
    await storage.setItem('dl_local_backup_data', jsonStr);
    const now = new Date().toISOString();
    await storage.setItem('dl_last_backup_time', now);
    setLastBackupTime(now);
    return jsonStr;
  }, [
    accentColor,
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    bottomNavOrder,
    certificates,
    customAiBackgrounds,
    dismissedDashboardLessonIds,
    financeAccounts,
    financeCategories,
    financeInstallments,
    financeNotifications,
    financeRecurring,
    financeTransactions,
    fullLessonsRef,
    fullPaymentsRef,
    grainRecordingMatches,
    groupWeeklySessions,
    groups,
    hodActionPlans,
    hodComplaints,
    hodStudents,
    hodVisits,
    inspirationMessages,
    inspirationSettings,
    lernstudioSets,
    lessons,
    notificationSettings,
    notifications,
    payments,
    profile,
    recentlyDeleted,
    recentlyDeletedRef,
    reportLanguage,
    schoolNotes,
    setLastBackupTime,
    sidebarNavOrder,
    students,
    theme,
    todos,
    zoomMeetingHistory,
    zoomMeetingRecords
  ]);

  // H2 (review 2026-12-06): the danger-zone wipe used to destroy the
  // on-device backups too (dl_local_backup_data, the auto-backup snapshots,
  // the restore point, emergency backups) and took no safety backup first,
  // so one mistaken tap had no recovery at all. It now takes a fresh full
  // backup first (performBackup writes dl_local_backup_data), preserves
  // every on-device backup across the wipe, and only then wipes. The kept
  // backups are restorable from the setup wizard / Backup Center.
  // NOTE: defined after performBackup on purpose — the wipe must call the
  // current backup closure, never a stale one captured by an earlier render.
  const clearAllData = useCallback(async () => {
    // Best-effort fresh safety backup. A failure here must NOT block the
    // wipe outright (corrupt data can make a backup fail while the user
    // still needs the wipe) — the preserved on-device backups below are
    // the recovery net in that case.
    try {
      await performBackup();
    } catch (backupErr) {
      console.error('Pre-wipe safety backup failed (wipe continues; previously saved on-device backups are preserved):', backupErr);
    }

    // S8-4: stop every save effect and clear the authoritative refs
    // BEFORE wiping — the state resets below used to trigger the lessons
    // save effect, which merged the empty state with the still-full
    // fullLessonsRef and wrote the old lessons back before reload.
    isInitializedRef.current = false;
    fullLessonsRef.current = [];
    fullPaymentsRef.current = [];
    fullStudentsRef.current = [];
    groupWeeklySessionsRef.current = [];
    zoomMeetingRecordsRef.current = [];
    zoomMeetingHistoryRef.current = [];
    recentlyDeletedRef.current = { students: [], groups: [], lessons: [], sets: [] } as any;
    lernstudioGameResultsRef.current = [];

    // Preserve every on-device backup across the wipe, then restore it.
    const preserved = await captureWipePreservedBackups();
    // P3-41: clear the Firestore persistent cache (IndexedDB) too —
    // storage.clear() never touched it, so cached homework/portal data
    // and queued offline writes survived the wipe. Best-effort like the
    // widget clear below: on web another tab may hold the cache
    // (failed-precondition), and that must not block the rest of the
    // wipe; the failure is logged, not hidden. Signed-in accounts stay
    // signed in by design (Settings copy says so) — this only drops
    // the local cache, and the reload at the end re-initializes it.
    try {
      await clearFirestoreLocalCacheForWipe();
    } catch (cacheErr) {
      console.error('Firestore cache clear during wipe failed (cache may remain on device):', cacheErr);
    }
    // Clear all storage engines completely
    await storage.clear();
    await restoreWipePreservedBackups(preserved);
    await storage.flushPendingWrites();
    // Team24: bare removeItem mid-wipe — a blocked localStorage threw
    // here and skipped the widget/notification clears below, leaving
    // children's names/phones on the home screen after a "wipe".
    try { localStorage.removeItem('dl_setup_completed'); } catch { /* storage.clear already wiped it */ }
    // Team24: auxiliary IndexedDBs (Lernstudio page images, Quran
    // cache) survived every wipe; delete them too, logged honestly.
    try {
      const { deleteAuxiliaryIndexedDbs } = await import('../services/dexieCacheDb');
      const auxFailed = await deleteAuxiliaryIndexedDbs();
      if (auxFailed.length > 0) {
        console.error('Auxiliary IndexedDB wipe incomplete (may remain on device):', auxFailed);
      }
    } catch (auxErr) {
      console.error('Auxiliary IndexedDB wipe failed:', auxErr);
    }

    // M16: Capacitor Preferences is a separate store (Android
    // SharedPreferences) — storage.clear() does not touch it, so the
    // home-screen widgets' copies of children's names and parent phone
    // numbers would survive the wipe. Remove every widget key.
    try {
      await clearAllWidgetData();
    } catch {
      // Best-effort: the widget keys are re-synced from empty data below.
    }

    // R14-19: pending reminders must not fire after a wipe (they carry
    // student names), and delivered lesson alarms leave the shade too.
    try {
      await cancelAllScheduledNotifications({ includeSnoozed: true, includeReserved: true });
      await cancelDeliveredLessonNotifications();
    } catch (notifErr) {
      console.error('Cancelling notifications during wipe failed:', notifErr);
    }

    // Explicitly write empty arrays/records to storage so initialization doesn't fall back to initial demo data
    await storage.setItem('dl_groups', []);
    await storage.setItem('dl_students', []);
    await storage.setItem('dl_lessons', []);
    await storage.setItem('dl_payments', []);
    await storage.setItem('dl_notifications', []);
    await storage.setItem('dl_quick_todos', []);
    await storage.setItem('dl_certificates', []);
    await storage.setItem('hod_german_students', []);
    await storage.setItem('hod_complaints', []);
    await storage.setItem('hod_student_action_plans', []);
    await storage.setItem('hod_visit_records', []);
    await storage.setItem('dl_school_notes', []);
    await storage.setItem('dl_finance_accounts', []);
    await storage.setItem('dl_finance_categories', []);
    await storage.setItem('dl_finance_transactions', []);
    await storage.setItem('dl_finance_recurring', []);
    await storage.setItem('dl_finance_installments', []);
    await storage.setItem('dl_finance_notifications', []);
    await storage.setItem('dl_profile', {
      id: 't1',
      displayName: '',
      displayNameAr: '',
      displayNameEn: '',
      email: '',
      avatarUrl: '',
      currency: 'EGP', // Live Team A 2026-12-22: EGP like finance/accounts, never USD
      language: 'ar',
      phone: '',
      workingHours: {
        workingDays: [],
        startTime: '08:00',
        endTime: '16:00',
      },
      weeklyWorkingHours: {}
    });
    await storage.setItem('dl_recently_deleted', { students: [], groups: [], lessons: [] });
    await storage.setItem('dl_dismissed_dashboard_lessons', []);
    await storage.setItem('dl_notified_lesson_alerts', []);

    // Reset all React state to defaults & empty
    setGroups([]);
    setStudents([]);
    setLessons([]);
    setPayments([]);
    setNotifications([]);
    setCertificates([]);
    setTodos([]);
    setHodStudents([]);
    setHodComplaints([]);
    setHodActionPlans([]);
    setHodVisits([]);
    setSchoolNotes([]);
    setFinanceAccounts([]);
    setFinanceCategories([]);
    setFinanceTransactions([]);
    setFinanceRecurring([]);
    setFinanceInstallments([]);
    setFinanceNotifications([]);
    setRecentlyDeleted({ students: [], groups: [], lessons: [], sets: [] });
    setDismissedDashboardLessonIds([]);
    setProfile({
      id: 't1',
      displayName: '',
      displayNameAr: '',
      displayNameEn: '',
      email: '',
      avatarUrl: '',
      currency: 'EGP', // Live Team A 2026-12-22: EGP like finance/accounts, never USD
      language: 'ar',
      phone: '',
      workingHours: {
        workingDays: [],
        startTime: '08:00',
        endTime: '16:00',
      },
      weeklyWorkingHours: {} as any
    } as TeacherProfile);
    setNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS);
    setInspirationSettings(INITIAL_INSPIRATION_SETTINGS);
    setInspirationMessages(INITIAL_INSPIRATION_MESSAGES);
    setLanguageState(INITIAL_TEACHER_PROFILE.language || 'ar');

    // Fire celebration confetti
    /* confetti removed */

    // Reload the window to reinitialize all context states with default values
    setTimeout(() => {
      window.location.reload();
    }, 1000);
  }, [performBackup]);

  // OLD-17: memoized so the provider value holds its identity across
  // renders that do not touch this function's inputs.
  const importBackupFile = useCallback(async (customJson?: string, options?: ImportBackupOptions): Promise<boolean> => {
    // R13-20: restore inside the sync merge lock — an inbound sync
    // merging mid-restore mixed states and advanced watermarks clean.
    const runImport = async (): Promise<boolean> => {
    // Bundle team C: backupEngine chunk loads on first restore; a
    // load failure keeps the boolean contract (false, nothing touched).
    let backupEngine: Awaited<ReturnType<typeof loadBackupEngine>>;
    try {
      backupEngine = await loadBackupEngine();
    } catch (err) {
      console.error('importBackupFile failed to load backup engine:', err);
      return false;
    }
    const {
      validateAndSanitizeBackupPayload, hasBackupSection,
      MAX_BACKUP_FILE_SIZE_BYTES, isBackupFileSizeValid,
      sweepPurgedIdsFromReplace, isLernstudioSetPristine,
    } = backupEngine;
    // Bundle E: restore needs merge/homework/grain/zoom exactly;
    // a chunk failure keeps the boolean contract (false, untouched).
    try {
      await Promise.all([
        mergeEngineLazy.load(),
        homeworkStorageSyncLazy.load(),
        grainServiceLazy.load(),
        zoomServiceLazy.load(),
      ]);
    } catch (err) {
      console.error('importBackupFile failed to load lazy modules:', err);
      return false;
    }
    // N7: auto-snapshot restores pass replaceLessonsAndPayments so a
    // snapshot can actually revert a bad edit (see ImportBackupOptions).
    const replaceLessonsAndPayments = options?.replaceLessonsAndPayments === true;
    // S8-106: prior value of every storage key this import overwrites,
    // captured on first write — a partial failure rolls the tracked
    // writes back instead of leaving a half-restored mix.
    const importRollback = new Map<string, unknown>();
    // R20-sync10: rollback used to restore storage only, leaving React
    // state/refs (and picker/nav/dispatched/pruned/sync watermarks) on
    // the restored mix — persistence effects then wrote it back over
    // the rollback. Capture the pre-import state and restore ALL of it.
    const preImport = {
      profile, groups, students, lessons, payments, notifications, certificates, todos,
      theme, accentColor, reportLanguage, bottomNavOrder, sidebarNavOrder,
      notificationSettings, inspirationSettings, inspirationMessages,
      hodStudents, hodComplaints, hodActionPlans, hodVisits, schoolNotes,
      financeAccounts, financeCategories, financeTransactions, financeRecurring,
      financeInstallments, financeNotifications, customAiBackgrounds,
      dismissedDashboardLessonIds, lernstudioSets, grainRecordingMatches,
      recentlyDeleted: recentlyDeletedRef.current,
      fullLessons: fullLessonsRef.current, fullPayments: fullPaymentsRef.current,
      groupWeeklySessions: groupWeeklySessionsRef.current,
      zoomMeetingRecords: zoomMeetingRecordsRef.current,
      zoomMeetingHistory: zoomMeetingHistoryRef.current,
      activeLessonSession, activeSessionUpdatedAt: activeLessonSessionUpdatedAtRef.current,
      syncState: syncStateRef.current, syncRevision: syncRevisionRef.current,
      lastBackupTime,
      pickerNames: readMergedPickerNames().names,
      dispatchedSent: collectDispatchedSentState(),
      prunedIds: Array.from(getPrunedLessonIds()),
      // R20-fix3 (army16 P2-1): homework local lists are written via
      // writeLocal*ForScope during import, outside the tracked
      // storage writes — capture them or rollback leaves the
      // half-restored mix serving getLocalAssignments().
      homeworkAssignments: [...getLocalAssignments()],
      homeworkSubmissions: [...getLocalSubmissions()],
      // Team25: worship/Boody localState is written during import
      // outside tracked storage writes — capture exact pre-values
      // (null = absent) or rollback leaves the restored mix.
      localState: captureBackupLocalStateExact(),
    };
    let preGrainLearning: any[] | null = null;
    const rollbackImport = async () => {
      for (const [key, prior] of importRollback.entries()) {
        try {
          if (prior === null || prior === undefined) await storage.removeItem(key);
          else await storage.setItem(key, prior as any);
        } catch {}
      }
      // dl_sync_state safeguard write is tracked like any other key.
      try {
        if (preImport.syncState) await storage.setItem('dl_sync_state', preImport.syncState);
      } catch {}
      setProfile(preImport.profile); setGroups(preImport.groups); setStudents(preImport.students);
      fullLessonsRef.current = preImport.fullLessons; setLessons(preImport.lessons);
      fullPaymentsRef.current = preImport.fullPayments; setPayments(preImport.payments);
      setNotifications(preImport.notifications); setCertificates(preImport.certificates);
      setTodos(preImport.todos); setThemeState(preImport.theme); setAccentColorState(preImport.accentColor);
      setReportLanguageState(preImport.reportLanguage);
      setBottomNavOrderState(preImport.bottomNavOrder); setSidebarNavOrderState(preImport.sidebarNavOrder);
      setNotificationSettings(preImport.notificationSettings);
      setInspirationSettings(preImport.inspirationSettings); setInspirationMessages(preImport.inspirationMessages);
      setHodStudents(preImport.hodStudents); setHodComplaints(preImport.hodComplaints);
      setHodActionPlans(preImport.hodActionPlans); setHodVisits(preImport.hodVisits);
      setSchoolNotes(preImport.schoolNotes);
      setFinanceAccounts(preImport.financeAccounts); setFinanceCategories(preImport.financeCategories);
      setFinanceTransactions(preImport.financeTransactions); setFinanceRecurring(preImport.financeRecurring);
      setFinanceInstallments(preImport.financeInstallments); setFinanceNotifications(preImport.financeNotifications);
      setCustomAiBackgrounds(preImport.customAiBackgrounds);
      setDismissedDashboardLessonIds(preImport.dismissedDashboardLessonIds);
      setLernstudioSets(preImport.lernstudioSets); setGrainRecordingMatches(preImport.grainRecordingMatches);
      recentlyDeletedRef.current = preImport.recentlyDeleted; setRecentlyDeleted(preImport.recentlyDeleted);
      groupWeeklySessionsRef.current = preImport.groupWeeklySessions; setGroupWeeklySessions(preImport.groupWeeklySessions);
      zoomMeetingRecordsRef.current = preImport.zoomMeetingRecords; setZoomMeetingRecords(preImport.zoomMeetingRecords);
      zoomMeetingHistoryRef.current = preImport.zoomMeetingHistory; setZoomMeetingHistory(preImport.zoomMeetingHistory);
      activeLessonSessionUpdatedAtRef.current = preImport.activeSessionUpdatedAt;
      setActiveLessonSession(preImport.activeLessonSession);
      setSyncState(preImport.syncState); syncStateRef.current = preImport.syncState;
      syncRevisionRef.current = preImport.syncRevision;
      setLastBackupTime(preImport.lastBackupTime);
      try {
        // R20-fix3 (army16 P2-1): null = no names existed pre-import;
        // writing [] removes names the failed import applied (the
        // SmartBackupCenter exact-restore twin already did this).
        writeSyncedPickerNames(preImport.pickerNames ?? [], false);
        setPickerNamesVersion(v => v + 1);
      } catch {}
      // R20-fix3 (army16 P2-1): restore homework local lists through
      // the same scope writers import used, plus durable storage —
      // tracked-write replay alone loses them when the JSON exceeds
      // the localStorage-mirror cap.
      try {
        writeLocalAssignmentsForScope(preImport.homeworkAssignments as any);
        await storage.setItem(getAssignmentsStorageKey(), preImport.homeworkAssignments);
      } catch {}
      try {
        writeLocalSubmissionsForScope(preImport.homeworkSubmissions as any);
        await storage.setItem(getSubmissionsStorageKey(), preImport.homeworkSubmissions);
      } catch {}
      try {
        const nowSent = collectDispatchedSentState();
        for (const k of Object.keys(nowSent)) {
          if (!(k in preImport.dispatchedSent)) localStorage.removeItem(k);
        }
        for (const [k, v] of Object.entries(preImport.dispatchedSent)) localStorage.setItem(k, v);
      } catch {}
      try { setPrunedLessonIds(preImport.prunedIds); } catch {}
      if (preGrainLearning) { try { await saveGrainGroupLearningRecords(preGrainLearning as any[]); } catch {} }
      try { restoreBackupLocalStateExact(preImport.localState); } catch {}
      try { await storage.flushPendingWrites(); } catch {}
    };
    try {
      const sourceStr = customJson || await storage.getItem('dl_local_backup_data');
      if (!sourceStr) return false;
      if (!isBackupFileSizeValid(sourceStr.length)) {
        console.error(`importBackupFile rejected: payload exceeds ${MAX_BACKUP_FILE_SIZE_BYTES} bytes (25MB).`);
        return false;
      }

      const parsed = JSON.parse(sourceStr);
      const validation = validateAndSanitizeBackupPayload(parsed);
      if (!validation.isValid) {
        console.error('importBackupFile validation failed:', validation.errorMessage);
        return false;
      }
      // R20-fix3 (army16 P3-6): never silent — importBackupFile's
      // boolean contract cannot carry the warning to the UI, so at
      // least log it; SmartBackupCenter surfaces it in its message.
      if (validation.warnings?.length) {
        console.warn('importBackupFile restore warning:', validation.warnings.join(' '));
      }

      const data = validation.data;
      const incomingPrunedIds = Array.isArray((parsed as any).prunedLessonIds)
        ? (parsed as any).prunedLessonIds
        : Array.isArray((data as any).prunedLessonIds)
        ? (data as any).prunedLessonIds
        : [];
      if (incomingPrunedIds.length > 0) {
        addPrunedLessonIds(incomingPrunedIds.filter((id: any) => typeof id === 'string'));
        await repairFutureAutoLessonTombstonesFromStorage({
          storedLessons: [
            ...(fullLessonsRef.current || []),
            ...(Array.isArray(data?.lessons) ? data.lessons : [])
          ],
          recentlyDeletedLessons: [
            ...(recentlyDeletedRef.current?.lessons || []),
            ...(Array.isArray(data?.recentlyDeleted?.lessons) ? data.recentlyDeleted.lessons : [])
          ],
          purgedRecords: [
            ...(recentlyDeletedRef.current?.purgedRecords || []),
            ...(Array.isArray(data?.recentlyDeleted?.purgedRecords) ? data.recentlyDeleted.purgedRecords : [])
          ],
          dismissedLessonIds: [
            ...(dismissedDashboardLessonIds || []),
            ...(Array.isArray(data?.dismissedDashboardLessons) ? data.dismissedDashboardLessons : [])
          ],
          forceRun: true
        });
      }
      const prunedLessonIdsSet = getPrunedLessonIds();

      const isCloudDelta = Boolean((parsed as any).isCloudDelta);
      const hasProfile = hasBackupSection(parsed, 'profile');
      const hasSchoolSettings = hasBackupSection(parsed, 'schoolSettings');
      const hasGroups = hasBackupSection(parsed, 'groups');
      const hasStudents = hasBackupSection(parsed, 'students');
      const hasLessons = hasBackupSection(parsed, 'lessons');
      const hasPayments = hasBackupSection(parsed, 'payments');

      const incomingTimestamp = new Date(parsed.timestamp || 0).getTime();
      const localTimestamp = new Date(lastBackupTime || 0).getTime();
      const isIncomingNewer = incomingTimestamp >= localTimestamp;
      // F7: see ImportBackupOptions.forceSettings.
      const applySettings = isIncomingNewer || options?.forceSettings === true;

      const writtenStorageKeys = new Set<string>();
      const writeAndTrack = async (storageKey: string, val: any) => {
        if (!importRollback.has(storageKey)) {
          try {
            importRollback.set(storageKey, await storage.getItem(storageKey));
          } catch {
            importRollback.set(storageKey, null);
          }
        }
        await storage.setItem(storageKey, val);
        writtenStorageKeys.add(storageKey);
      };

      let mergedRecentlyDeleted = recentlyDeletedRef.current || recentlyDeleted || { students: [], groups: [], lessons: [], purgedRecords: [] };
      if (hasBackupSection(parsed, 'recentlyDeleted') && data.recentlyDeleted) {
        mergedRecentlyDeleted = mergeRecentlyDeleted(mergedRecentlyDeleted, data.recentlyDeleted);
        recentlyDeletedRef.current = mergedRecentlyDeleted;
        setRecentlyDeleted(mergedRecentlyDeleted);
        await writeAndTrack('dl_recently_deleted', mergedRecentlyDeleted);
      }
      const activePurged = mergedRecentlyDeleted?.purgedRecords || [];
      for (const p of activePurged) {
        const pType = (p as any)?.type || (p as any)?.entityType;
        if (p && p.id && (pType === 'homeworkAssignments' || pType === 'homeworkAssignment')) {
          markAssignmentDeletedLocally(p.id);
        }
      }

      // P17 (fifth-pass 2026-12-07): restore the dispatch-queue /
      // morning / payment-reminder "sent" markers. Without this a
      // restore re-offered every already-sent parent report as unsent.
      // The merge never clobbers a newer local marker for the same
      // date/lesson (see whatsappQueueUtils.restoreDispatchedSentState),
      // so restoring an older backup cannot un-send what was sent since.
      // Restored keys join writtenStorageKeys so the durable-read-back
      // verification at the end of the restore covers them too.
      if (hasBackupSection(parsed, 'dispatchedSentState') && (data as any).dispatchedSentState) {
        const restoredSentKeys = restoreDispatchedSentState((data as any).dispatchedSentState);
        for (const restoredKey of restoredSentKeys) writtenStorageKeys.add(restoredKey);
      }
      // Discovery D 2026-12-21: worship + Boody soul/memory/tasks ride
      // the backup (whitelist in backupLocalState; backup-only, not sync).
      if (hasBackupSection(parsed, 'localState') && (data as any).localState) {
        for (const k of restoreBackupLocalState((data as any).localState)) writtenStorageKeys.add(k);
      }

      // FIX165-E (07-2): partial backups carry Availability /
      // Templates / Meeting-links as TOP-LEVEL sections only (no
      // profile) — fold them into the profile or they restored
      // nothing behind a success message. Same settings-recency /
      // forceSettings rule as the profile itself.
      const hasWorkingHours = hasBackupSection(parsed, 'workingHours') && !!(data as any).workingHours;
      const hasTemplates = hasBackupSection(parsed, 'parentMessageTemplates') && !!(data as any).parentMessageTemplates;
      const hasMeetingLinks = hasBackupSection(parsed, 'meetingLinks') && !!(data as any).meetingLinks;
      if ((hasProfile && data.profile) || (hasSchoolSettings && data.schoolSettings) || hasWorkingHours || hasTemplates || hasMeetingLinks) {
        if (applySettings) {
          const baseProfile = (hasProfile && data.profile) ? data.profile : profile;
          const mergedSchoolSettings = (hasSchoolSettings && data.schoolSettings) ? data.schoolSettings : baseProfile.schoolSettings;
          const mergedProfile = {
            ...baseProfile,
            schoolSettings: mergedSchoolSettings,
            ...(hasWorkingHours ? { workingHours: (data as any).workingHours } : {}),
            ...(hasTemplates ? { parentMessageTemplates: (data as any).parentMessageTemplates } : {}),
            ...(hasMeetingLinks && typeof (data as any).meetingLinks.defaultZoomLink === 'string'
              ? { defaultZoomLink: (data as any).meetingLinks.defaultZoomLink } : {}),
            ...(hasMeetingLinks && typeof (data as any).meetingLinks.defaultMeetLink === 'string'
              ? { defaultMeetLink: (data as any).meetingLinks.defaultMeetLink } : {}),
          };
          setProfile(mergedProfile);
          await writeAndTrack('dl_profile', mergedProfile);
        }
      }
      let finalGroupsForTrashReconcile = groups;
      if (hasGroups && data.groups) {
        const mergedRawGroups = mergeEntities(groups, data.groups, { entityTypeName: 'group', purgedRecords: activePurged }).merged;
        // Standing rule: an imported backup may carry Arabic group
        // names — englishize the merged list before state/persist,
        // mapping known students from the current roster plus the
        // incoming one (students merge after groups below).
        const studentsForGroupNames: Student[] = [
          ...students,
          ...(Array.isArray(data.students) ? data.students : []),
        ];
        const mergedGroups = englishizeGroupsPreservingOriginal(mergedRawGroups, studentsForGroupNames).groups;
        finalGroupsForTrashReconcile = mergedGroups;
        setGroups(mergedGroups);
        await writeAndTrack('dl_groups', mergedGroups);
      } else if (activePurged.length > 0 && groups.length > 0) {
        const sweptRawGroups = mergeEntities(groups, [], { entityTypeName: 'group', purgedRecords: activePurged }).merged;
        const sweptEnglishized = englishizeGroupsPreservingOriginal(sweptRawGroups, students);
        const sweptGroups = sweptEnglishized.groups;
        finalGroupsForTrashReconcile = sweptGroups;
        if (sweptGroups.length !== groups.length || sweptEnglishized.changedIds.size > 0) {
          setGroups(sweptGroups);
          await writeAndTrack('dl_groups', sweptGroups);
        }
      }
      let finalStudentsForTrashReconcile = students;
      if (hasStudents && data.students) {
        const mergedStudents = mergeEntities(students, data.students, { entityTypeName: 'student', purgedRecords: activePurged }).merged;
        finalStudentsForTrashReconcile = mergedStudents;
        setStudents(mergedStudents);
        await writeAndTrack('dl_students', mergedStudents);
      } else if (activePurged.length > 0 && students.length > 0) {
        const sweptStudents = mergeEntities(students, [], { entityTypeName: 'student', purgedRecords: activePurged }).merged;
        finalStudentsForTrashReconcile = sweptStudents;
        if (sweptStudents.length !== students.length) {
          setStudents(sweptStudents);
          await writeAndTrack('dl_students', sweptStudents);
        }
      }
      let finalLessonsForTrashReconcile = fullLessonsRef.current || [];
      if (hasLessons && data.lessons) {
        const allLocalLessons = fullLessonsRef.current || [];
        const incomingLessons = Array.isArray(data.lessons) ? data.lessons : [];
        // N7: replace mode — the backup's lessons ARE the lessons (same
        // replace semantics the simple restore uses for H6). Purged
        // records are still swept out, and pruned tombstones still filter
        // below, so a permanently deleted/pruned lesson never comes back.
        const mergedRawLessons = replaceLessonsAndPayments
          ? sweepPurgedIdsFromReplace(replaceRestoreCollection(incomingLessons), activePurged)
          : mergeEntities(allLocalLessons, incomingLessons, {
              entityTypeName: 'lesson',
              purgedRecords: activePurged
            }).merged;
        const seenL = new Set<string>();
        const dedupedById = mergedRawLessons.filter((l: any) => {
          if (!l || !l.id || seenL.has(l.id) || prunedLessonIdsSet.has(l.id)) return false;
          seenL.add(l.id);
          return true;
        });
        const { deduplicated: dedupedLessons } = deduplicateLessonList(
          dedupedById,
          finalStudentsForTrashReconcile
        );
        finalLessonsForTrashReconcile = dedupedLessons;
        fullLessonsRef.current = dedupedLessons;
        // DIAG-FLIP (temporary): restore ref assignment.
        diagFlipRefAssign('restore', dedupedLessons);
        await writeAndTrack('dl_lessons', dedupedLessons);
        setLessons(filterActiveLessons(dedupedLessons));

        if (selectedLessonRef.current) {
          const refreshedSelected = dedupedLessons.find((l: any) => l && l.id === selectedLessonRef.current?.id);
          if (refreshedSelected && !refreshedSelected.deleted) {
            setSelectedLesson(refreshedSelected);
          }
        }
        if (activeLessonSession) {
          const activeTarget = dedupedLessons.find((l: any) => l && l.id === activeLessonSession.lessonId);
          if (!activeTarget || activeTarget.deleted || activeTarget.status === 'completed' || activeTarget.status === 'cancelled') {
            const clearedAt = Date.now();
            activeLessonSessionUpdatedAtRef.current = clearedAt;
            await writeAndTrack('dl_active_lesson_session_updated_at', clearedAt);
            setActiveLessonSession(null);
            storage.removeItem('dl_active_lesson_session');
          }
        }
      } else if (activePurged.length > 0 && (fullLessonsRef.current?.length || 0) > 0) {
        const allLocalLessons = fullLessonsRef.current || [];
        const sweptLessons = mergeEntities(allLocalLessons, [], { entityTypeName: 'lesson', purgedRecords: activePurged }).merged;
        finalLessonsForTrashReconcile = sweptLessons;
        if (sweptLessons.length !== allLocalLessons.length) {
          fullLessonsRef.current = sweptLessons;
          // DIAG-FLIP (temporary): restore-sweep ref assignment.
          diagFlipRefAssign('restore-sweep', sweptLessons);
          await writeAndTrack('dl_lessons', sweptLessons);
          setLessons(filterActiveLessons(sweptLessons));
        }
      }

      if (hasBackupSection(parsed, 'activeLessonSessionState') && (data as any).activeLessonSessionState) {
        const incomingSessionState = (data as any).activeLessonSessionState;
        const incomingSessionUpdatedAt = typeof incomingSessionState.updatedAt === 'number' ? incomingSessionState.updatedAt : 0;
        if (incomingSessionUpdatedAt > activeLessonSessionUpdatedAtRef.current) {
          const nextSession = incomingSessionState.session && typeof incomingSessionState.session.lessonId === 'string'
            ? incomingSessionState.session
            : null;
          const matchingLesson = nextSession
            ? finalLessonsForTrashReconcile.find((l: any) => l && l.id === nextSession.lessonId)
            : null;
          const isTargetActive =
            nextSession &&
            (!matchingLesson || (!matchingLesson.deleted && matchingLesson.status !== 'completed' && matchingLesson.status !== 'cancelled'));
          activeLessonSessionUpdatedAtRef.current = incomingSessionUpdatedAt;
          await writeAndTrack('dl_active_lesson_session_updated_at', incomingSessionUpdatedAt);
          if (isTargetActive && nextSession) {
            setActiveLessonSession(nextSession);
            await writeAndTrack('dl_active_lesson_session', nextSession);
          } else {
            setActiveLessonSession(null);
            storage.removeItem('dl_active_lesson_session');
          }
        }
      }

      // Cross-device restoration reconciliation: remove items from recentlyDeleted if they are active with updatedAt > deletedAt
      if (mergedRecentlyDeleted) {
        const pruneRestoredEntries = (entries: any[], activeEntities: any[]) => {
          if (!Array.isArray(entries) || entries.length === 0) return [];
          const activeMap = new Map<string, number>();
          for (const item of activeEntities) {
            if (item && item.id && !item.deleted) {
              activeMap.set(item.id, typeof item.updatedAt === 'number' ? item.updatedAt : 0);
            }
          }
          return entries.filter((entry: any) => {
            const id = entry?.item?.id;
            if (!id || !activeMap.has(id)) return true;
            const activeUpdatedAt = activeMap.get(id) || 0;
            const entryDeletedMs = entry.deletedAt ? new Date(entry.deletedAt).getTime() : 0;
            const itemDeletedMs = typeof entry?.item?.deletedAt === 'number' ? entry.item.deletedAt : 0;
            const effectiveDeletedMs = Math.max(
              Number.isNaN(entryDeletedMs) ? 0 : entryDeletedMs,
              itemDeletedMs
            );
            return !(activeUpdatedAt > effectiveDeletedMs);
          });
        };

        const reconciledRecDeleted = {
          ...mergedRecentlyDeleted,
          students: pruneRestoredEntries(mergedRecentlyDeleted.students || [], finalStudentsForTrashReconcile),
          groups: pruneRestoredEntries(mergedRecentlyDeleted.groups || [], finalGroupsForTrashReconcile),
          lessons: pruneRestoredEntries(mergedRecentlyDeleted.lessons || [], finalLessonsForTrashReconcile),
        };
        if (
          reconciledRecDeleted.students.length !== (mergedRecentlyDeleted.students || []).length ||
          reconciledRecDeleted.groups.length !== (mergedRecentlyDeleted.groups || []).length ||
          reconciledRecDeleted.lessons.length !== (mergedRecentlyDeleted.lessons || []).length
        ) {
          mergedRecentlyDeleted = reconciledRecDeleted;
          recentlyDeletedRef.current = reconciledRecDeleted;
          setRecentlyDeleted(reconciledRecDeleted);
          await writeAndTrack('dl_recently_deleted', reconciledRecDeleted);
        }
      }

      if (hasPayments && data.payments) {
        const allLocalPayments = fullPaymentsRef.current || [];
        const incomingPayments = Array.isArray(data.payments) ? data.payments : [];
        // N7: replace mode, mirroring the lessons branch above.
        const mergedRawPayments = replaceLessonsAndPayments
          ? sweepPurgedIdsFromReplace(replaceRestoreCollection(incomingPayments), activePurged)
          : mergeEntities(allLocalPayments, incomingPayments, {
              entityTypeName: 'payment',
              purgedRecords: activePurged
            }).merged;
        const seenP = new Set<string>();
        const dedupedPayments = mergedRawPayments.filter((p: any) => {
          if (!p || !p.id || seenP.has(p.id)) return false;
          seenP.add(p.id);
          return true;
        });
        fullPaymentsRef.current = dedupedPayments;
        await writeAndTrack('dl_payments', dedupedPayments);
        setPayments(filterActivePayments(dedupedPayments));
      }
      if (hasBackupSection(parsed, 'notifications') && data.notifications) {
        // S8-106: merge by id like every other collection — a plain
        // replace dropped local notifications the backup predated.
        const mergedNotifications = notifications.length > 0
          ? mergeEntities(notifications, data.notifications, { entityTypeName: 'notifications', purgedRecords: activePurged }).merged
          : mergeEntities([], data.notifications, { entityTypeName: 'notifications', purgedRecords: activePurged }).merged; // R20-sync4
        setNotifications(mergedNotifications);
        await writeAndTrack('dl_notifications', mergedNotifications);
      }
      if (hasBackupSection(parsed, 'certificates') && data.certificates) {
        const mergedCerts = certificates.length > 0
          ? mergeEntities(certificates, data.certificates, { entityTypeName: 'certificates', purgedRecords: activePurged }).merged
          : mergeEntities([], data.certificates, { entityTypeName: 'certificates', purgedRecords: activePurged }).merged; // R20-sync4
        setCertificates(mergedCerts);
        await writeAndTrack('dl_certificates', mergedCerts);
      }
      if (hasBackupSection(parsed, 'todos') && data.todos) {
        const mergedTodos = todos.length > 0
          ? mergeEntities(todos, data.todos, { entityTypeName: 'todos', purgedRecords: activePurged }).merged
          : mergeEntities([], data.todos, { entityTypeName: 'todos', purgedRecords: activePurged }).merged; // R20-sync4
        setTodos(mergedTodos);
        await writeAndTrack('dl_quick_todos', mergedTodos);
      }
      if (hasBackupSection(parsed, 'theme') && data.theme && applySettings) {
        setThemeState(data.theme);
        await writeAndTrack('dl_theme', data.theme);
      }
      if (hasBackupSection(parsed, 'accentColor') && data.accentColor && applySettings) {
        setAccentColorState(data.accentColor);
        await writeAndTrack('dl_accent_color', data.accentColor);
      }
      if (hasBackupSection(parsed, 'reportLanguage') && data.reportLanguage && applySettings) {
        setReportLanguageState(data.reportLanguage);
        await writeAndTrack('dl_report_language', data.reportLanguage);
      }
      if (hasBackupSection(parsed, 'mobileBottomNavOrder') && Array.isArray(data.mobileBottomNavOrder) && applySettings) {
        const filtered = [...new Set(data.mobileBottomNavOrder.filter((id: string) => DEFAULT_BOTTOM_NAV_ORDER.includes(id)))]; // Fix165-L dedupe
        const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
        const nextOrder = [...filtered, ...missing];
        setBottomNavOrderState(nextOrder);
        try {
          localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(nextOrder));
        } catch {}
        await writeAndTrack('dl_mobile_bottom_nav_order', nextOrder); // R20-sync10
      }
      if (hasBackupSection(parsed, 'sidebarNavOrder') && Array.isArray(data.sidebarNavOrder) && applySettings) {
        setSidebarNavOrderState(data.sidebarNavOrder);
        try {
          localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(data.sidebarNavOrder));
          window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-synced', { detail: { order: data.sidebarNavOrder } }));
        } catch {}
        await writeAndTrack('dl_sidebar_nav_order', data.sidebarNavOrder); // R20-sync10
      }
      if (hasBackupSection(parsed, 'notificationSettings') && data.notificationSettings && applySettings) {
        setNotificationSettings(data.notificationSettings);
        await writeAndTrack('dl_notification_settings', data.notificationSettings);
      }
      if (hasBackupSection(parsed, 'inspirationSettings') && data.inspirationSettings && applySettings) {
        setInspirationSettings(data.inspirationSettings);
        await writeAndTrack('dl_inspiration_settings', data.inspirationSettings);
      }
      if (hasBackupSection(parsed, 'inspirationMessages') && data.inspirationMessages && applySettings) {
        setInspirationMessages(data.inspirationMessages);
        await writeAndTrack('dl_inspiration_messages', data.inspirationMessages);
      }
      if (hasBackupSection(parsed, 'hodStudents') && data.hodStudents) {
        const mergedHodSt = hodStudents.length > 0
          ? mergeEntities(hodStudents, data.hodStudents, { entityTypeName: 'hodStudents', purgedRecords: activePurged }).merged
          : mergeEntities([], data.hodStudents, { entityTypeName: 'hodStudents', purgedRecords: activePurged }).merged; // R20-sync4
        setHodStudents(mergedHodSt);
        await writeAndTrack('hod_german_students', mergedHodSt);
      }
      if (hasBackupSection(parsed, 'hodComplaints') && data.hodComplaints) {
        const mergedHodComp = hodComplaints.length > 0
          ? mergeEntities(hodComplaints, data.hodComplaints, { entityTypeName: 'hodComplaints', purgedRecords: activePurged }).merged
          : mergeEntities([], data.hodComplaints, { entityTypeName: 'hodComplaints', purgedRecords: activePurged }).merged; // R20-sync4
        setHodComplaints(mergedHodComp);
        await writeAndTrack('hod_complaints', mergedHodComp);
      }
      if (hasBackupSection(parsed, 'hodActionPlans') && data.hodActionPlans) {
        const mergedHodPlans = hodActionPlans.length > 0
          ? mergeEntities(hodActionPlans, data.hodActionPlans, { entityTypeName: 'hodActionPlans', purgedRecords: activePurged }).merged
          : mergeEntities([], data.hodActionPlans, { entityTypeName: 'hodActionPlans', purgedRecords: activePurged }).merged; // R20-sync4
        setHodActionPlans(mergedHodPlans);
        await writeAndTrack('hod_student_action_plans', mergedHodPlans);
      }
      if (hasBackupSection(parsed, 'hodVisits') && data.hodVisits) {
        const mergedHodVisits = hodVisits.length > 0
          ? mergeEntities(hodVisits, data.hodVisits, { entityTypeName: 'hodVisits', purgedRecords: activePurged }).merged
          : mergeEntities([], data.hodVisits, { entityTypeName: 'hodVisits', purgedRecords: activePurged }).merged; // R20-sync4
        setHodVisits(mergedHodVisits);
        await writeAndTrack('hod_visit_records', mergedHodVisits);
      }
      if (hasBackupSection(parsed, 'schoolNotes') && data.schoolNotes) {
        const localNotes = (await storage.getItem<SchoolNote[]>('dl_school_notes')) || [];
        const mergedNotes = localNotes.length > 0
          ? mergeEntities(localNotes, data.schoolNotes, { entityTypeName: 'schoolNotes', purgedRecords: activePurged }).merged
          : mergeEntities([], data.schoolNotes, { entityTypeName: 'schoolNotes', purgedRecords: activePurged }).merged; // R20-sync4
        setSchoolNotes(mergedNotes);
        await writeAndTrack('dl_school_notes', mergedNotes);
      }
      // FIX165 (team04 P2): accounts and transactions merge
      // independently — recalculate balances once BOTH are final, or
      // a mixed-age merge leaves currentBalance disagreeing with the
      // ledger. The account write is deferred to after transactions.
      let importedFinanceAccounts: FinanceAccount[] | null = null;
      if (hasBackupSection(parsed, 'financeAccounts') && data.financeAccounts) {
        const mergedAcc = financeAccounts.length > 0
          ? mergeEntities(financeAccounts, data.financeAccounts, { entityTypeName: 'financeAccounts', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeAccounts, { entityTypeName: 'financeAccounts', purgedRecords: activePurged }).merged; // R20-sync4
        importedFinanceAccounts = mergedAcc.map(acc => sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(acc))); // army12 #7
      }
      if (hasBackupSection(parsed, 'financeCategories') && data.financeCategories) {
        const mergedCats = financeCategories.length > 0
          ? mergeEntities(financeCategories, data.financeCategories, { entityTypeName: 'financeCategories', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeCategories, { entityTypeName: 'financeCategories', purgedRecords: activePurged }).merged; // R20-sync4
        setFinanceCategories(mergedCats);
        await writeAndTrack('dl_finance_categories', mergedCats);
      }
      if (hasBackupSection(parsed, 'financeTransactions') && data.financeTransactions) {
        const mergedTx = financeTransactions.length > 0
          ? mergeEntities(financeTransactions, data.financeTransactions, { entityTypeName: 'financeTransactions', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeTransactions, { entityTypeName: 'financeTransactions', purgedRecords: activePurged }).merged; // R20-sync4
        setFinanceTransactions(mergedTx);
        await writeAndTrack('dl_finance_transactions', mergedTx);
        // FIX165: balances from the merged ledger (also when only
        // transactions were imported — local accounts re-derive).
        const recalculatedAcc = recalculateAllAccountBalances(importedFinanceAccounts ?? financeAccounts, mergedTx);
        setFinanceAccounts(recalculatedAcc);
        await writeAndTrack('dl_finance_accounts', recalculatedAcc);
        importedFinanceAccounts = null;
      }
      if (importedFinanceAccounts) {
        // Accounts imported without a transactions section: derive
        // balances against the local ledger.
        const recalculatedAcc = recalculateAllAccountBalances(importedFinanceAccounts, financeTransactions);
        setFinanceAccounts(recalculatedAcc);
        await writeAndTrack('dl_finance_accounts', recalculatedAcc);
      }
      if (hasBackupSection(parsed, 'financeRecurring') && data.financeRecurring) {
        const mergedRec = financeRecurring.length > 0
          ? mergeEntities(financeRecurring, data.financeRecurring, { entityTypeName: 'financeRecurring', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeRecurring, { entityTypeName: 'financeRecurring', purgedRecords: activePurged }).merged; // R20-sync4
        setFinanceRecurring(mergedRec);
        await writeAndTrack('dl_finance_recurring', mergedRec);
      }
      if (hasBackupSection(parsed, 'financeInstallments') && data.financeInstallments) {
        const mergedInst = financeInstallments.length > 0
          ? mergeEntities(financeInstallments, data.financeInstallments, { entityTypeName: 'financeInstallments', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeInstallments, { entityTypeName: 'financeInstallments', purgedRecords: activePurged }).merged; // R20-sync4
        setFinanceInstallments(mergedInst);
        await writeAndTrack('dl_finance_installments', mergedInst);
      }
      if (hasBackupSection(parsed, 'customAiBackgrounds') && data.customAiBackgrounds) {
        const localAi = customAiBackgrounds.length > 0
          ? customAiBackgrounds
          : ((await storage.getItem<AICertificateBackground[]>('dl_custom_ai_backgrounds')) || (await getAllAIBackgroundsIncludingDeleted()));
        const mergedAi = localAi.length > 0
          ? mergeEntities(localAi, data.customAiBackgrounds, { entityTypeName: 'customAiBackgrounds', purgedRecords: activePurged }).merged
          : mergeEntities([], data.customAiBackgrounds, { entityTypeName: 'customAiBackgrounds', purgedRecords: activePurged }).merged; // R20-sync4
        setCustomAiBackgrounds(mergedAi);
        await writeAndTrack('dl_custom_ai_backgrounds', mergedAi);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
        }
      }
      // R13-19: wrapped backups carry prunedLessonIds under .data.
      if (hasBackupSection(parsed, 'prunedLessonIds') && Array.isArray((data as any).prunedLessonIds)) {
        const incomingIds = (data as any).prunedLessonIds as string[];
        if (incomingIds.length > 0) {
          addPrunedLessonIds(incomingIds);
          await repairFutureAutoLessonTombstonesFromStorage({
            storedLessons: fullLessonsRef.current || [],
            recentlyDeletedLessons: recentlyDeletedRef.current?.lessons || [],
            purgedRecords: recentlyDeletedRef.current?.purgedRecords || [],
            dismissedLessonIds: dismissedDashboardLessonIds || [],
            forceRun: true
          });
          await writeAndTrack('dl_pruned_lesson_ids', Array.from(getPrunedLessonIds()));
        }
      }
      if (hasBackupSection(parsed, 'dismissedDashboardLessons') && Array.isArray(data.dismissedDashboardLessons)) {
        const currentDismissed = dismissedDashboardLessonIds || [];
        const mergedDismissed = mergeDismissedDashboardLessons(currentDismissed, data.dismissedDashboardLessons, isCloudDelta);
        setDismissedDashboardLessonIds(mergedDismissed);
        await writeAndTrack('dl_dismissed_dashboard_lessons', mergedDismissed);
      }
      if (hasBackupSection(parsed, 'financeNotifications') && data.financeNotifications) {
        const localFinNotif = (await storage.getItem<FinanceNotification[]>('dl_finance_notifications')) || [];
        const mergedFinNotif = localFinNotif.length > 0
          ? mergeEntities(localFinNotif, data.financeNotifications, { entityTypeName: 'financeNotifications', purgedRecords: activePurged }).merged
          : mergeEntities([], data.financeNotifications, { entityTypeName: 'financeNotifications', purgedRecords: activePurged }).merged; // R20-sync4
        setFinanceNotifications(mergedFinNotif);
        await writeAndTrack('dl_finance_notifications', mergedFinNotif);
      }
      if (hasBackupSection(parsed, 'lernstudioSets') && data.lernstudioSets) {
        // Enforce protection: built-in sets must never be wiped or overwritten.
        // Merge incoming sets (custom + updates) with the bundled DEFAULT_LERNSTUDIO_SETS.
        const isDefaultSet = (s: any) => s && s.id && DEFAULT_LERNSTUDIO_SETS.some((d) => d.id === s.id);
        const incomingCustomOnly = (data.lernstudioSets as any[]).filter((s: any) => s && s.id && !isDefaultSet(s));
        const localCustomOnly = (lernstudioSets as any[]).filter((s: any) => s && s.id && !isDefaultSet(s));
        const mergedCustom = mergeEntities(localCustomOnly, incomingCustomOnly, { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }).merged;
        // R20-sync5: keep soft-delete tombstones; preserve edited
        // built-in overrides (N9-S3 parity); never re-seed purged/deleted built-ins.
        const mergedBuiltins = mergeEntities(
          (lernstudioSets as any[]).filter(isDefaultSet),
          (data.lernstudioSets as any[]).filter(isDefaultSet),
          { entityTypeName: 'lernstudioSets', purgedRecords: activePurged }
        ).merged;
        const builtinOverrides = mergedBuiltins.filter((s: any) => s && !s.deleted && !isLernstudioSetPristine(s));
        const overrideIds = new Set(builtinOverrides.map((s: any) => s.id));
        const purgedSetIds = new Set((activePurged || [])
          .filter((p: any) => p && (p.type === 'lernstudioSet' || p.type === 'lernstudioSets'))
          .map((p: any) => p.id));
        const deletedBuiltinIds = new Set(mergedBuiltins.filter((s: any) => s?.deleted).map((s: any) => s.id));
        const finalSets = [
          ...mergedCustom,
          ...builtinOverrides,
          ...DEFAULT_LERNSTUDIO_SETS.filter((d) => !overrideIds.has(d.id) && !purgedSetIds.has(d.id) && !deletedBuiltinIds.has(d.id)),
        ];

        setLernstudioSets(finalSets as LernstudioSet[]);
        await writeAndTrack('dl_lernstudio_sets', finalSets);
      }
      if (hasBackupSection(parsed, 'homeworkAssignments') && data.homeworkAssignments) {
        const activeUid = getCurrentHomeworkOwnerUid();
        const activeEmail = getCurrentHomeworkOwnerEmail();
        const localHw = getLocalAssignments();
        const ownedGroupIds = new Set<string>(
          (hasGroups ? (data.groups || []) : groups)
            .map((g: any) => String(g?.id || '').trim())
            .filter(Boolean)
        );
        const ownedSetIds = new Set<string>(
          (hasBackupSection(parsed, 'lernstudioSets') && Array.isArray(data.lernstudioSets)
            ? data.lernstudioSets
            : lernstudioSets
          )
            .map((s: any) => String(s?.id || '').trim())
            .filter(Boolean)
        );
        const ownedStudentIds = new Set<string>(
          (hasStudents ? (data.students || []) : students)
            .map((st: any) => String(st?.id || '').trim())
            .filter(Boolean)
        );

        const activePurgedIdSet = new Set<string>(
          (activePurged || []).map((p: any) => String(p?.id || '').trim()).filter(Boolean)
        );
        const incomingHw = (Array.isArray(data.homeworkAssignments) ? data.homeworkAssignments : []).filter((hw: any) => {
          if (!hw || !hw.id) return false;
          // Ignore synthetic { deleted: true, version: 999 } delta watermark tombstones unless backed by an explicit purge tombstone
          if (hw.deleted === true && hw.version === 999 && !activePurgedIdSet.has(String(hw.id).trim())) {
            return false;
          }
          if (activeUid) {
            const claim = canAccountClaimLegacyHomework(hw, {
              uid: activeUid,
              email: activeEmail,
              ownedGroupIds,
              ownedSetIds,
              ownedStudentIds
            });
            return claim.provableForTarget && !claim.belongsToDifferentAccount;
          }
          return !hw.ownerUid;
        });
        const purgedIdsForAssignments = (activePurged || []).filter((p: any) => {
          const pType = p?.type || p?.entityType;
          return pType === 'homeworkAssignments' || pType === 'homeworkAssignment';
        });
        const mergedHw = mergeEntities(localHw, incomingHw, {
          entityTypeName: 'homeworkAssignments',
          purgedRecords: purgedIdsForAssignments
        }).merged
          .filter((hw: any) => hw && hw.id && !hw.deleted && !isAssignmentDeletedLocally(hw.id))
          .map((hw: any) => (activeUid ? { ...hw, ownerUid: activeUid } : hw));
        writeLocalAssignmentsForScope(mergedHw);
        await writeAndTrack(getAssignmentsStorageKey(), mergedHw);
      }
      if (hasBackupSection(parsed, 'homeworkSubmissions') && data.homeworkSubmissions) {
        const activeUid = getCurrentHomeworkOwnerUid();
        const localSub = getLocalSubmissions();
        const ownedHwIds = new Set<string>(
          getLocalAssignments().flatMap((a) => [a.id, sanitizeDocId(a.id)])
        );
        const incomingSub = (Array.isArray(data.homeworkSubmissions) ? data.homeworkSubmissions : []).filter((sub: any) => {
          if (!sub || !sub.assignmentId) return false;
          const subOwner = String(sub.ownerUid || '').trim();
          if (activeUid) {
            if (subOwner && subOwner !== activeUid && !subOwner.startsWith('legacy_unclaimed_')) {
              return false;
            }
            const belongsToOwnedHw =
              ownedHwIds.has(sub.assignmentId) || ownedHwIds.has(sanitizeDocId(sub.assignmentId));
            return subOwner === activeUid || belongsToOwnedHw;
          }
          return !subOwner;
        });
        const mergedSub = mergeEntities(localSub, incomingSub, {
          entityTypeName: 'homeworkSubmissions',
          purgedRecords: activePurged
        }).merged
          .filter((sub: any) => sub && sub.assignmentId && !isAssignmentDeletedLocally(sub.assignmentId))
          .map((sub: any) => (activeUid ? { ...sub, ownerUid: activeUid } : sub));
        writeLocalSubmissionsForScope(mergedSub);
        await writeAndTrack(getSubmissionsStorageKey(), mergedSub);
      }
      if (hasBackupSection(parsed, 'pickerNames') && data.pickerNames) {
        // R20P2-5: winner-takes-all like peer sync (sync11) — a union
        // resurrected every name the teacher had deliberately deleted
        // whenever an older backup was restored.
        writeSyncedPickerNames(data.pickerNames, true);
        setPickerNamesVersion(v => v + 1);
      }
      if (hasBackupSection(parsed, 'grainGroupLearningRecords') && Array.isArray((data as any).grainGroupLearningRecords)) {
        const localLearning = await loadGrainGroupLearningRecords();
        preGrainLearning = localLearning as any[]; // R20-sync10
        const incomingLearning = ((data as any).grainGroupLearningRecords as any[])
          .map((r) => sanitizeGrainGroupLearningRecord(r))
          .filter(Boolean);
        const mergedLearning = mergeEntities(localLearning as any[], incomingLearning as any[], {
          entityTypeName: 'grainGroupLearningRecords',
          purgedRecords: activePurged
        }).merged;
        await saveGrainGroupLearningRecords(mergedLearning as any[]);
      }
      if (hasBackupSection(parsed, 'groupWeeklySessions') && Array.isArray((data as any).groupWeeklySessions)) {
        const incomingSessions = ((data as any).groupWeeklySessions as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedSessions = groupWeeklySessionsRef.current.length > 0
          ? mergeEntities(groupWeeklySessionsRef.current as any[], incomingSessions, { entityTypeName: 'groupWeeklySessions', purgedRecords: activePurged }).merged
          : mergeEntities([], incomingSessions, { entityTypeName: 'groupWeeklySessions', purgedRecords: activePurged }).merged;
        const cleaned = mergedSessions.map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession));
        groupWeeklySessionsRef.current = cleaned;
        setGroupWeeklySessions(cleaned);
        await writeAndTrack('glueck_group_weekly_sessions_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'zoomMeetingRecords') && Array.isArray((data as any).zoomMeetingRecords)) {
        const incomingRecords = ((data as any).zoomMeetingRecords as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedRecords = zoomMeetingRecordsRef.current.length > 0
          ? mergeEntities(zoomMeetingRecordsRef.current as any[], incomingRecords, { entityTypeName: 'zoomMeetingRecords', purgedRecords: activePurged }).merged
          : mergeEntities([], incomingRecords, { entityTypeName: 'zoomMeetingRecords', purgedRecords: activePurged }).merged;
        const cleaned = mergedRecords.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord));
        zoomMeetingRecordsRef.current = cleaned;
        setZoomMeetingRecords(cleaned);
        await writeAndTrack('glueck_zoom_meeting_records_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'zoomMeetingHistory') && Array.isArray((data as any).zoomMeetingHistory)) {
        const incomingHistory = ((data as any).zoomMeetingHistory as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedHistory = zoomMeetingHistoryRef.current.length > 0
          ? mergeEntities(zoomMeetingHistoryRef.current as any[], incomingHistory, { entityTypeName: 'zoomMeetingHistory', purgedRecords: activePurged }).merged
          : mergeEntities([], incomingHistory, { entityTypeName: 'zoomMeetingHistory', purgedRecords: activePurged }).merged;
        const cleaned = mergedHistory.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory));
        zoomMeetingHistoryRef.current = cleaned;
        setZoomMeetingHistory(cleaned);
        await writeAndTrack('glueck_zoom_meeting_history_v1', cleaned);
      }
      if (hasBackupSection(parsed, 'grainRecordingMatches') && Array.isArray((data as any).grainRecordingMatches)) {
        const incomingMatches = ((data as any).grainRecordingMatches as any[]).map((x) => sanitizeZoomRecordForStorage(x));
        const mergedMatches = grainRecordingMatches.length > 0
          ? mergeEntities(grainRecordingMatches as any[], incomingMatches, { entityTypeName: 'grainRecordingMatches', purgedRecords: activePurged }).merged
          : mergeEntities([], incomingMatches, { entityTypeName: 'grainRecordingMatches', purgedRecords: activePurged }).merged; // R20-sync4
        const cleaned = mergedMatches.map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch));
        setGrainRecordingMatches(cleaned);
        await writeAndTrack('glueck_grain_recording_matches_v1', cleaned);
      }

      // Reconcile and safeguard synchronization metadata
      const reconciledState = await applyRestoreSyncSafeguards(
        {
          groups: hasGroups ? (data.groups || []) : groups,
          students: hasStudents ? (data.students || []) : students,
          lessons: hasLessons ? (data.lessons || []) : fullLessonsRef.current,
          payments: hasPayments ? (data.payments || []) : fullPaymentsRef.current,
          notifications: hasBackupSection(parsed, 'notifications') ? (data.notifications || []) : notifications,
          certificates: hasBackupSection(parsed, 'certificates') ? (data.certificates || []) : certificates,
          lernstudioSets: hasBackupSection(parsed, 'lernstudioSets') ? (data.lernstudioSets || []) : lernstudioSets,
          hodStudents: hasBackupSection(parsed, 'hodStudents') ? (data.hodStudents || []) : hodStudents,
          hodComplaints: hasBackupSection(parsed, 'hodComplaints') ? (data.hodComplaints || []) : hodComplaints,
          hodActionPlans: hasBackupSection(parsed, 'hodActionPlans') ? (data.hodActionPlans || []) : hodActionPlans,
          hodVisits: hasBackupSection(parsed, 'hodVisits') ? (data.hodVisits || []) : hodVisits,
          schoolNotes: hasBackupSection(parsed, 'schoolNotes') ? (data.schoolNotes || []) : schoolNotes,
          financeAccounts: hasBackupSection(parsed, 'financeAccounts') ? (data.financeAccounts || []) : financeAccounts,
          financeCategories: hasBackupSection(parsed, 'financeCategories') ? (data.financeCategories || []) : financeCategories,
          financeTransactions: hasBackupSection(parsed, 'financeTransactions') ? (data.financeTransactions || []) : financeTransactions,
          financeRecurring: hasBackupSection(parsed, 'financeRecurring') ? (data.financeRecurring || []) : financeRecurring,
          financeInstallments: hasBackupSection(parsed, 'financeInstallments') ? (data.financeInstallments || []) : financeInstallments,
          financeNotifications: hasBackupSection(parsed, 'financeNotifications') ? (data.financeNotifications || []) : []
        },
        syncStateRef.current
      );

      if (reconciledState) {
        if (!importRollback.has('dl_sync_state')) {
          try { importRollback.set('dl_sync_state', await storage.getItem('dl_sync_state')); }
          catch { importRollback.set('dl_sync_state', null); }
        }
        setSyncState(reconciledState);
        syncStateRef.current = reconciledState;
        syncRevisionRef.current = reconciledState.localRevisionCounter;
        writtenStorageKeys.add('dl_sync_state');
      }

      const importedAtIso = new Date().toISOString();
      await writeAndTrack('dl_last_backup_time', importedAtIso);
      setLastBackupTime(importedAtIso);

      await storage.flushPendingWrites();
      const verifiedDurable = await storage.verifyDurableReadBack(Array.from(writtenStorageKeys));
      if (!verifiedDurable) {
        console.error('importBackupFile failed durable read-back verification');
        await rollbackImport(); // R20-sync10: storage AND state
        return false;
      }

      // Rebuild notification schedules immediately using restored data to prevent duplicates or orphaned timers
      try {
        await rebuildAllNotificationSchedules(
          (hasBackupSection(parsed, 'notificationSettings') && data.notificationSettings) ? data.notificationSettings : notificationSettings,
          hasLessons ? (data.lessons || []) : lessons,
          hasGroups ? (data.groups || []) : groups,
          hasStudents ? (data.students || []) : students,
          hasPayments ? (data.payments || []) : payments,
          (hasProfile && data.profile) ? data.profile : profile,
          language
        );
      } catch (err) {
        console.error('Failed to rebuild notification schedules after restore:', err);
      }

      setExternalDataVersion(v => v + 1);

      /* confetti removed */
      return true;
    } catch (e) {
      console.error('Failed to restore backup', e);
      await rollbackImport(); // R20-sync10: storage AND state
      return false;
    }
    };
    return options?.alreadyLocked ? runImport() : runSyncMergeExclusive(runImport);
    // OLD-17: memoized so the provider value holds its identity across
    // renders that do not touch this function's inputs.
  }, [
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    certificates,
    customAiBackgrounds,
    dismissedDashboardLessonIds,
    filterActiveLessons,
    filterActivePayments,
    financeAccounts,
    financeCategories,
    financeInstallments,
    financeRecurring,
    financeTransactions,
    fullLessonsRef,
    fullPaymentsRef,
    grainRecordingMatches,
    groupWeeklySessionsRef,
    groups,
    hodActionPlans,
    hodComplaints,
    hodStudents,
    hodVisits,
    language,
    lastBackupTime,
    lernstudioSets,
    lessons,
    notificationSettings,
    notifications,
    payments,
    profile,
    recentlyDeleted,
    recentlyDeletedRef,
    schoolNotes,
    selectedLessonRef,
    setAccentColorState,
    setActiveLessonSession,
    setBottomNavOrderState,
    setCertificates,
    setCustomAiBackgrounds,
    setDismissedDashboardLessonIds,
    setExternalDataVersion,
    setFinanceAccounts,
    setFinanceCategories,
    setFinanceInstallments,
    setFinanceNotifications,
    setFinanceRecurring,
    setFinanceTransactions,
    setGrainRecordingMatches,
    setGroupWeeklySessions,
    setGroups,
    setHodActionPlans,
    setHodComplaints,
    setHodStudents,
    setHodVisits,
    setInspirationMessages,
    setInspirationSettings,
    setLastBackupTime,
    setLernstudioSets,
    setLessons,
    setNotificationSettings,
    setNotifications,
    setPayments,
    setPickerNamesVersion,
    setProfile,
    setRecentlyDeleted,
    setReportLanguageState,
    setSchoolNotes,
    setSelectedLesson,
    setSidebarNavOrderState,
    setStudents,
    setSyncState,
    setThemeState,
    setTodos,
    setZoomMeetingHistory,
    setZoomMeetingRecords,
    students,
    syncRevisionRef,
    syncStateRef,
    todos,
    zoomMeetingHistoryRef,
    zoomMeetingRecordsRef,
    // R20-sync10 pre-import capture
    theme, accentColor, reportLanguage, bottomNavOrder, sidebarNavOrder,
    inspirationSettings, inspirationMessages, financeNotifications
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHomeworkDeleted = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      const assignmentId = detail?.assignmentId;
      if (!assignmentId) return;

      const remainingAssignments = Array.isArray(detail?.remainingAssignments)
        ? detail.remainingAssignments
        : [];
      const remainingSubmissions = Array.isArray(detail?.remainingSubmissions)
        ? detail.remainingSubmissions
        : [];

      storage.setItem(getAssignmentsStorageKey(), remainingAssignments).catch(() => {});
      storage.setItem(getSubmissionsStorageKey(), remainingSubmissions).catch(() => {});

      if (detail?.userInitiated === true) {
        const newTombstone: PurgedRecordTombstone = {
          id: assignmentId,
          type: 'homeworkAssignments',
          purgedAt: new Date().toISOString(),
          updatedAt: Date.now()
        };
        setRecentlyDeleted((prev) => {
          const current = prev || { students: [], groups: [], lessons: [], purgedRecords: [] };
          const mergedPurged = mergePurgedTombstones(current.purgedRecords || [], [newTombstone]);
          const next = { ...current, purgedRecords: mergedPurged };
          recentlyDeletedRef.current = next;
          storage.setItem('dl_recently_deleted', next).catch(() => {});
          return next;
        });
      }

      bumpSyncRevision();
      performBackup().catch(() => {});
    };

    const handleHomeworkRestored = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      const assignmentId = detail?.assignmentId;
      const safeId = detail?.safeId;
      if (!assignmentId) return;

      const currentList = getLocalAssignments();
      storage.setItem(getAssignmentsStorageKey(), currentList).catch(() => {});

      setRecentlyDeleted((prev) => {
        const current = prev || { students: [], groups: [], lessons: [], purgedRecords: [] };
        const prevPurged = current.purgedRecords || [];
        const filteredPurged = prevPurged.filter((p) => {
          if (!p || !p.id) return true;
          const matchesId = p.id === assignmentId || (safeId && p.id === safeId);
          if (!matchesId) return true;
          const pType = (p as any).type || (p as any).entityType;
          // Only strip homework assignment tombstones (or legacy coerced tombstones matching an explicit hw_* ID)
          return !(pType === 'homeworkAssignments' || pType === 'homeworkAssignment' || p.id.startsWith('hw_'));
        });
        if (filteredPurged.length === prevPurged.length) {
          return current;
        }
        const next = { ...current, purgedRecords: filteredPurged };
        recentlyDeletedRef.current = next;
        storage.setItem('dl_recently_deleted', next).catch(() => {});
        return next;
      });
    };

    window.addEventListener('gluck-homework-deleted', handleHomeworkDeleted);
    window.addEventListener('gluck-homework-restored', handleHomeworkRestored);
    return () => {
      window.removeEventListener('gluck-homework-deleted', handleHomeworkDeleted);
      window.removeEventListener('gluck-homework-restored', handleHomeworkRestored);
    };
  }, []);

  const exportBackupFile = useCallback(async () => {
    const { capInlineAvatars, checkBackupPayloadSize } = await loadBackupEngine();
    // Bundle E: fail closed — no partial export on chunk failure.
    try {
      await Promise.all([
        homeworkStorageSyncLazy.load(),
        grainServiceLazy.load(),
        zoomServiceLazy.load(),
      ]);
    } catch (err) {
      console.error('exportBackupFile failed to load lazy modules:', err);
      return;
    }
    const allLessonsToExport = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
      ? fullLessonsRef.current
      : ((await storage.getItem<Lesson[]>('dl_lessons')) || lessons);
    const allPaymentsToExport = (fullPaymentsRef.current && fullPaymentsRef.current.length > 0)
      ? fullPaymentsRef.current
      : ((await storage.getItem<PaymentRecord[]>('dl_payments')) || payments);

    const backupObj: BackupData & { prunedLessonIds?: string[] } = {
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      profile,
      schoolSettings: profile.schoolSettings,
      groups,
      students: capInlineAvatars(students), // R20-data9 + R20P2-8 total avatar budget
      lessons: allLessonsToExport,
      payments: allPaymentsToExport,
      notifications,
      certificates,
      // S8-105: fields performBackup includes that the file export used
      // to omit (import already knows them) — the off-device copy must
      // not be poorer than the internal one.
      customAiBackgrounds,
      todos,
      theme,
      accentColor,
      reportLanguage,
      mobileBottomNavOrder: bottomNavOrder,
      sidebarNavOrder,
      pickerNames: readMergedPickerNames().names || [],
      prunedLessonIds: Array.from(getPrunedLessonIds()),
      activeLessonSessionState: {
        session: activeLessonSession || null,
        updatedAt: activeLessonSessionUpdatedAtRef.current || activeLessonSession?.updatedAt || 0
      },
      notificationSettings,
      inspirationSettings,
      inspirationMessages,
      hodStudents,
      hodComplaints,
      hodActionPlans,
      hodVisits,
      schoolNotes,
      financeAccounts,
      financeCategories,
      financeTransactions,
      financeRecurring,
      financeInstallments,
      financeNotifications,
      lernstudioSets,
      // F1 (fourth-pass review 2026-12-07): the file export omitted ALL
      // homework data while performBackup (auto-snapshots) includes it —
      // the off-device copy is the one that matters on device loss. Same
      // sources performBackup uses.
      homeworkAssignments: getLocalAssignments(),
      homeworkSubmissions: getLocalSubmissions(),
      grainGroupLearningRecords: await loadGrainGroupLearningRecords(),
      groupWeeklySessions: groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingRecords: zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingHistory: zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)),
      grainRecordingMatches: grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x)),
      recentlyDeleted: recentlyDeletedRef.current || recentlyDeleted,
      dismissedDashboardLessons: dismissedDashboardLessonIds,
      // P17 (fifth-pass 2026-12-07): the dispatch-queue / morning /
      // payment-reminder "sent" markers — without them a file export
      // restored on a new device re-offers every sent report as unsent.
      dispatchedSentState: collectDispatchedSentState(),
      // Team25: the file export omitted worship/Boody state that
      // performBackup carries — the off-device copy was poorer.
      localState: collectBackupLocalState(),
      syncQueue: [],
    };
    // R20P2-8 + pass4 core #1: never export a backup import would
    // refuse (>25MB). Measure UTF-8 BYTES of the compact JSON (the
    // file-import gate checks file.size bytes; Arabic is 2 bytes/char,
    // so the old UTF-16 char count + pretty-print let an oversized
    // Arabic backup through unstripped and unrestorable). Strip the
    // largest inline avatars (progressively) until it fits and warn —
    // a restorable backup without some photos beats an unrestorable
    // one with all of them. Still over the cap with no avatars left:
    // refuse honestly instead of sharing a file import will reject.
    let { jsonString: jsonStr, sizeBytes, exportable } = checkBackupPayloadSize(backupObj);
    if (!exportable) {
      for (const budget of [4_000_000, 2_000_000, 1_000_000, 0]) {
        backupObj.students = capInlineAvatars(backupObj.students, budget);
        ({ jsonString: jsonStr, sizeBytes, exportable } = checkBackupPayloadSize(backupObj));
        if (exportable) break;
      }
      if (!exportable) {
        const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(1);
        triggerToast(_t(
          `❌ حجم النسخة الاحتياطية (${sizeMb} ميجابايت) أكبر من حد الاستيراد (25 ميجابايت) حتى بعد حذف صور الطلاب — لم يتم تصديرها لأنها لن تُقبل عند الاستعادة. استخدم مركز النسخ الاحتياطي واختر فئات أقل.`,
          `❌ The backup (${sizeMb} MB) exceeds the 25 MB import limit even without student photos — it was not exported because it could not be restored. Use the backup center and select fewer categories.`,
          `❌ Die Sicherung (${sizeMb} MB) überschreitet auch ohne Schülerfotos das Importlimit (25 MB) — sie wurde nicht exportiert, da sie nicht wiederhergestellt werden könnte. Bitte im Backup-Center weniger Kategorien wählen.`
        ));
        return;
      }
      triggerToast(_t(
        '⚠ النسخة كانت أكبر من حد الاستيراد — شيلنا أكبر صور الطلاب منها عشان تفضل قابلة للاستعادة.',
        '⚠ The backup exceeded the import size limit — the largest student photos were removed so it stays restorable.',
        '⚠ Die Sicherung überschritt das Importlimit — die größten Schülerfotos wurden entfernt, damit sie wiederherstellbar bleibt.'
      ));
    }
    // F9 (fourth-pass review 2026-12-07): date-only names collide when two
    // backups are saved the same day — the second overwrites the first on
    // disk while both registry entries still point at the same path.
    // Team25: millis — two exports in the same second overwrote.
    const fileName = `znd_backup_${formatLocalDate()}_${formatLocalTimeCompact()}-${String(new Date().getMilliseconds()).padStart(3, '0')}.json`;

    const reg = await saveToPhoneSubfolderAndRegister({
      title: `نسخة احتياطية شاملة للبرنامج (${formatLocalDate()})`,
      fileName,
      category: 'backups',
      actionType: 'export_data',
      format: 'json',
      textContent: jsonStr.slice(0, 12000),
      showNativeToast: true
    });

    if (Capacitor.isNativePlatform()) {
      try {
        const savedFile = await Filesystem.writeFile({
          path: fileName,
          data: jsonStr,
          directory: Directory.Cache,
          encoding: Encoding.UTF8
        });
        const shareResult = await shareFileNative(reg.nativeUri || savedFile.uri, fileName, 'Export Backup JSON');
        if (shareResult !== 'failed') {
          return;
        }
        // 'failed': the helper already showed a clear error toast; fall through
        // to the blob download below.
      } catch (err) {
        console.warn('Native export via Filesystem failed, falling back to download blob:', err);
      }
    }

    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [
    certificates,
    dismissedDashboardLessonIds,
    financeAccounts,
    financeCategories,
    financeInstallments,
    financeNotifications,
    financeRecurring,
    financeTransactions,
    grainRecordingMatches,
    groupWeeklySessions,
    groups,
    hodActionPlans,
    hodComplaints,
    hodStudents,
    hodVisits,
    inspirationMessages,
    inspirationSettings,
    lernstudioSets,
    lessons,
    notificationSettings,
    notifications,
    payments,
    profile,
    recentlyDeleted,
    accentColor,
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    bottomNavOrder,
    customAiBackgrounds,
    reportLanguage,
    schoolNotes,
    sidebarNavOrder,
    students,
    theme,
    todos,
    zoomMeetingHistory,
    zoomMeetingRecords
  ]);

  const verifyBackupIntegrity = useCallback((): BackupIntegrityReport => {
    // Team25: this used to check only duplicate student/lesson ids
    // in the windowed state, then claim Google Backup verification
    // and zero missing references without checking either. Check
    // the FULL collections: duplicate/missing ids everywhere and
    // orphan references, and report only what was actually checked.
    const fullLessons = fullLessonsRef.current.length > 0 ? fullLessonsRef.current : lessons;
    const fullPayments = fullPaymentsRef.current.length > 0 ? fullPaymentsRef.current : payments;
    const quickLessonsCount = fullLessons.filter(l => l.isQuickLesson || l.groupId === 'quick_group').length;
    const messages: string[] = [];

    const checkIds = (label: string, rows: { id?: unknown }[]) => {
      const ids = rows.map(r => (typeof r?.id === 'string' ? r.id.trim() : ''));
      const missing = ids.filter(id => !id).length;
      const dupes = ids.length - new Set(ids.filter(Boolean)).size;
      if (missing > 0) messages.push(`⚠️ ${missing} ${label} ohne ID entdeckt`);
      if (dupes > 0) messages.push(`⚠️ ${dupes} doppelte ${label}-IDs entdeckt`);
    };
    checkIds('Schüler', students);
    checkIds('Gruppen', groups);
    checkIds('Lektionen', fullLessons);
    checkIds('Zahlungen', fullPayments);

    const groupIds = new Set(groups.map(g => g.id));
    const studentIds = new Set(students.map(st => st.id));
    const orphanStudents = students.filter(st => st.groupId && !groupIds.has(st.groupId)).length;
    if (orphanStudents > 0) messages.push(`⚠️ ${orphanStudents} Schüler mit fehlender Gruppe`);
    const orphanLessons = fullLessons.filter(l =>
      l.groupId && l.groupId !== 'quick_group' && !l.isQuickLesson && !groupIds.has(l.groupId)).length;
    if (orphanLessons > 0) messages.push(`⚠️ ${orphanLessons} Lektionen mit fehlender Gruppe`);
    const orphanPayments = fullPayments.filter(pay =>
      (pay.studentId && !studentIds.has(pay.studentId)) ||
      (pay.groupId && !groupIds.has(pay.groupId))).length;
    if (orphanPayments > 0) messages.push(`⚠️ ${orphanPayments} Zahlungen mit fehlender Referenz`);

    if (messages.length === 0) {
      messages.push('✓ Keine doppelten IDs in Schülern, Gruppen, Lektionen und Zahlungen.');
      messages.push('✓ Keine fehlenden Gruppen-/Schüler-Referenzen gefunden.');
      messages.push(lastBackupTime
        ? `✓ Letzte lokale Sicherung: ${lastBackupTime}`
        : '⚠️ Noch keine lokale Sicherung aufgezeichnet.');
    }

    return {
      timestamp: new Date().toISOString(),
      isValid: !messages.some(m => m.includes('⚠️')),
      totalRecords: groups.length + students.length + fullLessons.length + fullPayments.length + notifications.length,
      details: {
        groupsCount: groups.length,
        studentsCount: students.length,
        lessonsCount: fullLessons.length,
        paymentsCount: fullPayments.length,
        quickLessonsCount
      },
      messages
    };
  }, [groups, lessons, notifications, payments, students, lastBackupTime]);

  const executeSmartLessonCleanup = useCallback(async (forceFull = false): Promise<{ prunedCount: number; remainingCount: number }> => {
    const currentLessons = fullLessonsRef.current || lessons || [];
    const analysis = analyzeLessonCleanup(currentLessons, groups, students, payments, financeTransactions);

    if (!analysis.financialInvarianceVerified && !forceFull) {
      console.warn('Financial invariance check failed during smart lesson cleanup; aborting to preserve data integrity.');
      return { prunedCount: 0, remainingCount: currentLessons.length };
    }

    if (analysis.totalToPrune === 0) {
      // Nothing to prune today — record the date gate so the daily effect
      // stops rescheduling the cleanup after every lessons change for the
      // rest of the day. (The gate is best-effort: a failed write just
      // reschedules, as before. No gate is set on the invariance-failure
      // path above — a failed check must retry, not be silenced.)
      // NOTE: recordLastAutoCleanupSummary writes a different key (the
      // summary shown on the cleanup card), not the date gate the daily
      // effect reads, so the gate is written directly here.
      try {
        localStorage.setItem(LAST_CLEANUP_DATE_KEY, formatLocalDateStr(new Date()));
      } catch {
        // Ignore storage errors — the gate is best-effort only.
      }
      return { prunedCount: 0, remainingCount: currentLessons.length };
    }

    // Prunable ids are fixed by the analysis above; the archive write,
    // tombstones and date-gate inside executeLessonCleanup still use the
    // captured list (they only need the pruned lesson objects).
    const prunableIds = new Set([
      ...analysis.historicalEligibleToPrune.map((l) => l.id),
      ...analysis.futureBloatToPrune.map((l) => l.id)
    ]);

    await executeLessonCleanup(currentLessons, analysis, undefined, { groups, students, payments, financeTransactions }); // Team40: fresh revalidation inside the service too

    // FIX (2026-12-07, quick-complete flip-back race): NEVER write back a
    // lessons list captured before an await. executeLessonCleanup's archive
    // I/O takes seconds; any complete/cancel landing in that window was
    // erased by the old setLessons(res.cleanedLessons) write-back, which is
    // why a quick-complete flipped back ~1 s later and a cancel wiped an
    // earlier good completion. Prune by id from the FRESH list instead,
    // through the same serialized queue every other lesson writer uses —
    // concurrent completions survive.
    // Pass11 cleanup audit: re-validate against the FRESH list —
    // a lesson restored/completed/paid during the archive await
    // must not be pruned by its stale id (twin of the quick-complete
    // race above). Only ids still prunable in a fresh analysis go.
    let actuallyPrunedIds: string[] = [];
    const remaining = await updateFullLessonsStorage((all) => {
      const fresh = analyzeLessonCleanup(all, groups, students, payments, financeTransactions);
      const stillPrunable = new Set([
        ...fresh.historicalEligibleToPrune.map((l) => l.id),
        ...fresh.futureBloatToPrune.map((l) => l.id)
      ]);
      actuallyPrunedIds = [...prunableIds].filter((pid) => stillPrunable.has(pid));
      const drop = new Set(actuallyPrunedIds);
      return all.filter((l) => !drop.has(l.id));
    });

    // P2-24: the automatic run only archives locally (no external copy).
    // Record what it pruned so the cleanup card can show it and warn that
    // the archive lives on this device only.
    if (actuallyPrunedIds.length > 0) {
      recordLastAutoCleanupSummary({
        date: formatLocalDateStr(new Date()),
        prunedCount: actuallyPrunedIds.length,
        prunedLessonIds: actuallyPrunedIds,
        archiveKey: PRUNED_LESSONS_BACKUP_KEY
      });
    }

    // Notify auto-sync engine of cleanup
    autoSyncEngine.notifyMutation('lessons', 'cleanup_batch');
    return { prunedCount: actuallyPrunedIds.length, remainingCount: remaining.length };
  }, [lessons, groups, students, payments, financeTransactions, updateFullLessonsStorage]);

  // Automated Daily Maintenance: Rolling 14-day future window & settled historical cleanup (>30 days)
  // Hang hunt 2026-12-23 (2:44 am countdown frozen ~10 s): this
  // fired 5 s after the first open of a new day, synchronously
  // analyzing the FULL lesson history on the main thread while
  // Abdo watched the prayer countdown. It is daily housekeeping,
  // never urgent: defer to idle (60 s cap so a busy session still
  // gets it, a short session retries next open — the date gate
  // only advances on a completed run). The in-memory attempted
  // gate also stops the retry storm when the localStorage date
  // gate cannot be written (full storage) or invariance fails:
  // before, every lessons-identity change re-armed the analysis.
  const dailyCleanupAttemptedDateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isInitializedRef.current || !lessons || lessons.length === 0) return;
    const todayStr = formatLocalDateStr(new Date());
    if (dailyCleanupAttemptedDateRef.current === todayStr) return;
    // Team24: bare getItem — blocked localStorage threw in this
    // effect on every lessons change and daily cleanup never ran.
    let lastCleanDate: string | null = null;
    try { lastCleanDate = localStorage.getItem(LAST_CLEANUP_DATE_KEY); } catch { lastCleanDate = null; }
    if (lastCleanDate !== todayStr) {
      let cancelled = false;
      const run = () => {
        if (cancelled) return;
        dailyCleanupAttemptedDateRef.current = todayStr;
        executeSmartLessonCleanup(false).catch(err => console.warn('Daily auto-cleanup error:', err));
      };
      const ric = typeof window !== 'undefined'
        ? (window as any).requestIdleCallback as
          | ((cb: () => void, opts?: { timeout: number }) => number) | undefined
        : undefined;
      let idleId: number | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (typeof ric === 'function') idleId = ric(run, { timeout: 60000 });
      else timer = setTimeout(run, 30000);
      return () => {
        cancelled = true;
        if (idleId !== undefined && typeof window !== 'undefined') {
          (window as any).cancelIdleCallback?.(idleId);
        }
        if (timer !== undefined) clearTimeout(timer);
      };
    }
  }, [isInitializedRef.current, lessons?.length, executeSmartLessonCleanup]);

  // Control modal open/close
  const openLessonControl = useCallback((lesson: Lesson) => {
    setSelectedLesson(lesson);
    setIsControlModalOpen(true);
  }, []);

  // OLD-17: closeLessonControl and the active-lesson-session state live
  // above saveLessonReport (before its first use) so the report/cancel/
  // backup functions can list them in useCallback deps without a TDZ
  // crash — they must be declared before the functions that depend on them.

  const startActiveLessonTimer = useCallback((lesson: Lesson): boolean => {
    // G8 (sixth-pass 2026-12-07): the active-lesson session is a singleton
    // — starting lesson B while lesson A is running used to replace A's
    // session outright, discarding A's accumulated seconds, while A stayed
    // `in_progress` with no session (and re-opening A auto-started a fresh
    // 0:00 timer). REFUSE instead: keep the existing session untouched and
    // tell the caller (return value) so it can warn. The teacher ends or
    // pauses A first; B stays `in_progress` (the caller marks that) and its
    // timer starts when B's control modal is opened with no session running
    // (LessonControlModal auto-start effect). Restarting the SAME lesson's
    // timer is still allowed.
    if (activeLessonSession && activeLessonSession.lessonId !== lesson.id) {
      console.warn(
        `[G8] startActiveLessonTimer refused: lesson ${activeLessonSession.lessonId} already has a running timer session; ` +
        `not starting a second session for lesson ${lesson.id}. End or pause the first lesson first.`
      );
      return false;
    }
    const startTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const now = bumpSettingsTimestamp();
    const targetGroup = groups.find(g => g.id === lesson.groupId);
    const resolvedDuration = lesson.durationMinutes || targetGroup?.lessonDurationMinutes || (profile as any).defaultLessonDuration || 60;
    const durationMins = resolvedDuration > 0 ? resolvedDuration : 60;

    const session: ActiveLessonSession = {
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      groupName: lesson.groupName || lesson.studentName || 'Gruppe',
      grade: lesson.grade,
      type: lesson.type,
      startedAt: now,
      accumulatedSeconds: 0,
      durationMinutes: durationMins,
      isRunning: true,
      startTimeStr,
      updatedAt: now
    };
    activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    setActiveLessonSession(session);
    updateLesson(lesson.id, { status: 'in_progress' });
    bumpSyncRevision();
    return true;
  }, [activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision, groups, profile, updateLesson]);

  const pauseActiveLessonTimer = useCallback(() => {
    if (!activeLessonSession || !activeLessonSession.isRunning) return;
    const now = bumpSettingsTimestamp();
    const elapsed = Math.max(0, Math.floor((now - activeLessonSession.startedAt) / 1000));
    activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    setActiveLessonSession({
      ...activeLessonSession,
      isRunning: false,
      accumulatedSeconds: activeLessonSession.accumulatedSeconds + elapsed,
      updatedAt: now
    });
    bumpSyncRevision();
  }, [activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision]);

  const resumeActiveLessonTimer = useCallback(() => {
    if (!activeLessonSession || activeLessonSession.isRunning) return;
    const now = bumpSettingsTimestamp();
    activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    setActiveLessonSession({
      ...activeLessonSession,
      isRunning: true,
      startedAt: now,
      updatedAt: now
    });
    bumpSyncRevision();
  }, [activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision]);

  const endActiveLessonTimer = useCallback(() => {
    const now = bumpSettingsTimestamp();
    activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    setActiveLessonSession(null);
    clearActiveLessonNotification();
    storage.removeItem('dl_active_lesson_session');
    bumpSyncRevision();
  }, [bumpSettingsTimestamp, bumpSyncRevision]);

  const cancelActiveLessonTimer = useCallback(() => {
    if (activeLessonSession) {
      cancelLesson(activeLessonSession.lessonId, 'Abgebrochen während der laufenden Sitzung');
    }
    const now = bumpSettingsTimestamp();
    activeLessonSessionUpdatedAtRef.current = now;
    storage.setItem('dl_active_lesson_session_updated_at', now);
    setActiveLessonSession(null);
    clearActiveLessonNotification();
    storage.removeItem('dl_active_lesson_session');
    bumpSyncRevision();
  }, [activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision, cancelLesson]);

  // Hang hunt 2026-12-22: indexed derivation (was students x lessons).
  const enrichedStudents = useMemo(
    () => enrichStudentsWithPackageProgress(students, groups, lessons, payments),
    [students, groups, lessons, payments]);

  // Master Widget Sync Engine (debounced to avoid startup contention)
  useEffect(() => {
    const timer = setTimeout(() => {
      syncAllWidgetsToNative({
        lessons,
        students,
        payments,
        todos,
        groups,
        profile,
        financeInstallments,
        financeRecurring,
        activeSession: activeLessonSession ? {
          id: activeLessonSession.lessonId,
          groupName: activeLessonSession.groupName,
          startTime: activeLessonSession.startedAt,
          attendanceCount: 0
        } : null
      }).catch(err => console.warn('Master widget sync error:', err));
    }, 4000);
    return () => clearTimeout(timer);
  }, [lessons, students, payments, todos, groups, profile, activeLessonSession, financeInstallments, financeRecurring]);

  const teacherSettingsRecord: TeacherSettingsRecord = useMemo(() => {
    const pickerNamesList = readMergedPickerNames().names ?? undefined;
    const prunedIdsSet = getPrunedLessonIds();
    const prunedLessonIds = prunedIdsSet.size > 0 ? Array.from(prunedIdsSet) : undefined;
    // S2 (sixth-pass 2026-12-07): homework delete tombstones — the
    // deleted-ids set plus the manual-delete set (a manual delete marks
    // both), and the revoked short ids. Union-merged on the peer.
    const deletedHwIds = new Set<string>([
      ...getDeletedAssignmentIds(),
      ...getManualDeletedAssignmentIds()
    ]);
    const deletedHomeworkIds = deletedHwIds.size > 0 ? Array.from(deletedHwIds) : undefined;
    const revokedShortIdsSet = getRevokedShortIdsLocally();
    const revokedShortIds = revokedShortIdsSet.size > 0 ? Array.from(revokedShortIdsSet) : undefined;
    // S5: dispatch / morning / payment-reminder "sent" markers.
    const sentState = collectDispatchedSentState();
    const dispatchedSentState = Object.keys(sentState).length > 0 ? sentState : undefined;
    // S6: Grain library removals + group-learning records.
    const removedGrainIds = loadRemovedGrainLibraryIds();
    const grainRemovedLibraryIds = removedGrainIds.length > 0 ? removedGrainIds : undefined;
    // Review 13 #25: carry the timestamped state too — the plain list
    // alone cannot express a restore.
    const grainRemovedState = loadGrainRemovedLibraryState();
    const grainRemovedLibraryState = Object.keys(grainRemovedState).length > 0 ? grainRemovedState : undefined;
    const grainLearning = loadGrainGroupLearningRecords();
    const grainGroupLearningRecords = grainLearning.length > 0 ? grainLearning : undefined;

    return {
      id: 'singleton_teacher_settings',
      profile,
      schedulingPreferences: {
        defaultLessonDuration: 60,
        bufferBetweenLessonsMins: 15,
        autoAlertMinutes: 30
      },
      notificationSettings,
      inspirationSettings,
      inspirationMessages,
      pickerNames: pickerNamesList,
      prunedLessonIds,
      deletedHomeworkIds,
      revokedShortIds,
      // S4: the teacher's chosen mirror provider (Firestore stays
      // authoritative when reachable; this is the offline P2P fallback).
      mirrorProvider: mirrorProvider ?? undefined,
      dispatchedSentState,
      grainRemovedLibraryIds,
      grainRemovedLibraryState,
      grainGroupLearningRecords,
      theme,
      accentColor,
      reportLanguage,
      mobileBottomNavOrder: bottomNavOrder,
      sidebarNavOrder,
      activeLessonSessionState: {
        session: activeLessonSession || null,
        updatedAt: activeLessonSessionUpdatedAtRef.current || activeLessonSession?.updatedAt || 0
      },
      // S8: union-merged by mergeTeacherSettings — both devices firing
      // the same 30-min alert is the bug this closes.
      notifiedLessonAlerts: Object.keys(notifiedLessonAlerts).length > 0 ? notifiedLessonAlerts : undefined,
      // S12: report content, not a device preference.
      showAbsentNamesInGroupReport,
      // S11: schedule prefs only — backup blobs stay per-device by design.
      autoBackupDaily: autoBackupPrefs.daily,
      autoBackupWeekly: autoBackupPrefs.weekly,
      autoBackupMonthly: autoBackupPrefs.monthly,
      autoBackupRetention: autoBackupPrefs.retention,
      // Google/Zoom/Grain non-secret config + disconnect tombstones.
      // collectIntegrationSyncState is non-throwing by contract
      // (startup-crash guard 2026-12-20): this memo runs during
      // render, so a throw here would be an ErrorBoundary on launch.
      integrationSyncState: collectIntegrationSyncState(),
      recentlyDeleted,
      dismissedDashboardLessons: dismissedDashboardLessonIds,
      updatedAt: settingsUpdatedAtRef.current,
      originDeviceId: syncState?.localDeviceId || 'local',
      originPlatform: detectLocalOriginPlatform(),
      originRevision: syncRevisionRef.current,
      deleted: false
    };
  }, [
    profile,
    notificationSettings,
    inspirationSettings,
    inspirationMessages,
    theme,
    accentColor,
    reportLanguage,
    bottomNavOrder,
    sidebarNavOrder,
    pickerNamesVersion,
    prunedLessonIdsVersion,
    homeworkDeletedVersion,
    dispatchedSentVersion,
    grainLibraryVersion,
    integrationSyncVersion,
    mirrorProvider,
    activeLessonSession,
    recentlyDeleted,
    dismissedDashboardLessonIds,
    notifiedLessonAlerts,
    showAbsentNamesInGroupReport,
    autoBackupPrefs,
    syncState?.localDeviceId,
    lazyModulesReady
  ]);

  const localDataRef = React.useRef({ 
    groups, 
    students, 
    lessons: (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons, 
    payments: (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments, 
    notifications, 
    todos, 
    certificates, 
    customAiBackgrounds,
    settings: [teacherSettingsRecord],
    hodStudents,
    hodComplaints,
    hodActionPlans,
    hodVisits,
    schoolNotes,
    financeAccounts,
    financeCategories,
    financeTransactions,
    financeRecurring,
    financeInstallments,
    financeNotifications,
    lernstudioSets,
    groupWeeklySessions,
    zoomMeetingRecords,
    zoomMeetingHistory,
    grainRecordingMatches
  });
  // Hang hunt 2026-12-24: this effect runs when ANY of 24
  // collections changes, and it deep-cloned + regex-redacted every
  // record of all four Zoom/Grain collections every time (measured
  // 18ms VM for 4x600 records; several x on phone, per mutation).
  // Sanitize is a pure function of the collection array identity
  // (React state is replaced, not mutated), so memoize per array.
  const sanitizedZoomCollectionsRef = React.useRef(new Map<string, { raw: any[]; clean: any[] }>());
  const sanitizeCollectionMemo = React.useCallback((key: string, raw: any[]): any[] => {
    const hit = sanitizedZoomCollectionsRef.current.get(key);
    if (hit && hit.raw === raw) return hit.clean;
    const clean = raw.map((x) => sanitizeZoomRecordForStorage(x));
    sanitizedZoomCollectionsRef.current.set(key, { raw, clean });
    return clean;
  }, []);
  useEffect(() => {
    localDataRef.current = { 
      groups, 
      students, 
      lessons: (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons, 
      payments: (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) ? fullPaymentsRef.current : payments, 
      notifications, 
      todos, 
      certificates, 
      customAiBackgrounds,
      settings: [teacherSettingsRecord],
      hodStudents,
      hodComplaints,
      hodActionPlans,
      hodVisits,
      schoolNotes,
      financeAccounts,
      financeCategories,
      financeTransactions,
      financeRecurring,
      financeInstallments,
      financeNotifications,
      lernstudioSets,
      groupWeeklySessions: sanitizeCollectionMemo('groupWeeklySessions', groupWeeklySessions),
      zoomMeetingRecords: sanitizeCollectionMemo('zoomMeetingRecords', zoomMeetingRecords),
      zoomMeetingHistory: sanitizeCollectionMemo('zoomMeetingHistory', zoomMeetingHistory),
      grainRecordingMatches: sanitizeCollectionMemo('grainRecordingMatches', grainRecordingMatches)
    };
  }, [groups, students, lessons, payments, notifications, todos, certificates, customAiBackgrounds, teacherSettingsRecord, hodStudents, hodComplaints, hodActionPlans, hodVisits, schoolNotes, financeAccounts, financeCategories, financeTransactions, financeRecurring, financeInstallments, financeNotifications, lernstudioSets, groupWeeklySessions, zoomMeetingRecords, zoomMeetingHistory, grainRecordingMatches, sanitizeCollectionMemo]);

  // Notify P2P auto-sync engine whenever local homework assignments or submissions mutate
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHomeworkMutated = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (!detail || detail.assignmentsChanged) {
        autoSyncEngine.notifyMutation('homeworkAssignments', 'local_hw_update');
      }
      if (detail?.submissionsChanged) {
        autoSyncEngine.notifyMutation('homeworkSubmissions', 'local_hw_sub_update');
      }
    };
    const handleHomeworkDeleted = () => {
      autoSyncEngine.notifyMutation('homeworkAssignments', 'local_hw_delete');
      // S2 (sixth-pass 2026-12-07): a delete also changes the settings
      // record (deletedHomeworkIds / revokedShortIds tombstones) — bump
      // it so the tombstones travel in the next delta, not just the
      // (already absent) assignment list.
      setHomeworkDeletedVersion(v => v + 1);
      bumpSettingsTimestamp();
      bumpSyncRevision();
    };
    window.addEventListener('glueck-homework-sync-updated', handleHomeworkMutated);
    window.addEventListener('gluck-homework-deleted', handleHomeworkDeleted);
    return () => {
      window.removeEventListener('glueck-homework-sync-updated', handleHomeworkMutated);
      window.removeEventListener('gluck-homework-deleted', handleHomeworkDeleted);
    };
  }, []);

  // OLD-17: memoized — a fresh object literal every render voided the
  // providerValue memo (and the four sync helpers that list it as a dep).
  // The deps are exactly the live values its methods read; everything else
  // they touch is a ref, a stable setter, or a module import. Note the
  // auto-sync engine keeps the instance passed to init() — that predates
  // this change (the effect does not re-run on identity change).
  // R20-syncfix: collections this build does not know (added by a
  // newer app version on the peer) used to hit saveMergedData's
  // missing default and vanish — while the watermark ack told the
  // sender they were delivered, so they were never re-sent even
  // after this device updated. Unknown collections are now kept
  // verbatim (persisted + relayed in getLocalData) until a build
  // that knows them reads them through its normal case.
  const unknownSyncCollectionsRef = React.useRef<Record<string, any[]>>({});
  useEffect(() => {
    let cancelled = false;
    void storage.getItem<Record<string, any[]>>('dl_sync_unknown_collections')
      .then((stored) => {
        if (cancelled || !stored || typeof stored !== 'object') return;
        for (const [k, v] of Object.entries(stored)) {
          if (Array.isArray(v) && !(k in unknownSyncCollectionsRef.current)) {
            unknownSyncCollectionsRef.current[k] = v;
          }
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Hang hunt 2026-12-24: getLocalData() runs for every badge scan
  // and every delta build. It re-parsed homework assignments +
  // submissions from localStorage (getLocalSubmissions re-parses
  // assignments internally too), re-normalized and spread-copied
  // every homework/set/background/game record, and re-merged the
  // full lessons/payments lists — measured ~7ms VM per call at
  // realistic scale, several x on phone, per mutation publish.
  // Cache each derived collection on its exact inputs: array
  // identity for in-memory collections, the raw localStorage
  // strings for homework (every key getLocalAssignments/
  // getLocalSubmissions read, so any write invalidates). Derived
  // records are read-only for delta/outbox consumers.
  const getLocalDataCacheRef = React.useRef<{
    lessonsIn?: any; lessonsFull?: any; lessonsOut?: any[];
    paymentsIn?: any; paymentsFull?: any; paymentsOut?: any[];
    setsIn?: any; setsDevice?: string; setsOut?: any[];
    hwFingerprint?: Array<string | null>; hwDevice?: string; hwPlatform?: string;
    hwAssignmentsOut?: any[]; hwSubmissionsOut?: any[];
    bgIn?: any; bgDevice?: string; bgPlatform?: string; bgOut?: any[];
    gameIn?: any; gameDevice?: string; gamePlatform?: string; gameOut?: any[];
  }>({});

  const syncDataSource: SyncDataSource = useMemo(() => ({
    getLocalData: () => {
      const cache = getLocalDataCacheRef.current;
      const data: Record<string, any[]> = {
        ...unknownSyncCollectionsRef.current,
        ...localDataRef.current
      };
      const localDeviceId = syncStateRef.current?.localDeviceId || 'local';
      const localPlatform = detectLocalOriginPlatform();
      
      if (cache.lessonsOut && cache.lessonsIn === data.lessons && cache.lessonsFull === fullLessonsRef.current) {
        data.lessons = cache.lessonsOut;
      } else if (fullLessonsRef.current && fullLessonsRef.current.length > 0) {
        const lessonsIn = data.lessons;
        // Guarantee latest active lessons are merged synchronously regardless of async storage queue
        const activeMap = new Map(data.lessons.map((l: any) => [l.id, l]));
        const fullMerged = fullLessonsRef.current.map(l => activeMap.has(l.id) ? activeMap.get(l.id) : l);
        const fullIds = new Set(fullMerged.map(l => l.id));
        // Hang fix: unshift per missing lesson was O(n*m) array
        // shifting on every getLocalData() (badge scan + delta
        // build). Collect then concat once, same final order.
        const missingLessons = data.lessons.filter((l: any) => !fullIds.has(l.id)).reverse();
        const mergedLessons = missingLessons.length ? [...missingLessons, ...fullMerged] : fullMerged;
        
        // Strict deduplication
        const seen = new Set<string>();
        data.lessons = mergedLessons.filter((l: any) => {
          if (!l || !l.id || seen.has(l.id)) return false;
          seen.add(l.id);
          return true;
        });
        cache.lessonsIn = lessonsIn;
        cache.lessonsFull = fullLessonsRef.current;
        cache.lessonsOut = data.lessons;
      }
      
      if (cache.paymentsOut && cache.paymentsIn === data.payments && cache.paymentsFull === fullPaymentsRef.current) {
        data.payments = cache.paymentsOut;
      } else if (fullPaymentsRef.current && fullPaymentsRef.current.length > 0) {
        const paymentsIn = data.payments;
        // Guarantee latest active payments are merged synchronously regardless of async storage queue
        const activeMap = new Map(data.payments.map((p: any) => [p.id, p]));
        const fullMerged = fullPaymentsRef.current.map(p => activeMap.has(p.id) ? activeMap.get(p.id) : p);
        const fullIds = new Set(fullMerged.map(p => p.id));
        const missingPayments = data.payments.filter((p: any) => !fullIds.has(p.id)).reverse();
        const mergedPayments = missingPayments.length ? [...missingPayments, ...fullMerged] : fullMerged;
        
        // Strict deduplication
        const seen = new Set<string>();
        data.payments = mergedPayments.filter((p: any) => {
          if (!p || !p.id || seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });
        cache.paymentsIn = paymentsIn;
        cache.paymentsFull = fullPaymentsRef.current;
        cache.paymentsOut = data.payments;
      }

      // C8: sets that reached state without wrapMutation (backup restore,
      // direct setters) still need origin metadata, or the sync engine
      // re-sends them on every cycle forever. C17: de-duplicate by id so a
      // duplicated id is never sent twice in one delta.
      if (Array.isArray(data.lernstudioSets) && cache.setsOut && cache.setsIn === data.lernstudioSets && cache.setsDevice === localDeviceId) {
        data.lernstudioSets = cache.setsOut;
      } else if (Array.isArray(data.lernstudioSets)) {
        const setsIn = data.lernstudioSets;
        const seenSetIds = new Set<string>();
        data.lernstudioSets = data.lernstudioSets
          .filter((st: any) => {
            if (!st || !st.id || seenSetIds.has(st.id)) return false;
            seenSetIds.add(st.id);
            return true;
          })
          .map((st: any) => ({
            ...st,
            originDeviceId: st.originDeviceId || localDeviceId,
            originRevision: st.originRevision || 1
          }));
        cache.setsIn = setsIn;
        cache.setsDevice = localDeviceId;
        cache.setsOut = data.lernstudioSets;
      }

      // Hang/queue fix (2026-12-22): a record with no parseable
      // stamp used to be re-stamped Date.now() on EVERY
      // getLocalData() call — permanently "newer than the peer's
      // last sync", so it counted pending forever and re-sent on
      // every cycle, and it won merge ordering as the newest copy.
      // Unstamped = oldest (0): first contact still sends it
      // (initialPeerTransfer), after that the watermark covers it.
      // Include local homework assignments & submissions in P2P sync so Computer and Android stay 100% consistent via P2P
      // Cached on the raw strings of every localStorage key the two
      // readers consult (scope + unauthenticated fallback + deleted
      // ids + archived metadata): any homework write changes a raw
      // string and invalidates; unchanged homework costs six
      // getItem + string compares instead of three JSON.parse +
      // normalize passes over the whole homework store.
      let hwFingerprint: Array<string | null> | null = null;
      try {
        if (typeof localStorage !== 'undefined') {
          hwFingerprint = [
            localStorage.getItem(getAssignmentsStorageKey()),
            localStorage.getItem(getAssignmentsStorageKey(UNAUTHENTICATED_HOMEWORK_SCOPE)),
            localStorage.getItem(getSubmissionsStorageKey()),
            localStorage.getItem(getSubmissionsStorageKey(UNAUTHENTICATED_HOMEWORK_SCOPE)),
            localStorage.getItem(getDeletedAssignmentsStorageKey()),
            localStorage.getItem(getArchivedAssignmentsMetaKey()),
          ];
        }
      } catch { hwFingerprint = null; }
      const hwCacheHit = !!hwFingerprint && !!cache.hwFingerprint
        && cache.hwDevice === localDeviceId && cache.hwPlatform === localPlatform
        && hwFingerprint.length === cache.hwFingerprint.length
        && hwFingerprint.every((raw, i) => raw === cache.hwFingerprint![i]);
      if (hwCacheHit) {
        data.homeworkAssignments = cache.hwAssignmentsOut || [];
        data.homeworkSubmissions = cache.hwSubmissionsOut || [];
      } else {
        try {
          const rawHwAssignments = getLocalAssignments();
          data.homeworkAssignments = (Array.isArray(rawHwAssignments) ? rawHwAssignments : []).map((a: any) => {
            const ts = typeof a.updatedAt === 'number'
              ? a.updatedAt
              : Date.parse(a.updatedAt || a.createdAt || '') || 0;
            return {
              ...a,
              updatedAt: ts,
              originDeviceId: a.originDeviceId || localDeviceId,
              originPlatform: a.originPlatform || localPlatform,
              originRevision: a.originRevision || 1
            };
          });
        } catch {
          data.homeworkAssignments = [];
        }

        try {
          const rawHwSubmissions = getLocalSubmissions();
          data.homeworkSubmissions = (Array.isArray(rawHwSubmissions) ? rawHwSubmissions : []).map((s: any) => {
            const ts = typeof s.updatedAt === 'number'
              ? s.updatedAt
              : Date.parse(s.updatedAt || s.completedAt || s.startedAt || '') || 0;
            return {
              ...s,
              updatedAt: ts,
              originDeviceId: s.originDeviceId || localDeviceId,
              originPlatform: s.originPlatform || localPlatform,
              originRevision: s.originRevision || 1
            };
          });
        } catch {
          data.homeworkSubmissions = [];
        }
        if (hwFingerprint) {
          cache.hwFingerprint = hwFingerprint;
          cache.hwDevice = localDeviceId;
          cache.hwPlatform = localPlatform;
          cache.hwAssignmentsOut = data.homeworkAssignments;
          cache.hwSubmissionsOut = data.homeworkSubmissions;
        }
      }

      // Ensure customAiBackgrounds have normalized numeric updatedAt and origin metadata for P2P
      const rawAiBgs = Array.isArray(data.customAiBackgrounds)
        ? data.customAiBackgrounds
        : [];
      if (cache.bgOut && cache.bgIn === rawAiBgs && cache.bgDevice === localDeviceId && cache.bgPlatform === localPlatform) {
        data.customAiBackgrounds = cache.bgOut;
      } else {
        data.customAiBackgrounds = rawAiBgs.map((b: any) => {
          const ts = typeof b.updatedAt === 'number'
            ? b.updatedAt
            : Date.parse(String(b.updatedAt || b.createdAt || '')) || 0;
          return {
            ...b,
            updatedAt: ts,
            originDeviceId: b.originDeviceId || localDeviceId,
            originPlatform: b.originPlatform || localPlatform,
            originRevision: b.originRevision || 1
          };
        });
        cache.bgIn = rawAiBgs;
        cache.bgDevice = localDeviceId;
        cache.bgPlatform = localPlatform;
        cache.bgOut = data.customAiBackgrounds;
      }

      // S7 (sixth pass): Lernstudio game results travel as their own
      // collection — append-only by id, capped at 200 per device.
      // playedAt is the record's timestamp (no separate updatedAt).
      const localGameResults = lernstudioGameResultsRef.current || [];
      if (cache.gameOut && cache.gameIn === localGameResults && cache.gameDevice === localDeviceId && cache.gamePlatform === localPlatform) {
        data.lernstudioGameResults = cache.gameOut;
      } else {
        data.lernstudioGameResults = localGameResults.map((r: any) => ({
          ...r,
          updatedAt: typeof r.playedAt === 'number' ? r.playedAt : 0,
          originDeviceId: r.originDeviceId || localDeviceId,
          originPlatform: r.originPlatform || localPlatform,
          originRevision: r.originRevision || 1
        }));
        cache.gameIn = localGameResults;
        cache.gameDevice = localDeviceId;
        cache.gamePlatform = localPlatform;
        cache.gameOut = data.lernstudioGameResults;
      }

      // S10 (sixth pass): downloaded-files registry METADATA only — the
      // peer lists what exists, it cannot open the file (the device-local
      // URI / path / preview are stripped by toDownloadedFileSyncMeta).
      const localDownloaded = getDownloadedFilesRegistry();
      data.downloadedFiles = localDownloaded
        .map((rec: any) => {
          const meta = toDownloadedFileSyncMeta(rec);
          if (!meta) return null;
          // R20-syncfix (army15 #3): stable stamps. Re-stamping every
          // entry with the live revision counter after any edit made
          // the whole registry "newer than the watermark" again (and
          // remoteOnly entries were re-claimed as this device's own,
          // ping-ponging forever). Preserve the original origin;
          // local entries keep a fixed revision — a genuinely new
          // file still travels via its fresh createdAt/updatedAt.
          return {
            ...meta,
            originDeviceId: meta.originDeviceId || localDeviceId,
            originRevision: meta.originRevision || 1
          };
        })
        .filter(Boolean);

      return data;
    },
    getSyncState: () => syncStateRef.current as SyncStateMetadata,
    saveMergedData: async (key: string, data: any[]) => {
      // Bundle E: inbound sync apply needs merge/homework/grain/
      // zoom/lernstudio exactly; a chunk failure throws before any
      // write so the sync round fails closed and retries later.
      await Promise.all([
        mergeEngineLazy.load(),
        homeworkStorageSyncLazy.load(),
        grainServiceLazy.load(),
        zoomServiceLazy.load(),
        lernstudioGameResultsLazy.load(),
      ]);
      // R20P2-1: inbound sync is an explicit write — quarantine any
      // corrupt raw bytes for the target keys before overwriting.
      const CORRUPT_GUARD_KEYS: Record<string, string[]> = {
        groups: ['dl_groups'], students: ['dl_students'], lessons: ['dl_lessons'],
        payments: ['dl_payments'], notifications: ['dl_notifications'], todos: ['dl_quick_todos'],
        certificates: ['dl_certificates'], schoolNotes: ['dl_school_notes'],
        hodStudents: ['hod_german_students'], hodComplaints: ['hod_complaints'],
        hodActionPlans: ['hod_student_action_plans'], hodVisits: ['hod_visit_records'],
        financeAccounts: ['dl_finance_accounts'],
        financeCategories: ['dl_finance_categories'],
        financeTransactions: ['dl_finance_transactions', 'dl_finance_accounts'],
        financeRecurring: ['dl_finance_recurring'],
        financeInstallments: ['dl_finance_installments'],
        financeNotifications: ['dl_finance_notifications'],
        lernstudioSets: ['dl_lernstudio_sets'], customVerbGroups: ['dl_lernstudio_sets'],
        settings: ['dl_profile', 'dl_notification_settings', 'dl_inspiration_settings', 'dl_inspiration_messages'],
      };
      for (const storageKey of CORRUPT_GUARD_KEYS[key] || []) {
        if (corruptBootKeysRef.current.has(storageKey)) await releaseCorruptGuard(storageKey);
      }
      switch (key) {
        case 'groups': {
          // Standing rule: inbound sync may carry Arabic group names
          // (a peer that has not converted yet) — englishize before
          // state/persist, mapping known students from the freshest
          // roster ref (this data source instance can outlive the
          // render closure). Ids are never merged; originals are kept.
          const incomingGroups: Group[] = Array.isArray(data) ? data : [];
          const englishizedGroups = englishizeGroupsPreservingOriginal(
            incomingGroups,
            fullStudentsRef.current || students
          ).groups;
          groupsRef.current = englishizedGroups;
          setGroups(englishizedGroups);
          await storage.setItem('dl_groups', englishizedGroups);
          break;
        }
        case 'students': {
          setStudents(data);
          await storage.setItem('dl_students', data);
          break;
        }
        case 'lessons': {
          await new Promise<void>((resolve, reject) => {
            const nextOp = lessonSyncQueue.then(async () => {
              const existingFull = (fullLessonsRef.current && fullLessonsRef.current.length > 0)
                ? fullLessonsRef.current
                : ((await storage.getItem<Lesson[]>('dl_lessons')) || []);
              const incoming = Array.isArray(data) ? (data as Lesson[]) : [];
              const merged = mergeLessonListsMonotonically(
                existingFull,
                incoming,
                getPrunedLessonIds(),
                'cloud_sync'
              );
              // DIAG-FLIP (temporary): per-lesson merge decision for every
              // completed/cancelled lesson on either side.
              diagFlipMergeDecisions(existingFull, incoming, merged, 'cloud_sync');
              // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep
              // the AUTHORITATIVE copy, not the last occurrence.
              const dedupedById = deduplicateLessonsById(merged);
              const { deduplicated: deduped } = deduplicateLessonList(dedupedById, students);
              fullLessonsRef.current = deduped;
              // DIAG-FLIP (temporary): every ref assignment, with today's lessons.
              diagFlipRefAssign('saveMergedData', deduped);
              try {
                await persistDurably('dl_lessons', deduped);
              } catch (saveErr) {
                // R16-8: a failed durable save must not leave the ref
                // claiming data the disk does not hold.
                fullLessonsRef.current = existingFull;
                throw saveErr;
              }
              setLessons(filterActiveLessons(deduped));
              resolve();
            });
            lessonSyncQueue = nextOp.catch((err) => {
              // R16-8: REJECT, never resolve — resolving here told the
              // sync cycle the merge persisted, so watermarks/markers
              // advanced past lessons that were never saved (silent
              // data loss). The queue chain itself stays alive via
              // this catch; the caller sees the failure and retries.
              console.error('Cloud lessons merge error:', err);
              reject(err);
            });
          });
          break;
        }
        case 'payments': {
          const seen = new Set<string>();
          const deduped = (Array.isArray(data) ? data : []).filter((p: any) => {
            if (!p || !p.id || seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          });
          fullPaymentsRef.current = deduped;
          await persistDurably('dl_payments', deduped);
          setPayments(filterActivePayments(deduped));
          break;
        }
        case 'notifications': {
          setNotifications(data);
          await storage.setItem('dl_notifications', data);
          break;
        }
        case 'todos': {
          setTodos(data);
          await storage.setItem('dl_quick_todos', data);
          break;
        }
        case 'certificates': {
          setCertificates(data);
          await storage.setItem('dl_certificates', data);
          break;
        }
        case 'schoolNotes': {
          setSchoolNotes(data);
          await storage.setItem('dl_school_notes', data);
          break;
        }
        case 'hodStudents': {
          setHodStudents(data);
          await storage.setItem('hod_german_students', data);
          break;
        }
        case 'hodComplaints': {
          setHodComplaints(data);
          await storage.setItem('hod_complaints', data);
          break;
        }
        case 'hodActionPlans': {
          setHodActionPlans(data);
          await storage.setItem('hod_student_action_plans', data);
          break;
        }
        case 'hodVisits': {
          setHodVisits(data);
          await storage.setItem('hod_visit_records', data);
          break;
        }
        case 'financeAccounts': {
          // CROSS165-X8: read the ledger from localDataRef, never the
          // closure — the auto-sync engine keeps the syncDataSource
          // instance from init(), so `financeTransactions` here is the
          // list from when sync became ready. Recalculating merged
          // accounts against that stale ledger rewrote balances
          // without every transaction merged since (the tx case below
          // already read accounts from the ref; this was asymmetric).
          const currentTxs = Array.isArray(localDataRef.current?.financeTransactions)
            ? localDataRef.current.financeTransactions
            : (Array.isArray(financeTransactions) ? financeTransactions : []);
          const recalculated = recalculateAllAccountBalances(data, currentTxs);
          await storage.setItem('dl_finance_accounts', recalculated);
          const verified = await storage.verifyDurableReadBack(['dl_finance_accounts']);
          if (!verified) {
            throw new Error('Failed durable read-back verification for dl_finance_accounts');
          }
          localDataRef.current = { ...localDataRef.current, financeAccounts: recalculated };
          setFinanceAccounts(recalculated);
          break;
        }
        case 'financeCategories': {
          await storage.setItem('dl_finance_categories', data);
          setFinanceCategories(data);
          break;
        }
        case 'financeTransactions': {
          await storage.setItem('dl_finance_transactions', data);
          setFinanceTransactions(data);
          const currentAccs = (localDataRef.current?.financeAccounts && localDataRef.current.financeAccounts.length > 0)
            ? localDataRef.current.financeAccounts
            : (financeAccounts || []);
          const recalculated = recalculateAllAccountBalances(currentAccs, data);
          await storage.setItem('dl_finance_accounts', recalculated);
          const verified = await storage.verifyDurableReadBack(['dl_finance_transactions', 'dl_finance_accounts']);
          if (!verified) {
            throw new Error('Failed durable read-back verification for financeTransactions');
          }
          // CROSS165-X8: publish both lists to the ref synchronously —
          // the accounts save that follows in the same sync (sweep
          // order: transactions first) must recalculate against THIS
          // merged ledger, not wait for the ref-sync effect.
          localDataRef.current = {
            ...localDataRef.current,
            financeTransactions: data,
            financeAccounts: recalculated,
          };
          setFinanceAccounts(recalculated);
          break;
        }
        case 'financeRecurring': {
          await storage.setItem('dl_finance_recurring', data);
          setFinanceRecurring(data);
          break;
        }
        case 'financeInstallments': {
          await storage.setItem('dl_finance_installments', data);
          setFinanceInstallments(data);
          break;
        }
        case 'financeNotifications': {
          await storage.setItem('dl_finance_notifications', data);
          setFinanceNotifications(data);
          break;
        }
        case 'customAiBackgrounds': {
          const normalizedBgs = (Array.isArray(data) ? data : []).filter((b: any) => b && b.id);
          await storage.setItem('dl_custom_ai_backgrounds', normalizedBgs);
          setCustomAiBackgrounds(normalizedBgs);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-updated'));
          }
          break;
        }
        case 'homeworkAssignments': {
          for (const a of Array.isArray(data) ? data : []) {
            if (a && a.id && (a.deleted || a.status === 'deleted')) {
              markAssignmentDeletedLocally(a.id);
              if (a.shortId) markShortIdRevokedLocally(a.shortId);
            }
          }
          const activeAssignments = (Array.isArray(data) ? data : []).filter(
            (a: any) => a && a.id && !a.deleted && a.status !== 'deleted' && !isAssignmentDeletedLocally(a.id)
          );
          // P2 (2026-12-08): the merged list was computed from a snapshot
          // taken before the sync exchange — a homework created locally
          // during the exchange is absent from it, and the wholesale
          // replace wiped it (report then showed the linked assignment
          // as not found). Union with the current local list, like the
          // lessons case above re-merges with existingFull.
          const unionAssignments = preserveLocalHomeworkRecordsOnSyncSave(
            getLocalAssignments() as any[],
            [...activeAssignments, ...(Array.isArray(data) ? data.filter((a: any) => a && a.id && (a.deleted || a.status === 'deleted')) : [])]
          ).filter((a: any) => a && a.id && !a.deleted && a.status !== 'deleted' && !isAssignmentDeletedLocally(a.id));
          writeLocalAssignmentsForScope(unionAssignments as any);
          await storage.setItem(getAssignmentsStorageKey(), unionAssignments);
          setExternalDataVersion(v => v + 1);
          break;
        }
        case 'homeworkSubmissions': {
          const activeSubs = (Array.isArray(data) ? data : []).filter(
            (s: any) => s && s.id && !s.deleted && (!s.assignmentId || !isAssignmentDeletedLocally(s.assignmentId))
          );
          // P2: same mid-exchange creation race as homeworkAssignments.
          const unionSubs = preserveLocalHomeworkRecordsOnSyncSave(
            getLocalSubmissions() as any[],
            activeSubs
          ).filter((s: any) => s && s.id && !s.deleted && (!s.assignmentId || !isAssignmentDeletedLocally(s.assignmentId)));
          writeLocalSubmissionsForScope(unionSubs as any);
          await storage.setItem(getSubmissionsStorageKey(), unionSubs);
          setExternalDataVersion(v => v + 1);
          break;
        }
        case 'lernstudioSets':
        case 'customVerbGroups': {
          const incomingList = Array.isArray(data) ? data : [];
          const existingMap = new Map<string, LernstudioSet>();
          for (const ds of DEFAULT_LERNSTUDIO_SETS) {
            existingMap.set(ds.id, ds);
          }
          // P2-N5: seed from durable storage directly, not localDataRef: the
          // ref only updates in a post-render effect, so a sync cycle landing
          // between setLernstudioSets and the ref update could re-seed a set
          // that was just deleted. Storage is written synchronously with the
          // state update, so it is the freshest source here.
          const storedSets = (await storage.getItem<LernstudioSet[]>('dl_lernstudio_sets')) || [];
          for (const ls of storedSets) {
            if (!ls || !ls.id) continue;
            // R20-sync6: a soft-deleted stored set removes the seeded
            // default instead of being overwritten by it.
            if ((ls as any).deleted) existingMap.delete(ls.id);
            else existingMap.set(ls.id, ls);
          }
          // R20-sync6: purged built-ins never re-seed on sets sync.
          for (const p of (recentlyDeletedRef.current?.purgedRecords || [])) {
            const pType = (p as any)?.type;
            if (p && p.id && (pType === 'lernstudioSet' || pType === 'lernstudioSets')) existingMap.delete(p.id);
          }
          for (const item of incomingList) {
            if (!item || !item.id) continue;
            if (item.deleted) {
              existingMap.delete(item.id);
            } else {
              existingMap.set(item.id, normalizeLernstudioSet(hydrateVerbGroupSet(item as LernstudioSet)));
            }
          }
          const finalSets = Array.from(existingMap.values());
          await storage.setItem('dl_lernstudio_sets', finalSets);
          setLernstudioSets(finalSets);
          break;
        }
        case 'groupWeeklySessions': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession));
          groupWeeklySessionsRef.current = cleaned;
          setGroupWeeklySessions(cleaned);
          await storage.setItem('glueck_group_weekly_sessions_v1', cleaned);
          break;
        }
        case 'zoomMeetingRecords': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord));
          zoomMeetingRecordsRef.current = cleaned;
          setZoomMeetingRecords(cleaned);
          await storage.setItem('glueck_zoom_meeting_records_v1', cleaned);
          break;
        }
        case 'zoomMeetingHistory': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory));
          zoomMeetingHistoryRef.current = cleaned;
          setZoomMeetingHistory(cleaned);
          await storage.setItem('glueck_zoom_meeting_history_v1', cleaned);
          break;
        }
        case 'grainRecordingMatches': {
          const cleaned = (Array.isArray(data) ? data : []).map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch));
          setGrainRecordingMatches(cleaned);
          await storage.setItem('glueck_grain_recording_matches_v1', cleaned);
          break;
        }
        case 'lernstudioGameResults': {
          // S7 (sixth pass): append-only union by id, cap 200 — the merge
          // helper keeps the newest 200 by playedAt. Persisted + state so
          // the next outbound delta carries the union back.
          const stored = (await storage.getItem<any[]>(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY)) || [];
          const mergedResults = mergeLernstudioGameResults(stored, Array.isArray(data) ? data : []);
          await storage.setItem(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY, mergedResults);
          lernstudioGameResultsRef.current = mergedResults;
          setLernstudioGameResults(mergedResults);
          break;
        }
        case 'downloadedFiles': {
          // S10 (sixth pass): metadata-only union — a local entry always
          // wins for its own id (it carries the real on-disk URI); new
          // peer entries arrive as remoteOnly list entries. The save
          // broadcasts 'gluck_downloaded_files_updated' so the list UI
          // refreshes.
          const current = getDownloadedFilesRegistry();
          const mergedRegistry = mergeDownloadedFilesMetadata(current, Array.isArray(data) ? data : []);
          await saveDownloadedFilesRegistry(mergedRegistry);
          break;
        }
        case 'settings': {
          if (Array.isArray(data) && data.length > 0) {
            const incoming = data[0] as TeacherSettingsRecord;
            const settingsKeys: string[] = ['dl_settings'];
            if (incoming?.profile) {
              const incomingProfile = incoming.profile;
              await storage.setItem('dl_profile', incomingProfile);
              settingsKeys.push('dl_profile');
              setProfile(incomingProfile);
              if (incomingProfile.language && ['ar', 'en', 'de'].includes(incomingProfile.language)) {
                setLanguageState(incomingProfile.language);
                await storage.setItem('dl_language', incomingProfile.language);
              }
              setExternalDataVersion(v => v + 1);
            }
            if (incoming?.notificationSettings) {
              const nextNotifSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...incoming.notificationSettings };
              await storage.setItem('dl_notification_settings', nextNotifSettings);
              setNotificationSettings(nextNotifSettings);
            }
            if (incoming?.inspirationSettings) {
              await storage.setItem('dl_inspiration_settings', incoming.inspirationSettings);
              setInspirationSettings(incoming.inspirationSettings);
            }
            // R13-23: an empty list is a deliberate delete-all from the
            // other device (mergeTeacherSettings already winner-merged
            // it) — skipping it resurrected every deleted message.
            if (Array.isArray(incoming?.inspirationMessages)) {
              await storage.setItem('dl_inspiration_messages', incoming.inspirationMessages);
              setInspirationMessages(incoming.inspirationMessages);
            }
            if (incoming?.theme && ['light', 'dark', 'amoled', 'tinted'].includes(incoming.theme)) {
              setThemeState(incoming.theme);
              await storage.setItem('dl_theme', incoming.theme);
              settingsKeys.push('dl_theme');
            }
            if (incoming?.accentColor) {
              setAccentColorState(incoming.accentColor);
              await storage.setItem('dl_accent_color', incoming.accentColor);
              settingsKeys.push('dl_accent_color');
            }
            if (incoming?.reportLanguage && ['ar', 'en', 'de'].includes(incoming.reportLanguage)) {
              setReportLanguageState(incoming.reportLanguage);
              await storage.setItem('dl_report_language', incoming.reportLanguage);
              settingsKeys.push('dl_report_language');
            }
            if (incoming?.notifiedLessonAlerts && typeof incoming.notifiedLessonAlerts === 'object') {
              // S8: union-merge by lesson key — an alert fired on the peer
              // suppresses the duplicate here. Applied without a settings
              // bump: this is receipt, not a local change.
              const mergedAlerts = {
                ...notifiedLessonAlertsRef.current,
                ...incoming.notifiedLessonAlerts
              };
              notifiedLessonAlertsRef.current = mergedAlerts;
              setNotifiedLessonAlerts(mergedAlerts);
              await storage.setItem('dl_notified_lesson_alerts', mergedAlerts);
              settingsKeys.push('dl_notified_lesson_alerts');
            }
            if (typeof incoming?.showAbsentNamesInGroupReport === 'boolean') {
              // S12: report content — the peer's newer choice wins.
              setShowAbsentNamesInGroupReportState(incoming.showAbsentNamesInGroupReport);
              try {
                localStorage.setItem('dl_show_absent_names_in_group_report', String(incoming.showAbsentNamesInGroupReport));
              } catch {}
            }
            if (
              typeof incoming?.autoBackupDaily === 'boolean' ||
              typeof incoming?.autoBackupWeekly === 'boolean' ||
              typeof incoming?.autoBackupMonthly === 'boolean' ||
              typeof incoming?.autoBackupRetention === 'number'
            ) {
              // S11: schedule prefs only — the blobs stay per-device.
              // Fallback reads the localStorage mirror (not the state
              // captured by this memo's closure) when the peer sent a
              // partial record.
              const currentPrefs = readAutoBackupPrefsFromStorage();
              const nextPrefs: AutoBackupPrefs = {
                daily: typeof incoming.autoBackupDaily === 'boolean' ? incoming.autoBackupDaily : currentPrefs.daily,
                weekly: typeof incoming.autoBackupWeekly === 'boolean' ? incoming.autoBackupWeekly : currentPrefs.weekly,
                monthly: typeof incoming.autoBackupMonthly === 'boolean' ? incoming.autoBackupMonthly : currentPrefs.monthly,
                retention: typeof incoming.autoBackupRetention === 'number' && Number.isFinite(incoming.autoBackupRetention)
                  ? Math.max(1, Math.floor(incoming.autoBackupRetention))
                  : currentPrefs.retention
              };
              setAutoBackupPrefsState(nextPrefs);
              writeAutoBackupPrefsToStorage(nextPrefs);
            }
            if (Array.isArray(incoming?.mobileBottomNavOrder)) {
              const filtered = [...new Set(incoming.mobileBottomNavOrder.filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id)))]; // Fix165-L dedupe
              const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
              const nextOrder = [...filtered, ...missing];
              setBottomNavOrderState(nextOrder);
              try {
                localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(nextOrder));
              } catch {}
              try {
                void storage.setItem('dl_mobile_bottom_nav_order', nextOrder);
              } catch {}
            }
            if (Array.isArray(incoming?.sidebarNavOrder)) {
              setSidebarNavOrderState(incoming.sidebarNavOrder);
              try {
                localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(incoming.sidebarNavOrder));
                window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-synced', { detail: { order: incoming.sidebarNavOrder } }));
              } catch {}
              try {
                void storage.setItem('dl_sidebar_nav_order', incoming.sidebarNavOrder);
              } catch {}
            }
            if (Array.isArray(incoming?.pickerNames)) {
              writeSyncedPickerNames(incoming.pickerNames, true);
              setPickerNamesVersion(v => v + 1);
            }
            if (incoming?.activeLessonSessionState) {
              const incomingSessState = incoming.activeLessonSessionState;
              const incomingSessTs = typeof incomingSessState.updatedAt === 'number' ? incomingSessState.updatedAt : 0;
              if (incomingSessTs >= activeLessonSessionUpdatedAtRef.current) {
                const candidate = incomingSessState.session && typeof incomingSessState.session.lessonId === 'string'
                  ? incomingSessState.session
                  : null;
                const currentLessons = (fullLessonsRef.current && fullLessonsRef.current.length > 0) ? fullLessonsRef.current : lessons;
                const matchingLesson = candidate ? currentLessons.find((l: any) => l && l.id === candidate.lessonId) : null;
                const isTargetActive = candidate && (!matchingLesson || (!matchingLesson.deleted && matchingLesson.status !== 'completed' && matchingLesson.status !== 'cancelled'));
                activeLessonSessionUpdatedAtRef.current = incomingSessTs;
                await storage.setItem('dl_active_lesson_session_updated_at', incomingSessTs);
                if (isTargetActive && candidate) {
                  setActiveLessonSession(candidate);
                  await storage.setItem('dl_active_lesson_session', candidate);
                } else {
                  setActiveLessonSession(null);
                  clearActiveLessonNotification();
                  storage.removeItem('dl_active_lesson_session');
                }
              }
            }
            if (incoming?.recentlyDeleted) {
              const mergedRec = mergeRecentlyDeleted(recentlyDeletedRef.current, incoming.recentlyDeleted);
              await storage.setItem('dl_recently_deleted', mergedRec);
              settingsKeys.push('dl_recently_deleted');
              recentlyDeletedRef.current = mergedRec;
              setRecentlyDeleted(mergedRec);
              const incomingPurged = mergedRec.purgedRecords || [];
              if (incomingPurged.length > 0) {
                applyCascadePurgeTombstonesToAppState(incomingPurged);
              }
            }
            if (Array.isArray(incoming?.prunedLessonIds) && incoming.prunedLessonIds.length > 0) {
              addPrunedLessonIds(incoming.prunedLessonIds);
              await repairFutureAutoLessonTombstonesFromStorage({
                storedLessons: fullLessonsRef.current || lessons || [],
                recentlyDeletedLessons: recentlyDeletedRef.current?.lessons || [],
                purgedRecords: recentlyDeletedRef.current?.purgedRecords || [],
                dismissedLessonIds: dismissedDashboardLessonIds || [],
                forceRun: true
              });
            }
            // S2 (sixth-pass 2026-12-07): homework delete tombstones.
            // The incoming record is already the union-merged one
            // (mergeTeacherSettings), so applying it drops the peer's
            // deleted assignments here too. Marking the ids deleted
            // makes every reader (incl. getLocalData) filter them out;
            // the stored list is also rewritten so the raw copy is gone.
            if (Array.isArray(incoming?.deletedHomeworkIds) && incoming.deletedHomeworkIds.length > 0) {
              const tombstoned = incoming.deletedHomeworkIds.filter((id: any) => typeof id === 'string' && id);
              if (tombstoned.length > 0) {
                for (const id of tombstoned) markAssignmentDeletedLocally(id);
                const remaining = getLocalAssignments().filter(
                  (a: any) => a && a.id && !tombstoned.includes(a.id) && !tombstoned.includes(sanitizeDocId(a.id))
                );
                writeLocalAssignmentsForScope(remaining as any);
                await storage.setItem(getAssignmentsStorageKey(), remaining);
                setHomeworkDeletedVersion(v => v + 1);
                setExternalDataVersion(v => v + 1);
              }
            }
            if (Array.isArray(incoming?.revokedShortIds) && incoming.revokedShortIds.length > 0) {
              let revokedAny = false;
              for (const shortId of incoming.revokedShortIds) {
                if (typeof shortId === 'string' && shortId) {
                  markShortIdRevokedLocally(shortId);
                  revokedAny = true;
                }
              }
              if (revokedAny) setHomeworkDeletedVersion(v => v + 1);
            }
            // S4: the peer's chosen mirror provider — cache it locally
            // so this device resolves recordings to the chosen provider
            // when Firestore is unreachable. Firestore stays
            // authoritative when readable (loadMirrorProvider).
            if (
              incoming?.mirrorProvider === 'youtube' ||
              incoming?.mirrorProvider === 'dailymotion' ||
              incoming?.mirrorProvider === 'both'
            ) {
              cacheMirrorProviderLocally(incoming.mirrorProvider);
              setMirrorProviderState(incoming.mirrorProvider);
            }
            // S5: dispatch / morning / payment-reminder "sent" markers.
            // restoreDispatchedSentState merges (never clobbers a newer
            // local marker) and returns the keys it actually wrote.
            if (incoming?.dispatchedSentState && typeof incoming.dispatchedSentState === 'object') {
              const written = restoreDispatchedSentState(incoming.dispatchedSentState as Record<string, string>);
              if (written.length > 0) setDispatchedSentVersion(v => v + 1);
              // P17 second half: prune per-date markers older than
              // ~90 days on receipt too, so the synced set cannot grow
              // unboundedly behind the pruned sender.
              pruneStaleDispatchedSentState();
            }
            // S6: Grain library removals + group-learning records. The
            // incoming lists are already the merged unions
            // (mergeTeacherSettings); the apply helpers dispatch the
            // change event (which bumps the settings revision) only
            // when the stored content actually changed.
            if (incoming?.grainRemovedLibraryState && typeof incoming.grainRemovedLibraryState === 'object') {
              applyGrainRemovedLibraryState(incoming.grainRemovedLibraryState);
            } else if (Array.isArray(incoming?.grainRemovedLibraryIds) && incoming.grainRemovedLibraryIds.length > 0) {
              addRemovedGrainLibraryIds(
                incoming.grainRemovedLibraryIds.filter((id: any) => typeof id === 'string' && id)
              );
            }
            if (Array.isArray(incoming?.grainGroupLearningRecords)) {
              saveGrainGroupLearningRecords(incoming.grainGroupLearningRecords as any);
            }
            // Google/Zoom/Grain config from the peer (already LWW-merged
            // by mergeTeacherSettings; apply is newer-only + sanitized).
            if (incoming?.integrationSyncState && typeof incoming.integrationSyncState === 'object') {
              const appliedIntegrations = applyIntegrationSyncState(incoming.integrationSyncState);
              if (appliedIntegrations.length > 0) setIntegrationSyncVersion(v => v + 1);
            }
            if (incoming?.dismissedDashboardLessons) {
              await storage.setItem('dl_dismissed_dashboard_lessons', incoming.dismissedDashboardLessons);
              settingsKeys.push('dl_dismissed_dashboard_lessons');
              setDismissedDashboardLessonIds(incoming.dismissedDashboardLessons);
            }
            if (typeof incoming?.updatedAt === 'number' && incoming.updatedAt > settingsUpdatedAtRef.current) {
              settingsUpdatedAtRef.current = incoming.updatedAt;
              await storage.setItem('dl_settings_updated_at', incoming.updatedAt);
            }
            await storage.setItem('dl_settings', data);
            const verified = await storage.verifyDurableReadBack(settingsKeys);
            if (!verified) {
              throw new Error('Failed durable read-back verification for settings');
            }
          }
          break;
        }
        default: {
          // R20-syncfix: unknown/new collection — preserve verbatim
          // (see unknownSyncCollectionsRef) instead of dropping it
          // under an acked watermark. A malformed key still throws,
          // so the sender is never acked for data we refused.
          if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key)) {
            throw new Error(`Refusing unknown sync collection with malformed key: ${key}`);
          }
          const stored = await storage.getItem<Record<string, any[]>>('dl_sync_unknown_collections')
            .catch(() => null);
          const nextMap: Record<string, any[]> = {
            ...(stored && typeof stored === 'object' ? stored : {}),
            ...unknownSyncCollectionsRef.current,
            [key]: Array.isArray(data) ? data : []
          };
          unknownSyncCollectionsRef.current = nextMap;
          await storage.setItem('dl_sync_unknown_collections', nextMap);
          break;
        }
      }
      await storage.flushPendingWrites();
    },
    updateSyncState: async (newState: SyncStateMetadata) => {
      const sanitized = sanitizeSyncStateForStorage(newState);
      setSyncState(sanitized);
      syncStateRef.current = sanitized;
      syncRevisionRef.current = sanitized.localRevisionCounter;
      await storage.setItem('dl_sync_state', sanitized);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dl_sync_state_changed', { detail: sanitized }));
      }
    }
  }), [
    applyCascadePurgeTombstonesToAppState,
    dismissedDashboardLessonIds,
    filterActiveLessons,
    filterActivePayments,
    financeAccounts,
    financeTransactions,
    lessons,
    students
  ]);

  useEffect(() => {
    if (syncState && isSyncReady) {
      autoSyncEngine.init(syncDataSource);
    }
  }, [syncState?.localDeviceId, isSyncReady]);

  const triggerSync = useCallback(async (peerId: string): Promise<boolean> => {
    if (!syncState) return false;
    const res = await autoSyncEngine.executeSync(peerId, 'Manual Sync', false);
    return res.success;
  }, [syncState]);

  const syncAllPeers = useCallback(async (): Promise<{ success: boolean; syncedCount: number }> => {
    if (!syncState) return { success: false, syncedCount: 0 };
    const onlinePeers = (syncState.pairedPeers || []).filter(p => {
      const presence = devicePresences?.get(p.deviceId);
      return presence ? presence.isOnline : false;
    });

    const peersToSync = onlinePeers.length > 0 ? onlinePeers : (syncState.pairedPeers || []);
    let successCount = 0;
    for (const peer of peersToSync) {
      try {
        const res = await autoSyncEngine.executeSync(peer.deviceId, 'Manual Sync', false);
        if (res.success) successCount++;
      } catch (err) {
        console.warn(`[SyncAllPeers] Sync failed for peer ${peer.deviceId}:`, err);
      }
    }
    return { success: successCount > 0 || peersToSync.length === 0, syncedCount: successCount };
  }, [devicePresences, syncState]);

  const forceSyncPeer = useCallback(async (peerId: string): Promise<{ success: boolean; report: SyncCycleReport }> => {
    if (!syncState) throw new Error('Sync not initialized');
    return await autoSyncEngine.executeSync(peerId, 'Force Full Sync', true);
  }, [syncState]);

  const getPendingOutbox = useCallback((summaryOnly = false): PendingOutboxSummary => {
    if (!syncState) return { totalCount: 0, byEntity: {}, items: [], oldestPendingTimestamp: null };
    return calculatePendingOutbox(
      syncState.peerWatermarkTable || {},
      syncDataSource.getLocalData(),
      syncState.pairedPeers || [],
      // R20-fix3 (broad-sync #6): same origin bucket as the delta builder.
      syncState.localDeviceId,
      // Hang fix (2026-12-22): header badge passes summaryOnly —
      // counts without building/sorting thousands of item titles.
      { summaryOnly }
    );
  }, [syncDataSource, syncState]);

  const getSyncHistory = useCallback(async (): Promise<SyncHistoryEntry[]> => {
    return await syncHistoryService.getHistory();
  }, []);

  const clearSyncHistory = useCallback(async (): Promise<void> => {
    await syncHistoryService.clearHistory();
  }, []);

  const startHosting = useCallback(async (): Promise<P2pHostStartResult> => {
    const current = syncStateRef.current || syncState;
    if (!current) throw new Error('Sync not initialized');
    return await startLocalServer(current.localDeviceName, current.localDeviceId, current, syncDataSource);
  }, [syncDataSource, syncState]);

  const regeneratePin = useCallback(async (): Promise<P2pHostStartResult> => {
    return await regeneratePairingPin(undefined, syncDataSource);
  }, [syncDataSource]);

  const rediscoverPeers = useCallback(async () => {
    const peers = syncStateRef.current?.pairedPeers || [];
    return await rediscoverPairedPeers(peers);
  }, []);

  // R19-18: merge a freshly paired peer into the FRESHEST sync
  // state. The pair handlers used to write {...syncState,
  // pairedPeers: stalePeers + newPeer} from a closure captured
  // before the up-to-12s pairWithPeer await — an unpair or PIN
  // regeneration during that wait was overwritten by the stale
  // snapshot, resurrecting the unpaired device with its old token.
  const addPairedPeer = useCallback(async (peer: PairedPeer): Promise<void> => {
    const current = syncStateRef.current;
    if (!current || !peer?.deviceId) return;
    const updatedPeers = [
      ...(current.pairedPeers || []).filter((p) => p.deviceId !== peer.deviceId),
      peer
    ];
    await syncDataSource.updateSyncState({ ...current, pairedPeers: updatedPeers });
    // Device-bug fix (outbox stuck at thousands): pairing used to
    // end here — nothing synced until a later mutation/background
    // tick noticed the peer, so a healed pairing left the whole
    // outbox sitting there. Clear any quarantine recorded against
    // the old half-paired/revoked state and drain now (chunked
    // exchange, bounded per chunk; fire-and-forget so the pairing
    // UI does not block on a multi-thousand-record transfer).
    autoSyncEngine.clearQuarantine(peer.deviceId);
    presenceService.updatePresenceManually(peer.deviceId, true);
    void autoSyncEngine
      .executeSync(peer.deviceId, 'Initial Pairing', false)
      .catch(() => {});
  }, [syncDataSource]);

  const unpairPeer = useCallback(async (peerId: string): Promise<void> => {
    const current = syncStateRef.current;
    if (!current) return;
    const updatedPeers = (current.pairedPeers || []).filter((p) => p.deviceId !== peerId);
    presenceService.updatePresenceManually(peerId, false);
    // P2-33: unpairing forgets the TOFU presence pin, so re-pairing
    // (e.g. after reinstall / key rotation) can pin the fresh key.
    unpinPresenceKey(peerId);
    await syncDataSource.updateSyncState({ ...current, pairedPeers: updatedPeers });
  }, [syncDataSource]);

  // Memoize active records to prevent infinite re-render cascades
  const activeGroups = useMemo(() => getActiveRecords(groups), [groups]);
  const activeStudents = useMemo(() => getActiveRecords(enrichedStudents), [enrichedStudents]);
  const activeLessons = useMemo(() => getActiveRecords(lessons), [lessons]);
  const activePayments = useMemo(() => getActiveRecords(payments), [payments]);
  const activeCertificates = useMemo(() => getActiveRecords(certificates || []), [certificates]);
  const activeNotifications = useMemo(() => getActiveRecords(notifications), [notifications]);
  const activeTodos = useMemo(() => getActiveRecords(todos || []), [todos]);
  const activeSchoolNotes = useMemo(() => getActiveRecords(schoolNotes || []), [schoolNotes]);
  const activeFinanceAccounts = useMemo(() => getActiveRecords(financeAccounts || []), [financeAccounts]);
  const activeFinanceCategories = useMemo(() => getActiveRecords(financeCategories || []), [financeCategories]);
  const activeFinanceTransactions = useMemo(() => getActiveRecords(financeTransactions || []), [financeTransactions]);
  const activeFinanceRecurring = useMemo(() => getActiveRecords(financeRecurring || []), [financeRecurring]);
  const activeFinanceInstallments = useMemo(() => getActiveRecords(financeInstallments || []), [financeInstallments]);
  const activeFinanceNotifications = useMemo(() => getActiveRecords(financeNotifications || []), [financeNotifications]);
  const activeGroupWeeklySessions = useMemo(() => getActiveRecords(groupWeeklySessions || []), [groupWeeklySessions]);
  const activeZoomMeetingRecords = useMemo(() => getActiveRecords(zoomMeetingRecords || []), [zoomMeetingRecords]);
  const activeZoomMeetingHistory = useMemo(() => getActiveRecords(zoomMeetingHistory || []), [zoomMeetingHistory]);
  const activeGrainRecordingMatches = useMemo(() => getActiveRecords(grainRecordingMatches || []), [grainRecordingMatches]);
  // M42 (2026-12-06): soft-deleted sets are hidden everywhere the context
  // exposes lernstudioSets (LernstudioView, homework picker, ...).
  const activeLernstudioSets = useMemo(() => getActiveRecords(lernstudioSets), [lernstudioSets]);

  // Memoized Provider value: without this every render created a new
  // object identity and re-rendered all ~116 useApp() consumers.
  const providerValue = useMemo(() => ({
        todos: activeTodos,
        setTodos,
        addTodo,
        updateTodo,
        toggleTodo,
        deleteTodo,
        theme,
        setTheme,
        toggleTheme,
        language,
        isRtl: language === 'ar',
        setLanguage,
        reportLanguage,
        setReportLanguage,
        reportT,
        lernstudioGameResults,
        showAbsentNamesInGroupReport,
        setShowAbsentNamesInGroupReport,
        autoBackupPrefs,
        setAutoBackupPrefs,
        accentColor,
        setAccentColor,
        t,
        _t,
        activeTab,
        setActiveTab,
        isGlobalSearchOpen,
        setIsGlobalSearchOpen,
        globalSearchTarget,
        setGlobalSearchTarget,
        isRecentlyDeletedModalOpen,
        setIsRecentlyDeletedModalOpen,
        profile,
        updateProfile,
        registerFinanceActivity,
        
        refreshCalendarAndDashboard,
        lastBackupTime,
        
        performBackup,
        
        importBackupFile,
        exportBackupFile,
        verifyBackupIntegrity,
        executeSmartLessonCleanup,
        groups: activeGroups,
        addGroup,
        duplicateGroup,
        updateGroup,
        deleteGroup,
        archiveGroup,
        cascadeDeleteGroup,
        students: activeStudents,
        addStudent,
        updateStudent,
        deleteStudent,
        deleteStudentsBulk,
        deleteStudentsByGroup,
        moveStudent,
        moveStudentsBulk,
        archiveStudent,
        uploadStudentDocument,
        deleteStudentDocument,
        lessons: activeLessons,
        addLesson,
        addQuickLesson,
        convertQuickLessonToStudent,
        updateLesson,
        deleteLesson,
        deleteFutureGroupLessons,
        deleteAllGroupLessons,
        saveLessonReport,
        cancelLesson,
        generateGroupScheduleLessons,
        recentlyDeleted,
        setRecentlyDeleted: setRecentlyDeletedState,
        restoreItem,
        permanentlyDeleteItem,
        clearRecentlyDeleted,
        payments: activePayments,
        recordPayment,
        addPaymentRecord,
        markCyclePaymentPaid,
        markCyclePaymentNotYet,
        recordAdvancePayment,
        exemptCyclePayment,
        exemptSingleLesson,
        toggleQuickPaymentStatus,
        toggleStudentPaymentStatus,
        updateStudentPaymentPlan,
        updateLessonPaymentStatus,
        certificates: activeCertificates,
        addCertificate,
        addCertificatesBulk,
        updateCertificate,
        deleteCertificate,
        setCertificates,
        updateStudentCertificateName,
        updateStudentCertificateNamesBulk,
        notifications: activeNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        clearAllNotifications,
        triggerToast,
        notificationSettings,
        updateNotificationSettings,
        pendingScheduledNotifications,
        refreshPendingScheduledNotifications,
        cancelSingleScheduledNotification,
        cancelAllPendingScheduledNotifications,
        rebuildNotificationSchedules,
        activeAlarmLesson,
        triggerLessonAlarm,
        dismissLessonAlarm,
        snoozeLessonAlarm,
        snoozedLessonAlarmMap,
        clearAllData,
        selectedLesson,
        setSelectedLesson,
        isControlModalOpen,
        openLessonControl,
        closeLessonControl,
        activeLessonSession,
        // F7: Backup Center Undo restores the active session.
        setActiveLessonSession,
        startActiveLessonTimer,
        pauseActiveLessonTimer,
        resumeActiveLessonTimer,
        endActiveLessonTimer,
        cancelActiveLessonTimer,
        dismissedDashboardLessonIds,
        // F7: Backup Center Undo restores dismissed lessons.
        setDismissedDashboardLessonIds,
        dismissLessonFromDashboard,
        inspirationSettings,
        inspirationMessages,
        activeInspirationCard,
        updateInspirationSettings,
        addInspirationMessage,
        updateInspirationMessage,
        deleteInspirationMessage,
        toggleFavoriteInspirationMessage,
        restoreDefaultInspirationMessages,
        dismissInspirationCard,
        checkAndTriggerInspirationReminder,
        lernstudioSets: activeLernstudioSets,
        setLernstudioSets,
        saveLernstudioSet,
        deleteLernstudioSet,
        isAddLessonModalOpen,
        setIsAddLessonModalOpen,
        isAddQuickLessonModalOpen,
        setIsAddQuickLessonModalOpen,
        isStartLessonNowModalOpen,
        setIsStartLessonNowModalOpen,
        isAddStudentModalOpen,
        setIsAddStudentModalOpen,
        isAddGroupModalOpen,
        setIsAddGroupModalOpen,
        isBackupModalOpen,
        setIsBackupModalOpen,
        isReorderBottomNavOpen,
        setIsReorderBottomNavOpen,
        bottomNavOrder,
        setBottomNavOrder,
        bottomNavTabCount,
        setBottomNavTabCount,
        // F7: Backup Center Undo restores the sidebar order.
        sidebarNavOrder,
        setSidebarNavOrder,
        resetBottomNavOrder,
        setStudents,
        // Englishizing wrapper (see setGroupsEnglishized): whole-list
        // restores through context can never reintroduce Arabic names.
        setGroups: setGroupsEnglishized,
        setLessons,
        setPayments,
        setNotifications,
        setProfile,
        // F7: Backup Center Undo restores custom AI backgrounds.
        customAiBackgrounds,
        setCustomAiBackgrounds,
        setNotificationSettings,
        setInspirationSettings,
        setInspirationMessages,
        hodStudents,
        setHodStudents,
        hodComplaints,
        setHodComplaints,
        hodActionPlans,
        setHodActionPlans,
        hodVisits,
        setHodVisits,
        schoolNotes: activeSchoolNotes,
        setSchoolNotes,
        addSchoolNote,
        updateSchoolNote,
        deleteSchoolNote,
        getNotesForClass,
        getNotesForStudent,
        getNotesForLesson,
        financeAccounts: activeFinanceAccounts,
        setFinanceAccounts,
        addFinanceAccount,
        updateFinanceAccount,
        deleteFinanceAccount,
        financeCategories: activeFinanceCategories,
        setFinanceCategories,
        addFinanceCategory,
        updateFinanceCategory,
        deleteFinanceCategory,
        financeTransactions: activeFinanceTransactions,
        setFinanceTransactions,
        addFinanceTransaction,
        updateFinanceTransaction,
        deleteFinanceTransaction,
        financeRecurring: activeFinanceRecurring,
        setFinanceRecurring,
        addFinanceRecurring,
        updateFinanceRecurring,
        deleteFinanceRecurring,
        financeInstallments: activeFinanceInstallments,
        setFinanceInstallments,
        addFinanceInstallment,
        updateFinanceInstallment,
        deleteFinanceInstallment,
        
        financeNotifications: activeFinanceNotifications,
        // F7: Backup Center restore/Undo sets the whole list.
        setFinanceNotifications,
        addFinanceNotification,
        updateFinanceNotification,
        markFinanceNotificationAsRead,
        markAllFinanceNotificationsAsRead,
        deleteFinanceNotification,

        addAppNotification,
        getFullLessonsSnapshot,
        setLessonSessionNumberAnchor,
        getHistoricalLessons,
        getHistoricalPayments,
        updateFullLessonsStorage,
        updateFullPaymentsStorage,
        updateFullStudentsStorage,
        purgeOrphanedRecords,
        previewInvalidBiweeklyAutoLessons,
        cleanupInvalidBiweeklyAutoLessons,
        syncState,
        isSyncReady,
        connectionState,
        devicePresences,
        autoSyncEnabled,
        setAutoSyncEnabled,
        triggerSync,
        syncAllPeers,
        forceSyncPeer,
        getPendingOutbox,
        getSyncHistory,
        clearSyncHistory,
        updateSyncState: syncDataSource.updateSyncState,
        unpairPeer,
        addPairedPeer,
        startHosting,
        regeneratePin,
        rediscoverPeers,
        roomState,
        externalDataVersion,
        bumpExternalDataVersion,
        groupWeeklySessions: activeGroupWeeklySessions,
        setGroupWeeklySessions,
        zoomMeetingRecords: activeZoomMeetingRecords,
        setZoomMeetingRecords,
        zoomMeetingHistory: activeZoomMeetingHistory,
        setZoomMeetingHistory,
        grainRecordingMatches: activeGrainRecordingMatches,
        setGrainRecordingMatches,
        applyZoomWorkspaceSnapshot,
        reconcileGroupSessionsState
  }), [
    _t, accentColor, activeAlarmLesson, activeCertificates, activeFinanceAccounts, activeFinanceCategories, activeFinanceInstallments, activeFinanceNotifications,
    activeFinanceRecurring, activeFinanceTransactions, activeGrainRecordingMatches, activeGroupWeeklySessions, activeGroups, activeInspirationCard, activeLessonSession, activeLessons,
    activeNotifications, activePayments, activeSchoolNotes, activeStudents, activeTab, activeTodos, activeZoomMeetingHistory, activeZoomMeetingRecords,
    addAppNotification, addCertificate, addCertificatesBulk, addFinanceAccount, addFinanceCategory, addFinanceInstallment, addFinanceNotification, addFinanceRecurring,
    addFinanceTransaction, addGroup, addInspirationMessage, addLesson, addPaymentRecord, addQuickLesson, addSchoolNote, addStudent,
    addTodo, applyZoomWorkspaceSnapshot, archiveGroup, archiveStudent, autoSyncEnabled, bottomNavOrder, bottomNavTabCount, bumpExternalDataVersion, cancelActiveLessonTimer,
    cancelAllPendingScheduledNotifications, cancelLesson, cancelSingleScheduledNotification, cascadeDeleteGroup, checkAndTriggerInspirationReminder, cleanupInvalidBiweeklyAutoLessons, clearAllData, clearAllNotifications,
    clearRecentlyDeleted, clearSyncHistory, closeLessonControl, connectionState, convertQuickLessonToStudent, customAiBackgrounds, deleteAllGroupLessons, deleteCertificate, deleteFinanceAccount,
    deleteFinanceCategory, deleteFinanceInstallment, deleteFinanceNotification, deleteFinanceRecurring, deleteFinanceTransaction, deleteFutureGroupLessons, deleteGroup, deleteInspirationMessage,
    deleteLernstudioSet, deleteLesson, deleteSchoolNote, deleteStudent, deleteStudentDocument, deleteStudentsBulk, deleteStudentsByGroup, deleteTodo,
    devicePresences, dismissInspirationCard, dismissLessonAlarm, dismissLessonFromDashboard, dismissedDashboardLessonIds, duplicateGroup, endActiveLessonTimer, executeSmartLessonCleanup,
    exemptCyclePayment, exemptSingleLesson, exportBackupFile, externalDataVersion, forceSyncPeer, generateGroupScheduleLessons, getFullLessonsSnapshot, globalSearchTarget, getHistoricalLessons,
    getHistoricalPayments, getNotesForClass, getNotesForLesson, getNotesForStudent, getPendingOutbox, getSyncHistory, hodActionPlans, hodComplaints,
    hodStudents, hodVisits, importBackupFile, inspirationMessages, inspirationSettings, isAddGroupModalOpen, isAddLessonModalOpen, isAddQuickLessonModalOpen,
    isAddStudentModalOpen, isBackupModalOpen, isControlModalOpen, isGlobalSearchOpen, isRecentlyDeletedModalOpen, isReorderBottomNavOpen, isStartLessonNowModalOpen, isSyncReady,
    language, lastBackupTime, lernstudioSets, lernstudioGameResults, activeLernstudioSets, markAllFinanceNotificationsAsRead, markAllNotificationsRead, markCyclePaymentNotYet, markCyclePaymentPaid, markFinanceNotificationAsRead,
    markNotificationRead, moveStudent, moveStudentsBulk, notificationSettings, openLessonControl, pauseActiveLessonTimer, pendingScheduledNotifications, performBackup,
    permanentlyDeleteItem, previewInvalidBiweeklyAutoLessons, profile, purgeOrphanedRecords, rebuildNotificationSchedules, recentlyDeleted, reconcileGroupSessionsState, recordAdvancePayment,
    recordPayment, rediscoverPeers, refreshCalendarAndDashboard, refreshPendingScheduledNotifications, regeneratePin, registerFinanceActivity, reportLanguage, reportT,
    resetBottomNavOrder, restoreDefaultInspirationMessages, restoreItem, resumeActiveLessonTimer, roomState, saveLernstudioSet, saveLessonReport, selectedLesson,
    setAccentColor, setActiveLessonSession, setActiveTab, setAutoBackupPrefs, setAutoSyncEnabled, setBottomNavOrder, setCertificates, setCustomAiBackgrounds, setDismissedDashboardLessonIds, setFinanceAccounts, setFinanceCategories, setFinanceInstallments, setFinanceNotifications,
    setFinanceRecurring, setFinanceTransactions, setGrainRecordingMatches, setGroupWeeklySessions, setGroups, setHodActionPlans, setHodComplaints, setHodStudents,
    setHodVisits, setInspirationMessages, setInspirationSettings, setIsAddGroupModalOpen, setIsAddLessonModalOpen, setIsAddQuickLessonModalOpen, setIsAddStudentModalOpen, setIsBackupModalOpen,
    setIsGlobalSearchOpen, setIsRecentlyDeletedModalOpen, setIsReorderBottomNavOpen, setIsStartLessonNowModalOpen, setLanguage, setLernstudioSets, setLessonSessionNumberAnchor, setLessons,
    setNotificationSettings, setNotifications, setPayments, setProfile, setReportLanguage, setRecentlyDeletedState, setSchoolNotes, setSelectedLesson, setShowAbsentNamesInGroupReport, setSidebarNavOrder, setStudents,
    setTheme, setTodos, setZoomMeetingHistory, setZoomMeetingRecords, sidebarNavOrder, snoozeLessonAlarm, snoozedLessonAlarmMap, startActiveLessonTimer, startHosting,
    syncAllPeers, syncDataSource, syncState, t, theme, toggleFavoriteInspirationMessage, toggleQuickPaymentStatus, toggleStudentPaymentStatus,
    toggleTheme, toggleTodo, triggerLessonAlarm, triggerSync, triggerToast, unpairPeer, addPairedPeer, updateCertificate, updateFinanceAccount,
    updateFinanceCategory, updateFinanceInstallment, updateFinanceNotification, updateFinanceRecurring, updateFinanceTransaction, updateFullLessonsStorage, updateFullPaymentsStorage, updateFullStudentsStorage,
    updateGroup, updateInspirationMessage, updateInspirationSettings, updateLesson, updateLessonPaymentStatus, updateNotificationSettings, updateProfile, updateSchoolNote,
    updateStudent, updateStudentCertificateName, updateStudentCertificateNamesBulk, updateStudentPaymentPlan, updateTodo, uploadStudentDocument, verifyBackupIntegrity,
    autoBackupPrefs, showAbsentNamesInGroupReport,
  ]);

  return (
    <AppContext.Provider
      value={providerValue}
    >
      {children}
      {persistFailureKey && (
        <div
          role="alert"
          dir="rtl"
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, zIndex: 99999,
            background: '#b91c1c', color: '#fff', padding: '10px 14px',
            fontSize: 14, fontWeight: 700, textAlign: 'center',
            boxShadow: '0 2px 12px rgba(0,0,0,0.35)',
          }}
        >
          ⚠️ الحفظ فشل — المساحة مليانة. آخر تغييرات لسه متحفظتش على الجهاز؛ فضّي مساحة واعمل أي تعديل وهيتعاد الحفظ تلقائيًا.
        </div>
      )}
      <GlobalToast msg={globalToastMsg} />
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
