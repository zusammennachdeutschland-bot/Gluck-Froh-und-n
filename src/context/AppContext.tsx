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
import { recalculateAllAccountBalances, computeAccountBalance, shouldSettlePendingCycleRecord, splitPaymentAcrossLessons, resolveFinanceAccountId, recomputeInstallmentRemainingAmount } from '../services/financeService';
import { scheduleFinanceSnapshotPublish } from '../services/financeSnapshotService';
import { maybeScheduleFinanceSnapshot } from '../services/financeSnapshotAuthTrigger';
import { 
  clearActiveLessonNotification, getPendingScheduledNotifications, 
  cancelScheduledNotification, cancelAllScheduledNotifications, rebuildAllNotificationSchedules,
  sendSystemNotification, scheduleSnoozedLessonAlarm, cancelDeliveredLessonNotifications
} from '../services/notificationService';
import { App as CapacitorApp } from '@capacitor/app';
import { storage, recordStoragePersistenceFailure } from '../services/storageService';
import { captureWipePreservedBackups, restoreWipePreservedBackups } from '../services/dataSanitizer';
import { getStudentCyclePricing, calculateEstimatedPastDate, sanitizePaymentLessonDates, allocateAdvancePaymentFifo, buildMovedStudentRecord, recalculatePendingPaymentsForGroupPriceChange, buildCyclePaymentId, cleanInvented200FeesForLesson, convertPaidOnZeroEntriesToPending, formatPaymentLessonDateLabel, linkPaidLessonsToAdvanceCredit, shouldSkipFallbackPaymentMatch, removeStudentPaymentFromLessons, calculateDuePaymentCycles, selectDueCycleForQuickPay } from '../utils/paymentUtils';
import { compressPageImageFile } from '../shared/lernstudioPageImageStore';
import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence, getAlternatingWeek, buildProjectedSlotTombstones } from '../utils/scheduleUtils';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate } from '../utils/timeUtils';
import { getPrunedLessonIds, addPrunedLessonIds, PRUNED_LESSON_IDS_CHANGED_EVENT, executeLessonCleanup, analyzeLessonCleanup, formatLocalDateStr, LAST_CLEANUP_DATE_KEY, PRUNED_LESSONS_BACKUP_KEY, recordLastAutoCleanupSummary, repairFutureAutoLessonTombstones, repairFutureAutoLessonTombstonesFromStorage, isTombstonedLessonStillPrunable } from '../services/lessonCleanupService';
import { isPendingStatus, areDuplicateLessons, deduplicateLessonList, deduplicateLessonsById, detectLostLessonSave, deduplicatePaymentsList, checkOverlap, getGroupCycleInfo, calculateSequentialSessionNumber, resolveLessonCycleNumber, assignSessionNumberForNewLesson, buildGroupCycleAnchorFields, buildPreservedAnchorFieldsForBareStartingChange, compareLessonsChronologically, resequenceScheduledLessonsAfterChange, isGroupPerLesson, resolveDefaultGrade, shouldRetainLessonInActiveWindow, findInvalidBiweeklyAutoLessons, buildLessonSlotSet, buildBlockedLessonSlotSet, makeLessonSlotKey, normalizeTime, stripAbsentStudentGradesFromReport, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { filterActiveLessonsList, mergeLessonListsMonotonically, normalizeStudentPaymentsForLesson } from '../services/lessonPersistenceEngine';
// DIAG-FLIP (temporary): diagnostic logging for the lesson flip-back bug —
// observation only, zero behavior change. See src/utils/diagFlipLog.ts.
import { diagFlipLog, diagFlipMergeDecisions, diagFlipRefAssign, diagFlipScanDuplicates, diagFlipShortId, diagFlipStorageOp } from '../utils/diagFlipLog';
import { translations, TranslationKey } from '../i18n/translations';
import { syncTodayLessonsToWidget } from '../services/widgetService';
import { runSyncMigration } from '../services/sync/syncMigration';
import { trackLocalMutation, trackLocalDeletion, getActiveRecords, detectLocalOriginPlatform } from '../services/sync/mutationTracker';
import { hydrateVerbGroupSet } from '../shared/verbGroupSync';
import { normalizeLernstudioSet, stripHeavyGrammarMediaForSync } from '../shared/grammarEngine';
import {
  mergeEntities,
  mergeRecentlyDeleted,
  mergePurgedTombstones,
  mergeDismissedDashboardLessons,
  enforcePurgedTombstonesOnWorkspace,
  stampFieldTimestamps
} from '../services/sync/mergeEngine';
import { SyncDataSource } from '../services/sync/syncOrchestrator';
import { calculatePendingOutbox } from '../services/sync/deltaBuilder';
import { startLocalServer, regeneratePairingPin } from '../services/sync/localServer';
import { sanitizeSyncStateForStorage } from '../services/sync/syncMigration';
import { connectivityEngine } from '../services/sync/connectivityEngine';
import { presenceService } from '../services/sync/presenceService';
import { presenceRoom } from '../services/sync/presenceRoom';
import { rediscoverPairedPeers, startRediscoveryLoop } from '../services/sync/discoveryService';
import { autoSyncEngine } from '../services/sync/autoSyncEngine';
import { syncHistoryService } from '../services/sync/syncHistoryService';
import { syncEventQueue } from '../services/sync/syncEventQueue';
import { applyRestoreSyncSafeguards } from '../services/sync/backupSafetyService';
import { getActiveCloudUser, subscribeTeacherAuth } from '../shared/firebaseCloudSync';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import { revokePortalAccessForArchivedStudent } from '../shared/parentPortalService';
import {
  collectLessonGrainRecordingIds,
  hasAnyRecordingMirror
} from '../shared/recordingMirrors';
import {
  isAssignmentDeletedLocally,
  markAssignmentDeletedLocally,
  markShortIdRevokedLocally,
  getDeletedAssignmentIds,
  getManualDeletedAssignmentIds,
  getRevokedShortIdsLocally,
  getLocalAssignments,
  getLocalSubmissions,
  writeLocalAssignmentsForScope,
  writeLocalSubmissionsForScope,
  preserveLocalHomeworkRecordsOnSyncSave,
  getAssignmentsStorageKey,
  getSubmissionsStorageKey,
  getCurrentHomeworkOwnerUid,
  getCurrentHomeworkOwnerEmail,
  canAccountClaimLegacyHomework,
  sanitizeDocId
} from '../shared/homeworkStorageSync';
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
import { validateAndSanitizeBackupPayload, hasBackupSection, MAX_BACKUP_FILE_SIZE_BYTES, isBackupFileSizeValid, sweepPurgedIdsFromReplace } from '../utils/backupEngine';
import { collectDispatchedSentState, restoreDispatchedSentState, pruneStaleDispatchedSentState } from '../utils/whatsappQueueUtils';
import { replaceRestoreCollection } from '../utils/restorePointUtils';
import { clearAllWidgetData, syncAllWidgetsToNative } from '../services/widgetService';
import { saveToPhoneSubfolderAndRegister, shareFileNative, getDownloadedFilesRegistry, toDownloadedFileSyncMeta, mergeDownloadedFilesMetadata, saveDownloadedFilesRegistry } from '../services/downloadedFilesService';
import { loadRemovedGrainLibraryIds, addRemovedGrainLibraryIds, GRAIN_LIBRARY_CHANGED_EVENT, loadGrainGroupLearningRecords, saveGrainGroupLearningRecords, sanitizeGrainGroupLearningRecord, loadGrainIntegrationMeta, syncGrainRecordingsIncrementally } from '../services/grainService';
import { getCachedMirrorProviderLocally, cacheMirrorProviderLocally, MIRROR_PROVIDER_CHANGED_EVENT } from '../shared/mirrorSettings';
import type { MirrorProvider } from '../shared/mirrorSettings';
import { loadLernstudioGameResults, mergeLernstudioGameResults, LERNSTUDIO_GAME_RESULTS_STORAGE_KEY } from '../shared/lernstudioGameResults';
import { DEFAULT_AUTO_BACKUP_PREFS, type AutoBackupPrefs } from '../types';
import { loadZoomUiMeta, sanitizeZoomRecordForStorage, persistZoomWorkspaceDurably, autoSyncPendingZoomSessions, ZoomPersistenceVerificationResult } from '../services/zoomService';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { DEFAULT_ZOOM_TIMEZONE, reconcileGroupWeeklySessions, resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';

import type { AppCtx } from './domains/ctx';
import { _tImpl, activeCertificatesImpl, activeNotificationsImpl, activeSchoolNotesImpl, activeTodosImpl, addAppNotificationImpl, addCertificateImpl, addCertificatesBulkImpl, addInspirationMessageImpl, addSchoolNoteImpl, addTodoImpl, bumpSettingsTimestampImpl, cancelAllPendingScheduledNotificationsImpl, cancelSingleScheduledNotificationImpl, checkAndTriggerInspirationReminderImpl, clearAllNotificationsImpl, deleteCertificateImpl, deleteInspirationMessageImpl, deleteSchoolNoteImpl, deleteTodoImpl, dismissInspirationCardImpl, dismissLessonAlarmImpl, dismissLessonFromDashboardImpl, effectL11870Impl, effectL11901Impl, effectL1353Impl, effectL1398Impl, effectL1401Impl, effectL2248Impl, effectL2253Impl, effectL2258Impl, effectL2263Impl, effectL2877Impl, effectL3008Impl, effectL3080Impl, effectL3274Impl, effectL3291Impl, effectL3440Impl, effectL3445Impl, effectL3450Impl, effectL3579Impl, effectL3592Impl, effectL3597Impl, effectL943Impl, getNotesForClassImpl, getNotesForLessonImpl, getNotesForStudentImpl, markAllNotificationsReadImpl, markNotificationReadImpl, rebuildNotificationSchedulesImpl, refreshPendingScheduledNotificationsImpl, reportTImpl, resetBottomNavOrderImpl, restoreDefaultInspirationMessagesImpl, setAccentColorImpl, setActiveTabImpl, setAutoBackupPrefsImpl, setBottomNavOrderImpl, setLanguageImpl, setReportLanguageImpl, setShowAbsentNamesInGroupReportImpl, setSidebarNavOrderImpl, setThemeImpl, snoozeLessonAlarmImpl, tImpl, toggleFavoriteInspirationMessageImpl, toggleThemeImpl, toggleTodoImpl, triggerLessonAlarmImpl, triggerToastImpl, updateCertificateImpl, updateInspirationMessageImpl, updateInspirationSettingsImpl, updateNotificationSettingsImpl, updateProfileImpl, updateSchoolNoteImpl, updateStudentCertificateNameImpl, updateStudentCertificateNamesBulkImpl, updateTodoImpl } from './domains/core';
import { activeGroupsImpl, activeLernstudioSetsImpl, activeLessonsImpl, activeStudentsImpl, addGroupImpl, addLessonImpl, addQuickLessonImpl, addStudentImpl, archiveGroupImpl, archiveStudentImpl, cancelActiveLessonTimerImpl, cancelLessonImpl, cascadeDeleteGroupImpl, cleanupDeletedStudentDataImpl, cleanupInvalidBiweeklyAutoLessonsImpl, clearRecentlyDeletedImpl, closeLessonControlImpl, convertQuickLessonToStudentImpl, deleteAllGroupLessonsImpl, deleteFutureGroupLessonsImpl, deleteGroupImpl, deleteLernstudioSetImpl, deleteLessonImpl, deleteStudentDocumentImpl, deleteStudentImpl, deleteStudentsBulkImpl, deleteStudentsByGroupImpl, duplicateGroupImpl, effectL11560Impl, effectL11725Impl, effectL1554Impl, effectL1733Impl, effectL1746Impl, effectL1967Impl, effectL1990Impl, effectL2773Impl, effectL3025Impl, effectL3355Impl, effectL3365Impl, effectL3670Impl, effectL7132Impl, endActiveLessonTimerImpl, enrichedStudentsImpl, executeSmartLessonCleanupImpl, filterActiveLessonsImpl, generateGroupScheduleLessonsImpl, getFullLessonsSnapshotImpl, getHistoricalLessonsImpl, initialLessonDeduplicationImpl, isPaidOrCompletedLessonImpl, moveStudentImpl, moveStudentsBulkImpl, openLessonControlImpl, pauseActiveLessonTimerImpl, permanentlyDeleteItemImpl, previewInvalidBiweeklyAutoLessonsImpl, purgeOrphanedRecordsImpl, refreshCalendarAndDashboardImpl, restoreItemImpl, resumeActiveLessonTimerImpl, saveLernstudioSetImpl, saveLessonReportImpl, setLessonSessionNumberAnchorImpl, setRecentlyDeletedStateImpl, startActiveLessonTimerImpl, updateFullLessonsStorageImpl, updateFullStudentsStorageImpl, updateGroupImpl, updateLessonImpl, updateStudentImpl, uploadStudentDocumentImpl } from './domains/lessons';
import { activeFinanceAccountsImpl, activeFinanceCategoriesImpl, activeFinanceInstallmentsImpl, activeFinanceNotificationsImpl, activeFinanceRecurringImpl, activeFinanceTransactionsImpl, activePaymentsImpl, addFinanceAccountImpl, addFinanceCategoryImpl, addFinanceInstallmentImpl, addFinanceNotificationImpl, addFinanceRecurringImpl, addFinanceTransactionImpl, addPaymentRecordImpl, deleteFinanceAccountImpl, deleteFinanceCategoryImpl, deleteFinanceInstallmentImpl, deleteFinanceNotificationImpl, deleteFinanceRecurringImpl, deleteFinanceTransactionImpl, effectL2383Impl, effectL2387Impl, effectL2391Impl, effectL2395Impl, effectL2399Impl, effectL2404Impl, effectL2429Impl, effectL2690Impl, effectL3399Impl, exemptCyclePaymentImpl, exemptSingleLessonImpl, filterActivePaymentsImpl, getHistoricalPaymentsImpl, initialPaymentDeduplicationImpl, markAllFinanceNotificationsAsReadImpl, markCyclePaymentNotYetImpl, markCyclePaymentPaidImpl, markFinanceNotificationAsReadImpl, recordAdvancePaymentImpl, recordPaymentImpl, registerFinanceActivityImpl, reverseRecordIncomeTransactionsImpl, toggleQuickPaymentStatusImpl, toggleStudentPaymentStatusImpl, updateFinanceAccountImpl, updateFinanceCategoryImpl, updateFinanceInstallmentImpl, updateFinanceNotificationImpl, updateFinanceRecurringImpl, updateFinanceTransactionImpl, updateFullPaymentsStorageImpl, updateLessonPaymentStatusImpl, updateStudentPaymentPlanImpl } from './domains/finance';
import { applyCascadePurgeTombstonesToAppStateImpl, bumpExternalDataVersionImpl, bumpSyncRevisionImpl, clearAllDataImpl, clearSyncHistoryImpl, effectL1011Impl, effectL11223Impl, effectL1152Impl, effectL1161Impl, effectL12612Impl, effectL1272Impl, effectL2334Impl, effectL3122Impl, effectL3345Impl, effectL3350Impl, effectL3360Impl, effectL3435Impl, effectL994Impl, exportBackupFileImpl, forceSyncPeerImpl, getPendingOutboxImpl, getSyncHistoryImpl, importBackupFileImpl, performBackupImpl, rediscoverPeersImpl, regeneratePinImpl, setAutoSyncEnabledImpl, startHostingImpl, syncAllPeersImpl, syncDataSourceImpl, teacherSettingsRecordImpl, triggerSyncImpl, unpairPeerImpl, verifyBackupIntegrityImpl, wrapDeletionImpl, wrapMutationImpl } from './domains/sync';
import { activeGrainRecordingMatchesImpl, activeGroupWeeklySessionsImpl, activeZoomMeetingHistoryImpl, activeZoomMeetingRecordsImpl, applyZoomWorkspaceSnapshotImpl, effectL2445Impl, effectL2458Impl, effectL2471Impl, effectL2483Impl, effectL2630Impl, effectL3137Impl, reconcileGroupSessionsStateImpl, triggerAutoZoomSyncImpl, triggerBackgroundGrainFetchImpl } from './domains/grain';
import { applyIncomingMirrorProviderImpl } from './domains/portal';
import { DEFAULT_BOTTOM_NAV_ORDER } from './domains/core';
import { DEFAULT_FINANCE_ACCOUNT } from './domains/finance';
import type { ImportBackupOptions } from './domains/sync';
import { MAX_STUDENT_DOCUMENT_BYTES } from './domains/lessons';
import { readAutoBackupPrefsFromStorage } from './domains/sync';

// Re-exports: the pure helpers moved to domain modules keep their
// original import path (src/context/AppContext) for existing callers.
export { DEFAULT_BOTTOM_NAV_ORDER } from './domains/core';
export {
  computePaymentRemainingBalance,
  derivePaymentRecordStatus,
  applyLessonPaymentToRecord,
  removeLessonPaymentFromRecord,
  findAlreadyBilledPaymentRecord,
  planIncomeReversal,
  resolveGroupUpdatePrice,
  deriveGroupLessonPaymentStatus,
  applyCycleExemptionToLesson,
} from './domains/financeMath';
export type { IncomeReversalAction } from './domains/financeMath';
export type { ImportBackupOptions } from './domains/sync';
export {
  readAutoBackupPrefsFromStorage,
  writeAutoBackupPrefsToStorage,
} from './domains/sync';

export interface AppContextType {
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
  t: (key: TranslationKey) => string;
  _t: (ar: string, en: string, de?: string) => string;
  activeTab: 'home' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings';
  setActiveTab: (tab: 'home' | 'schedule' | 'students' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings') => void;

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
  updateStudent: (id: string, updates: Partial<Student>) => void;
  deleteStudent: (id: string) => void;
  deleteStudentsBulk: (ids: string[]) => void;
  deleteStudentsByGroup: (groupId: string) => void;
  moveStudent: (studentId: string, newGroupId: string) => void;
  moveStudentsBulk: (studentIds: string[], newGroupId: string) => void;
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
  addFinanceTransaction: (transaction: Omit<FinanceTransaction, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted' | 'version'>) => FinanceTransaction;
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
  updateFullLessonsStorage: (updater: (allLessons: Lesson[]) => Lesson[]) => Promise<Lesson[]>;
  updateFullPaymentsStorage: (updater: (allPayments: PaymentRecord[]) => PaymentRecord[]) => Promise<PaymentRecord[]>;
  updateFullStudentsStorage: (updater: (allStudents: Student[]) => Student[]) => Promise<Student[]>;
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
  getPendingOutbox: () => PendingOutboxSummary;
  getSyncHistory: () => Promise<SyncHistoryEntry[]>;
  clearSyncHistory: () => Promise<void>;
  updateSyncState: (newState: SyncStateMetadata) => Promise<void>;
  unpairPeer: (peerId: string) => Promise<void>;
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
  reconcileGroupSessionsState: (group: Group, options?: { includeOffline?: boolean }) => {
    sessions: GroupWeeklySession[];
    historyEntries: ZoomMeetingHistory[];
    needsResyncCount: number;
  };
}

const AppContext = createContext<AppContextType | undefined>(undefined);

// Module-level serialized storage sync queues to eliminate concurrent read-modify-write race conditions

export const AppProvider: React.FC<{ children: React.ReactNode, initialData: any }> = ({ children, initialData }) => {
  // Shared store: one object per render holding the state, setters,
  // refs and handlers this render captured. Domain impls read
  // `ctx.<name>` where the original code read `<name>` directly.
  const ctx = {} as AppCtx;
  ctx.initialData = initialData;
  // Portal helper: a plain function (not a hook) so inbound
  // mirror-provider updates go through the one portal rule.
  const applyIncomingMirrorProvider = (...args: any[]) => (applyIncomingMirrorProviderImpl as any)(ctx, ...args);
  ctx.applyIncomingMirrorProvider = applyIncomingMirrorProvider;

// Ensure a clean fresh start on app initialization


  // Persistence state
  const settingsUpdatedAtRef = useRef<number>((() => {
    const rawTs = initialData['dl_settings_updated_at'];
    if (typeof rawTs === 'number' && Number.isFinite(rawTs)) return rawTs;
    const profUpdated = initialData['dl_profile']?.updatedAt;
    return typeof profUpdated === 'number' && Number.isFinite(profUpdated) ? profUpdated : 0;
  })());

  Object.assign(ctx, { settingsUpdatedAtRef });

  const bumpSettingsTimestamp = useCallback((...args: any[]) => (bumpSettingsTimestampImpl as any)(ctx, ...args), [[]]);

  ctx.bumpSettingsTimestamp = bumpSettingsTimestamp;

const [theme, setThemeState] = useState<'light' | 'dark' | 'amoled' | 'tinted'>(() => {
    const saved = initialData['dl_theme'];
    return (saved === 'dark' || saved === 'amoled' || saved === 'light' || saved === 'tinted') ? saved : 'light';
  });

  Object.assign(ctx, { theme, setThemeState });

  const setTheme = useCallback((...args: any[]) => (setThemeImpl as any)(ctx, ...args), [[bumpSettingsTimestamp]]);

  ctx.setTheme = setTheme;

  const toggleTheme = useCallback((...args: any[]) => (toggleThemeImpl as any)(ctx, ...args), [[bumpSettingsTimestamp]]);

  ctx.toggleTheme = toggleTheme;

const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    const saved = initialData['dl_accent_color'];
    return saved !== null && saved !== undefined ? saved : 'blue';
  });

  Object.assign(ctx, { accentColor, setAccentColorState });

  const setAccentColor = useCallback((...args: any[]) => (setAccentColorImpl as any)(ctx, ...args), [[bumpSettingsTimestamp]]);

  ctx.setAccentColor = setAccentColor;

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
    return Array.isArray(fromInit) ? fromInit : [];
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

const [mirrorProvider, setMirrorProviderState] = useState<MirrorProvider | null>(() =>
    getCachedMirrorProviderLocally()
  );

  Object.assign(ctx, { sidebarNavOrder, setSidebarNavOrderState, customAiBackgrounds, setCustomAiBackgrounds, pickerNamesVersion, setPickerNamesVersion, prunedLessonIdsVersion, setPrunedLessonIdsVersion, homeworkDeletedVersion, setHomeworkDeletedVersion, dispatchedSentVersion, setDispatchedSentVersion, grainLibraryVersion, setGrainLibraryVersion, mirrorProvider, setMirrorProviderState });

  useEffect(() => effectL943Impl(ctx), [[accentColor, theme]]);

const [todos, setTodos] = useState<TodoItem[]>(() => {
    const saved = initialData['dl_quick_todos'];
    const raw: any[] = Array.isArray(saved) ? saved : (Array.isArray(INITIAL_TODOS) ? INITIAL_TODOS : []);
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

  Object.assign(ctx, { todos, setTodos, isInitializedRef, bootSettled, setBootSettled, homeworkOwnerUid, setHomeworkOwnerUid, syncState, setSyncState, syncStateRef });

  useEffect(() => effectL994Impl(ctx), [[syncState]]);

const [isSyncReady, setIsSyncReady] = useState(false);

const syncRevisionRef = React.useRef<number>(1);

  // Connectivity and Presence States

const [connectionState, setConnectionState] = useState<SyncConnectionState>(() => connectivityEngine.getState());

const [devicePresences, setDevicePresences] = useState<Map<string, DevicePresenceState>>(() => presenceService.getPresences());

const [roomState, setRoomState] = useState<PresenceRoomState>(() => presenceRoom.getState());

const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(true);

  Object.assign(ctx, { isSyncReady, setIsSyncReady, syncRevisionRef, connectionState, setConnectionState, devicePresences, setDevicePresences, roomState, setRoomState, autoSyncEnabled, setAutoSyncEnabledState });

  const setAutoSyncEnabled = useCallback((...args: any[]) => (setAutoSyncEnabledImpl as any)(ctx, ...args), [[]]);

  ctx.setAutoSyncEnabled = setAutoSyncEnabled;

  useEffect(() => effectL1011Impl(ctx), [[]]);

const [externalDataVersion, setExternalDataVersion] = useState<number>(0);

  Object.assign(ctx, { externalDataVersion, setExternalDataVersion });

  const bumpExternalDataVersion = useCallback((...args: any[]) => (bumpExternalDataVersionImpl as any)(ctx, ...args), [[]]);

  ctx.bumpExternalDataVersion = bumpExternalDataVersion;

  const wrapMutation = useCallback((...args: any[]) => (wrapMutationImpl as any)(ctx, ...args), [[]]);

  ctx.wrapMutation = wrapMutation;

  const wrapDeletion = useCallback((...args: any[]) => (wrapDeletionImpl as any)(ctx, ...args), [[]]);

  ctx.wrapDeletion = wrapDeletion;

  const bumpSyncRevision = useCallback((...args: any[]) => (bumpSyncRevisionImpl as any)(ctx, ...args), [[]]);

  ctx.bumpSyncRevision = bumpSyncRevision;

  useEffect(() => effectL1152Impl(ctx), [[]]);

  useEffect(() => effectL1161Impl(ctx), [[]]);

  useEffect(() => effectL1272Impl(ctx), [[todos, bootSettled]]);

const [activeTab, setActiveTabState] = useState<'home' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings'>('home');

  Object.assign(ctx, { activeTab, setActiveTabState });

  const setActiveTab = useCallback((...args: any[]) => (setActiveTabImpl as any)(ctx, ...args), [[]]);

  ctx.setActiveTab = setActiveTab;

const [profile, setProfile] = useState<TeacherProfile>(() => {
    const saved = initialData['dl_profile'];
    const hasSavedValidProfile = Boolean(
      saved &&
      typeof saved.displayName === 'string' &&
      saved.displayName.trim() !== '' &&
      saved.displayName.trim() !== 'Teacher' &&
      saved.displayName.trim() !== 'أ. أحمد محمود'
    );
    const isCompleted =
      (typeof window !== 'undefined' && localStorage.getItem('dl_setup_completed') === 'true') ||
      hasSavedValidProfile;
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
        currency: 'USD',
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

  Object.assign(ctx, { profile, setProfile, language, setLanguageState });

  const setLanguage = useCallback((...args: any[]) => (setLanguageImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setLanguage = setLanguage;

  useEffect(() => effectL1353Impl(ctx), [[language]]);

  const t = useCallback((...args: any[]) => (tImpl as any)(ctx, ...args), [[language]]);

  ctx.t = t;

  const _t = useCallback((...args: any[]) => (_tImpl as any)(ctx, ...args), [[language]]);

  ctx._t = _t;

const [reportLanguage, setReportLanguageState] = useState<AppLanguage>(() => {
    const localFallback = typeof window !== 'undefined' ? localStorage.getItem('dl_report_language') : null;
    const saved = (initialData['dl_report_language'] || localFallback) as AppLanguage;
    if (saved && ['ar', 'en', 'de'].includes(saved)) return saved;
    return 'ar'; // Default report language is Arabic
  });

  Object.assign(ctx, { reportLanguage, setReportLanguageState });

  const setReportLanguage = useCallback((...args: any[]) => (setReportLanguageImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setReportLanguage = setReportLanguage;

  const reportT = useCallback((...args: any[]) => (reportTImpl as any)(ctx, ...args), [[reportLanguage]]);

  ctx.reportT = reportT;

const [lernstudioGameResults, setLernstudioGameResults] = useState<LernstudioGameResult[]>(() => {
    const saved = initialData[LERNSTUDIO_GAME_RESULTS_STORAGE_KEY];
    return Array.isArray(saved)
      ? saved.filter((r: any) => r && typeof r.id === 'string' && typeof r.setId === 'string')
      : [];
  });

const lernstudioGameResultsRef = useRef<LernstudioGameResult[]>(lernstudioGameResults);

  Object.assign(ctx, { lernstudioGameResults, setLernstudioGameResults, lernstudioGameResultsRef });

  useEffect(() => effectL1398Impl(ctx), [[lernstudioGameResults]]);

  useEffect(() => effectL1401Impl(ctx), [[]]);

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

  Object.assign(ctx, { showAbsentNamesInGroupReport, setShowAbsentNamesInGroupReportState });

  const setShowAbsentNamesInGroupReport = useCallback((...args: any[]) => (setShowAbsentNamesInGroupReportImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setShowAbsentNamesInGroupReport = setShowAbsentNamesInGroupReport;

const [autoBackupPrefs, setAutoBackupPrefsState] = useState<AutoBackupPrefs>(() => {
    return readAutoBackupPrefsFromStorage();
  });

  Object.assign(ctx, { autoBackupPrefs, setAutoBackupPrefsState });

  const setAutoBackupPrefs = useCallback((...args: any[]) => (setAutoBackupPrefsImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setAutoBackupPrefs = setAutoBackupPrefs;

const [groups, setGroups] = useState<Group[]>(() => {
    const saved = initialData['dl_groups'];
    const raw: Group[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw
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
  });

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

        // Memory Optimization: clear inline Base64 avatars only — a real
        // URL avatar must survive boot (S8-104).
        if (st.avatarUrl && st.avatarUrl.startsWith('data:')) {
          st = { ...st, avatarUrl: '' };
        }
        return st;
      });
  });

  // Memory Optimization: Filter active lessons for global RAM state (current month / last 60 days + future / pending + unpaid completed for paying students up to 365 days)

  Object.assign(ctx, { groups, setGroups, students, setStudents });

  const filterActiveLessons = useCallback((...args: any[]) => (filterActiveLessonsImpl as any)(ctx, ...args), [[groups, students]]);

  ctx.filterActiveLessons = filterActiveLessons;

  const initialLessonDeduplication = useMemo(() => initialLessonDeduplicationImpl(ctx), [[]]);

  ctx.initialLessonDeduplication = initialLessonDeduplication;

  const initialPaymentDeduplication = useMemo(() => initialPaymentDeduplicationImpl(ctx), [[initialLessonDeduplication]]);

  ctx.initialPaymentDeduplication = initialPaymentDeduplication;

const [lessons, setLessons] = useState<Lesson[]>(() => {
    return filterActiveLessons(initialLessonDeduplication.deduplicated);
  });

const fullLessonsRef = useRef<Lesson[]>(initialLessonDeduplication.deduplicated);

  // Authoritative async startup repair for future l_auto_ tombstones across full storage (dl_lessons, dl_recently_deleted, pruned archive)

  Object.assign(ctx, { lessons, setLessons, fullLessonsRef });

  useEffect(() => effectL1554Impl(ctx), [[]]);

  const filterActivePayments = useCallback((...args: any[]) => (filterActivePaymentsImpl as any)(ctx, ...args), [[]]);

  ctx.filterActivePayments = filterActivePayments;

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
      const nonLegacySaved = saved.filter((s: any) => s && s.id && !s.id.startsWith('set_def_'));
      const existingIds = new Set(nonLegacySaved.map((s: any) => s.id));
      const missingDefaults = DEFAULT_LERNSTUDIO_SETS.filter((ds) => !existingIds.has(ds.id));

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
    } else if (saved !== null && saved !== undefined) {
      // C3: CORRUPT storage, not empty storage. storage.getItem returns the
      // raw unparseable string when JSON.parse fails, so a non-array saved
      // value means the teacher's sets are damaged — fall back to the
      // defaults for this session WITHOUT overwriting the stored key, and
      // let the mount effect below quarantine the corrupt value + warn.
      corruptLernstudioSetsRef.current = { raw: saved };
      rawSets = DEFAULT_LERNSTUDIO_SETS.map((ds) => normalizeLernstudioSet(ds));
    } else {
      rawSets = DEFAULT_LERNSTUDIO_SETS.map((ds) => normalizeLernstudioSet(ds));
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
      storage.setItem('dl_lernstudio_sets', deduped);
    }
    return deduped;
  });

  Object.assign(ctx, { payments, setPayments, fullPaymentsRef, corruptLernstudioSetsRef, lernstudioSets, setLernstudioSets });

  const saveLernstudioSet = useCallback((...args: any[]) => (saveLernstudioSetImpl as any)(ctx, ...args), [[_t, profile, wrapMutation]]);

  ctx.saveLernstudioSet = saveLernstudioSet;

  useEffect(() => effectL1733Impl(ctx), [[initialLessonDeduplication, initialPaymentDeduplication]]);

  useEffect(() => effectL1746Impl(ctx), [[]]);

  const getFullLessonsSnapshot = useCallback((...args: any[]) => (getFullLessonsSnapshotImpl as any)(ctx, ...args), [[lessons]]);

  ctx.getFullLessonsSnapshot = getFullLessonsSnapshot;

  const getHistoricalLessons = useCallback((...args: any[]) => (getHistoricalLessonsImpl as any)(ctx, ...args), [[lessons]]);

  ctx.getHistoricalLessons = getHistoricalLessons;

  const getHistoricalPayments = useCallback((...args: any[]) => (getHistoricalPaymentsImpl as any)(ctx, ...args), [[payments]]);

  ctx.getHistoricalPayments = getHistoricalPayments;

  const updateFullLessonsStorage = useCallback((...args: any[]) => (updateFullLessonsStorageImpl as any)(ctx, ...args), [[lessons, students]]);

  ctx.updateFullLessonsStorage = updateFullLessonsStorage;

  const updateFullPaymentsStorage = useCallback((...args: any[]) => (updateFullPaymentsStorageImpl as any)(ctx, ...args), [[payments]]);

  ctx.updateFullPaymentsStorage = updateFullPaymentsStorage;

const fullStudentsRef = useRef<Student[]>(students);

  Object.assign(ctx, { fullStudentsRef });

  useEffect(() => effectL1967Impl(ctx), [[students]]);

  const updateFullStudentsStorage = useCallback((...args: any[]) => (updateFullStudentsStorageImpl as any)(ctx, ...args), [[]]);

  ctx.updateFullStudentsStorage = updateFullStudentsStorage;

  useEffect(() => effectL1990Impl(ctx), [[]]);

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
    return raw.map((item, idx) => {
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
    return raw.map((item, idx) => {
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
    return raw.map((item, idx) => {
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
    return raw.map((item, idx) => {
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
    return raw.map((item, idx) => {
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

  Object.assign(ctx, { notifications, setNotifications, certificates, setCertificates, hodStudents, setHodStudents, hodComplaints, setHodComplaints, hodActionPlans, setHodActionPlans, hodVisits, setHodVisits });

  useEffect(() => effectL2248Impl(ctx), [[hodStudents, bootSettled]]);

  useEffect(() => effectL2253Impl(ctx), [[hodComplaints, bootSettled]]);

  useEffect(() => effectL2258Impl(ctx), [[hodActionPlans, bootSettled]]);

  useEffect(() => effectL2263Impl(ctx), [[hodVisits, bootSettled]]);

const [schoolNotes, setSchoolNotes] = useState<SchoolNote[]>(() => {
    const saved = initialData['dl_school_notes'];
    const raw: SchoolNote[] = Array.isArray(saved) ? saved : [];
    const seen = new Set<string>();
    return raw.map((item, idx) => {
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

  Object.assign(ctx, { schoolNotes, setSchoolNotes });

  useEffect(() => effectL2334Impl(ctx), [[schoolNotes, bootSettled]]);

  ctx.DEFAULT_FINANCE_ACCOUNT = DEFAULT_FINANCE_ACCOUNT;

const [financeAccounts, setFinanceAccounts] = useState<FinanceAccount[]>(() => {
    const raw = initialData['dl_finance_accounts'];
    if (Array.isArray(raw)) return raw;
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

  Object.assign(ctx, { financeAccounts, setFinanceAccounts, financeCategories, setFinanceCategories, financeTransactions, setFinanceTransactions, financeRecurring, setFinanceRecurring, financeInstallments, setFinanceInstallments, financeNotifications, setFinanceNotifications });

  useEffect(() => effectL2383Impl(ctx), [[financeAccounts, bootSettled]]);

  useEffect(() => effectL2387Impl(ctx), [[financeCategories, bootSettled]]);

  useEffect(() => effectL2391Impl(ctx), [[financeTransactions, bootSettled]]);

  useEffect(() => effectL2395Impl(ctx), [[financeRecurring, bootSettled]]);

  useEffect(() => effectL2399Impl(ctx), [[financeInstallments, bootSettled]]);

  useEffect(() => effectL2404Impl(ctx), [[financeNotifications, bootSettled]]);

  useEffect(() => effectL2429Impl(ctx), [[financeAccounts, financeTransactions, bootSettled, homeworkOwnerUid]]);

const [groupWeeklySessions, setGroupWeeklySessions] = useState<GroupWeeklySession[]>(() => {
    const raw = initialData['glueck_group_weekly_sessions_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as GroupWeeklySession)) : [];
  });

const groupWeeklySessionsRef = useRef<GroupWeeklySession[]>(groupWeeklySessions);

  Object.assign(ctx, { groupWeeklySessions, setGroupWeeklySessions, groupWeeklySessionsRef });

  useEffect(() => effectL2445Impl(ctx), [[groupWeeklySessions, bootSettled]]);

const [zoomMeetingRecords, setZoomMeetingRecords] = useState<ZoomMeetingRecord[]>(() => {
    const raw = initialData['glueck_zoom_meeting_records_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingRecord)) : [];
  });

const zoomMeetingRecordsRef = useRef<ZoomMeetingRecord[]>(zoomMeetingRecords);

  Object.assign(ctx, { zoomMeetingRecords, setZoomMeetingRecords, zoomMeetingRecordsRef });

  useEffect(() => effectL2458Impl(ctx), [[zoomMeetingRecords, bootSettled]]);

const [zoomMeetingHistory, setZoomMeetingHistory] = useState<ZoomMeetingHistory[]>(() => {
    const raw = initialData['glueck_zoom_meeting_history_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as ZoomMeetingHistory)) : [];
  });

const zoomMeetingHistoryRef = useRef<ZoomMeetingHistory[]>(zoomMeetingHistory);

  Object.assign(ctx, { zoomMeetingHistory, setZoomMeetingHistory, zoomMeetingHistoryRef });

  useEffect(() => effectL2471Impl(ctx), [[zoomMeetingHistory, bootSettled]]);

const [grainRecordingMatches, setGrainRecordingMatches] = useState<GrainRecordingMatch[]>(() => {
    const raw = initialData['glueck_grain_recording_matches_v1'];
    return Array.isArray(raw) ? raw.map((x) => sanitizeZoomRecordForStorage(x as GrainRecordingMatch)) : [];
  });

  Object.assign(ctx, { grainRecordingMatches, setGrainRecordingMatches });

  useEffect(() => effectL2483Impl(ctx), [[grainRecordingMatches, bootSettled]]);

  const applyZoomWorkspaceSnapshot = useCallback((...args: any[]) => (applyZoomWorkspaceSnapshotImpl as any)(ctx, ...args), [[updateFullLessonsStorage]]);

  ctx.applyZoomWorkspaceSnapshot = applyZoomWorkspaceSnapshot;

const zoomAutoSyncInFlightRef = useRef(false);

  // Fully automatic Zoom session sync: new online Zoom groups get their
  // standardized recurring meeting created (or an existing one verified and
  // linked) without the teacher tapping anything in the sessions panel.
  // Safe to call after any reconcile — it only processes pending / error /
  // needs_update sessions, skips Meet groups, manual overrides and already
  // synced sessions, and never breaks the calling flow (all failures silent;
  // ambiguous outcomes stay pending and surface in the sessions panel).

  Object.assign(ctx, { zoomAutoSyncInFlightRef });

  const triggerAutoZoomSync = useCallback((...args: any[]) => (triggerAutoZoomSyncImpl as any)(ctx, ...args), [[groups, profile.defaultZoomTimezone, applyZoomWorkspaceSnapshot]]);

  ctx.triggerAutoZoomSync = triggerAutoZoomSync;

const hasRunBackgroundSyncOnInitRef = useRef(false);

  Object.assign(ctx, { hasRunBackgroundSyncOnInitRef });

  useEffect(() => effectL2630Impl(ctx), [[groups]]);

  const reconcileGroupSessionsState = useCallback((...args: any[]) => (reconcileGroupSessionsStateImpl as any)(ctx, ...args), [[profile.defaultZoomTimezone, profile.includeOfflineInGoogleCalendar]]);

  ctx.reconcileGroupSessionsState = reconcileGroupSessionsState;

const hasReconciledRef = useRef(false);

  Object.assign(ctx, { hasReconciledRef });

  useEffect(() => effectL2690Impl(ctx), [[payments, financeTransactions, financeAccounts, financeCategories, bootSettled]]);

  useEffect(() => effectL2773Impl(ctx), [[groups, students.length, bootSettled]]);

const [globalToastMsg, setGlobalToastMsg] = useState<string | null>(null);

  Object.assign(ctx, { globalToastMsg, setGlobalToastMsg });

  const triggerToast = useCallback((...args: any[]) => (triggerToastImpl as any)(ctx, ...args), [[]]);

  ctx.triggerToast = triggerToast;

  useEffect(() => effectL2877Impl(ctx), [[]]);

const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    const saved = initialData['dl_notification_settings'];
    if (saved) {
      return { ...DEFAULT_NOTIFICATION_SETTINGS, ...saved };
    }
    return DEFAULT_NOTIFICATION_SETTINGS;
  });

const [pendingScheduledNotifications, setPendingScheduledNotifications] = useState<ScheduledNotificationItem[]>([]);

  Object.assign(ctx, { notificationSettings, setNotificationSettings, pendingScheduledNotifications, setPendingScheduledNotifications });

  const refreshPendingScheduledNotifications = useCallback((...args: any[]) => (refreshPendingScheduledNotificationsImpl as any)(ctx, ...args), [[]]);

  ctx.refreshPendingScheduledNotifications = refreshPendingScheduledNotifications;

  const updateNotificationSettings = useCallback((...args: any[]) => (updateNotificationSettingsImpl as any)(ctx, ...args), [[
    groups,
    language,
    lessons,
    notificationSettings,
    payments,
    profile,
    refreshPendingScheduledNotifications,
    students
  ]]);

  ctx.updateNotificationSettings = updateNotificationSettings;

  const cancelSingleScheduledNotification = useCallback((...args: any[]) => (cancelSingleScheduledNotificationImpl as any)(ctx, ...args), [[refreshPendingScheduledNotifications]]);

  ctx.cancelSingleScheduledNotification = cancelSingleScheduledNotification;

  const cancelAllPendingScheduledNotifications = useCallback((...args: any[]) => (cancelAllPendingScheduledNotificationsImpl as any)(ctx, ...args), [[refreshPendingScheduledNotifications]]);

  ctx.cancelAllPendingScheduledNotifications = cancelAllPendingScheduledNotifications;

  const rebuildNotificationSchedules = useCallback((...args: any[]) => (rebuildNotificationSchedulesImpl as any)(ctx, ...args), [[
    groups,
    language,
    lessons,
    notificationSettings,
    payments,
    profile,
    refreshPendingScheduledNotifications,
    students
  ]]);

  ctx.rebuildNotificationSchedules = rebuildNotificationSchedules;

const [activeAlarmLesson, setActiveAlarmLesson] = useState<Lesson | null>(null);

const [snoozedLessonAlarmMap, setSnoozedLessonAlarmMap] = useState<Record<string, number>>({});

  Object.assign(ctx, { activeAlarmLesson, setActiveAlarmLesson, snoozedLessonAlarmMap, setSnoozedLessonAlarmMap });

  const triggerLessonAlarm = useCallback((...args: any[]) => (triggerLessonAlarmImpl as any)(ctx, ...args), [[]]);

  ctx.triggerLessonAlarm = triggerLessonAlarm;

  const dismissLessonAlarm = useCallback((...args: any[]) => (dismissLessonAlarmImpl as any)(ctx, ...args), [[]]);

  ctx.dismissLessonAlarm = dismissLessonAlarm;

  const snoozeLessonAlarm = useCallback((...args: any[]) => (snoozeLessonAlarmImpl as any)(ctx, ...args), [[activeAlarmLesson, lessons, language]]);

  ctx.snoozeLessonAlarm = snoozeLessonAlarm;

const hasRebuiltOnOpenRef = useRef(false);

  Object.assign(ctx, { hasRebuiltOnOpenRef });

  useEffect(() => effectL3008Impl(ctx), [[lessons, students.length, groups.length, profile, language]]);

  useEffect(() => effectL3025Impl(ctx), [[notificationSettings, lessons, groups, students, payments, profile, language]]);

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

  Object.assign(ctx, { inspirationSettings, setInspirationSettings, inspirationMessages, setInspirationMessages, activeInspirationCard, setActiveInspirationCard, isInspirationDismissedToday, setIsInspirationDismissedToday, lastBackupTime, setLastBackupTime, selectedLesson, setSelectedLesson, selectedLessonRef });

  useEffect(() => effectL3080Impl(ctx), [[selectedLesson]]);

const [isControlModalOpen, setIsControlModalOpen] = useState(false);

  // Dashboard Dismissed Lessons state

const [dismissedDashboardLessonIds, setDismissedDashboardLessonIds] = useState<string[]>(() => {
    const saved = initialData['dl_dismissed_dashboard_lessons'];
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
  });

  Object.assign(ctx, { isControlModalOpen, setIsControlModalOpen, dismissedDashboardLessonIds, setDismissedDashboardLessonIds });

  const dismissLessonFromDashboard = useCallback((...args: any[]) => (dismissLessonFromDashboardImpl as any)(ctx, ...args), [[bumpSyncRevision]]);

  ctx.dismissLessonFromDashboard = dismissLessonFromDashboard;

const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

const [isRecentlyDeletedModalOpen, setIsRecentlyDeletedModalOpen] = useState(false);

  // Recently Deleted State (including persistent PurgedRecordTombstones)

const [recentlyDeleted, setRecentlyDeleted] = useState<RecentlyDeletedData>(() => {
    const saved = initialData['dl_recently_deleted'];
    const rawPurged = (saved && Array.isArray(saved.purgedRecords)) ? saved.purgedRecords : [];
    return mergeRecentlyDeleted(
      { students: [], groups: [], lessons: [], sets: [], purgedRecords: [] },
      {
        students: (saved && Array.isArray(saved.students)) ? saved.students : [],
        groups: (saved && Array.isArray(saved.groups)) ? saved.groups : [],
        lessons: (saved && Array.isArray(saved.lessons)) ? saved.lessons : [],
        sets: (saved && Array.isArray(saved.sets)) ? saved.sets : [],
        purgedRecords: mergePurgedTombstones([], rawPurged)
      }
    );
  });

const recentlyDeletedRef = useRef<RecentlyDeletedData>(recentlyDeleted);

  Object.assign(ctx, { isGlobalSearchOpen, setIsGlobalSearchOpen, isRecentlyDeletedModalOpen, setIsRecentlyDeletedModalOpen, recentlyDeleted, setRecentlyDeleted, recentlyDeletedRef });

  useEffect(() => effectL3122Impl(ctx), [[recentlyDeleted, bootSettled]]);

  const setRecentlyDeletedState = useCallback((...args: any[]) => (setRecentlyDeletedStateImpl as any)(ctx, ...args), [[]]);

  ctx.setRecentlyDeletedState = setRecentlyDeletedState;

const hasEnforcedStartupTombstonesRef = useRef(false);

  Object.assign(ctx, { hasEnforcedStartupTombstonesRef });

  useEffect(() => effectL3137Impl(ctx), [[]]);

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
          return [...parsed.filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id)), ...missing];
        }
      }
    } catch {}
    return DEFAULT_BOTTOM_NAV_ORDER;
  });

  Object.assign(ctx, { isAddLessonModalOpen, setIsAddLessonModalOpen, isAddQuickLessonModalOpen, setIsAddQuickLessonModalOpen, isStartLessonNowModalOpen, setIsStartLessonNowModalOpen, isAddStudentModalOpen, setIsAddStudentModalOpen, isAddGroupModalOpen, setIsAddGroupModalOpen, isBackupModalOpen, setIsBackupModalOpen, isReorderBottomNavOpen, setIsReorderBottomNavOpen, bottomNavOrder, setBottomNavOrderState });

  const setBottomNavOrder = useCallback((...args: any[]) => (setBottomNavOrderImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setBottomNavOrder = setBottomNavOrder;

  const resetBottomNavOrder = useCallback((...args: any[]) => (resetBottomNavOrderImpl as any)(ctx, ...args), [[setBottomNavOrder]]);

  ctx.resetBottomNavOrder = resetBottomNavOrder;

  const setSidebarNavOrder = useCallback((...args: any[]) => (setSidebarNavOrderImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.setSidebarNavOrder = setSidebarNavOrder;

  useEffect(() => effectL3274Impl(ctx), [[]]);

  useEffect(() => effectL3291Impl(ctx), [[theme]]);

  useEffect(() => effectL3345Impl(ctx), [[theme, bootSettled]]);

  useEffect(() => effectL3350Impl(ctx), [[profile, bootSettled]]);

  useEffect(() => effectL3355Impl(ctx), [[groups, bootSettled]]);

  useEffect(() => effectL3360Impl(ctx), [[students, bootSettled]]);

  useEffect(() => effectL3365Impl(ctx), [[lessons, bootSettled]]);

  useEffect(() => effectL3399Impl(ctx), [[payments, bootSettled]]);

  useEffect(() => effectL3435Impl(ctx), [[notifications, bootSettled]]);

  useEffect(() => effectL3440Impl(ctx), [[inspirationSettings, bootSettled]]);

  useEffect(() => effectL3445Impl(ctx), [[inspirationMessages, bootSettled]]);

  useEffect(() => effectL3450Impl(ctx), [[certificates, bootSettled]]);

  const updateInspirationSettings = useCallback((...args: any[]) => (updateInspirationSettingsImpl as any)(ctx, ...args), [[]]);

  ctx.updateInspirationSettings = updateInspirationSettings;

  const addInspirationMessage = useCallback((...args: any[]) => (addInspirationMessageImpl as any)(ctx, ...args), [[]]);

  ctx.addInspirationMessage = addInspirationMessage;

  const updateInspirationMessage = useCallback((...args: any[]) => (updateInspirationMessageImpl as any)(ctx, ...args), [[]]);

  ctx.updateInspirationMessage = updateInspirationMessage;

  const deleteInspirationMessage = useCallback((...args: any[]) => (deleteInspirationMessageImpl as any)(ctx, ...args), [[activeInspirationCard]]);

  ctx.deleteInspirationMessage = deleteInspirationMessage;

  const toggleFavoriteInspirationMessage = useCallback((...args: any[]) => (toggleFavoriteInspirationMessageImpl as any)(ctx, ...args), [[]]);

  ctx.toggleFavoriteInspirationMessage = toggleFavoriteInspirationMessage;

  const restoreDefaultInspirationMessages = useCallback((...args: any[]) => (restoreDefaultInspirationMessagesImpl as any)(ctx, ...args), [[]]);

  ctx.restoreDefaultInspirationMessages = restoreDefaultInspirationMessages;

  const dismissInspirationCard = useCallback((...args: any[]) => (dismissInspirationCardImpl as any)(ctx, ...args), [[]]);

  ctx.dismissInspirationCard = dismissInspirationCard;

  const checkAndTriggerInspirationReminder = useCallback((...args: any[]) => (checkAndTriggerInspirationReminderImpl as any)(ctx, ...args), [[inspirationSettings, inspirationMessages, isInspirationDismissedToday, activeInspirationCard, lessons, _t]]);

  ctx.checkAndTriggerInspirationReminder = checkAndTriggerInspirationReminder;

const hasTriggeredInspirationLoadRef = useRef(false);

  Object.assign(ctx, { hasTriggeredInspirationLoadRef });

  useEffect(() => effectL3579Impl(ctx), [[checkAndTriggerInspirationReminder]]);

const [notifiedLessonAlerts, setNotifiedLessonAlerts] = useState<Record<string, boolean>>(() => {
    const saved = initialData['dl_notified_lesson_alerts'];
    return saved !== null && saved !== undefined && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  });

const notifiedLessonAlertsRef = useRef<Record<string, boolean>>(notifiedLessonAlerts);

  Object.assign(ctx, { notifiedLessonAlerts, setNotifiedLessonAlerts, notifiedLessonAlertsRef });

  useEffect(() => effectL3592Impl(ctx), [[notifiedLessonAlerts]]);

  useEffect(() => effectL3597Impl(ctx), [[lessons, profile.enableLessonAlerts, profile.enableBrowserPush, notifiedLessonAlerts, notificationSettings.masterEnabled, notificationSettings.lessonReminder.enabled, language, bumpSettingsTimestamp, bumpSyncRevision]]);

  useEffect(() => effectL3670Impl(ctx), [[groups]]);

  const updateProfile = useCallback((...args: any[]) => (updateProfileImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.updateProfile = updateProfile;

  const registerFinanceActivity = useCallback((...args: any[]) => (registerFinanceActivityImpl as any)(ctx, ...args), [[]]);

  ctx.registerFinanceActivity = registerFinanceActivity;

  const refreshCalendarAndDashboard = useCallback((...args: any[]) => (refreshCalendarAndDashboardImpl as any)(ctx, ...args), [[filterActiveLessons, groups, students, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]]);

  ctx.refreshCalendarAndDashboard = refreshCalendarAndDashboard;

  const purgeOrphanedRecords = useCallback((...args: any[]) => (purgeOrphanedRecordsImpl as any)(ctx, ...args), [[groups, updateFullStudentsStorage, updateFullLessonsStorage, updateFullPaymentsStorage, refreshCalendarAndDashboard]]);

  ctx.purgeOrphanedRecords = purgeOrphanedRecords;

  const previewInvalidBiweeklyAutoLessons = useCallback((...args: any[]) => (previewInvalidBiweeklyAutoLessonsImpl as any)(ctx, ...args), [[getHistoricalLessons, groups]]);

  ctx.previewInvalidBiweeklyAutoLessons = previewInvalidBiweeklyAutoLessons;

  const cleanupInvalidBiweeklyAutoLessons = useCallback((...args: any[]) => (cleanupInvalidBiweeklyAutoLessonsImpl as any)(ctx, ...args), [[getHistoricalLessons, groups, updateFullLessonsStorage, refreshCalendarAndDashboard]]);

  ctx.cleanupInvalidBiweeklyAutoLessons = cleanupInvalidBiweeklyAutoLessons;

  const addAppNotification = useCallback((...args: any[]) => (addAppNotificationImpl as any)(ctx, ...args), [[]]);

  ctx.addAppNotification = addAppNotification;

  const addGroup = useCallback((...args: any[]) => (addGroupImpl as any)(ctx, ...args), [[_t, reconcileGroupSessionsState, triggerAutoZoomSync, triggerToast, wrapMutation]]);

  ctx.addGroup = addGroup;

  const duplicateGroup = useCallback((...args: any[]) => (duplicateGroupImpl as any)(ctx, ...args), [[groups, wrapMutation]]);

  ctx.duplicateGroup = duplicateGroup;

  const updateGroup = useCallback((...args: any[]) => (updateGroupImpl as any)(ctx, ...args), [[
    groups,
    lessons,
    profile,
    reconcileGroupSessionsState,
    refreshCalendarAndDashboard,
    students,
    triggerAutoZoomSync,
    updateFullLessonsStorage,
    wrapDeletion,
    wrapMutation
  ]]);

  ctx.updateGroup = updateGroup;

  const deleteGroup = useCallback((...args: any[]) => (deleteGroupImpl as any)(ctx, ...args), [[fullLessonsRef, groups, refreshCalendarAndDashboard, students, updateFullLessonsStorage, wrapDeletion, wrapMutation]]);

  ctx.deleteGroup = deleteGroup;

  const archiveGroup = useCallback((...args: any[]) => (archiveGroupImpl as any)(ctx, ...args), [[refreshCalendarAndDashboard, students, updateFullLessonsStorage, wrapDeletion, wrapMutation]]);

  ctx.archiveGroup = archiveGroup;

  const cascadeDeleteGroup = useCallback((...args: any[]) => (cascadeDeleteGroupImpl as any)(ctx, ...args), [[
    fullPaymentsRef,
    groups,
    lessons,
    refreshCalendarAndDashboard,
    students,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    updateFullStudentsStorage,
    wrapDeletion
  ]]);

  ctx.cascadeDeleteGroup = cascadeDeleteGroup;

  const addStudent = useCallback((...args: any[]) => (addStudentImpl as any)(ctx, ...args), [[_t, groups, students, triggerToast, wrapMutation]]);

  ctx.addStudent = addStudent;

  const updateStudent = useCallback((...args: any[]) => (updateStudentImpl as any)(ctx, ...args), [[students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]]);

  ctx.updateStudent = updateStudent;

  const cleanupDeletedStudentData = useCallback((...args: any[]) => (cleanupDeletedStudentDataImpl as any)(ctx, ...args), [[fullLessonsRef, fullPaymentsRef, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion]]);

  ctx.cleanupDeletedStudentData = cleanupDeletedStudentData;

  const deleteStudent = useCallback((...args: any[]) => (deleteStudentImpl as any)(ctx, ...args), [[cleanupDeletedStudentData, students, wrapDeletion]]);

  ctx.deleteStudent = deleteStudent;

  const deleteStudentsBulk = useCallback((...args: any[]) => (deleteStudentsBulkImpl as any)(ctx, ...args), [[cleanupDeletedStudentData, students, wrapDeletion]]);

  ctx.deleteStudentsBulk = deleteStudentsBulk;

  const deleteStudentsByGroup = useCallback((...args: any[]) => (deleteStudentsByGroupImpl as any)(ctx, ...args), [[cleanupDeletedStudentData, students, wrapDeletion]]);

  ctx.deleteStudentsByGroup = deleteStudentsByGroup;

  const moveStudent = useCallback((...args: any[]) => (moveStudentImpl as any)(ctx, ...args), [[groups, wrapMutation]]);

  ctx.moveStudent = moveStudent;

  const moveStudentsBulk = useCallback((...args: any[]) => (moveStudentsBulkImpl as any)(ctx, ...args), [[groups, wrapMutation]]);

  ctx.moveStudentsBulk = moveStudentsBulk;

  const archiveStudent = useCallback((...args: any[]) => (archiveStudentImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.archiveStudent = archiveStudent;

  ctx.MAX_STUDENT_DOCUMENT_BYTES = MAX_STUDENT_DOCUMENT_BYTES;

  const uploadStudentDocument = useCallback((...args: any[]) => (uploadStudentDocumentImpl as any)(ctx, ...args), [[MAX_STUDENT_DOCUMENT_BYTES, _t, triggerToast, wrapMutation]]);

  ctx.uploadStudentDocument = uploadStudentDocument;

  const deleteStudentDocument = useCallback((...args: any[]) => (deleteStudentDocumentImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.deleteStudentDocument = deleteStudentDocument;

  const updateStudentCertificateName = useCallback((...args: any[]) => (updateStudentCertificateNameImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.updateStudentCertificateName = updateStudentCertificateName;

  const updateStudentCertificateNamesBulk = useCallback((...args: any[]) => (updateStudentCertificateNamesBulkImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.updateStudentCertificateNamesBulk = updateStudentCertificateNamesBulk;

  const addCertificate = useCallback((...args: any[]) => (addCertificateImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.addCertificate = addCertificate;

  const addCertificatesBulk = useCallback((...args: any[]) => (addCertificatesBulkImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.addCertificatesBulk = addCertificatesBulk;

  const updateCertificate = useCallback((...args: any[]) => (updateCertificateImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.updateCertificate = updateCertificate;

  const addTodo = useCallback((...args: any[]) => (addTodoImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.addTodo = addTodo;

  const updateTodo = useCallback((...args: any[]) => (updateTodoImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.updateTodo = updateTodo;

  const toggleTodo = useCallback((...args: any[]) => (toggleTodoImpl as any)(ctx, ...args), [[wrapMutation]]);

  ctx.toggleTodo = toggleTodo;

  const deleteTodo = useCallback((...args: any[]) => (deleteTodoImpl as any)(ctx, ...args), [[wrapDeletion]]);

  ctx.deleteTodo = deleteTodo;

  const addSchoolNote = useCallback((...args: any[]) => (addSchoolNoteImpl as any)(ctx, ...args), [[]]);

  ctx.addSchoolNote = addSchoolNote;

  const updateSchoolNote = useCallback((...args: any[]) => (updateSchoolNoteImpl as any)(ctx, ...args), [[]]);

  ctx.updateSchoolNote = updateSchoolNote;

  const deleteSchoolNote = useCallback((...args: any[]) => (deleteSchoolNoteImpl as any)(ctx, ...args), [[]]);

  ctx.deleteSchoolNote = deleteSchoolNote;

  const getNotesForClass = useCallback((...args: any[]) => (getNotesForClassImpl as any)(ctx, ...args), [[schoolNotes]]);

  ctx.getNotesForClass = getNotesForClass;

  const getNotesForStudent = useCallback((...args: any[]) => (getNotesForStudentImpl as any)(ctx, ...args), [[schoolNotes]]);

  ctx.getNotesForStudent = getNotesForStudent;

  const getNotesForLesson = useCallback((...args: any[]) => (getNotesForLessonImpl as any)(ctx, ...args), [[schoolNotes]]);

  ctx.getNotesForLesson = getNotesForLesson;

  const addFinanceAccount = useCallback((...args: any[]) => (addFinanceAccountImpl as any)(ctx, ...args), [[financeTransactions]]);

  ctx.addFinanceAccount = addFinanceAccount;

  const updateFinanceAccount = useCallback((...args: any[]) => (updateFinanceAccountImpl as any)(ctx, ...args), [[financeTransactions]]);

  ctx.updateFinanceAccount = updateFinanceAccount;

  const deleteFinanceAccount = useCallback((...args: any[]) => (deleteFinanceAccountImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceAccount = deleteFinanceAccount;

  const addFinanceCategory = useCallback((...args: any[]) => (addFinanceCategoryImpl as any)(ctx, ...args), [[]]);

  ctx.addFinanceCategory = addFinanceCategory;

  const updateFinanceCategory = useCallback((...args: any[]) => (updateFinanceCategoryImpl as any)(ctx, ...args), [[]]);

  ctx.updateFinanceCategory = updateFinanceCategory;

  const deleteFinanceCategory = useCallback((...args: any[]) => (deleteFinanceCategoryImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceCategory = deleteFinanceCategory;

  const addFinanceTransaction = useCallback((...args: any[]) => (addFinanceTransactionImpl as any)(ctx, ...args), [[DEFAULT_FINANCE_ACCOUNT, financeAccounts, registerFinanceActivity]]);

  ctx.addFinanceTransaction = addFinanceTransaction;

  const updateFinanceTransaction = useCallback((...args: any[]) => (updateFinanceTransactionImpl as any)(ctx, ...args), [[]]);

  ctx.updateFinanceTransaction = updateFinanceTransaction;

  const deleteFinanceTransaction = useCallback((...args: any[]) => (deleteFinanceTransactionImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceTransaction = deleteFinanceTransaction;

  const addFinanceRecurring = useCallback((...args: any[]) => (addFinanceRecurringImpl as any)(ctx, ...args), [[]]);

  ctx.addFinanceRecurring = addFinanceRecurring;

  const updateFinanceRecurring = useCallback((...args: any[]) => (updateFinanceRecurringImpl as any)(ctx, ...args), [[]]);

  ctx.updateFinanceRecurring = updateFinanceRecurring;

  const deleteFinanceRecurring = useCallback((...args: any[]) => (deleteFinanceRecurringImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceRecurring = deleteFinanceRecurring;

  const addFinanceInstallment = useCallback((...args: any[]) => (addFinanceInstallmentImpl as any)(ctx, ...args), [[]]);

  ctx.addFinanceInstallment = addFinanceInstallment;

  const updateFinanceInstallment = useCallback((...args: any[]) => (updateFinanceInstallmentImpl as any)(ctx, ...args), [[]]);

  ctx.updateFinanceInstallment = updateFinanceInstallment;

  const deleteFinanceInstallment = useCallback((...args: any[]) => (deleteFinanceInstallmentImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceInstallment = deleteFinanceInstallment;

  const addFinanceNotification = useCallback((...args: any[]) => (addFinanceNotificationImpl as any)(ctx, ...args), [[addAppNotification]]);

  ctx.addFinanceNotification = addFinanceNotification;

  const updateFinanceNotification = useCallback((...args: any[]) => (updateFinanceNotificationImpl as any)(ctx, ...args), [[]]);

  ctx.updateFinanceNotification = updateFinanceNotification;

  const markFinanceNotificationAsRead = useCallback((...args: any[]) => (markFinanceNotificationAsReadImpl as any)(ctx, ...args), [[]]);

  ctx.markFinanceNotificationAsRead = markFinanceNotificationAsRead;

  const markAllFinanceNotificationsAsRead = useCallback((...args: any[]) => (markAllFinanceNotificationsAsReadImpl as any)(ctx, ...args), [[]]);

  ctx.markAllFinanceNotificationsAsRead = markAllFinanceNotificationsAsRead;

  const deleteFinanceNotification = useCallback((...args: any[]) => (deleteFinanceNotificationImpl as any)(ctx, ...args), [[]]);

  ctx.deleteFinanceNotification = deleteFinanceNotification;

  const restoreItem = useCallback((...args: any[]) => (restoreItemImpl as any)(ctx, ...args), [[groups, recentlyDeleted, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]]);

  ctx.restoreItem = restoreItem;

  const applyCascadePurgeTombstonesToAppState = useCallback((...args: any[]) => (applyCascadePurgeTombstonesToAppStateImpl as any)(ctx, ...args), [[bumpSyncRevision, recentlyDeleted, updateFullLessonsStorage, updateFullPaymentsStorage]]);

  ctx.applyCascadePurgeTombstonesToAppState = applyCascadePurgeTombstonesToAppState;

  const deleteLernstudioSet = useCallback((...args: any[]) => (deleteLernstudioSetImpl as any)(ctx, ...args), [[lernstudioSets, setLernstudioSets, wrapDeletion]]);

  ctx.deleteLernstudioSet = deleteLernstudioSet;

  const deleteCertificate = useCallback((...args: any[]) => (deleteCertificateImpl as any)(ctx, ...args), [[applyCascadePurgeTombstonesToAppState, setCertificates, syncRevisionRef, wrapDeletion]]);

  ctx.deleteCertificate = deleteCertificate;

  const permanentlyDeleteItem = useCallback((...args: any[]) => (permanentlyDeleteItemImpl as any)(ctx, ...args), [[applyCascadePurgeTombstonesToAppState, lessons, recentlyDeleted, students]]);

  ctx.permanentlyDeleteItem = permanentlyDeleteItem;

  const clearRecentlyDeleted = useCallback((...args: any[]) => (clearRecentlyDeletedImpl as any)(ctx, ...args), [[applyCascadePurgeTombstonesToAppState, lessons, recentlyDeleted, students]]);

  ctx.clearRecentlyDeleted = clearRecentlyDeleted;

  const addLesson = useCallback((...args: any[]) => (addLessonImpl as any)(ctx, ...args), [[
    _t,
    groups,
    lessons,
    profile,
    students,
    triggerToast,
    updateFullLessonsStorage,
    wrapMutation
  ]]);

  ctx.addLesson = addLesson;

  const updateLesson = useCallback((...args: any[]) => (updateLessonImpl as any)(ctx, ...args), [[groups, lessons, selectedLesson, students, updateFullLessonsStorage, wrapDeletion, wrapMutation]]);

  ctx.updateLesson = updateLesson;

  const setLessonSessionNumberAnchor = useCallback((...args: any[]) => (setLessonSessionNumberAnchorImpl as any)(ctx, ...args), [[groups, lessons, selectedLesson, students, updateFullLessonsStorage, wrapMutation]]);

  ctx.setLessonSessionNumberAnchor = setLessonSessionNumberAnchor;

  const isPaidOrCompletedLesson = (...args: any[]) => (isPaidOrCompletedLessonImpl as any)(ctx, ...args);

  ctx.isPaidOrCompletedLesson = isPaidOrCompletedLesson;

  const deleteLesson = useCallback((...args: any[]) => (deleteLessonImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.deleteLesson = deleteLesson;

  const deleteFutureGroupLessons = useCallback((...args: any[]) => (deleteFutureGroupLessonsImpl as any)(ctx, ...args), [[groups, selectedLesson, updateFullLessonsStorage, wrapDeletion]]);

  ctx.deleteFutureGroupLessons = deleteFutureGroupLessons;

  const deleteAllGroupLessons = useCallback((...args: any[]) => (deleteAllGroupLessonsImpl as any)(ctx, ...args), [[groups, selectedLesson, updateFullLessonsStorage, wrapDeletion]]);

  ctx.deleteAllGroupLessons = deleteAllGroupLessons;

const grainFetchInFlightRef = useRef(false);

  // Background Grain recording fetch (no timer, no polling): pulls new
  // recordings from Grain and auto-matches them to lessons, reusing the same
  // incremental sync the title picker and the Grain panels use. Called when
  // a lesson is marked completed (saveLessonReport) and once on app init for
  // recent unlinked lessons. Never throws — a failed fetch simply leaves the
  // recordings for the next trigger (or the teacher's manual sync).

  Object.assign(ctx, { grainFetchInFlightRef });

  const triggerBackgroundGrainFetch = useCallback((...args: any[]) => (triggerBackgroundGrainFetchImpl as any)(ctx, ...args), [[groups, lessons, students, updateLesson]]);

  ctx.triggerBackgroundGrainFetch = triggerBackgroundGrainFetch;

  const closeLessonControl = useCallback((...args: any[]) => (closeLessonControlImpl as any)(ctx, ...args), [[]]);

  ctx.closeLessonControl = closeLessonControl;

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

  Object.assign(ctx, { activeLessonSessionUpdatedAtRef, activeLessonSession, setActiveLessonSession });

  useEffect(() => effectL7132Impl(ctx), [[activeLessonSession]]);

  const saveLessonReport = useCallback((...args: any[]) => (saveLessonReportImpl as any)(ctx, ...args), [[
    activeLessonSession,
    activeLessonSessionUpdatedAtRef,
    addAppNotification,
    bumpSettingsTimestamp,
    bumpSyncRevision,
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
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]]);

  ctx.saveLessonReport = saveLessonReport;

  const reverseRecordIncomeTransactions = useCallback((...args: any[]) => (reverseRecordIncomeTransactionsImpl as any)(ctx, ...args), [[deleteFinanceTransaction, financeTransactions, updateFinanceTransaction]]);

  ctx.reverseRecordIncomeTransactions = reverseRecordIncomeTransactions;

  const cancelLesson = useCallback((...args: any[]) => (cancelLessonImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.cancelLesson = cancelLesson;

  const generateGroupScheduleLessons = useCallback((...args: any[]) => (generateGroupScheduleLessonsImpl as any)(ctx, ...args), [[groups, lessons, profile, students, updateFullLessonsStorage, wrapDeletion, wrapMutation]]);

  ctx.generateGroupScheduleLessons = generateGroupScheduleLessons;

  const recordPayment = useCallback((...args: any[]) => (recordPaymentImpl as any)(ctx, ...args), [[addFinanceTransaction, financeAccounts, lessons, reverseRecordIncomeTransactions, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]]);

  ctx.recordPayment = recordPayment;

  const addPaymentRecord = useCallback((...args: any[]) => (addPaymentRecordImpl as any)(ctx, ...args), [[updateFullPaymentsStorage, wrapMutation]]);

  ctx.addPaymentRecord = addPaymentRecord;

  const markCyclePaymentPaid = useCallback((...args: any[]) => (markCyclePaymentPaidImpl as any)(ctx, ...args), [[
    addFinanceTransaction,
    deleteFinanceTransaction,
    financeAccounts,
    financeTransactions,
    lessons,
    payments,
    students,
    updateFinanceTransaction,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]]);

  ctx.markCyclePaymentPaid = markCyclePaymentPaid;

  const markCyclePaymentNotYet = useCallback((...args: any[]) => (markCyclePaymentNotYetImpl as any)(ctx, ...args), [[payments, updateFullPaymentsStorage, wrapMutation]]);

  ctx.markCyclePaymentNotYet = markCyclePaymentNotYet;

  const recordAdvancePayment = useCallback((...args: any[]) => (recordAdvancePaymentImpl as any)(ctx, ...args), [[
    addFinanceTransaction,
    financeAccounts,
    fullLessonsRef,
    groups,
    lessons,
    students,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]]);

  ctx.recordAdvancePayment = recordAdvancePayment;

  const exemptCyclePayment = useCallback((...args: any[]) => (exemptCyclePaymentImpl as any)(ctx, ...args), [[fullPaymentsRef, payments, reverseRecordIncomeTransactions, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]]);

  ctx.exemptCyclePayment = exemptCyclePayment;

  const exemptSingleLesson = useCallback((...args: any[]) => (exemptSingleLessonImpl as any)(ctx, ...args), [[fullPaymentsRef, lessons, payments, reverseRecordIncomeTransactions, students, updateFullLessonsStorage, updateFullPaymentsStorage, wrapDeletion, wrapMutation]]);

  ctx.exemptSingleLesson = exemptSingleLesson;

  const toggleQuickPaymentStatus = useCallback((...args: any[]) => (toggleQuickPaymentStatusImpl as any)(ctx, ...args), [[addFinanceTransaction, financeAccounts, fullPaymentsRef, payments, reverseRecordIncomeTransactions, triggerToast, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]]);

  ctx.toggleQuickPaymentStatus = toggleQuickPaymentStatus;

  const toggleStudentPaymentStatus = useCallback((...args: any[]) => (toggleStudentPaymentStatusImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.toggleStudentPaymentStatus = toggleStudentPaymentStatus;

  const updateStudentPaymentPlan = useCallback((...args: any[]) => (updateStudentPaymentPlanImpl as any)(ctx, ...args), [[setStudents, wrapMutation]]);

  ctx.updateStudentPaymentPlan = updateStudentPaymentPlan;

  const updateLessonPaymentStatus = useCallback((...args: any[]) => (updateLessonPaymentStatusImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.updateLessonPaymentStatus = updateLessonPaymentStatus;

  const markNotificationRead = useCallback((...args: any[]) => (markNotificationReadImpl as any)(ctx, ...args), [[]]);

  ctx.markNotificationRead = markNotificationRead;

  const markAllNotificationsRead = useCallback((...args: any[]) => (markAllNotificationsReadImpl as any)(ctx, ...args), [[]]);

  ctx.markAllNotificationsRead = markAllNotificationsRead;

  const clearAllNotifications = useCallback((...args: any[]) => (clearAllNotificationsImpl as any)(ctx, ...args), [[]]);

  ctx.clearAllNotifications = clearAllNotifications;

  const addQuickLesson = useCallback((...args: any[]) => (addQuickLessonImpl as any)(ctx, ...args), [[
    addFinanceTransaction,
    financeAccounts,
    lessons,
    profile,
    students,
    updateFullLessonsStorage,
    updateFullPaymentsStorage,
    wrapMutation
  ]]);

  ctx.addQuickLesson = addQuickLesson;

  const convertQuickLessonToStudent = useCallback((...args: any[]) => (convertQuickLessonToStudentImpl as any)(ctx, ...args), [[addGroup, groups, lessons, profile, updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]]);

  ctx.convertQuickLessonToStudent = convertQuickLessonToStudent;

  const performBackup = useCallback((...args: any[]) => (performBackupImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.performBackup = performBackup;

  const clearAllData = useCallback((...args: any[]) => (clearAllDataImpl as any)(ctx, ...args), [[performBackup]]);

  ctx.clearAllData = clearAllData;

  const importBackupFile = useCallback((...args: any[]) => (importBackupFileImpl as any)(ctx, ...args), [[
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
    zoomMeetingRecordsRef
  ]]);

  ctx.importBackupFile = importBackupFile;

  useEffect(() => effectL11223Impl(ctx), [[]]);

  const exportBackupFile = useCallback((...args: any[]) => (exportBackupFileImpl as any)(ctx, ...args), [[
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
  ]]);

  ctx.exportBackupFile = exportBackupFile;

  const verifyBackupIntegrity = useCallback((...args: any[]) => (verifyBackupIntegrityImpl as any)(ctx, ...args), [[groups, lessons, notifications, payments, students]]);

  ctx.verifyBackupIntegrity = verifyBackupIntegrity;

  const executeSmartLessonCleanup = useCallback((...args: any[]) => (executeSmartLessonCleanupImpl as any)(ctx, ...args), [[lessons, groups, students, payments, financeTransactions, updateFullLessonsStorage]]);

  ctx.executeSmartLessonCleanup = executeSmartLessonCleanup;

  useEffect(() => effectL11560Impl(ctx), [[isInitializedRef.current, lessons?.length, executeSmartLessonCleanup]]);

  const openLessonControl = useCallback((...args: any[]) => (openLessonControlImpl as any)(ctx, ...args), [[]]);

  ctx.openLessonControl = openLessonControl;

  const startActiveLessonTimer = useCallback((...args: any[]) => (startActiveLessonTimerImpl as any)(ctx, ...args), [[activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision, groups, profile, updateLesson]]);

  ctx.startActiveLessonTimer = startActiveLessonTimer;

  const pauseActiveLessonTimer = useCallback((...args: any[]) => (pauseActiveLessonTimerImpl as any)(ctx, ...args), [[activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.pauseActiveLessonTimer = pauseActiveLessonTimer;

  const resumeActiveLessonTimer = useCallback((...args: any[]) => (resumeActiveLessonTimerImpl as any)(ctx, ...args), [[activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.resumeActiveLessonTimer = resumeActiveLessonTimer;

  const endActiveLessonTimer = useCallback((...args: any[]) => (endActiveLessonTimerImpl as any)(ctx, ...args), [[bumpSettingsTimestamp, bumpSyncRevision]]);

  ctx.endActiveLessonTimer = endActiveLessonTimer;

  const cancelActiveLessonTimer = useCallback((...args: any[]) => (cancelActiveLessonTimerImpl as any)(ctx, ...args), [[activeLessonSession, bumpSettingsTimestamp, bumpSyncRevision, cancelLesson]]);

  ctx.cancelActiveLessonTimer = cancelActiveLessonTimer;

  const enrichedStudents = useMemo(() => enrichedStudentsImpl(ctx), [[students, groups, lessons, payments]]);

  ctx.enrichedStudents = enrichedStudents;

  useEffect(() => effectL11725Impl(ctx), [[lessons, students, payments, todos, groups, profile, activeLessonSession, financeInstallments, financeRecurring]]);

  const teacherSettingsRecord: TeacherSettingsRecord = useMemo(() => teacherSettingsRecordImpl(ctx), [[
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
    mirrorProvider,
    activeLessonSession,
    recentlyDeleted,
    dismissedDashboardLessonIds,
    notifiedLessonAlerts,
    showAbsentNamesInGroupReport,
    autoBackupPrefs,
    syncState?.localDeviceId
  ]]);

  ctx.teacherSettingsRecord = teacherSettingsRecord;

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

  Object.assign(ctx, { localDataRef });

  useEffect(() => effectL11870Impl(ctx), [[groups, students, lessons, payments, notifications, todos, certificates, customAiBackgrounds, teacherSettingsRecord, hodStudents, hodComplaints, hodActionPlans, hodVisits, schoolNotes, financeAccounts, financeCategories, financeTransactions, financeRecurring, financeInstallments, financeNotifications, lernstudioSets, groupWeeklySessions, zoomMeetingRecords, zoomMeetingHistory, grainRecordingMatches]]);

  useEffect(() => effectL11901Impl(ctx), [[]]);

  const syncDataSource: SyncDataSource = useMemo(() => syncDataSourceImpl(ctx), [[
    applyCascadePurgeTombstonesToAppState,
    dismissedDashboardLessonIds,
    filterActiveLessons,
    filterActivePayments,
    financeAccounts,
    financeTransactions,
    lessons,
    students
  ]]);

  ctx.syncDataSource = syncDataSource;

  useEffect(() => effectL12612Impl(ctx), [[syncState?.localDeviceId, isSyncReady]]);

  const triggerSync = useCallback((...args: any[]) => (triggerSyncImpl as any)(ctx, ...args), [[syncState]]);

  ctx.triggerSync = triggerSync;

  const syncAllPeers = useCallback((...args: any[]) => (syncAllPeersImpl as any)(ctx, ...args), [[devicePresences, syncState]]);

  ctx.syncAllPeers = syncAllPeers;

  const forceSyncPeer = useCallback((...args: any[]) => (forceSyncPeerImpl as any)(ctx, ...args), [[syncState]]);

  ctx.forceSyncPeer = forceSyncPeer;

  const getPendingOutbox = useCallback((...args: any[]) => (getPendingOutboxImpl as any)(ctx, ...args), [[syncDataSource, syncState]]);

  ctx.getPendingOutbox = getPendingOutbox;

  const getSyncHistory = useCallback((...args: any[]) => (getSyncHistoryImpl as any)(ctx, ...args), [[]]);

  ctx.getSyncHistory = getSyncHistory;

  const clearSyncHistory = useCallback((...args: any[]) => (clearSyncHistoryImpl as any)(ctx, ...args), [[]]);

  ctx.clearSyncHistory = clearSyncHistory;

  const startHosting = useCallback((...args: any[]) => (startHostingImpl as any)(ctx, ...args), [[syncDataSource, syncState]]);

  ctx.startHosting = startHosting;

  const regeneratePin = useCallback((...args: any[]) => (regeneratePinImpl as any)(ctx, ...args), [[syncDataSource]]);

  ctx.regeneratePin = regeneratePin;

  const rediscoverPeers = useCallback((...args: any[]) => (rediscoverPeersImpl as any)(ctx, ...args), [[]]);

  ctx.rediscoverPeers = rediscoverPeers;

  const unpairPeer = useCallback((...args: any[]) => (unpairPeerImpl as any)(ctx, ...args), [[syncDataSource]]);

  ctx.unpairPeer = unpairPeer;

  const activeGroups = useMemo(() => activeGroupsImpl(ctx), [[groups]]);

  ctx.activeGroups = activeGroups;

  const activeStudents = useMemo(() => activeStudentsImpl(ctx), [[enrichedStudents]]);

  ctx.activeStudents = activeStudents;

  const activeLessons = useMemo(() => activeLessonsImpl(ctx), [[lessons]]);

  ctx.activeLessons = activeLessons;

  const activePayments = useMemo(() => activePaymentsImpl(ctx), [[payments]]);

  ctx.activePayments = activePayments;

  const activeCertificates = useMemo(() => activeCertificatesImpl(ctx), [[certificates]]);

  ctx.activeCertificates = activeCertificates;

  const activeNotifications = useMemo(() => activeNotificationsImpl(ctx), [[notifications]]);

  ctx.activeNotifications = activeNotifications;

  const activeTodos = useMemo(() => activeTodosImpl(ctx), [[todos]]);

  ctx.activeTodos = activeTodos;

  const activeSchoolNotes = useMemo(() => activeSchoolNotesImpl(ctx), [[schoolNotes]]);

  ctx.activeSchoolNotes = activeSchoolNotes;

  const activeFinanceAccounts = useMemo(() => activeFinanceAccountsImpl(ctx), [[financeAccounts]]);

  ctx.activeFinanceAccounts = activeFinanceAccounts;

  const activeFinanceCategories = useMemo(() => activeFinanceCategoriesImpl(ctx), [[financeCategories]]);

  ctx.activeFinanceCategories = activeFinanceCategories;

  const activeFinanceTransactions = useMemo(() => activeFinanceTransactionsImpl(ctx), [[financeTransactions]]);

  ctx.activeFinanceTransactions = activeFinanceTransactions;

  const activeFinanceRecurring = useMemo(() => activeFinanceRecurringImpl(ctx), [[financeRecurring]]);

  ctx.activeFinanceRecurring = activeFinanceRecurring;

  const activeFinanceInstallments = useMemo(() => activeFinanceInstallmentsImpl(ctx), [[financeInstallments]]);

  ctx.activeFinanceInstallments = activeFinanceInstallments;

  const activeFinanceNotifications = useMemo(() => activeFinanceNotificationsImpl(ctx), [[financeNotifications]]);

  ctx.activeFinanceNotifications = activeFinanceNotifications;

  const activeGroupWeeklySessions = useMemo(() => activeGroupWeeklySessionsImpl(ctx), [[groupWeeklySessions]]);

  ctx.activeGroupWeeklySessions = activeGroupWeeklySessions;

  const activeZoomMeetingRecords = useMemo(() => activeZoomMeetingRecordsImpl(ctx), [[zoomMeetingRecords]]);

  ctx.activeZoomMeetingRecords = activeZoomMeetingRecords;

  const activeZoomMeetingHistory = useMemo(() => activeZoomMeetingHistoryImpl(ctx), [[zoomMeetingHistory]]);

  ctx.activeZoomMeetingHistory = activeZoomMeetingHistory;

  const activeGrainRecordingMatches = useMemo(() => activeGrainRecordingMatchesImpl(ctx), [[grainRecordingMatches]]);

  ctx.activeGrainRecordingMatches = activeGrainRecordingMatches;

  const activeLernstudioSets = useMemo(() => activeLernstudioSetsImpl(ctx), [[lernstudioSets]]);

  ctx.activeLernstudioSets = activeLernstudioSets;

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
        // F7: Backup Center Undo restores the sidebar order.
        sidebarNavOrder,
        setSidebarNavOrder,
        resetBottomNavOrder,
        setStudents,
        setGroups,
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
    addTodo, applyZoomWorkspaceSnapshot, archiveGroup, archiveStudent, autoSyncEnabled, bottomNavOrder, bumpExternalDataVersion, cancelActiveLessonTimer,
    cancelAllPendingScheduledNotifications, cancelLesson, cancelSingleScheduledNotification, cascadeDeleteGroup, checkAndTriggerInspirationReminder, cleanupInvalidBiweeklyAutoLessons, clearAllData, clearAllNotifications,
    clearRecentlyDeleted, clearSyncHistory, closeLessonControl, connectionState, convertQuickLessonToStudent, customAiBackgrounds, deleteAllGroupLessons, deleteCertificate, deleteFinanceAccount,
    deleteFinanceCategory, deleteFinanceInstallment, deleteFinanceNotification, deleteFinanceRecurring, deleteFinanceTransaction, deleteFutureGroupLessons, deleteGroup, deleteInspirationMessage,
    deleteLernstudioSet, deleteLesson, deleteSchoolNote, deleteStudent, deleteStudentDocument, deleteStudentsBulk, deleteStudentsByGroup, deleteTodo,
    devicePresences, dismissInspirationCard, dismissLessonAlarm, dismissLessonFromDashboard, dismissedDashboardLessonIds, duplicateGroup, endActiveLessonTimer, executeSmartLessonCleanup,
    exemptCyclePayment, exemptSingleLesson, exportBackupFile, externalDataVersion, forceSyncPeer, generateGroupScheduleLessons, getFullLessonsSnapshot, getHistoricalLessons,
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
    toggleTheme, toggleTodo, triggerLessonAlarm, triggerSync, triggerToast, unpairPeer, updateCertificate, updateFinanceAccount,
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
      {globalToastMsg && (
        <div className="fixed bottom-16 sm:bottom-6 left-1/2 -translate-x-1/2 z-[9999] bg-slate-900/95 dark:bg-slate-100/95 text-white dark:text-slate-900 text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl border border-slate-700 dark:border-slate-300 flex items-center gap-2 animate-scale-up backdrop-blur-md max-w-[90vw] text-center">
          <span className="w-2 h-2 rounded-full bg-primary shrink-0 animate-ping" />
          <span>{globalToastMsg}</span>
        </div>
      )}
    </AppContext.Provider>
  );

};
export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
